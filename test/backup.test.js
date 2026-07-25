// Tests for the backup format.
//
// The bias throughout: a restore that refuses is a nuisance, a restore that
// half-works is a catastrophe. Every ambiguous case here resolves to "refuse".

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  NAG_THRESHOLD_DAYS,
  NAG_URGENT_DAYS,
  backupFilename,
  backupNag,
  buildBackup,
  describeBackup,
  readBackup,
  serialiseBackup,
  tablesToRestore,
  validateBackup,
} from '../src/backup.js';
import { DATA_TABLES, LIVE, SCHEMA_VERSION, emptySettings } from '../src/schema.js';

/** A dump with one row in glucose and one soft-deleted meal. */
function sampleTables() {
  const tables = {};
  for (const name of [...DATA_TABLES, 'meta']) tables[name] = [];
  tables.settings = [emptySettings()];
  tables.glucose = [
    {
      id: 1,
      at: '2026-07-25T08:00:00.000Z',
      value: 5.5,
      unit: 'mmol/L',
      source: 'fingerprick',
      createdAt: '2026-07-25T08:00:00.000Z',
      updatedAt: '2026-07-25T08:00:00.000Z',
      deletedAt: LIVE,
    },
  ];
  tables.meals = [
    {
      id: 1,
      at: '2026-07-25T12:00:00.000Z',
      label: 'Lunch',
      items: [],
      totalCarbs: 0,
      createdAt: '2026-07-25T12:00:00.000Z',
      updatedAt: '2026-07-25T13:00:00.000Z',
      deletedAt: '2026-07-25T13:00:00.000Z',
    },
  ];
  return tables;
}

describe('building a backup', () => {
  it('records the format, both versions, and when it was made', () => {
    const backup = buildBackup(sampleTables(), { exportedAt: '2026-07-25T14:00:00.000Z' });
    assert.equal(backup.format, BACKUP_FORMAT);
    assert.equal(backup.formatVersion, BACKUP_FORMAT_VERSION);
    assert.equal(backup.schemaVersion, SCHEMA_VERSION);
    assert.equal(backup.exportedAt, '2026-07-25T14:00:00.000Z');
  });

  it('records a row count per table so truncation is detectable', () => {
    const backup = buildBackup(sampleTables());
    assert.equal(backup.counts.glucose, 1);
    assert.equal(backup.counts.foods, 0);
  });

  it('includes soft-deleted rows', () => {
    // Excluding them would make restore lossy, and would resurrect entries the user
    // had already retracted the next time they restored.
    const backup = buildBackup(sampleTables());
    assert.equal(backup.tables.meals.length, 1);
    assert.notEqual(backup.tables.meals[0].deletedAt, LIVE);
  });

  it('round-trips losslessly through JSON', () => {
    const original = buildBackup(sampleTables(), { exportedAt: '2026-07-25T14:00:00.000Z' });
    const result = readBackup(serialiseBackup(original));
    assert.equal(result.ok, true);
    assert.deepEqual(result.backup, original);
  });

  it('names the file with a sortable timestamp', () => {
    assert.equal(backupFilename('2026-07-25T14:32:11.000Z'), 'insuline-backup-2026-07-25-1432.json');
  });
});

