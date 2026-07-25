// Tests for time handling.
//
// The BST cases are the reason this file exists. Twice a year the UK clock and UTC
// disagree by an hour, and an ICR block lookup that quietly used UTC would apply the
// wrong ratio for six months of the year without ever looking wrong.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_TIME_ZONE,
  MINUTES_PER_DAY,
  blockForInstant,
  blockForMinute,
  daysBetween,
  formatClock,
  formatDate,
  formatDateTime,
  formatTime,
  isValidIso,
  localDateKey,
  localMinuteOfDay,
  minutesBetween,
  parseClock,
  toIso,
  validateBlocks,
  wholeDayBlock,
} from '../src/time.js';

describe('UTC storage', () => {
  it('normalises a Date to a canonical ISO string', () => {
    assert.equal(toIso(new Date(Date.UTC(2026, 6, 25, 14, 30))), '2026-07-25T14:30:00.000Z');
  });

  it('rejects nonsense rather than producing an Invalid Date', () => {
    assert.throws(() => toIso('not a date'), TypeError);
  });

  it('recognises valid and invalid ISO strings', () => {
    assert.equal(isValidIso('2026-07-25T14:30:00.000Z'), true);
    assert.equal(isValidIso('yesterday'), false);
    assert.equal(isValidIso(null), false);
  });
});

describe('local time in Europe/London', () => {
  it('shows GMT unchanged in winter', () => {
    // 25 January, GMT: local time equals UTC.
    const iso = '2026-01-25T14:30:00.000Z';
    assert.equal(formatTime(iso), '14:30');
    assert.equal(formatDate(iso), '25/01/2026');
    assert.equal(localMinuteOfDay(iso), 14 * 60 + 30);
  });

  it('shifts by an hour in summer (BST)', () => {
    // 25 July, BST: local time is UTC+1.
    const iso = '2026-07-25T14:30:00.000Z';
    assert.equal(formatTime(iso), '15:30');
    assert.equal(localMinuteOfDay(iso), 15 * 60 + 30);
  });

  it('puts a late-evening BST entry on the correct local day', () => {
    // 22:30 UTC on 25 July is 23:30 local — still the 25th.
    assert.equal(localDateKey('2026-07-25T22:30:00.000Z'), '2026-07-25');
    // 23:30 UTC is 00:30 local on the 26th. Bucketing by UTC would file this under
    // the wrong day, and "last night's readings" would silently lose an entry.
    assert.equal(localDateKey('2026-07-25T23:30:00.000Z'), '2026-07-26');
  });

  it('formats dates DD/MM/YYYY and times 24-hour, per UK convention', () => {
    assert.equal(formatDateTime('2026-02-03T09:05:00.000Z'), '03/02/2026 09:05');
  });

  it('renders midnight as 00:00, never 24:00', () => {
    assert.equal(formatTime('2026-01-01T00:00:00.000Z'), '00:00');
    assert.equal(localMinuteOfDay('2026-01-01T00:00:00.000Z'), 0);
  });

  it('honours a different time zone when asked', () => {
    const iso = '2026-07-25T14:30:00.000Z';
    assert.equal(formatTime(iso, 'UTC'), '14:30');
    assert.equal(formatTime(iso, DEFAULT_TIME_ZONE), '15:30');
  });
});

describe('the clocks changing', () => {
  it('handles the spring forward, when 01:00 becomes 02:00', () => {
    // 29 March 2026, 01:00 UTC — the instant BST begins.
    assert.equal(formatTime('2026-03-29T00:59:00.000Z'), '00:59');
    assert.equal(formatTime('2026-03-29T01:00:00.000Z'), '02:00');
  });

  it('handles the autumn back, when 02:00 becomes 01:00', () => {
    // 25 October 2026, 02:00 UTC — the instant BST ends.
    assert.equal(formatTime('2026-10-25T00:30:00.000Z'), '01:30'); // BST
    assert.equal(formatTime('2026-10-25T01:30:00.000Z'), '01:30'); // GMT, same clock time
  });

  it('keeps two readings an hour apart distinct across the autumn change', () => {
    // Both read 01:30 on the clock. Because storage is UTC they remain distinct and
    // correctly ordered, which is exactly why local time is never stored.
    const first = '2026-10-25T00:30:00.000Z';
    const second = '2026-10-25T01:30:00.000Z';
    assert.equal(formatTime(first), formatTime(second));
    assert.notEqual(first, second);
    assert.equal(minutesBetween(first, second), 60);
  });
});

