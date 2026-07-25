import { MINUTES_PER_DAY, formatClock, parseClock, validateBlocks } from "../time.js";
const { useMemo } = React;
function BlockEditor({ blocks, onChange, unit, label, valueHint }) {
  const rows = blocks ?? [];
  const problems = useMemo(
    () => rows.length ? validateBlocks(rows, label) : [],
    [rows, label]
  );
  function setValue(index, raw) {
    const next = rows.map((block, i) => i === index ? { ...block, value: raw } : block);
    onChange(next);
  }
  function setBoundary(index, clockText) {
    const minute = parseClock(clockText);
    if (minute === null) return;
    const previous = rows[index];
    const next = rows[index + 1];
    if (minute <= previous.startMinute || minute >= next.endMinute) return;
    onChange(
      rows.map((block, i) => {
        if (i === index) return { ...block, endMinute: minute };
        if (i === index + 1) return { ...block, startMinute: minute };
        return block;
      })
    );
  }
  function addBlock() {
    if (rows.length === 0) {
      onChange([{ startMinute: 0, endMinute: MINUTES_PER_DAY, value: "" }]);
      return;
    }
    const last = rows[rows.length - 1];
    const span = last.endMinute - last.startMinute;
    if (span < 2) return;
    const rawMid = last.startMinute + Math.floor(span / 2);
    const mid = Math.min(Math.max(Math.round(rawMid / 60) * 60, last.startMinute + 1), last.endMinute - 1);
    onChange([
      ...rows.slice(0, -1),
      { ...last, endMinute: mid },
      // No value: a new block starts unset rather than inheriting a number that
      // was never chosen for it (brief §1.2).
      { startMinute: mid, endMinute: last.endMinute, value: "" }
    ]);
  }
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
    return /* @__PURE__ */ React.createElement("div", { className: "stack" }, /* @__PURE__ */ React.createElement("p", { className: "muted" }, "Not set. Add a block to begin \u2014 one block covering the whole day is fine if this value does not change."), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn--block", onClick: addBlock }, "Add a block"));
  }
  return /* @__PURE__ */ React.createElement("div", { className: "stack" }, /* @__PURE__ */ React.createElement("div", { className: "blocks" }, rows.map((block, index) => /* @__PURE__ */ React.createElement("div", { key: `${block.startMinute}-${index}` }, /* @__PURE__ */ React.createElement("div", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: "block__times muted" }, formatClock(block.startMinute), "\u2013", formatClock(block.endMinute)), /* @__PURE__ */ React.createElement("span", { className: "field__row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      inputMode: "decimal",
      value: block.value === null || block.value === void 0 ? "" : String(block.value),
      placeholder: "Not set",
      "aria-label": `${label} from ${formatClock(block.startMinute)} to ${formatClock(block.endMinute)}`,
      onChange: (event) => setValue(index, event.target.value)
    }
  ), unit ? /* @__PURE__ */ React.createElement("span", { className: "field__unit" }, unit) : null), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "block__remove",
      onClick: () => removeBlock(index),
      "aria-label": `Remove the ${formatClock(block.startMinute)} block`
    },
    "\u2212"
  )), index < rows.length - 1 ? /* @__PURE__ */ React.createElement("label", { className: "field__hint", style: { marginTop: 6, display: "block" } }, "Changes at", " ", /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "time",
      value: formatClock(block.endMinute),
      step: 300,
      style: { width: "auto", display: "inline-block", minHeight: 40, padding: "4px 8px" },
      onChange: (event) => setBoundary(index, event.target.value),
      "aria-label": `Time the ${formatClock(block.startMinute)} block ends`
    }
  )) : null))), valueHint ? /* @__PURE__ */ React.createElement("p", { className: "field__hint" }, valueHint) : null, /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn--block", onClick: addBlock }, "Split the last block"), problems.length ? /* @__PURE__ */ React.createElement("div", { className: "banner banner--danger", role: "alert" }, /* @__PURE__ */ React.createElement("span", { className: "banner__icon", "aria-hidden": "true" }, "!"), /* @__PURE__ */ React.createElement("div", { className: "banner__body" }, problems.map((problem) => /* @__PURE__ */ React.createElement("p", { key: problem, style: { margin: "2px 0" } }, problem)))) : null);
}
export {
  BlockEditor
};
