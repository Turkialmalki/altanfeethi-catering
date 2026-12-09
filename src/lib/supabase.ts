import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL || 'https://jqolksbjgobfbtstpxtd.supabase.co'
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_2AiqptfZidTB5JblsNX40g_eSV-yrqA'

export const supabase = createClient(url, key, {
  // Each browser tab keeps its own sign-in, so kitchen, bar, waiter and admin can run side by side in one browser.
  auth: { persistSession: true, autoRefreshToken: true, storage: typeof window !== 'undefined' ? window.sessionStorage : undefined },
  realtime: { params: { eventsPerSecond: 20 } },
})

/** Translate Postgres/RPC errors into short user-facing keys */
export function errKey(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e)
  if (m.includes('not_allowed') && !m.includes('not_allowed_terminal')) return 'err_not_allowed'
  if (m.includes('invalid_transition')) return 'err_transition'
  if (m.includes('item_unavailable')) return 'err_unavailable'
  if (m.includes('already_clocked_in')) return 'err_clocked_in'
  if (m.includes('not_clocked_in')) return 'err_not_clocked_in'
  if (m.includes('shift_conflict')) return 'err_shift_conflict'
  if (m.includes('Invalid login')) return 'err_login'
  if (m.includes('out_of_stock')) return 'err_out_of_stock'
  for (const c of ['INVALID_MOBILE', 'TOO_MANY_ATTEMPTS', 'GUEST_NOT_FOUND', 'OTP_INVALID', 'OTP_EXPIRED', 'OTP_ALREADY_USED']) if (m.includes(c)) return `err_${c}`
  const known = ['email_taken', 'invalid_email', 'terminal_required', 'cannot_change_self', 'guests_have_no_accounts', 'signup_disabled', 'table_not_found', 'lounge_not_found', 'lounge_on_foodics', 'not_checked_in', 'guest_not_verified', 'waiter_request_active', 'already_taken',
    'invalid_code', 'invalid_mobile', 'contact_not_found', 'invalid_contact', 'session_expired', 'invalid_membership_qr', 'fr_not_found', 'zone_has_tables',
    'table_has_open_orders', 'table_has_history', 'terminal_deactivate_only', 'lounge_has_zones', 'not_allowed_terminal', 'zones_required', 'invalid_shift_time',
    'waiter_inactive', 'email_taken', 'weak_password', 'empty_order']
  const k = known.find((x) => m.includes(x))
  if (k) return `err_${k}`
  if (m.includes('row-level security')) return 'err_not_allowed_terminal'
  if (m.includes('duplicate key')) return 'err_duplicate'
  return m
}
