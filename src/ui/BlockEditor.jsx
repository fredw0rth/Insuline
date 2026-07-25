// Editor for a set of time blocks — the shape ICR and ISF take, because both vary
// across the day (brief §3).
//
// The editor keeps the day contiguous by construction. Boundaries are what the user
// edits: moving one block's end moves the next block's start with it, so there is no
// way to produce a gap or an overlap by dragging a number around. validateBlocks()
// still checks the result, because "impossible by construction" is a claim worth
// verifying rather than trusting.

import { MINUTES_PER_DAY, formatClock, parseClock, validateBlocks } from '../time.js';

const { useMemo } = React;

/**
 * @param blocks   array of { startMinute, endMinute, value } — or null when unset
 * @param onChange receives the new array
 * @param unit     shown after each value input
 * @param label    used in validation messages
 */
export function BlockEditor({ blocks, onChange, unit, label, valueHint }) {
  const rows = blocks ?? [];
  const problems = useMemo(
    () => (rows.length ? validateBlocks(rows, label) : []),
    [rows, label],
  );

  function setValue(index, raw) {
    const next = rows.map((block, i) => (i === index ? { ...block, value: raw } : block));
    onChange(next);
  }

  /**
   * Move the boundary between block[index] and block[index + 1].
   * Both sides move together, which is what keeps the day contiguous.
   */
  function setBoundary(index, clockText) {
    const minute = parseClock(clockText);
    if (minute === null) return;

    const previous = rows[index];
    const next = rows[index + 1];
    // Refuse to collapse a block to nothing or push it past its neighbour.
    if (minute <= previous.startMinute || minute >= next.endMinute) return;

    onChange(
      rows.map((block, i) => {
        if (i === index) return { ...block, endMinute: minute };
        if (i === index + 1) return { ...block, startMinute: minute };
        return block;
      }),
    );
  }

  /** Split the last block in half, giving a new block with no value set. */
  function addBlock() {
    if (rows.length === 0) {
      onChange([{ startMinute: 0, endMinute: MINUTES_PER_DAY, value: '' }]);
      return;
    }
    const last = rows[rows.length - 1];
    const span = last.endMinute - last.startMinute;
    if (span < 2) return;
    // Split on the hour where possible — a boundary of 13:07 helps nobody.
    const rawMid = last.startMinute + Math.floor(span / 2);
    const mid = Math.min(Math.max(Math.round(rawMid / 60) * 60, last.startMinute + 1), last.endMinute - 1);
    onChange([
      ...rows.slice(0, -1),
      { ...last, endMinute: mid },
      // No value: a new block starts unset rather than inheriting a number that
      // was never chosen for it (brief §1.2).
      { startMinute: mid, endMinute: last.endMinute, value: '' },
    ]);
  }

  /** Remove a block, handing its span to the neighbour so the day stays covered. */
  function removeBlock(index) {
    if (rows.length <= 1) {
      onChange([]);
      return;
    }
    const removed = rows[index];
    const next = rows.filter((_, i) => i !== index);
    if (index === 0) {
      next[0] = { ...next[0], startMinute: removed.startMinute };
    } else {
      next[index - 1] = { ...next[index - 1], endMinute: removed.endMinute };
    }
    onChange(next);
  }

  if (rows.length === 0) {
    return (
      <div className="stack">
        <p className="muted">
          Not set. Add a block to begin — one block covering the whole day is fine if this
          value does not change.
        </p>
        <button type="button" className="btn btn--block" onClick={addBlock}>
          Add a block
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="blocks">
        {rows.map((block, index) => (
          <div key={`${block.startMinute}-${index}`}>
            <div className="block">
              <span className="block__times muted">
                {formatClock(block.startMinute)}–{formatClock(block.endMinute)}
              </span>
              <span className="field__row">
                <input
                  type="text"
                  inputMode="decimal"
                  value={block.value === null || block.value === undefined ? '' : String(block.value)}
                  placeholder="Not set"
                  aria-label={`${label} from ${formatClock(block.startMinute)} to ${formatClock(block.endMinute)}`}
                  onChange={(event) => setValue(index, event.target.value)}
                />
                {unit ? <span className="field__unit">{unit}</span> : null}
              </span>
              <button
                type="button"
                className="block__remove"
                onClick={() => removeBlock(index)}
                aria-label={`Remove the ${formatClock(block.startMinute)} block`}
              >
                −
              </button>
            </div>

            {index < rows.length - 1 ? (
              <label className="field__hint" style={{ marginTop: 6, display: 'block' }}>
                Changes at{' '}
                <input
                  type="time"
                  value={formatClock(block.endMinute)}
                  step={300}
                  style={{ width: 'auto', display: 'inline-block', minHeight: 40, padding: '4px 8px' }}
                  onChange={(event) => setBoundary(index, event.target.value)}
                  aria-label={`Time the ${formatClock(block.startMinute)} block ends`}
                />
              </label>
            ) : null}
          </div>
        ))}
      </div>

      {valueHint ? <p className="field__hint">{valueHint}</p> : null}

      <button type="button" className="btn btn--block" onClick={addBlock}>
        Split the last block
      </button>

      {problems.length ? (
        <div className="banner banner--danger" role="alert">
          <span className="banner__icon" aria-hidden="true">
            !
          </span>
          <div className="banner__body">
            {problems.map((problem) => (
              <p key={problem} style={{ margin: '2px 0' }}>
                {problem}
              </p>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
