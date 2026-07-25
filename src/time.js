// Time handling. Pure functions, no dependencies, no date library.
//
// The rule this file exists to enforce: every timestamp is stored as a UTC ISO
// string, and every human-facing view of it is derived at read time in a named
// time zone. Nothing anywhere stores a local time, because local time is ambiguous
// twice a year — 01:30 happens twice on the morning the clocks go back, and a
// glucose reading logged then must still sort correctly against the one before it.
//
// The time zone is a setting (default Europe/London) rather than the device's zone.
// Two reasons. Reading it from the device means your whole history silently shifts
// when you travel, so a meal logged at 08:00 in London reappears as 03:00 after a
// trip to New York. And the ICR/ISF time blocks describe *your day* — a ratio set
// for "breakfast" should keep meaning breakfast.

export const DEFAULT_TIME_ZONE = 'Europe/London';
export const MINUTES_PER_DAY = 1440;

/** Current instant as a UTC ISO string. This is the only way timestamps are made. */
export function nowIso() {
  return new Date().toISOString();
}

/** Normalise a Date or ISO-ish string to a canonical UTC ISO string. */
export function toIso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`Not a valid date: ${JSON.stringify(value)}`);
  }
  return date.toISOString();
}

/** True if the value parses as a date. Used to validate imported backups. */
export function isValidIso(value) {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
}

// Intl.DateTimeFormat is the only thing in the platform that knows when BST starts
// and ends, so all local-time derivation goes through it. Formatters are cached
// because constructing one is comparatively expensive and these run in list renders.
const partsCache = new Map();

function partsFormatter(timeZone) {
  let fmt = partsCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      // h23 rather than hour12:false — the latter can yield "24" for midnight in
      // some engines, which then breaks minute-of-day arithmetic.
      hourCycle: 'h23',
    });
    partsCache.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Break a UTC instant into its local calendar/clock components.
 * Returns { year, month, day, hour, minute } as numbers, month 1-12.
 */
