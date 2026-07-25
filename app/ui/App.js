import { settingsReadiness } from "../schema.js";
import { getSettings } from "../db.js";
import { requestPersistentStorage } from "../storage.js";
import { Banner } from "./components.js";
import { DataScreen } from "./DataScreen.js";
import { Settings } from "./Settings.js";
const { useCallback, useEffect, useState } = React;
const SCREENS = [
  { id: "today", label: "Today", icon: "\xB7" },
  { id: "settings", label: "Settings", icon: "=" },
  { id: "data", label: "Data", icon: "\u2193" }
];
function App() {
  const [screen, setScreen] = useState("today");
  const [settings, setSettings] = useState(null);
  const reload = useCallback(async () => {
    setSettings(await getSettings());
  }, []);
  useEffect(() => {
    reload();
    requestPersistentStorage().catch(() => {
    });
  }, [reload]);
  const timeZone = settings?.timeZone;
  return /* @__PURE__ */ React.createElement("div", { className: "app" }, /* @__PURE__ */ React.createElement("header", { className: "header" }, /* @__PURE__ */ React.createElement("h1", { className: "header__title" }, "Insuline"), /* @__PURE__ */ React.createElement("span", { className: "header__sub" }, "on this phone only")), /* @__PURE__ */ React.createElement("main", { className: "app__main" }, screen === "today" ? /* @__PURE__ */ React.createElement(Today, { settings, onGoTo: setScreen }) : null, screen === "settings" ? /* @__PURE__ */ React.createElement(Settings, { onSaved: setSettings }) : null, screen === "data" ? /* @__PURE__ */ React.createElement(DataScreen, { timeZone }) : null), /* @__PURE__ */ React.createElement("nav", { className: "nav", "aria-label": "Main" }, SCREENS.map((item) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: item.id,
      type: "button",
      className: "nav__item",
      "aria-current": screen === item.id ? "page" : void 0,
      onClick: () => setScreen(item.id)
    },
    /* @__PURE__ */ React.createElement("span", { className: "nav__icon", "aria-hidden": "true" }, item.icon),
    item.label
  ))));
}
function Today({ settings, onGoTo }) {
  if (!settings) return /* @__PURE__ */ React.createElement("p", { className: "muted" }, "Loading\u2026");
  const readiness = settingsReadiness(settings);
  return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Phase 1"), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "The data layer, settings and backup are in place. Logging food, glucose and insulin comes next.")), readiness.complete ? /* @__PURE__ */ React.createElement(Banner, { tone: "ok", title: "Settings are complete" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Nothing else to set up for now.")) : /* @__PURE__ */ React.createElement(Banner, { tone: "warn", title: "Settings not finished" }, /* @__PURE__ */ React.createElement("p", { style: { margin: "0 0 10px" } }, readiness.missing.length, " value", readiness.missing.length === 1 ? "" : "s", " still to enter. The app will not guess them."), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn", onClick: () => onGoTo("settings") }, "Go to settings")), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Back up early"), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "Everything lives in this browser's storage on this phone. There is no account and no copy anywhere else, so an exported backup is the only thing standing between a wiped phone and a lost diary."), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn--block", onClick: () => onGoTo("data") }, "Go to backup")));
}
export {
  App
};
