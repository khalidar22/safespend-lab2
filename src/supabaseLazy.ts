// P3-10: the Supabase client is loaded on demand. Cloud sync is switched off in Lab2
// (SYNC_ENABLED = false), so nothing may pull the library (~220 KB) into the first-load
// bundle. Every caller must `await getSupabase()` instead of importing './supabaseClient'.
export const getSupabase = () => import('./supabaseClient').then(m => m.supabase);
