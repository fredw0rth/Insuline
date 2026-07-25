import { DEFAULT_TIME_ZONE, validateBlocks } from "../time.js";
import { CLINICAL_FIELDS, settingsReadiness } from "../schema.js";
import { getSettings, saveSettings } from "../db.js";
import { Banner, NumberField, SelectField } from "./components.js";
import { BlockEditor } from "./BlockEditor.js";
const { useCallback, useEffect, useState } = React;
function parseNumber(raw) {
  if (raw === null || raw === void 0 || String(raw).trim() === "") return { value: null };
  const parsed = Number(String(raw).trim());
  if (!Number.isFinite(parsed)) return { value: null, error: "Enter a number." };
  return { value: parsed };
}
function parseBlocks(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  return blocks.map((block) => {
    const { value } = parseNumber(block.value);
    return { startMinute: block.startMinute, endMinute: block.endMinute, value };
  });
}
function Settings({ onSaved }) {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  useEffect(() => {
    getSettings().then(setForm);
  }, []);
  const set = useCallback((key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setStatus(null);
  }, []);
  if (!form) return /* @__PURE__ */ React.createElement("p", { className: "muted" }, "Loading\u2026");
  const readiness = settingsReadiness(form);
  function validate() {
    const found = {};
    for (const field of CLINICAL_FIELDS) {
      if (field.kind !== "number") continue;
      const { value, error } = parseNumber(form[field.key]);
      if (error) found[field.key] = error;
      else if (value !== null && !(value > 0)) {
        found[field.key] = "Must be greater than zero.";
      }
    }
    for (const key of ["icrBlocks", "isfBlocks"]) {
      const blocks = form[key];
      if (Array.isArray(blocks) && blocks.length > 0) {
        const label = CLINICAL_FIELDS.find((f) => f.key === key).label;
        const problems = validateBlocks(parseBlocks(blocks), label);
        if (problems.length) found[key] = problems.join(" ");
      }
    }
    const floor = parseNumber(form.correctionFloor).value;
    const target = parseNumber(form.targetGlucose).value;
    if (floor !== null && target !== null && floor >= target) {
      found.correctionFloor = "The floor must be below your target, otherwise no correction could ever be calculated.";
    }
    const dia = parseNumber(form.diaMinutes).value;
    if (dia !== null && !Number.isInteger(dia)) {
      found.diaMinutes = "Enter a whole number of minutes.";
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  }
  async function onSubmit(event) {
    event.preventDefault();
    if (!validate()) {
      setStatus({ tone: "danger", text: "Not saved \u2014 check the fields marked below." });
      return;
    }
    const patch = {
      timeZone: form.timeZone || DEFAULT_TIME_ZONE,
      glucoseUnit: form.glucoseUnit,
      carbUnit: form.carbUnit,
      icrBlocks: parseBlocks(form.icrBlocks),
      isfBlocks: parseBlocks(form.isfBlocks)
    };
    for (const field of CLINICAL_FIELDS) {
      if (field.kind === "number") patch[field.key] = parseNumber(form[field.key]).value;
    }
    const saved = await saveSettings(patch);
    setForm(saved);
    setStatus({ tone: "ok", text: "Saved." });
    onSaved?.(saved);
  }
  return /* @__PURE__ */ React.createElement("form", { onSubmit }, /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Setup"), readiness.complete ? /* @__PURE__ */ React.createElement(Banner, { tone: "ok", title: "All settings entered" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Every value the app needs is set. It will still show you the working behind any figure it calculates.")) : /* @__PURE__ */ React.createElement(Banner, { tone: "warn", title: `${readiness.missing.length} setting(s) not yet entered` }, /* @__PURE__ */ React.createElement("p", { style: { margin: "0 0 4px" } }, "These are blank because the app will not guess them:"), /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, readiness.missing.map((field) => field.label).join(", "), ".")), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "Every figure below comes from you or your diabetes team. Nothing here is filled in automatically, and nothing is stored anywhere but this phone.")), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Insulin-to-carb ratio"), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "Grams of carbohydrate covered by one unit. Add more blocks if yours changes during the day."), /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
    BlockEditor,
    {
      label: "Insulin-to-carb ratio",
      unit: "g per unit",
      blocks: form.icrBlocks,
      onChange: (blocks) => set("icrBlocks", blocks)
    }
  )), errors.icrBlocks ? /* @__PURE__ */ React.createElement("p", { className: "field__error" }, errors.icrBlocks) : null), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Insulin sensitivity factor"), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "How far one unit is expected to drop your glucose, in ", form.glucoseUnit, "."), /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
    BlockEditor,
    {
      label: "Insulin sensitivity factor",
      unit: `${form.glucoseUnit} per unit`,
      blocks: form.isfBlocks,
      onChange: (blocks) => set("isfBlocks", blocks)
    }
  )), errors.isfBlocks ? /* @__PURE__ */ React.createElement("p", { className: "field__error" }, errors.isfBlocks) : null), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Targets and limits"), /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
    NumberField,
    {
      label: "Target glucose",
      hint: "What a correction would aim for.",
      unit: form.glucoseUnit,
      value: form.targetGlucose,
      onChange: (value) => set("targetGlucose", value),
      error: errors.targetGlucose
    }
  ), /* @__PURE__ */ React.createElement(
    NumberField,
    {
      label: "Correction floor",
      hint: "At or below this reading, no correction is ever suggested. Blocked, not warned.",
      unit: form.glucoseUnit,
      value: form.correctionFloor,
      onChange: (value) => set("correctionFloor", value),
      error: errors.correctionFloor
    }
  ), /* @__PURE__ */ React.createElement(
    NumberField,
    {
      label: "Maximum bolus",
      hint: "A hard ceiling. Any suggestion above this is blocked, and the app tells you why rather than offering a smaller number.",
      unit: "units",
      value: form.maxBolus,
      onChange: (value) => set("maxBolus", value),
      error: errors.maxBolus
    }
  ), /* @__PURE__ */ React.createElement(
    NumberField,
    {
      label: "IOB warning threshold",
      hint: "Above this much insulin still active, the app shows a prominent warning before any suggestion.",
      unit: "units",
      value: form.iobWarnThreshold,
      onChange: (value) => set("iobWarnThreshold", value),
      error: errors.iobWarnThreshold
    }
  ))), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Insulin"), /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
    NumberField,
    {
      label: "Duration of action",
      hint: "For your insulin, in minutes. Taken from its documentation or your diabetes team \u2014 the app has no default for this.",
      unit: "minutes",
      value: form.diaMinutes,
      onChange: (value) => set("diaMinutes", value),
      error: errors.diaMinutes
    }
  ), /* @__PURE__ */ React.createElement(
    NumberField,
    {
      label: "Dose rounding step",
      hint: "The smallest increment your pen or pump delivers.",
      unit: "units",
      value: form.roundingStep,
      onChange: (value) => set("roundingStep", value),
      error: errors.roundingStep
    }
  ))), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Units and display"), /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
    SelectField,
    {
      label: "Glucose units",
      value: form.glucoseUnit,
      onChange: (value) => set("glucoseUnit", value),
      options: [
        { value: "mmol/L", label: "mmol/L" },
        { value: "mg/dL", label: "mg/dL" }
      ]
    }
  ), /* @__PURE__ */ React.createElement(
    SelectField,
    {
      label: "Time zone",
      hint: "Times are stored in UTC and shown in this zone, so your history stays put when you travel.",
      value: form.timeZone,
      onChange: (value) => set("timeZone", value),
      options: [
        { value: "Europe/London", label: "Europe/London (UK)" },
        { value: "UTC", label: "UTC" }
      ]
    }
  ))), status ? /* @__PURE__ */ React.createElement(Banner, { tone: status.tone }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, status.text)) : null, /* @__PURE__ */ React.createElement("button", { type: "submit", className: "btn btn--primary btn--block" }, "Save settings"));
}
export {
  Settings
};