export function localParts(iso, timeZone = DEFAULT_TIME_ZONE) {
  const parts = partsFormatter(timeZone).formatToParts(new Date(toIso(iso)));
  const out = {};
  for (const { type, value } of parts) {
    if (type !== 'literal') out[type] = Number(value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour,
    minute: out.minute,
  };
}

/**
 * The local calendar day, as YYYY-MM-DD. This is the key everything is bucketed
 * by — "today's readings", "the morning after that drink". It is deliberately a
 * string: it sorts correctly, compares with ===, and survives JSON round-trips.
 */
export function localDateKey(iso, timeZone = DEFAULT_TIME_ZONE) {
  const { year, month, day } = localParts(iso, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Minutes since local midnight, 0-1439. This is what ICR/ISF block lookup keys on,
 * so it has to be local — an 23:00 BST entry belongs to the evening block, not to
 * whatever block covers the 22:00 UTC that it is stored as.
 */
export function localMinuteOfDay(iso, timeZone = DEFAULT_TIME_ZONE) {
  const { hour, minute } = localParts(iso, timeZone);
  return hour * 60 + minute;
}

/** DD/MM/YYYY — UK convention per brief §2. */
export function formatDate(iso, timeZone = DEFAULT_TIME_ZONE) {
  const { year, month, day } = localParts(iso, timeZone);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

/** HH:mm, 24-hour. */
export function formatTime(iso, timeZone = DEFAULT_TIME_ZONE) {
  const { hour, minute } = localParts(iso, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function formatDateTime(iso, timeZone = DEFAULT_TIME_ZONE) {
  return `${formatDate(iso, timeZone)} ${formatTime(iso, timeZone)}`;
}

/** "07:45" -> 465. Used when parsing block boundaries typed in settings. */
export function parseClock(text) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(text).trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

/** 465 -> "07:45". 1440 renders as "24:00", the exclusive end of the last block. */
export function formatClock(minuteOfDay) {
  if (minuteOfDay === MINUTES_PER_DAY) return '24:00';
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Whole days between two instants, used for the backup-age nag. */
export function daysBetween(fromIso, toIsoValue = nowIso()) {
  const ms = new Date(toIso(toIsoValue)) - new Date(toIso(fromIso));
  return Math.floor(ms / 86_400_000);
}

export function minutesBetween(fromIso, toIsoValue = nowIso()) {
  const ms = new Date(toIso(toIsoValue)) - new Date(toIso(fromIso));
  return ms / 60_000;
}

// --- Time blocks (ICR and ISF vary across the day, brief §3) --------------------
//
// A block is { startMinute, endMinute, value }, start inclusive, end exclusive,
// measured in local minutes since midnight. Blocks must be sorted, non-overlapping,
// and cover the full day: the first starts at 0 and the last ends at 1440.
//
// Blocks deliberately cannot wrap around midnight. An overnight ratio is expressed
// as two blocks with the same value — [0, 06:00) and [22:00, 24:00). That is one
// extra row in the settings UI, in exchange for lookup and validation that are
// simple enough to be obviously correct. Given these numbers feed a dose
// calculation, obviously-correct beats compact.

/**
 * Find the block covering a local minute-of-day.
 * Returns null rather than guessing when coverage is incomplete — a missing block
 * must surface as "not set" (brief §1.2), never as a silently-picked neighbour.
 */
export function blockForMinute(blocks, minuteOfDay) {
  if (!Array.isArray(blocks)) return null;
  for (const block of blocks) {
    if (minuteOfDay >= block.startMinute && minuteOfDay < block.endMinute) return block;
  }
  return null;
}

/** Convenience: the block that applies at a given instant. */
export function blockForInstant(blocks, iso, timeZone = DEFAULT_TIME_ZONE) {
  return blockForMinute(blocks, localMinuteOfDay(iso, timeZone));
}

/**
 * Validate a block set. Returns an array of human-readable problems; empty means
 * valid. The settings screen refuses to save while this is non-empty, so a
 * half-edited schedule can never reach the dose helper.
 */
export function validateBlocks(blocks, label = 'Blocks') {
  const problems = [];
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return [`${label}: not set.`];
  }

  const sorted = [...blocks].sort((a, b) => a.startMinute - b.startMinute);

  for (const block of sorted) {
    const from = formatClock(block.startMinute);
    const to = formatClock(block.endMinute);
    if (!Number.isInteger(block.startMinute) || !Number.isInteger(block.endMinute)) {
      problems.push(`${label}: block ${from}-${to} has a non-numeric boundary.`);
    } else if (block.endMinute <= block.startMinute) {
      problems.push(
        `${label}: block starting ${from} ends at ${to}, which is not after it. ` +
          'Split blocks that run past midnight into two.',
      );
    }
    if (block.value === null || block.value === undefined || block.value === '') {
      problems.push(`${label}: block ${from}-${to} has no value set.`);
    } else if (!(Number(block.value) > 0)) {
      problems.push(`${label}: block ${from}-${to} must be greater than zero.`);
    }
  }

  if (sorted[0].startMinute !== 0) {
    problems.push(
      `${label}: the day is uncovered from 00:00 to ${formatClock(sorted[0].startMinute)}.`,
    );
  }
  const last = sorted[sorted.length - 1];
  if (last.endMinute !== MINUTES_PER_DAY) {
    problems.push(`${label}: the day is uncovered from ${formatClock(last.endMinute)} to 24:00.`);
  }

  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1];
    const current = sorted[i];
    if (current.startMinute < previous.endMinute) {
      problems.push(
        `${label}: ${formatClock(current.startMinute)}-${formatClock(previous.endMinute)} ` +
          'is covered by two blocks.',
      );
    } else if (current.startMinute > previous.endMinute) {
      problems.push(
        `${label}: the day is uncovered from ${formatClock(previous.endMinute)} ` +
          `to ${formatClock(current.startMinute)}.`,
      );
    }
  }

  return problems;
}

/** A single block covering the whole day. The shape used when a ratio is flat. */
export function wholeDayBlock(value) {
  return [{ startMinute: 0, endMinute: MINUTES_PER_DAY, value }];
}
