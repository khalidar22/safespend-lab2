// LAB BUILD ONLY — never merge this file (or its imports) into the main app.
//
// Every localStorage key the app uses lives here, with a "-lab" marker, so
// this build and the main build (same browser origin, khalidar22.github.io)
// can never read, export, overwrite or delete each other's data.
// If a new localStorage key is ever needed, add it HERE; a literal
// 'safespend-...' string anywhere else in src/ is a bug in the lab build.

export const KEY_APP_STATE = 'safespend-lab2-v1';
export const KEY_CONFLICT_BACKUP = 'safespend-lab2-conflict-backup-v1';
export const KEY_SYNC_META = 'safespend-lab2-sync-meta-v2';
export const KEY_RECORDS_SNAPSHOT = 'safespend-lab2-records-snapshot-v1';
export const KEY_RECORDS_CURSOR = 'safespend-lab2-records-cursor-v2';
export const KEY_DEMO_NOTICE_SEEN = 'safespend-lab2-demo-notice-seen';
export const KEY_TOUR_SEEN = 'safespend-lab2-tour-seen';
export const KEY_SUPABASE_AUTH = 'safespend-lab2-supabase-auth';
export const KEY_LAST_BACKUP = 'safespend-lab2-last-backup-v1';
export const KEY_BACKUP_SNOOZE = 'safespend-lab2-backup-snooze-v1';
export const KEY_UNDO_IMPORT = 'safespend-lab2-undo-import-v1';

/** Every key this app writes. Factory reset clears all of them (P2-04). */
export const ALL_LAB_KEYS = [
  KEY_APP_STATE, KEY_CONFLICT_BACKUP, KEY_SYNC_META, KEY_RECORDS_SNAPSHOT, KEY_RECORDS_CURSOR,
  KEY_DEMO_NOTICE_SEEN, KEY_TOUR_SEEN, KEY_SUPABASE_AUTH, KEY_LAST_BACKUP, KEY_BACKUP_SNOOZE, KEY_UNDO_IMPORT,
];
