const { useEffect, useRef } = React;
function Banner({ tone = "info", title, children, icon }) {
  const icons = { info: "i", ok: "\u2713", warn: "!", danger: "!" };
  return /* @__PURE__ */ React.createElement("div", { className: `banner banner--${tone}`, role: tone === "danger" ? "alert" : "status" }, /* @__PURE__ */ React.createElement("span", { className: "banner__icon", "aria-hidden": "true" }, icon ?? icons[tone]), /* @__PURE__ */ React.createElement("div", { className: "banner__body" }, title ? /* @__PURE__ */ React.createElement("p", { className: "banner__title" }, title) : null, children));
}
function NotSet({ children = "Not set" }) {
  return /* @__PURE__ */ React.createElement("span", { className: "notset" }, children);
}
function Help({ summary = "What is this?", children }) {
  return /* @__PURE__ */ React.createElement("details", { className: "help" }, /* @__PURE__ */ React.createElement("summary", { className: "help__summary" }, summary), /* @__PURE__ */ React.createElement("div", { className: "help__body" }, children));
}
function CollapsedSection({ title, note, children }) {
  return /* @__PURE__ */ React.createElement("details", { className: "foldaway" }, /* @__PURE__ */ React.createElement("summary", { className: "foldaway__summary" }, /* @__PURE__ */ React.createElement("span", { className: "foldaway__title" }, title), note ? /* @__PURE__ */ React.createElement("span", { className: "foldaway__note" }, note) : null), /* @__PURE__ */ React.createElement("div", { className: "foldaway__body" }, children));
}
function NumberField({ label, hint, unit, value, onChange, error, placeholder, id, step }) {
  const fieldId = id || `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  const isEmpty = value === null || value === void 0 || value === "";
  return /* @__PURE__ */ React.createElement("label", { className: "field", htmlFor: fieldId }, /* @__PURE__ */ React.createElement("span", { className: "field__label" }, label), hint ? /* @__PURE__ */ React.createElement("span", { className: "field__hint" }, hint) : null, /* @__PURE__ */ React.createElement("span", { className: "field__row" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      id: fieldId,
      type: "text",
      inputMode: "decimal",
      step,
      value: isEmpty ? "" : String(value),
      placeholder: placeholder ?? "Not set",
      onChange: (event) => onChange(event.target.value),
      "aria-invalid": error ? "true" : void 0
    }
  ), unit ? /* @__PURE__ */ React.createElement("span", { className: "field__unit" }, unit) : null), isEmpty && !error ? /* @__PURE__ */ React.createElement("span", { className: "field__hint", style: { marginTop: 6 } }, /* @__PURE__ */ React.createElement(NotSet, null)) : null, error ? /* @__PURE__ */ React.createElement("span", { className: "field__error" }, error) : null);
}
function SelectField({ label, hint, value, onChange, options, id }) {
  const fieldId = id || `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return /* @__PURE__ */ React.createElement("label", { className: "field", htmlFor: fieldId }, /* @__PURE__ */ React.createElement("span", { className: "field__label" }, label), hint ? /* @__PURE__ */ React.createElement("span", { className: "field__hint" }, hint) : null, /* @__PURE__ */ React.createElement("select", { id: fieldId, value: value ?? "", onChange: (event) => onChange(event.target.value) }, options.map((option) => /* @__PURE__ */ React.createElement("option", { key: option.value, value: option.value }, option.label))));
}
function KeyValue({ label, children }) {
  return /* @__PURE__ */ React.createElement("div", { className: "kv" }, /* @__PURE__ */ React.createElement("span", { className: "kv__key" }, label), /* @__PURE__ */ React.createElement("span", { className: "kv__value" }, children));
}
function Modal({ title, children, onDismiss }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onDismiss();
    };
    document.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onDismiss]);
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "modal-backdrop",
      onClick: (event) => {
        if (event.target === event.currentTarget) onDismiss();
      }
    },
    /* @__PURE__ */ React.createElement("div", { className: "modal", role: "dialog", "aria-modal": "true", "aria-label": title, tabIndex: -1, ref }, /* @__PURE__ */ React.createElement("h2", { className: "modal__title" }, title), children)
  );
}
export {
  Banner,
  CollapsedSection,
  Help,
  KeyValue,
  Modal,
  NotSet,
  NumberField,
  SelectField
};
