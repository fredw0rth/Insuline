// Backup, restore and storage durability.
//
// Restore is the only destructive action in the app, so it is deliberately a
// three-step flow: choose a file, read what is in it, then confirm against a table
// showing exactly what would be replaced. There is no one-tap import.

import { backupNag } from '../backup.js';
import { applyRestore, canShareBackup, downloadBackup, inspectBackupFile, lastBackupAt, shareBackup } from '../backup-io.js';
import { counts } from '../db.js';
import { formatBytes, requestPersistentStorage, storageStatus } from '../storage.js';
import { formatDateTime } from '../time.js';
import { Banner, KeyValue, Modal } from './components.js';

const { useCallback, useEffect, useRef, useState } = React;

export function DataScreen({ timeZone }) {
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
      const result = mode === 'share' ? await shareBackup() : await downloadBackup();
      if (result.cancelled) {
        setStatus({ tone: 'info', text: 'Export cancelled — nothing was saved.' });
      } else {
        setStatus({ tone: 'ok', text: `Saved ${result.filename}.` });
        await refresh();
      }
    } catch (error) {
      setStatus({ tone: 'danger', text: `Export failed: ${error.message}` });
    } finally {
      setBusy(false);
    }
  }

  async function onFileChosen(event) {
    const file = event.target.files?.[0];
    // Reset immediately so choosing the same file twice still fires a change event.
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setStatus(null);
    try {
      const inspected = await inspectBackupFile(file);
      setPending(inspected);
    } catch (error) {
      setStatus({ tone: 'danger', text: `Could not read that file: ${error.message}` });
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
      setStatus({ tone: 'ok', text: 'Restored. Check the row counts below against your backup.' });
      await refresh();
    } catch (error) {
      setStatus({ tone: 'danger', text: `Restore failed, nothing was changed: ${error.message}` });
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

  return (
    <div>
      <section className="section">
        <h2 className="section__title">Backup</h2>

        {nag.level !== 'none' ? (
          <Banner tone={nag.level === 'overdue' || nag.level === 'never' ? 'danger' : 'warn'}>
            <p style={{ margin: 0 }}>{nag.message}</p>
          </Banner>
        ) : (
          <Banner tone="ok">
            <p style={{ margin: 0 }}>
              Last backup {lastBackup ? formatDateTime(lastBackup, timeZone) : 'never'}.
            </p>
          </Banner>
        )}

        <p className="section__intro">
          A backup is a single JSON file containing everything — settings, foods, meals and
          every logged entry. It is written to this device. Nothing is uploaded.
        </p>

        <div className="btn-row">
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => runExport('download')}>
            Save backup to this device
          </button>
          {canShareBackup() ? (
            <button type="button" className="btn" disabled={busy} onClick={() => runExport('share')}>
              Save somewhere else…
            </button>
          ) : null}
        </div>
        {canShareBackup() ? (
          <p className="field__hint" style={{ marginTop: 8 }}>
            “Save somewhere else” opens the iOS share sheet. If you pick iCloud Drive or another
            cloud destination, your health data is copied off this phone — the app does not do
            that on its own, and this is the only place it can happen.
          </p>
        ) : null}
      </section>

      <section className="section">
        <h2 className="section__title">Restore</h2>
        <p className="section__intro">
          Restoring replaces everything currently in the app. You will see exactly what would
          change before anything happens.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={onFileChosen}
        />
        <button
          type="button"
          className="btn btn--block"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          Choose a backup file…
        </button>
      </section>

      {status ? (
        <Banner tone={status.tone}>
          <p style={{ margin: 0 }}>{status.text}</p>
        </Banner>
      ) : null}

      <section className="section">
        <h2 className="section__title">What is stored</h2>
        <div className="card">
          {rowCounts
            ? Object.entries(rowCounts).map(([table, count]) => (
                <KeyValue key={table} label={table}>
                  {count}
                </KeyValue>
              ))
            : <p className="muted">Counting…</p>}
        </div>
      </section>

      <section className="section">
        <h2 className="section__title">Storage durability</h2>
        {storage && storage.supported ? (
          <>
            <div className="card">
              <KeyValue label="Persistent storage">
                {storage.persisted ? 'Granted' : 'Not granted'}
              </KeyValue>
              <KeyValue label="Used">{formatBytes(storage.usageBytes)}</KeyValue>
              <KeyValue label="Available to this app">{formatBytes(storage.quotaBytes)}</KeyValue>
            </div>
            {storage.persisted ? (
              <p className="field__hint">
                The browser has agreed not to clear this app's data to free up space. That is
                not a guarantee and it can be withdrawn, so keep exporting backups.
              </p>
            ) : (
              <>
                <Banner tone="warn" title="Your data could be cleared">
                  <p style={{ margin: 0 }}>
                    Without a persistence grant, the browser may delete this app's storage when
                    the phone is low on space — without asking. Exported backups are the only
                    real protection.
                  </p>
                </Banner>
                <button type="button" className="btn btn--block" disabled={busy} onClick={askForPersistence}>
                  Ask for persistent storage
                </button>
              </>
            )}
          </>
        ) : (
          <p className="muted">This browser does not report storage persistence.</p>
        )}
      </section>

      {pending ? (
        <RestoreConfirmation
          pending={pending}
          busy={busy}
          timeZone={timeZone}
          onCancel={() => setPending(null)}
          onConfirm={confirmRestore}
        />
      ) : null}
    </div>
  );
}

function RestoreConfirmation({ pending, busy, timeZone, onCancel, onConfirm }) {
  const tables = pending.backup
    ? Object.keys(pending.currentCounts).sort()
    : [];

  return (
    <Modal title="Restore from backup" onDismiss={onCancel}>
      <p className="muted" style={{ marginTop: 0 }}>
        {pending.filename}
        {pending.backup?.exportedAt ? ` — made ${formatDateTime(pending.backup.exportedAt, timeZone)}` : ''}
      </p>

      {pending.problems.map((problem) => (
        <Banner key={problem} tone="danger">
          <p style={{ margin: 0 }}>{problem}</p>
        </Banner>
      ))}

      {pending.warnings.map((warning) => (
        <Banner key={warning} tone="warn">
          <p style={{ margin: 0 }}>{warning}</p>
        </Banner>
      ))}

      {pending.ok ? (
        <>
          <table className="compare">
            <thead>
              <tr>
                <th>Table</th>
                <th>Now</th>
                <th>After restore</th>
              </tr>
            </thead>
            <tbody>
              {tables.map((table) => {
                const now = pending.currentCounts[table] ?? 0;
                const after = Array.isArray(pending.backup.tables[table])
                  ? pending.backup.tables[table].length
                  : 0;
                return (
                  <tr key={table}>
                    <td>{table}</td>
                    <td>{now}</td>
                    <td style={after < now ? { color: 'var(--danger)' } : undefined}>{after}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <Banner tone="danger" title="This cannot be undone">
            <p style={{ margin: 0 }}>
              Everything currently in the app is replaced by the contents of this file. If you
              have entries since this backup was made, they will be lost. Export a fresh backup
              first if you are unsure.
            </p>
          </Banner>
        </>
      ) : (
        <Banner tone="danger" title="This file will not be restored">
          <p style={{ margin: 0 }}>Nothing has been changed.</p>
        </Banner>
      )}

      <div className="btn-row" style={{ marginTop: 12 }}>
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {pending.ok ? (
          <button type="button" className="btn btn--danger" onClick={onConfirm} disabled={busy}>
            Replace everything
          </button>
        ) : null}
      </div>
    </Modal>
  );
}
