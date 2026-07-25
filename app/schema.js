// The data model, expressed without reference to Dexie.
//
// This file is deliberately free of any dependency: it is plain data and pure
// functions. db.js wraps it in an actual Dexie instance. Keeping them apart means
// the parts most worth testing — record stamping, soft deletion, what counts as a
// complete set of settings — are testable under `node --test` with no IndexedDB
// polyfill, and therefore with no extra dependency (brief §2).

import { DEFAULT_TIME_ZONE, nowIso } from './time.js';

/**
 * Bump this for any change to STORES, and add a matching migration in db.js.
 * Versioning is set up from day one (brief §3) so that the first real migration is
 * a routine edit rather than a scramble.
 */
export const SCHEMA_VERSION = 1;

/**
 * Sentinel meaning "not deleted".
 *
 * This is 0 and not null for a specific reason: IndexedDB cannot index null, so a
 * record with deletedAt:null simply would not appear in the [deletedAt+at] index,
 * and every "show me live records" query would silently return nothing. A numeric
 * sentinel is indexable, so live records sort together at the bottom of the index
 * and a date range scan over them is a single efficient lookup.
 */
export const LIVE = 0;

/** Dexie store definitions. Only indexed properties are listed; records hold more. */
export const STORES = {
  // Singleton row at id = SETTINGS_ID. A table rather than a key-value blob so that
  // future migrations can address individual fields.
  settings: 'id',

  // App bookkeeping that is not health data: last backup time, storage grant, etc.
  meta: 'key',

  // importKey is unique and sparse — sensor CSV rows carry one so that re-importing
  // an overlapping export de-duplicates instead of double-counting. Manual entries
  // omit the property entirely (not null), which keeps them out of the unique index.
  glucose: '++id, at, [deletedAt+at], &importKey, source',

  foods: '++id, nameLower, [deletedAt+nameLower], [deletedAt+favourite], state, verifiedAt',
  meals: '++id, at, [deletedAt+at], label',
  mealTemplates: '++id, name, [deletedAt+name]',
  insulin: '++id, at, [deletedAt+at], type, mealId',
  exercise: '++id, at, [deletedAt+at]',
  alcohol: '++id, at, [deletedAt+at]',
  hypos: '++id, at, [deletedAt+at]',
  context: '++id, localDate, [deletedAt+localDate]',
};

export const TABLE_NAMES = Object.keys(STORES);

/** Tables holding health data — everything except app bookkeeping. */
export const DATA_TABLES = TABLE_NAMES.filter((name) => name !== 'meta');

/** Time-series tables, keyed on `at`. Used by backup and, later, by pattern queries. */
export const TIME_SERIES_TABLES = [
  'glucose',
  'meals',
  'insulin',
  'exercise',
  'alcohol',
  'hypos',
];

export const SETTINGS_ID = 1;

export const GLUCOSE_SOURCES = ['manual', 'fingerprick', 'sensor'];
export const INSULIN_TYPES = ['bolus', 'correction', 'basal'];

/**
 * Food preparation state.
 *
 * The brief calls for cooked vs raw as a first-class field, which is right — dry
 * rice is ~78g carb/100g and cooked is ~28g. But a two-way enum forces a wrong
 * answer for a packet of biscuits, where neither term applies and the label figure
 * is simply what is in the packet. 'asSold' is that third case.
 */
export const FOOD_STATES = ['raw', 'cooked', 'asSold'];

export const FOOD_STATE_LABELS = {
  raw: 'Raw / dry',
  cooked: 'Cooked',
  asSold: 'As sold',
};

// --- Record lifecycle -----------------------------------------------------------

/** Stamp a new record. Every record in every table goes through this. */
export function stampNew(record, at = nowIso()) {
  return { ...record, createdAt: at, updatedAt: at, deletedAt: LIVE };
}

/** Stamp an edit. Everything is editable — things get logged wrong (brief §3). */
export function stampUpdate(record, at = nowIso()) {
  return { ...record, updatedAt: at };
}

/**
 * Soft-delete. Nothing is ever physically removed: a mis-logged meal that has
 * already fed a pattern needs to be retractable without punching a hole in history.
 */
export function markDeleted(record, at = nowIso()) {
  return { ...record, deletedAt: at, updatedAt: at };
}

export function markRestored(record, at = nowIso()) {
  return { ...record, deletedAt: LIVE, updatedAt: at };
}

export function isLive(record) {
  return Boolean(record) && record.deletedAt === LIVE;
}

export function isDeleted(record) {
  return Boolean(record) && record.deletedAt !== LIVE;
}

// --- Settings -------------------------------------------------------------------

