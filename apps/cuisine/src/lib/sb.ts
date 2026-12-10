import { createClient } from '@supabase/supabase-js'

export const SB_URL = import.meta.env.VITE_SUPABASE_URL || 'https://jqolksbjgobfbtstpxtd.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_2AiqptfZidTB5JblsNX40g_eSV-yrqA'

// Guests never sign in with an account: every call carries the table session token issued after the OTP.
export const sb = createClient(SB_URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })

export async function rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw error
  return data as T
}

export async function fn<T = any>(name: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${SB_URL}/functions/v1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok || j.error) throw new Error(j.error || `http_${r.status}`)
  return j as T
}

/** Short error keys for messages; Postgres raises codes like `payment_required:123.00` or `OTP_INVALID`. */
export function errCode(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e)
  const keys = ['OTP_INVALID', 'OTP_EXPIRED', 'OTP_ALREADY_USED', 'GUEST_NOT_FOUND', 'INVALID_MOBILE', 'TOO_MANY_ATTEMPTS', 'not_checked_in', 'session_expired',
    'waiter_request_active', 'item_unavailable', 'out_of_stock', 'payment_required', 'contact_not_found', 'invalid_contact', 'invalid_email', 'table_not_found',
    'lounge_not_found', 'lounge_on_foodics', 'nothing_to_pay', 'invalid_input']
  return keys.find((k) => m.includes(k)) || 'generic'
}

export type Lang = 'ar' | 'en'
export type MType = 'guest' | 'vip' | 'gvip' | 'royal'
export type Person = { id: string; name: string; membership_type: MType; relation?: string | null; checked_in?: boolean }
export type Item = {
  id: string; category_id: string; name_ar: string; name_en: string; desc_ar: string | null; desc_en: string | null; image_url: string | null
  allergens: string[] | null; tags: string[] | null; calories: number | null; featured: boolean; left: number
  is_paid: boolean; paid_price: number | null; paid_for: string[]; focus: boolean; prep_min: number | null; prep_max: number | null
}
export type Category = { id: string; name_ar: string; name_en: string; icon: string | null; course: number }
export type Menu = { categories: Category[]; items: Item[]; vat_rate: number }
export type OrderItem = { menu_item_id: string | null; image_url: string | null; name_ar: string; name_en: string; qty: number; status: string; course: number | null; notes: string | null; for_id: string | null; for: string | null; charge: number }
export type Order = {
  id: string; number: string; status: string; created_at: string; serving_order: 'sequential' | 'asap'; kitchen_accepted_at: string | null; ready_at: string | null
  served_at: string | null; rating: number | null; decline_reason: string | null; eta_at: string | null; total_due: number; payment_status: string
  feedback_token: string | null; items: OrderItem[]; waiter: string | null; prep_min: number | null; prep_max: number | null
}
export type State = {
  table_id: string; code: string; lounge: { id: string; name_ar: string; name_en: string }; terminal: { name_ar: string; name_en: string }
  me: { id: string; name: string; first_name: string; membership_type: MType; fr_number: string | null; email: string | null; member: boolean }
  prefs: { serving_order: 'sequential' | 'asap'; allergies: string[] }
  party_ids: string[]
  orders: Order[]
  waiter_request: { id: string; number: string; status: string; created_at: string; waiter: string | null } | null
  checked_in: boolean
}

/** What one portion costs this person, before VAT (0 = complimentary). */
export function priceFor(it: Pick<Item, 'is_paid' | 'paid_price' | 'paid_for'>, t: MType | undefined) {
  if (!it.is_paid || !it.paid_price) return 0
  return it.paid_for.includes('all') || it.paid_for.includes(t || 'guest') ? Number(it.paid_price) : 0
}
