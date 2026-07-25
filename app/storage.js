// Storage durability.
//
// The brief says losing months of diary data must be impossible (§10). The honest
// position is that browser storage cannot promise that on its own: Safari treats
// IndexedDB as evictable, and a device under storage pressure can clear it without
// asking. There are two defences and the app uses both.
//
// 1. Ask for persistent storage. A granted request moves the origin's data out of
//    the "clear this when space is tight" bucket. It is not a guarantee, and the
//    grant can be revoked, so the app shows its actual status rather than assuming.
// 2. Nag for exports. A file that exists off the device is the only real backup.
//    See backupNag() in backup.js.

import { getMeta, setMeta } from './db.js';

export const PERSIST_ASKED_KEY = 'storagePersistAsked';

/**
 * Ask the browser to make this origin's storage persistent.
 *
 * Safari grants this silently based on its own heuristics — largely whether the
 * site is installed to the home screen — rather than prompting. Asking repeatedly
 * is harmless but pointless, so the fact that we have asked is recorded; the
 * *status* is always read fresh, because a grant can change.
 */
export async function requestPersistentStorage() {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) {
    return { supported: false, persisted: false };
  }
  const already = await navigator.storage.persisted();
  if (already) return { supported: true, persisted: true };

  const granted = await navigator.storage.persist();
  await setMeta(PERSIST_ASKED_KEY, new Date().toISOString());
  return { supported: true, persisted: granted };
}

/** Current persistence status, read fresh — never cached. */
export async function storageStatus() {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false, usageBytes: null, quotaBytes: null, asked: null };
  }

  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;

  let usageBytes = null;
  let quotaBytes = null;
  if (navigator.storage.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      usageBytes = estimate.usage ?? null;
      quotaBytes = estimate.quota ?? null;
    } catch {
      // estimate() is not critical; a failure here should not break settings.
    }
  }

  return {
    supported: true,
    persisted,
    usageBytes,
    quotaBytes,
    asked: await getMeta(PERSIST_ASKED_KEY, null),
  };
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return 'unknown';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}
