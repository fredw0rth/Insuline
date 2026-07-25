// Tests for the record lifecycle and the settings model.
//
// The settings tests are the important ones. Brief §1.2 forbids inventing or
// estimating any clinical value, and the failure mode it warns about — a
// plausible-looking wrong number — is precisely the kind of thing that gets
// introduced later by a well-meaning default. These tests exist to fail loudly if
// that ever happens.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CLINICAL_FIELDS,
  DATA_TABLES,
  FOOD_STATES,
  LIVE,
  SCHEMA_VERSION,
  STORES,
  TABLE_NAMES,
  emptySettings,
  isDeleted,
  isLive,
  isUnset,
  markDeleted,
  markRestored,
  settingsReadiness,
  stampNew,
  stampUpdate,
} from '../src/schema.js';

describe('record lifecycle', () => {
  it('stamps a new record as live', () => {
    const record = stampNew({ value: 1 }, '2026-07-25T10:00:00.000Z');
    assert.equal(record.createdAt, '2026-07-25T10:00:00.000Z');
    assert.equal(record.updatedAt, '2026-07-25T10:00:00.000Z');
    assert.equal(record.deletedAt, LIVE);
    assert.equal(isLive(record), true);
  });

  it('uses an indexable sentinel for live rows, not null', () => {
    // IndexedDB cannot index null. If LIVE were null, every [deletedAt+at] range
    // query would return nothing and every list in the app would render empty.
    assert.equal(LIVE, 0);
    assert.notEqual(LIVE, null);
  });

  it('moves updatedAt on edit but leaves createdAt alone', () => {
    const created = stampNew({ value: 1 }, '2026-07-25T10:00:00.000Z');
    const edited = stampUpdate({ ...created, value: 2 }, '2026-07-26T11:00:00.000Z');
    assert.equal(edited.createdAt, '2026-07-25T10:00:00.000Z');
    assert.equal(edited.updatedAt, '2026-07-26T11:00:00.000Z');
    assert.equal(isLive(edited), true);
  });

  it('soft-deletes without destroying the record', () => {
    const record = stampNew({ value: 42 }, '2026-07-25T10:00:00.000Z');
    const deleted = markDeleted(record, '2026-07-27T10:00:00.000Z');
    assert.equal(deleted.value, 42, 'the data itself survives');
    assert.equal(deleted.deletedAt, '2026-07-27T10:00:00.000Z');
    assert.equal(isLive(deleted), false);
    assert.equal(isDeleted(deleted), true);
  });

  it('restores symmetrically, so a mis-tap costs one tap to undo', () => {
    const record = stampNew({ value: 42 }, '2026-07-25T10:00:00.000Z');
    const restored = markRestored(markDeleted(record), '2026-07-28T10:00:00.000Z');
    assert.equal(isLive(restored), true);
    assert.equal(restored.value, 42);
  });

  it('does not mutate the record it is given', () => {
    const record = stampNew({ value: 1 });
    const before = { ...record };
    markDeleted(record);
    assert.deepEqual(record, before);
  });
});

describe('store definitions', () => {
  it('gives every data table a compound live index', () => {
    // Without one, "show me the live rows" degrades to reading the whole table and
    // filtering in memory — fine at 5 rows a day, unusable at CGM density.
    for (const table of DATA_TABLES) {
      if (table === 'settings') continue;
      assert.match(
        STORES[table],
        /\[deletedAt\+/,
        `${table} has no [deletedAt+…] index`,
      );
    }
  });

  it('keeps meta out of the health-data tables', () => {
    assert.ok(TABLE_NAMES.includes('meta'));
    assert.ok(!DATA_TABLES.includes('meta'));
  });

  it('declares a schema version', () => {
    assert.ok(Number.isInteger(SCHEMA_VERSION) && SCHEMA_VERSION >= 1);
  });

  it('makes importKey unique so re-imported sensor rows de-duplicate', () => {
    assert.match(STORES.glucose, /&importKey/);
  });
});

describe('food state', () => {
  it('has a third state beyond cooked and raw', () => {
    // Dry rice is roughly three times the carbohydrate of cooked, so the
    // distinction has to exist. But neither word applies to a packet of biscuits,
    // and forcing a choice there produces a wrong answer in the data.
    assert.deepEqual(FOOD_STATES, ['raw', 'cooked', 'asSold']);
  });
});

describe('settings start empty', () => {
  const settings = emptySettings();

  it('has no clinical value set', () => {
    for (const field of CLINICAL_FIELDS) {
      assert.equal(
        settings[field.key],
        null,
        `${field.label} must start unset — the app never guesses a clinical value`,
      );
    }
  });

  it('contains no number anywhere that could be mistaken for clinical guidance', () => {
    // A blanket check, so that adding a field with a "sensible default" later fails
    // here rather than shipping quietly.
    for (const [key, value] of Object.entries(settings)) {
      if (key === 'id') continue;
      assert.notEqual(typeof value, 'number', `${key} must not have a numeric default`);
    }
  });

  it('does default the presentation settings, which are not clinical', () => {
    assert.equal(settings.glucoseUnit, 'mmol/L');
    assert.equal(settings.carbUnit, 'g');
    assert.equal(settings.timeZone, 'Europe/London');
  });
});

describe('settings readiness', () => {
  it('reports every field missing on a fresh install', () => {
    const { missing, complete } = settingsReadiness(emptySettings());
    assert.equal(complete, false);
    assert.equal(missing.length, CLINICAL_FIELDS.length);
  });

  it('is not complete until the last field is entered', () => {
    // Absurd values by design — see the note in time.test.js.
    const almost = {
      ...emptySettings(),
      icrBlocks: [{ startMinute: 0, endMinute: 1440, value: 1 }],
      isfBlocks: [{ startMinute: 0, endMinute: 1440, value: 1 }],
      targetGlucose: 1,
      correctionFloor: 1,
      maxBolus: 1,
      iobWarnThreshold: 1,
      diaMinutes: 60,
    };
    assert.equal(settingsReadiness(almost).complete, false);
    assert.equal(settingsReadiness(almost).missing[0].key, 'roundingStep');

    const done = { ...almost, roundingStep: 1 };
    assert.equal(settingsReadiness(done).complete, true);
  });

  it('treats an empty block list as unset, not as a configured value', () => {
    const settings = { ...emptySettings(), icrBlocks: [] };
    assert.ok(settingsReadiness(settings).missing.some((field) => field.key === 'icrBlocks'));
  });

  it('treats a missing settings record as entirely unset', () => {
    assert.equal(settingsReadiness(null).complete, false);
    assert.equal(settingsReadiness(undefined).missing.length, CLINICAL_FIELDS.length);
  });

  it('does not treat zero as unset', () => {
    // Zero is a wrong clinical value, not a missing one, and must be caught by
    // validation rather than silently read as "not filled in".
    assert.equal(isUnset(0), false);
    assert.equal(isUnset(''), true);
    assert.equal(isUnset(null), true);
    assert.equal(isUnset(undefined), true);
  });
});
