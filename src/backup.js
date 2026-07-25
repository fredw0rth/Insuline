// Backup format: building it, and — much more importantly — checking one before
// letting it overwrite a working database.
//
// Pure functions only, so this is fully unit-tested. The parts that touch Dexie and
// the filesystem live in backup-io.js.
//
// Restore is the most destructive operation in the app. Everything here is written
// on the assumption that the file being imported might be truncated, from a much
// older version, from a newer version, or not an Insuline backup at all — and that
// discovering any of those *after* clearing the tables would be unforgivable.

import { DATA_TABLES, SCHEMA_VERSION } from './schema.js';
import { daysBetween, isValidIso, nowIso } from './time.js';

export const BACKUP_FORMAT = 'insuline-backup';

/**
 * Version of the backup envelope itself, distinct from SCHEMA_VERSION.
 * The envelope describes how the file is laid out; the schema version describes the
 * shape of the records inside it. They move independently.
 */
export const BACKUP_FORMAT_VERSION = 1;

const BACKUP_TABLES = [...DATA_TABLES, 'meta'];

/**
 * Assemble a backup object from a table dump.
 *
 * Soft-deleted rows are included deliberately. Dropping them would make a
 * restore quietly lossy, and would resurrect entries the user had already
 * retracted the next time they restored.
 */
export function buildBackup(tables, { exportedAt = nowIso() } = {}) {
  const counts = {};
  for (const name of BACKUP_TABLES) {
    counts[name] = Array.isArray(tables[name]) ? tables[name].length : 0;
  }
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    // Row counts are recorded so a restore can prove the file was not truncated —
    // a half-written file on a phone that ran out of space is a real scenario.
    counts,
    tables,
  };
}

export function serialiseBackup(backup) {
  // Pretty-printed: this file is the user's own data and they should be able to
  // open it and read it. Size is irrelevant next to that.
  return JSON.stringify(backup, null, 2);
}

/**
 * Check a parsed backup before it is allowed anywhere near the database.
 *
 * Returns { ok, problems, warnings, backup }. `ok` false means refuse outright.
 * Warnings are things the user should see but may reasonably proceed through.
 */
export function validateBackup(parsed) {
  const problems = [];
  const warnings = [];

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, problems: ['This file is not an Insuline backup.'], warnings, backup: null };
  }

  if (parsed.format !== BACKUP_FORMAT) {
    problems.push(
      `This file says it is "${parsed.format ?? 'untitled'}", not an Insuline backup.`,
    );
  }

  if (!Number.isInteger(parsed.formatVersion)) {
    problems.push('The backup has no format version, so it cannot be read safely.');
  } else if (parsed.formatVersion > BACKUP_FORMAT_VERSION) {
    problems.push(
      `The backup uses format version ${parsed.formatVersion}, but this app only ` +
        `understands up to ${BACKUP_FORMAT_VERSION}. Update the app before restoring — ` +
        'importing it here could silently drop data it does not recognise.',
    );
  }

  if (!Number.isInteger(parsed.schemaVersion)) {
    problems.push('The backup has no schema version.');
  } else if (parsed.schemaVersion > SCHEMA_VERSION) {
    problems.push(
      `The backup was made by a newer version of Insuline (schema ` +
        `${parsed.schemaVersion} vs ${SCHEMA_VERSION}). Update the app first.`,
    );
  } else if (parsed.schemaVersion < SCHEMA_VERSION) {
    warnings.push(
      `This backup is from schema version ${parsed.schemaVersion}; the app is on ` +
        `${SCHEMA_VERSION}. It will be migrated on restore.`,
    );
  }

  if (!isValidIso(parsed.exportedAt)) {
    warnings.push('The backup does not record when it was made.');
  }

  if (!parsed.tables || typeof parsed.tables !== 'object') {
    problems.push('The backup contains no tables.');
    return { ok: false, problems, warnings, backup: null };
  }

  for (const name of BACKUP_TABLES) {
    const rows = parsed.tables[name];
    if (rows === undefined) {
      // A table absent from an older backup is expected; an empty one is fine too.
      warnings.push(`No "${name}" table in this backup; it will be left empty.`);
      continue;
    }
    if (!Array.isArray(rows)) {
      problems.push(`The "${name}" table is malformed.`);
      continue;
    }
    const declared = parsed.counts ? parsed.counts[name] : undefined;
    if (Number.isInteger(declared) && declared !== rows.length) {
      problems.push(
        `The "${name}" table says it holds ${declared} rows but contains ${rows.length}. ` +
          'The file is probably truncated — do not restore from it.',
      );
    }
  }

  const unknown = Object.keys(parsed.tables).filter((name) => !BACKUP_TABLES.includes(name));
  if (unknown.length) {
    warnings.push(`Ignoring unrecognised table(s): ${unknown.join(', ')}.`);
  }

  return { ok: problems.length === 0, problems, warnings, backup: parsed };
}

/** Parse and validate in one step, turning a JSON syntax error into a problem. */
export function readBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      problems: [`This file is not valid JSON (${error.message}).`],
      warnings: [],
      backup: null,
    };
  }
  return validateBackup(parsed);
}

/** Only the tables this version knows about, so unknown keys never reach Dexie. */
export function tablesToRestore(backup) {
  const out = {};
  for (const name of BACKUP_TABLES) {
    out[name] = Array.isArray(backup.tables[name]) ? backup.tables[name] : [];
  }
  return out;
}

/** A human summary of what a restore would do, shown in the confirmation prompt. */
export function describeBackup(backup, currentCounts = {}) {
  const rows = [];
  for (const name of BACKUP_TABLES) {
    const incoming = Array.isArray(backup.tables[name]) ? backup.tables[name].length : 0;
    const existing = currentCounts[name] ?? 0;
    if (incoming || existing) rows.push({ table: name, existing, incoming });
  }
  return rows;
}

/** insuline-backup-2026-07-25-1432.json */
export function backupFilename(exportedAt = nowIso()) {
  const stamp = exportedAt.slice(0, 16).replace('T', '-').replace(':', '');
  return `insuline-backup-${stamp}.json`;
}

// --- Backup age ------------------------------------------------------------------
//
// iOS treats IndexedDB as evictable. The app can ask for persistent storage, and
// should, but the grant is not guaranteed and not permanent. An exported file that
// exists somewhere else is the only real protection, so the app nags — gently at
// first, then not so gently.

export const NAG_THRESHOLD_DAYS = 7;
export const NAG_URGENT_DAYS = 30;

/**
 * How loudly to ask for a backup. Returns { level, days, message } where level is
 * 'none' | 'never' | 'due' | 'overdue'.
 */
export function backupNag(lastBackup, now = nowIso()) {
  if (!isValidIso(lastBackup)) {
    return {
      level: 'never',
      days: null,
      message: 'You have never backed up. If this phone is lost or clears its storage, the diary goes with it.',
    };
  }

  const days = daysBetween(lastBackup, now);

  if (days >= NAG_URGENT_DAYS) {
    return {
      level: 'overdue',
      days,
      message: `Last backup was ${days} days ago. That is a month of entries you would not get back.`,
    };
  }
  if (days >= NAG_THRESHOLD_DAYS) {
    return { level: 'due', days, message: `Last backup was ${days} days ago.` };
  }
  return { level: 'none', days, message: null };
}
