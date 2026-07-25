// The Dexie instance and the small set of operations everything else goes through.
//
// Dexie is loaded as a global from vendor/dexie.min.js by a script tag in
// index.html, so there is no import for it here. Keeping this file thin is
// deliberate: the interesting logic lives in schema.js, which has no dependencies
// and is unit-tested. What is left here is the part that can only be verified by
// running it against a real IndexedDB in the browser.

import {
  DATA_TABLES,
  LIVE,
  SCHEMA_VERSION,
  SETTINGS_ID,
  STORES,
  emptySettings,
  markDeleted,
  markRestored,
  stampNew,
  stampUpdate,
} from './schema.js';

/**
 * Which index to scan for "the live rows of this table". Every data table has a
 * compound [deletedAt+something] index precisely so this scan is a range lookup
 * rather than a full table read that filters in memory.
 *
 * That distinction is invisible today with a handful of manual readings a day, and
 * decisive later: a CGM writes roughly 288 rows a day, so a year of sensor data is
 * ~100k rows in `glucose` alone. Range-scanning an index stays fast at that size;
 * reading every row and filtering does not.
 */
const LIVE_INDEX = {
  glucose: '[deletedAt+at]',
  foods: '[deletedAt+nameLower]',
  meals: '[deletedAt+at]',
  mealTemplates: '[deletedAt+name]',
  insulin: '[deletedAt+at]',
  exercise: '[deletedAt+at]',
  alcohol: '[deletedAt+at]',
  hypos: '[deletedAt+at]',
  context: '[deletedAt+localDate]',
};

export const db = new Dexie('insuline');

db.version(SCHEMA_VERSION).stores(STORES);

// --- How to migrate, when the time comes ---------------------------------------
//
// Never edit the version(1) line above. Add a new block instead, and bump
// SCHEMA_VERSION in schema.js to match:
//
//   db.version(2).stores({ foods: '++id, nameLower, ..., newIndex' })
//     .upgrade((tx) => tx.table('foods').toCollection().modify((food) => {
//       food.newField = null;   // never a guessed clinical value
//     }));
//
// Dexie applies every version between the one on disk and the current one, in
// order, so a phone that has not been opened for months upgrades correctly. Only
// tables whose index string changed need restating.

/**
 * Seed the settings singleton on first run.
 *
 * `populate` fires once, when the database is created. The record it writes has
 * every clinical value null — see emptySettings(). Nothing here invents a number.
 */
db.on('populate', async () => {
  await db.settings.put(emptySettings());
  await db.meta.put({ key: 'createdAt', value: new Date().toISOString() });
  await db.meta.put({ key: 'schemaVersion', value: SCHEMA_VERSION });
});

// --- Settings -------------------------------------------------------------------

export async function getSettings() {
  const stored = await db.settings.get(SETTINGS_ID);
  // Merge over a fresh empty record so that a field added in a later version reads
  // as null rather than undefined on a database created before it existed.
  return { ...emptySettings(), ...(stored || {}) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch, id: SETTINGS_ID };
  await db.settings.put(next);
  return next;
}

// --- Meta (app bookkeeping, never health data) ----------------------------------

export async function getMeta(key, fallback = null) {
  const row = await db.meta.get(key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await db.meta.put({ key, value });
  return value;
}

// --- Generic record operations --------------------------------------------------

/** Insert a record, stamped. Returns the new id. */
export async function insert(table, record) {
  return db[table].add(stampNew(record));
}

/** Patch a record, restamping updatedAt. Returns the updated record. */
export async function update(table, id, patch) {
  const existing = await db[table].get(id);
  if (!existing) throw new Error(`No ${table} record with id ${id}`);
  const next = stampUpdate({ ...existing, ...patch, id });
  await db[table].put(next);
  return next;
}

/**
 * Soft-delete. The row stays; it just stops appearing in live queries.
 * Restoring is symmetric, so an accidental delete costs one tap to undo.
 */
export async function softDelete(table, id) {
  const existing = await db[table].get(id);
  if (!existing) return null;
  const next = markDeleted(existing);
  await db[table].put(next);
  return next;
}

export async function restore(table, id) {
  const existing = await db[table].get(id);
  if (!existing) return null;
  const next = markRestored(existing);
  await db[table].put(next);
  return next;
}

// --- Queries --------------------------------------------------------------------

/** Every live row in a table, in index order. */
export function liveAll(table) {
  return db[table]
    .where(LIVE_INDEX[table])
    .between([LIVE, Dexie.minKey], [LIVE, Dexie.maxKey])
    .toArray();
}

/**
 * Live rows in a table between two UTC ISO instants, inclusive.
 * Only valid for tables indexed on `at` — the time-series ones.
 */
export function liveBetween(table, fromIso, toIso) {
  return db[table]
    .where('[deletedAt+at]')
    .between([LIVE, fromIso], [LIVE, toIso], true, true)
    .toArray();
}

/** The most recent live rows in a table, newest first. */
export async function liveRecent(table, limit = 20) {
  const rows = await db[table]
    .where('[deletedAt+at]')
    .between([LIVE, Dexie.minKey], [LIVE, Dexie.maxKey])
    .reverse()
    .limit(limit)
    .toArray();
  return rows;
}

/** Deleted rows, so the settings screen can offer a restore list. */
export function deletedRows(table, limit = 50) {
  return db[table]
    .where(LIVE_INDEX[table])
    .above([LIVE, Dexie.maxKey])
    .limit(limit)
    .toArray();
}

// --- Whole-database operations (used by backup) ---------------------------------

/**
 * Read every table into a plain object. Deleted rows are included: a backup that
 * quietly dropped them would make restore lossy, and "losing months of diary data
 * must be impossible" (brief §10).
 */
export async function dumpAll() {
  const out = {};
  for (const table of [...DATA_TABLES, 'meta']) {
    out[table] = await db[table].toArray();
  }
  return out;
}

/**
 * Replace the entire database contents. Destructive by design — the caller is
 * responsible for confirming with the user first, and backup.js does.
 * Runs in a single transaction so a failure part-way leaves the old data intact.
 */
export async function replaceAll(tables) {
  const names = Object.keys(tables).filter((name) => name in STORES);
  await db.transaction('rw', names.map((name) => db[name]), async () => {
    for (const name of names) {
      await db[name].clear();
      if (tables[name].length) await db[name].bulkPut(tables[name]);
    }
  });
}

/** Row counts per table. Shown before and after a restore so the user can verify. */
export async function counts() {
  const out = {};
  for (const table of DATA_TABLES) {
    out[table] = await db[table].count();
  }
  return out;
}