describe('clock parsing and formatting', () => {
  it('round-trips', () => {
    assert.equal(parseClock('07:45'), 465);
    assert.equal(formatClock(465), '07:45');
    assert.equal(formatClock(0), '00:00');
  });

  it('renders the end of the day as 24:00', () => {
    assert.equal(formatClock(MINUTES_PER_DAY), '24:00');
  });

  it('rejects impossible clock times', () => {
    assert.equal(parseClock('25:00'), null);
    assert.equal(parseClock('07:60'), null);
    assert.equal(parseClock('breakfast'), null);
  });
});

describe('elapsed time', () => {
  it('counts whole days', () => {
    assert.equal(daysBetween('2026-07-01T00:00:00.000Z', '2026-07-08T00:00:00.000Z'), 7);
    assert.equal(daysBetween('2026-07-01T00:00:00.000Z', '2026-07-08T23:59:00.000Z'), 7);
  });
});

describe('time blocks', () => {
  // Deliberately absurd values throughout. Nothing in this repo should ever contain
  // a number that could be mistaken for a real clinical setting.
  const blocks = [
    { startMinute: 0, endMinute: 360, value: 1 }, // 00:00–06:00
    { startMinute: 360, endMinute: 720, value: 2 }, // 06:00–12:00
    { startMinute: 720, endMinute: MINUTES_PER_DAY, value: 3 }, // 12:00–24:00
  ];

  it('finds the block covering a minute', () => {
    assert.equal(blockForMinute(blocks, 0).value, 1);
    assert.equal(blockForMinute(blocks, 359).value, 1);
    assert.equal(blockForMinute(blocks, 360).value, 2); // start is inclusive
    assert.equal(blockForMinute(blocks, 719).value, 2); // end is exclusive
    assert.equal(blockForMinute(blocks, 1439).value, 3);
  });

  it('returns null rather than guessing when coverage is incomplete', () => {
    const gappy = [{ startMinute: 0, endMinute: 360, value: 1 }];
    assert.equal(blockForMinute(gappy, 400), null);
    assert.equal(blockForMinute(null, 400), null);
  });

  it('looks up by local time, not UTC', () => {
    // 05:30 UTC on 25 July is 06:30 BST, which falls in the second block. Using UTC
    // would pick the first, and apply the wrong ratio for the whole of British
    // Summer Time.
    assert.equal(blockForInstant(blocks, '2026-07-25T05:30:00.000Z').value, 2);
    // The same clock time in January is genuinely 05:30 local — first block.
    assert.equal(blockForInstant(blocks, '2026-01-25T05:30:00.000Z').value, 1);
  });

  it('accepts a valid set', () => {
    assert.deepEqual(validateBlocks(blocks), []);
    assert.deepEqual(validateBlocks(wholeDayBlock(1)), []);
  });

  it('rejects an unset set', () => {
    assert.equal(validateBlocks(null).length, 1);
    assert.equal(validateBlocks([]).length, 1);
  });

  it('catches a gap in the middle of the day', () => {
    const problems = validateBlocks([
      { startMinute: 0, endMinute: 360, value: 1 },
      { startMinute: 480, endMinute: MINUTES_PER_DAY, value: 2 },
    ]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /uncovered from 06:00 to 08:00/);
  });

  it('catches an overlap', () => {
    const problems = validateBlocks([
      { startMinute: 0, endMinute: 480, value: 1 },
      { startMinute: 360, endMinute: MINUTES_PER_DAY, value: 2 },
    ]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /covered by two blocks/);
  });

  it('catches a day that does not start at midnight or end at 24:00', () => {
    assert.match(
      validateBlocks([{ startMinute: 60, endMinute: MINUTES_PER_DAY, value: 1 }])[0],
      /uncovered from 00:00 to 01:00/,
    );
    assert.match(
      validateBlocks([{ startMinute: 0, endMinute: 1380, value: 1 }])[0],
      /uncovered from 23:00 to 24:00/,
    );
  });

  it('rejects a block with no value, rather than treating it as zero', () => {
    const problems = validateBlocks(wholeDayBlock(null));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /no value set/);
  });

  it('rejects a zero or negative value', () => {
    assert.match(validateBlocks(wholeDayBlock(0))[0], /greater than zero/);
    assert.match(validateBlocks(wholeDayBlock(-1))[0], /greater than zero/);
  });

  it('explains how to express a block that runs past midnight', () => {
    const problems = validateBlocks([
      { startMinute: 0, endMinute: 360, value: 1 },
      { startMinute: 1320, endMinute: 360, value: 2 },
    ]);
    assert.ok(problems.some((problem) => /Split blocks that run past midnight/.test(problem)));
  });
});
