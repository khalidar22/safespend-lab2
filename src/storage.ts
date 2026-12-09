// SafeSpend — local storage access layer.
//
// This is the single place the app reads and writes its persisted state.
// localStorage remains the source of truth for every user, including
// those who opt in to cloud sync — saveAppState() below still writes to
// localStorage FIRST, unconditionally, exactly as before.
//
// Phase 4 (claude/safespend_sync_implementation_plan.md in the "الخبراء"
// project) added one addition: after the local write, saveAppState() also
// tells the sync engine about the new state. That call is a silent no-op
// unless the user has an active Supabase Auth session (see
// ManagementScreens.tsx's "Cloud Sync" card) — someone who never opens
// that card or never signs in sees zero behavior change here.
//
// Phase 7 (claude/safespend_phase7_record_sync_design.md) replaced the old
// whole-blob engine (syncEngine.ts, retired 14 Sep 2026 after it caused real
// data loss) with record-level sync (syncRecords.ts). scheduleSync() is
// handed loadAppState ITSELF — a function, not the `state` value being saved
// here — so that when the debounced push actually fires a couple of seconds
// later, it re-reads the freshest on-disk state at that moment rather than
// a value captured (and potentially stale by then) back when this save
// happened. Passing the value instead of the function would silently defeat
// that protection, so don't "simplify" this back to `scheduleSync(state)`.
//
// Do not add new localStorage.getItem/setItem(KEY_APP_STATE, ...) calls
// elsewhere in the app — always go through loadAppState()/saveAppState() so
// there is exactly one place this is wired to cloud sync.

import { scheduleSync } from './syncRecords';
import { KEY_APP_STATE, KEY_CONFLICT_BACKUP, KEY_UNDO_IMPORT } from './storageKeys';

const STORAGE_KEY = KEY_APP_STATE;

// C10 fix (carried over from App.tsx): localStorage.getItem itself can throw
// (private/incognito browsing, an iframe with storage blocked, or strict
// privacy settings that disable Storage entirely) — not just JSON.parse. The
// access itself must be inside the try, not just the parse step, or a
// throwing getItem crashes the whole app to a blank white screen on first
// load (there is no Error Boundary — see C12).
export function loadAppState(): any | null {
  if (typeof window === 'undefined') return null;
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return null;
    return JSON.parse(data);
  } catch (e) {
    console.error("Error reading saved state", e);
    return null;
  }
}

// C11 fix (carried over from App.tsx): a full localStorage (QuotaExceededError
// after years of transaction history, or a private-browsing quota of 0) used
// to throw here uncaught and crash the whole app on the next user action.
// P2-04: set while "delete all data" is wiping storage, so the auto-save can't write the emptied
// state back (or any state) before the page reloads.
let savesBlocked = false;
export function blockSavesForReset(): void { savesBlocked = true; }

// P2-02: a failed save (storage full) used to be silent — the user kept working and lost the
// changes on the next reload. Now the first failure raises SAVE_FAILED_EVENT (the app shows a
// banner with an export button) and the first success afterwards raises SAVE_OK_EVENT. Before
// giving up we drop the temporary undo-import copy (a full second copy of the data) and retry once.
export const SAVE_FAILED_EVENT = 'safespend-save-failed';
export const SAVE_OK_EVENT = 'safespend-save-ok';
let saveFailing = false;
let lastUnsavedState: Record<string, unknown> | null = null;
/** The newest state that could NOT be written (null when the last save worked). */
export function getUnsavedState(): Record<string, unknown> | null { return lastUnsavedState; }

export function saveAppState(state: Record<string, unknown>): void {
  if (savesBlocked) return;
  let saved = false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    saved = true;
  } catch (e) {
    console.error("Error auto-saving state", e);
    try {
      localStorage.removeItem(KEY_UNDO_IMPORT);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      saved = true;
    } catch (e2) {
      console.error("Error auto-saving state (retry)", e2);
    }
  }
  if (saved) {
    lastUnsavedState = null;
    if (saveFailing) {
      saveFailing = false;
      try { window.dispatchEvent(new Event(SAVE_OK_EVENT)); } catch { /* ignore */ }
    }
  } else {
    lastUnsavedState = state;
    if (!saveFailing) {
      saveFailing = true;
      try { window.dispatchEvent(new Event(SAVE_FAILED_EVENT)); } catch { /* ignore */ }
    }
  }

  // Phase 4/7: background cloud push (no-op unless sync is enabled — see
  // syncRecords.ts's file header for the full behavior).
  scheduleSync(loadAppState);
}

// ---------------------------------------------------------------------------
// Phase 5 — conflict backup ("keep the losing copy")
//
// When a device and the cloud both hold real data, the user picks one and the
// other is replaced. Replacing without a trace is how budgeting apps lose
// people's records for good — Wallet by BudgetBakers, for instance, documents
// that its cloud backups "cannot be used to restore data that you have
// personally deleted", leaving manual CSV export as the only safety net.
//
// So before either side is overwritten we snapshot the LOSING copy here,
// under its own key. That mirrors how Dropbox and Obsidian handle an
// unmergeable conflict: keep both, destroy nothing, let the person sort it
// out afterwards. This key is completely separate from STORAGE_KEY — it is
// never synced, never pushed, and never touched by saveAppState().
// ---------------------------------------------------------------------------

const CONFLICT_BACKUP_KEY = KEY_CONFLICT_BACKUP;

export interface ConflictBackup {
  state: any;
  /** Which copy was discarded: the one on this device, or the cloud's. */
  source: 'device' | 'cloud';
  /** ISO timestamp of when the user made the choice. */
  savedAt: string;
}

export function saveConflictBackup(backup: ConflictBackup): boolean {
  try {
    localStorage.setItem(CONFLICT_BACKUP_KEY, JSON.stringify(backup));
    return true;
  } catch (e) {
    console.error('Error saving conflict backup', e);
    return false;
  }
}

export function loadConflictBackup(): ConflictBackup | null {
  if (typeof window === 'undefined') return null;
  try {
    const data = localStorage.getItem(CONFLICT_BACKUP_KEY);
    if (!data) return null;
    const parsed = JSON.parse(data);
    if (!parsed || typeof parsed !== 'object' || !parsed.state) return null;
    return parsed as ConflictBackup;
  } catch (e) {
    console.error('Error reading conflict backup', e);
    return null;
  }
}

export function clearConflictBackup(): void {
  try {
    localStorage.removeItem(CONFLICT_BACKUP_KEY);
  } catch (e) {
    console.error('Error clearing conflict backup', e);
  }
}