describe('validating a backup', () => {
  const valid = buildBackup(sampleTables());

  it('accepts one it made itself', () => {
    const result = validateBackup(valid);
    assert.equal(result.ok, true);
    assert.deepEqual(result.problems, []);
  });

  it('rejects a file that is not a backup at all', () => {
    assert.equal(validateBackup(null).ok, false);
    assert.equal(validateBackup([]).ok, false);
    assert.equal(validateBackup({ hello: 'world' }).ok, false);
  });

  it('rejects invalid JSON with a readable message', () => {
    const result = readBackup('{ not json');
    assert.equal(result.ok, false);
    assert.match(result.problems[0], /not valid JSON/);
  });

  it('refuses a backup from a newer app version', () => {
    // The alternative is importing it and silently dropping every field this
    // version does not recognise.
    const newer = { ...valid, formatVersion: BACKUP_FORMAT_VERSION + 1 };
    const result = validateBackup(newer);
    assert.equal(result.ok, false);
    assert.match(result.problems.join(' '), /Update the app/);
  });

  it('refuses a backup from a newer schema', () => {
    const result = validateBackup({ ...valid, schemaVersion: SCHEMA_VERSION + 1 });
    assert.equal(result.ok, false);
  });

  it('accepts an older schema with a warning, since Dexie will migrate it', () => {
    const result = validateBackup({ ...valid, schemaVersion: SCHEMA_VERSION, formatVersion: 1 });
    assert.equal(result.ok, true);
  });

  it('catches a truncated file by comparing counts to actual rows', () => {
    // The realistic scenario: the phone ran out of space part-way through writing.
    const truncated = {
      ...valid,
      tables: { ...valid.tables, glucose: [] },
    };
    const result = validateBackup(truncated);
    assert.equal(result.ok, false);
    assert.match(result.problems.join(' '), /probably truncated/);
  });

  it('rejects a malformed table', () => {
    const broken = { ...valid, tables: { ...valid.tables, glucose: 'oops' } };
    assert.equal(validateBackup(broken).ok, false);
  });

  it('rejects a backup with no tables at all', () => {
    const { tables, ...withoutTables } = valid;
    assert.equal(validateBackup(withoutTables).ok, false);
  });

  it('warns rather than fails on a table that did not exist yet', () => {
    const older = { ...valid, tables: { ...valid.tables }, counts: { ...valid.counts } };
    delete older.tables.alcohol;
    delete older.counts.alcohol;
    const result = validateBackup(older);
    assert.equal(result.ok, true);
    assert.match(result.warnings.join(' '), /No "alcohol" table/);
  });

  it('warns about unrecognised tables instead of passing them to Dexie', () => {
    const extra = { ...valid, tables: { ...valid.tables, mystery: [{ id: 1 }] } };
    const result = validateBackup(extra);
    assert.equal(result.ok, true);
    assert.match(result.warnings.join(' '), /unrecognised table/);
    assert.ok(!('mystery' in tablesToRestore(result.backup)));
  });

  it('warns when the backup does not say when it was made', () => {
    const result = validateBackup({ ...valid, exportedAt: 'sometime' });
    assert.match(result.warnings.join(' '), /when it was made/);
  });
});

describe('preparing a restore', () => {
  it('fills in every known table, so a restore always leaves a consistent database', () => {
    const backup = buildBackup(sampleTables());
    const tables = tablesToRestore(backup);
    for (const name of [...DATA_TABLES, 'meta']) {
      assert.ok(Array.isArray(tables[name]), `${name} missing from restore set`);
    }
  });

  it('describes what would change, so the confirmation is specific', () => {
    const backup = buildBackup(sampleTables());
    const rows = describeBackup(backup, { glucose: 99, foods: 0 });
    const glucose = rows.find((row) => row.table === 'glucose');
    assert.deepEqual(glucose, { table: 'glucose', existing: 99, incoming: 1 });
  });
});

describe('backup nagging', () => {
  it('says so plainly when there has never been a backup', () => {
    const nag = backupNag(null);
    assert.equal(nag.level, 'never');
    assert.match(nag.message, /never backed up/);
  });

  it('stays quiet for a recent backup', () => {
    assert.equal(backupNag('2026-07-25T00:00:00.000Z', '2026-07-27T00:00:00.000Z').level, 'none');
  });

  it('speaks up after a week', () => {
    const at = new Date(Date.UTC(2026, 6, 1 + NAG_THRESHOLD_DAYS)).toISOString();
    assert.equal(backupNag('2026-07-01T00:00:00.000Z', at).level, 'due');
  });

  it('gets blunt after a month', () => {
    const at = new Date(Date.UTC(2026, 6, 1 + NAG_URGENT_DAYS)).toISOString();
    const nag = backupNag('2026-07-01T00:00:00.000Z', at);
    assert.equal(nag.level, 'overdue');
    assert.equal(nag.days, NAG_URGENT_DAYS);
  });

  it('treats an unreadable timestamp as never backed up', () => {
    assert.equal(backupNag('not a date').level, 'never');
  });
});
