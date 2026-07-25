import { backupNag } from "../backup.js";
import { applyRestore, canShareBackup, downloadBackup, inspectBackupFile, lastBackupAt, shareBackup } from "../backup-io.js";
import { counts } from "../db.js";
import { formatBytes, requestPersistentStorage, storageStatus } from "../storage.js";
import { formatDateTime } from "../time.js";
import { Banner, KeyValue, Modal } from "./components.js";
const { useCallback, useEffect, useRef, useState } = React;
function DataScreen({ timeZone }) {
  const [rowCounts, setRowCounts] = useState(null);
  const [storage, setStorage] = useState(null);
  const [lastBackup, setLastBackup] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [pending, setPending] = useState(null);
  const fileInput = useRef(null);
  const refresh = useCallback(async () => {
    const [c, s, b] = await Promise.all([counts(), storageStatus(), lastBackupAt()]);
    setRowCounts(c);
    setStorage(s);
    setLastBackup(b);
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  async function runExport(mode) {
    setBusy(true);
    setStatus(null);
    try {
      const result = mode === "share" ? await shareBackup() : await downloadBackup();
      if (result.cancelled) {
        setStatus({ tone: "info", text: "Export cancelled \u2014 nothing was saved." });
      } else {
        setStatus({ tone: "ok", text: `Saved ${result.filename}.` });
        await refresh();
      }
    } catch (error) {
      setStatus({ tone: "danger", text: `Export failed: ${error.message}` });
    } finally {
      setBusy(false);
    }
  }
  async function onFileChosen(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      const inspected = await inspectBackupFile(file);
      setPending(inspected);
    } catch (error) {
      setStatus({ tone: "danger", text: `Could not read that file: ${error.message}` });
    } finally {
      setBusy(false);
    }
  }
  async function confirmRestore() {
    setBusy(true);
    try {
      const after = await applyRestore(pending);
      setPending(null);
      setRowCounts(after);
      setStatus({ tone: "ok", text: "Restored. Check the row counts below against your backup." });
      await refresh();
    } catch (error) {
      setStatus({ tone: "danger", text: `Restore failed, nothing was changed: ${error.message}` });
    } finally {
      setBusy(false);
    }
  }
  async function askForPersistence() {
    setBusy(true);
    try {
      await requestPersistentStorage();
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  const nag = backupNag(lastBackup);
  return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Backup"), nag.level !== "none" ? /* @__PURE__ */ React.createElement(Banner, { tone: nag.level === "overdue" || nag.level === "never" ? "danger" : "warn" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, nag.message)) : /* @__PURE__ */ React.createElement(Banner, { tone: "ok" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Last backup ", lastBackup ? formatDateTime(lastBackup, timeZone) : "never", ".")), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "A backup is a single JSON file containing everything \u2014 settings, foods, meals and every logged entry. It is written to this device. Nothing is uploaded."), /* @__PURE__ */ React.createElement("div", { className: "btn-row" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn--primary", disabled: busy, onClick: () => runExport("download") }, "Save backup to this device"), canShareBackup() ? /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn", disabled: busy, onClick: () => runExport("share") }, "Save somewhere else\u2026") : null), canShareBackup() ? /* @__PURE__ */ React.createElement("p", { className: "field__hint", style: { marginTop: 8 } }, "\u201CSave somewhere else\u201D opens the iOS share sheet. If you pick iCloud Drive or another cloud destination, your health data is copied off this phone \u2014 the app does not do that on its own, and this is the only place it can happen.") : null), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Restore"), /* @__PURE__ */ React.createElement("p", { className: "section__intro" }, "Restoring replaces everything currently in the app. You will see exactly what would change before anything happens."), /* @__PURE__ */ React.createElement(
    "input",
    {
      ref: fileInput,
      type: "file",
      accept: "application/json,.json",
      style: { display: "none" },
      onChange: onFileChosen
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn btn--block",
      disabled: busy,
      onClick: () => fileInput.current?.click()
    },
    "Choose a backup file\u2026"
  )), status ? /* @__PURE__ */ React.createElement(Banner, { tone: status.tone }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, status.text)) : null, /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "What is stored"), /* @__PURE__ */ React.createElement("div", { className: "card" }, rowCounts ? Object.entries(rowCounts).map(([table, count]) => /* @__PURE__ */ React.createElement(KeyValue, { key: table, label: table }, count)) : /* @__PURE__ */ React.createElement("p", { className: "muted" }, "Counting\u2026"))), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("h2", { className: "section__title" }, "Storage durability"), storage && storage.supported ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "card" }, /* @__PURE__ */ React.createElement(KeyValue, { label: "Persistent storage" }, storage.persisted ? "Granted" : "Not granted"), /* @__PURE__ */ React.createElement(KeyValue, { label: "Used" }, formatBytes(storage.usageBytes)), /* @__PURE__ */ React.createElement(KeyValue, { label: "Available to this app" }, formatBytes(storage.quotaBytes))), storage.persisted ? /* @__PURE__ */ React.createElement("p", { className: "field__hint" }, "The browser has agreed not to clear this app's data to free up space. That is not a guarantee and it can be withdrawn, so keep exporting backups.") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Banner, { tone: "warn", title: "Your data could be cleared" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Without a persistence grant, the browser may delete this app's storage when the phone is low on space \u2014 without asking. Exported backups are the only real protection.")), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn--block", disabled: busy, onClick: askForPersistence }, "Ask for persistent storage"))) : /* @__PURE__ */ React.createElement("p", { className: "muted" }, "This browser does not report storage persistence.")), pending ? /* @__PURE__ */ React.createElement(
    RestoreConfirmation,
    {
      pending,
      busy,
      timeZone,
      onCancel: () => setPending(null),
      onConfirm: confirmRestore
    }
  ) : null);
}
function RestoreConfirmation({ pending, busy, timeZone, onCancel, onConfirm }) {
  const tables = pending.backup ? Object.keys(pending.currentCounts).sort() : [];
  return /* @__PURE__ */ React.createElement(Modal, { title: "Restore from backup", onDismiss: onCancel }, /* @__PURE__ */ React.createElement("p", { className: "muted", style: { marginTop: 0 } }, pending.filename, pending.backup?.exportedAt ? ` \u2014 made ${formatDateTime(pending.backup.exportedAt, timeZone)}` : ""), pending.problems.map((problem) => /* @__PURE__ */ React.createElement(Banner, { key: problem, tone: "danger" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, problem))), pending.warnings.map((warning) => /* @__PURE__ */ React.createElement(Banner, { key: warning, tone: "warn" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, warning))), pending.ok ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("table", { className: "compare" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Table"), /* @__PURE__ */ React.createElement("th", null, "Now"), /* @__PURE__ */ React.createElement("th", null, "After restore"))), /* @__PURE__ */ React.createElement("tbody", null, tables.map((table) => {
    const now = pending.currentCounts[table] ?? 0;
    const after = Array.isArray(pending.backup.tables[table]) ? pending.backup.tables[table].length : 0;
    return /* @__PURE__ */ React.createElement("tr", { key: table }, /* @__PURE__ */ React.createElement("td", null, table), /* @__PURE__ */ React.createElement("td", null, now), /* @__PURE__ */ React.createElement("td", { style: after < now ? { color: "var(--danger)" } : void 0 }, after));
  }))), /* @__PURE__ */ React.createElement(Banner, { tone: "danger", title: "This cannot be undone" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Everything currently in the app is replaced by the contents of this file. If you have entries since this backup was made, they will be lost. Export a fresh backup first if you are unsure."))) : /* @__PURE__ */ React.createElement(Banner, { tone: "danger", title: "This file will not be restored" }, /* @__PURE__ */ React.createElement("p", { style: { margin: 0 } }, "Nothing has been changed.")), /* @__PURE__ */ React.createElement("div", { className: "btn-row", style: { marginTop: 12 } }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn", onClick: onCancel, disabled: busy }, "Cancel"), pending.ok ? /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn--danger", onClick: onConfirm, disabled: busy }, "Replace everything") : null));
}
export {
  DataScreen
};
