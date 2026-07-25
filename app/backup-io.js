// Moving backups between the database and the outside world.
//
// The format logic is in backup.js and is tested; this file is the thin, untestable
// edge — Dexie on one side, the browser's download/share plumbing on the other.
//
// On §1.5 ("no network transmission of health data, ever"): nothing here transmits
// anything. Export writes a file to the device. If the user then chooses to put
// that file in iCloud Drive from the iOS share sheet, that is them moving their own
// data, deliberately, with the destination in front of them — which is why the
// share path is a separate, explicitly-labelled button rather than the default.

import { counts, dumpAll, getMeta, replaceAll, setMeta } from './db.js';
import { backupFilename, buildBackup, readBackup, serialiseBackup, tablesToRestore } from './backup.js';
import { nowIso } from './time.js';

export const LAST_BACKUP_KEY = 'lastBackupAt';

/** Build the backup file contents, without writing them anywhere. */
export async function createBackup() {
  const tables = await dumpAll();
  const backup = buildBackup(tables);
  return { backup, text: serialiseBackup(backup), filename: backupFilename(backup.exportedAt) };
}

function blobFor(text) {
  return new Blob([text], { type: 'application/json' });
}

/**
 * Save a backup to the device.
 *
 * Ordinary anchor download. In an iOS home-screen web app this lands in Files via
 * the download prompt. It is the default because the destination is the device and
 * nothing else is involved.
 */
export async function downloadBackup() {
  const { text, filename, backup } = await createBackup();
  const url = URL.createObjectURL(blobFor(text));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    // Revoke on the next tick — revoking synchronously can cancel the download in
    // WebKit before it has read the blob.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  await setMeta(LAST_BACKUP_KEY, nowIso());
  return { filename, counts: backup.counts };
}

/** Whether the share sheet can take a file on this device. */
export function canShareBackup() {
  if (typeof navigator === 'undefined' || !navigator.canShare || !navigator.share) return false;
  try {
    return navigator.canShare({ files: [new File(['{}'], 'probe.json', { type: 'application/json' })] });
  } catch {
    return false;
  }
}

/**
 * Hand the backup to the iOS share sheet.
 *
 * Offered because it is the reliable way to get a file into Files or iCloud Drive
 * on iOS. The user picks the destination, and the UI says so before this runs — a
 * cloud destination takes health data off the device, and that has to be a choice
 * rather than a side effect.
 */
export async function shareBackup() {
  const { text, filename, backup } = await createBackup();
  const file = new File([text], filename, { type: 'application/json' });
  try {
    await navigator.share({ files: [file], title: filename });
  } catch (error) {
    // AbortError just means the user dismissed the sheet; that is not a failure and
    // must not be recorded as a completed backup.
    if (error && error.name === 'AbortError') return { cancelled: true };
    throw error;
  }
  await setMeta(LAST_BACKUP_KEY, nowIso());
  return { filename, counts: backup.counts, cancelled: false };
}

/**
 * Inspect a chosen file without changing anything.
 *
 * Restore is deliberately two steps: this one reads and validates, the UI shows
 * what would be overwritten, and only then does applyRestore run. There is no
 * single-call "import file" for the same reason there is no single-tap delete.
 */
export async function inspectBackupFile(file) {
  const text = await file.text();
  const result = readBackup(text);
  const current = await counts();
  return { ...result, currentCounts: current, filename: file.name };
}

/**
 * Overwrite the database with a validated backup.
 *
 * Refuses anything validateBackup rejected. Callers must have confirmed with the
 * user first — this clears every table.
 */
export async function applyRestore(validated) {
  if (!validated || !validated.ok || !validated.backup) {
    throw new Error('Refusing to restore from a backup that failed validation.');
  }
  await replaceAll(tablesToRestore(validated.backup));

  // The `meta` table is restored along with everything else, which rolls
  // lastBackupAt back to whatever it held when the backup was taken — usually null,
  // since the value is written just after the dump is read. The app would then
  // announce "you have never backed up" to someone holding the backup file they
  // just restored from.
  //
  // The honest value is the moment that file was exported: a backup of this data
  // demonstrably exists, and it is that old.
  if (validated.backup.exportedAt) {
    await setMeta(LAST_BACKUP_KEY, validated.backup.exportedAt);
  }

  return counts();
}

export async function lastBackupAt() {
  return getMeta(LAST_BACKUP_KEY, null);
}
