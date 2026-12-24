// Live mode needs the Supabase address and public key at build time; without them the app runs the demo.
// Accept the address however it was copied: strip spaces, a trailing slash and a pasted /rest/v1 or /auth/v1 ending.
export const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+(rest|auth)\/v1\/?$/, '').replace(/\/+$/, '')
export const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
export const MODE = SUPABASE_URL && SUPABASE_ANON_KEY && import.meta.env.MODE !== 'demo' ? 'live' : 'demo'
export const OFFLINE_DAYS_DEFAULT = 14   // how long a phone may sign in offline after its last online sign-in
export const API_FUNCTIONS = ['aw_submit_count', 'aw_enter_dhis2', 'aw_submit_check', 'aw_resolve_difference', 'aw_assign_task',
  'aw_save_visit', 'aw_send_card', 'aw_acknowledge', 'aw_admin_save_place', 'aw_admin_invite', 'aw_admin_set_active',
  'aw_admin_lock_baseline', 'aw_admin_settings', 'aw_pull']
