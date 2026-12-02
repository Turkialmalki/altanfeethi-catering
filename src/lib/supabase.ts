import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL || 'https://jqolksbjgobfbtstpxtd.supabase.co'
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_2AiqptfZidTB5JblsNX40g_eSV-yrqA'

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
  realtime: { params: { eventsPerSecond: 20 } },
})

/** Translate Postgres/RPC errors into short user-facing keys */
export function errKey(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e)
  if (m.includes('not_allowed')) return 'err_not_allowed'
  if (m.includes('invalid_transition')) return 'err_transition'
  if (m.includes('item_unavailable')) return 'err_unavailable'
  if (m.includes('already_clocked_in')) return 'err_clocked_in'
  if (m.includes('not_clocked_in')) return 'err_not_clocked_in'
  if (m.includes('shift_conflict')) return 'err_shift_conflict'
  if (m.includes('Invalid login')) return 'err_login'
  if (m.includes('out_of_stock')) return 'err_out_of_stock'
  return m
}
