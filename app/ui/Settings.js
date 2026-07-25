import { DEFAULT_TIME_ZONE, validateBlocks } from "../time.js";
import { CLINICAL_FIELDS, settingsReadiness } from "../schema.js";
import { getSettings, saveSettings } from "../db.js";
import { Banner, CollapsedSection, Help, NumberField, SelectField } from "./components.js";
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
    for (const field2 of CLINICAL_FIELDS) {
      if (field2.kind !== "number") continue;
      const { value, error } = parseNumber(form[field2.key]);
      if (error) found[field2.key] = error;
      else if (value !== null && !(value > 0)) {
        found[field2.key] = "Must be greater than zero.";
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
    for (const field2 of CLINICAL_FIELDS) {
      if (field2.kind === "number") patch[field2.key] = parseNumber(form[field2.key]).value;
    }
    const saved = await saveSettings(patch);
    setForm(saved);
    setStatus({ tone: "ok", text: "Saved." });
    onSaved?.(saved);
  }
  const field = (key) => CLINICAL_FIELDS.find((f) => f.key === key);
  return /* @__PURE__ */ React.createElement("form", { onSubmit }, /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Display"), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "These are the only settings the diary uses, and both already have a sensible default. Nothing here is stored anywhere but this phone."), /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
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
  ))), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Dose calculator"), /* @__PURE__ */ React.createElement(
    CollapsedSection,
    {
      title: "Numbers for the dose calculator",
      note: "Not built yet \u2014 you can leave all of this blank."
    },
    /* @__PURE__ */ React.createElement(Banner, { tone: "info", title: "You do not need to fill any of this in" }, /* @__PURE__ */ React.createElement("p", { style: { margin: "0 0 6px" } }, "These eight numbers are only used by the dose calculator, which does not exist yet. The diary works completely without them."), /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "When the time comes, they are worth going through with your diabetes team rather than working out here. The app will never suggest a value for any of them.")),
    /* @__PURE__ */ React.createElement("h3", { className: "section__title", style: { marginTop: 18 } }, "Insulin-to-carb ratio"),
    /* @__PURE__ */ React.createElement(Help, null, /* @__PURE__ */ React.createElement("p", null, field("icrBlocks").plain), /* @__PURE__ */ React.createElement("p", { className: "help__source" }, field("icrBlocks").whereFrom), /* @__PURE__ */ React.createElement("p", { className: "help__source" }, "Add more than one block only if yours changes at different times of day.")),
    /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
      BlockEditor,
      {
        label: "Insulin-to-carb ratio",
        unit: "g per unit",
        blocks: form.icrBlocks,
        onChange: (blocks) => set("icrBlocks", blocks)
      }
    )),
    errors.icrBlocks ? /* @__PURE__ */ React.createElement("p", { className: "field__error" }, errors.icrBlocks) : null,
    /* @__PURE__ */ React.createElement("h3", { className: "section__title", style: { marginTop: 18 } }, "Insulin sensitivity factor"),
    /* @__PURE__ */ React.createElement(Help, null, /* @__PURE__ */ React.createElement("p", null, field("isfBlocks").plain), /* @__PURE__ */ React.createElement("p", { className: "help__source" }, field("isfBlocks").whereFrom)),
    /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(
      BlockEditor,
      {
        label: "Insulin sensitivity factor",
        unit: `${form.glucoseUnit} per unit`,
        blocks: form.isfBlocks,
        onChange: (blocks) => set("isfBlocks", blocks)
      }
    )),
    errors.isfBlocks ? /* @__PURE__ */ React.createElement("p", { className: "field__error" }, errors.isfBlocks) : null,
    /* @__PURE__ */ React.createElement("h3", { className: "section__title", style: { marginTop: 18 } }, "Targets and limits"),
    /* @__PURE__ */ React.createElement("div", { className: "card" }, ["targetGlucose", "correctionFloor"].map((key) => /* @__PURE__ */ React.createElement("div", { key }, /* @__PURE__ */ React.createElement(
      NumberField,
      {
        label: field(key).label,
        unit: form.glucoseUnit,
        value: form[key],
        onChange: (value) => set(key, value),
        error: errors[key]
      }
    ), /* @__PURE__ */ React.createElement(Help, null, /* @__PURE__ */ React.createElement("p", null, field(key).plain), /* @__PURE__ */ React.createElement("p", { className: "help__source" }, field(key).whereFrom)))), ["maxBolus", "iobWarnThreshold", "roundingStep"].map((key) => /* @__PURE__ */ React.createElement("div", { key }, /* @__PURE__ */ React.createElement(
      NumberField,
      {
        label: field(key).label,
        unit: "units",
        value: form[key],
        onChange: (value) => set(key, value),
        error: errors[key]
      }
    ), /* @__PURE__ */ React.createElement(Help, null, /* @__PURE__ */ React.createElement("p", null, field(key).plain), /* @__PURE__ */ React.createElement("p", { className: "help__source" }, field(key).whereFrom)))), /* @__PURE__ */ React.createElement(
      NumberField,
      {
        label: field("diaMinutes").label,
        unit: "minutes",
        value: form.diaMinutes,
        onChange: (value) => set("diaMinutes", value),
        error: errors.diaMinutes
      }
    ), /* @__PURE__ */ React.createElement(Help, null, /* @__PURE__ */ React.createElement("p", null, field("diaMinutes").plain), /* @__PURE__ */ React.createElement("p", { className: "help__source" }, field("diaMinutes").whereFrom))),
    readiness.complete ? /* @__PURE__ */ React.createElement(Banner, { tone: "ok", title: "All eight entered" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Saved. The dose calculator still is not built \u2014 when it is, it will show the full working behind every figure.")) : null
  )), status ? /* @__PURE__ */ React.createElement(Banner, { tone: status.tone }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, status.text)) : null, /* @__PURE__ */ React.createElement("button", { type: "submit", className: "btn btn--primary btn--block" }, "Save settings"));
}
export {
  Settings
};