/**
 * A fresh settings record.
 *
 * Every clinical value is null. This is the single most important line in the file:
 * the brief (§1.2) forbids inventing or estimating any clinical value, and a
 * plausible-looking default ICR is far more dangerous than a blank field, because a
 * blank field gets noticed. Units and time zone are the only things given defaults,
 * and those are presentation, not clinical (brief §2).
 */
export function emptySettings() {
  return {
    id: SETTINGS_ID,

    // Presentation defaults — UK conventions per brief §2.
    timeZone: DEFAULT_TIME_ZONE,
    glucoseUnit: 'mmol/L',
    carbUnit: 'g',

    // Clinical values. Entered by the user, never seeded, never guessed.
    icrBlocks: null, // insulin-to-carb ratio: grams of carb covered by 1 unit
    isfBlocks: null, // insulin sensitivity: mmol/L dropped by 1 unit
    targetGlucose: null,
    correctionFloor: null, // no correction ever suggested at or below this
    maxBolus: null, // suggestions above this are blocked, not warned
    iobWarnThreshold: null,
    diaMinutes: null, // duration of insulin action
    roundingStep: null, // 0.5u or 1u
  };
}

/**
 * The clinical fields.
 *
 * Ordered as they appear in the settings screen. This list is the single source of
 * truth for "is the app configured", and Phase 4's dose helper will read it to
 * refuse to calculate rather than proceeding on a partial configuration.
 *
 * `plain` explains the term in one sentence, for someone who has never met it.
 * `whereFrom` says where the number comes from.
 *
 * Neither string ever contains a number, and that restriction is not stylistic. A
 * worked example — "for instance, 1 unit per 10g" — is a seeded clinical value with
 * extra steps: it anchors, it gets copied when someone is unsure, and it is exactly
 * the plausible-looking wrong figure brief §1.2 says is worse than a blank field.
 * Explaining the concept is help. Demonstrating it with digits is not.
 */
export const CLINICAL_FIELDS = [
  {
    key: 'icrBlocks',
    label: 'Insulin-to-carb ratio',
    kind: 'blocks',
    plain: 'How many grams of carbohydrate one unit of insulin covers.',
    whereFrom: 'Set with your diabetes team. It may be written on a dose adjustment plan.',
  },
  {
    key: 'isfBlocks',
    label: 'Insulin sensitivity factor',
    kind: 'blocks',
    plain: 'How far one unit of insulin is expected to lower your glucose. Sometimes called a correction factor.',
    whereFrom: 'Set with your diabetes team.',
  },
  {
    key: 'targetGlucose',
    label: 'Target glucose',
    kind: 'number',
    plain: 'The glucose level a correction dose would aim to bring you back to.',
    whereFrom: 'Agreed with your diabetes team — targets are individual.',
  },
  {
    key: 'correctionFloor',
    label: 'Correction floor',
    kind: 'number',
    plain: 'A glucose level at or below which the app must never suggest extra insulin, whatever the arithmetic says.',
    whereFrom: 'Agreed with your diabetes team.',
  },
  {
    key: 'maxBolus',
    label: 'Maximum bolus',
    kind: 'number',
    plain: 'A hard ceiling. If a calculation ever comes out above this, the app refuses to show a dose at all rather than offering a smaller one.',
    whereFrom: 'A safety limit you choose, sensibly with your diabetes team.',
  },
  {
    key: 'iobWarnThreshold',
    label: 'IOB warning threshold',
    kind: 'number',
    plain: 'Insulin you injected earlier is still working — that is "insulin on board". This is how much still-active insulin should trigger a warning before any new dose.',
    whereFrom: 'A caution level you choose, sensibly with your diabetes team.',
  },
  {
    key: 'diaMinutes',
    label: 'Insulin duration of action',
    kind: 'number',
    plain: 'How long your insulin keeps working after an injection.',
    whereFrom: "Your insulin's patient information leaflet, or your diabetes team.",
  },
  {
    key: 'roundingStep',
    label: 'Dose rounding step',
    kind: 'number',
    plain: 'The smallest amount your pen or pump can actually deliver — a half unit, or a whole one.',
    whereFrom: 'Whatever your pen or pump does. Check the dial.',
  },
];

export function isUnset(value) {
  return value === null || value === undefined || value === '';
}

/**
 * Which clinical fields are still unset.
 *
 * Returns { missing: [{key,label}], complete: boolean }. The UI says "not set"
 * against each of these rather than showing a zero or a placeholder number.
 */
export function settingsReadiness(settings) {
  const missing = [];
  for (const field of CLINICAL_FIELDS) {
    const value = settings ? settings[field.key] : null;
    if (field.kind === 'blocks') {
      if (!Array.isArray(value) || value.length === 0) missing.push(field);
    } else if (isUnset(value)) {
      missing.push(field);
    }
  }
  return { missing, complete: missing.length === 0 };
}
