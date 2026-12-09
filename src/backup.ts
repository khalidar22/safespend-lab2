// P1-17 — backup helpers: backup file wrapper (schema version + checksum),
// "last backup" tracking for the reminder, and the undo copy kept before an import.
import { KEY_LAST_BACKUP, KEY_BACKUP_SNOOZE, KEY_UNDO_IMPORT } from './storageKeys';

export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_REMINDER_DAYS = 7;
export const BACKUP_SNOOZE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 32-bit FNV-1a, hex. Detects a damaged/edited file; it is not a security feature. */
export function checksumOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Wraps the stored app state text in a backup file (state fields stay at the top level). */
export function buildBackupFile(stateText: string, now: Date = new Date()): string {
  const state = JSON.parse(stateText);
  delete state._backup;
  const checksum = checksumOf(JSON.stringify(state));
  return JSON.stringify({
    ...state,
    _backup: { app: 'safespend-lab2', schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: now.toISOString(), checksum },
  });
}

export type BackupCheck = 'ok' | 'legacy' | 'damaged' | 'newer';

/** Checks the wrapper of an imported file. 'legacy' = an old export with no wrapper (still accepted). */
export function checkBackupFile(parsed: any): BackupCheck {
  const meta = parsed && parsed._backup;
  if (!meta || typeof meta !== 'object') return 'legacy';
  if (typeof meta.schemaVersion === 'number' && meta.schemaVersion > BACKUP_SCHEMA_VERSION) return 'newer';
  const { _backup, ...state } = parsed;
  return meta.checksum === checksumOf(JSON.stringify(state)) ? 'ok' : 'damaged';
}

export function getLastBackupAt(): Date | null {
  try {
    const v = localStorage.getItem(KEY_LAST_BACKUP);
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  } catch { return null; }
}

export function markBackupDone(now: Date = new Date()): void {
  try { localStorage.setItem(KEY_LAST_BACKUP, now.toISOString()); localStorage.removeItem(KEY_BACKUP_SNOOZE); } catch { /* ignore */ }
}

/** Whole days since the last backup, or null if there never was one. */
export function daysSinceBackup(now: Date = new Date()): number | null {
  const d = getLastBackupAt();
  return d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / DAY_MS)) : null;
}

export function snoozeBackupReminder(now: Date = new Date()): void {
  try { localStorage.setItem(KEY_BACKUP_SNOOZE, new Date(now.getTime() + BACKUP_SNOOZE_DAYS * DAY_MS).toISOString()); } catch { /* ignore */ }
}

export function shouldShowBackupReminder(hasData: boolean, now: Date = new Date()): boolean {
  if (!hasData) return false;
  try {
    const until = localStorage.getItem(KEY_BACKUP_SNOOZE);
    if (until && new Date(until).getTime() > now.getTime()) return false;
  } catch { /* ignore */ }
  const days = daysSinceBackup(now);
  return days === null || days >= BACKUP_REMINDER_DAYS;
}

export function saveUndoCopy(stateText: string): void {
  try { localStorage.setItem(KEY_UNDO_IMPORT, JSON.stringify({ at: new Date().toISOString(), state: stateText })); } catch { /* ignore */ }
}
export const UNDO_IMPORT_HOURS = 24;
/** The undo copy lives 24 hours; an older one is deleted and not offered. */
export function loadUndoCopy(now: Date = new Date()): { at: string; state: any } | null {
  try {
    const raw = localStorage.getItem(KEY_UNDO_IMPORT);
    if (!raw) return null;
    const o = JSON.parse(raw);
    const age = now.getTime() - new Date(o.at).getTime();
    if (!Number.isFinite(age) || age < 0 || age > UNDO_IMPORT_HOURS * 60 * 60 * 1000) {
      localStorage.removeItem(KEY_UNDO_IMPORT);
      return null;
    }
    return { at: o.at, state: JSON.parse(o.state) };
  } catch { return null; }
}
export function clearUndoCopy(): void { try { localStorage.removeItem(KEY_UNDO_IMPORT); } catch { /* ignore */ } }

/** Asks the browser not to evict our storage (best effort; may be refused). */
export function requestPersistentStorage(): void {
  try { (navigator as any).storage?.persist?.(); } catch { /* ignore */ }
}
