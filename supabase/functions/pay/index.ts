// HyperPay (COPYandPAY) for paid menu items.
//  guest_checkout: the guest app prices the cart on the server (wl_quote), opens a checkout and returns the widget script.
//  waiter_checkout: a waiter takes payment for a waiter order on their screen (amount = the order's total due).
//  status: after the widget returns, the result is read from HyperPay on the server and recorded.
// Credentials default to the public OPPWA sandbox; set HYPERPAY_* secrets for the real merchant account.
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const HOST = Deno.env.get('HYPERPAY_HOST') || 'https://eu-test.oppwa.com'
const ENTITY = Deno.env.get('HYPERPAY_ENTITY_ID') || '8a8294174b7ecb28014b9699220015ca'
const TOKEN = Deno.env.get('HYPERPAY_ACCESS_TOKEN') || 'OGE4Mjk0MTc0YjdlY2IyODAxNGI5Njk5MjIwMDE1Y2N8c3k2S0pzVDg='
const CURRENCY = Deno.env.get('HYPERPAY_CURRENCY') || 'SAR'
const TEST_MODE = Deno.env.get('HYPERPAY_TEST_MODE') ?? 'EXTERNAL'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
// successful and pending-review result codes from the OPPWA result code list
const OK = /^(000\.000\.|000\.100\.1|000\.[36])/
const OK_REVIEW = /^(000\.400\.0[^3]|000\.400\.100)/

async function createCheckout(amount: number, ref: string, extra: Record<string, string> = {}) {
  const body = new URLSearchParams({ entityId: ENTITY, amount: amount.toFixed(2), currency: CURRENCY, paymentType: 'DB', merchantTransactionId: ref, ...extra })
  if (TEST_MODE) body.set('testMode', TEST_MODE)
  const r = await fetch(`${HOST}/v1/checkouts`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body })
  const j = await r.json()
  if (!j.id) throw new Error(`hyperpay: ${j.result?.code} ${j.result?.description}`)
  return { checkout_id: j.id as string, code: j.result?.code as string }
}

async function readStatus(checkoutId: string) {
  const r = await fetch(`${HOST}/v1/checkouts/${encodeURIComponent(checkoutId)}/payment?entityId=${ENTITY}`, { headers: { Authorization: `Bearer ${TOKEN}` } })
  const j = await r.json()
  const code: string = j.result?.code || ''
  return { code, description: j.result?.description as string, paid: OK.test(code) || OK_REVIEW.test(code), pending: /^000\.200/.test(code), brand: j.paymentBrand, last4: j.card?.last4Digits }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const b = await req.json()
    const widget = (id: string) => `${HOST}/v1/paymentWidgets.js?checkoutId=${encodeURIComponent(id)}`

    if (b.action === 'probe') {
      const c = await createCheckout(1, crypto.randomUUID())
      return json({ ok: true, host: HOST, currency: CURRENCY, ...c })
    }

    if (b.action === 'guest_checkout') {
      const { data: q, error } = await sb.rpc('wl_quote', { p_token: b.token, p: { items: b.items || [] } })
      if (error) return json({ error: error.message }, 400)
      if (!(Number(q.total) > 0)) return json({ error: 'nothing_to_pay' }, 400)
      const id = crypto.randomUUID()
      const c = await createCheckout(Number(q.total), id, b.email ? { 'customer.email': String(b.email) } : {})
      const { error: e2 } = await sb.from('hp_payments').insert({ id, checkout_id: c.checkout_id, kind: 'guest', session_token: b.token, client_id: q.client_id, amount: q.total, currency: CURRENCY })
      if (e2) return json({ error: e2.message }, 500)
      return json({ payment_id: id, checkout_id: c.checkout_id, widget: widget(c.checkout_id), amount: q.amount, vat: q.vat, total: q.total, currency: CURRENCY, test: HOST.includes('test') })
    }

    if (b.action === 'waiter_checkout') {
      const auth = req.headers.get('authorization') || ''
      const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
      const { data: u } = await user.auth.getUser()
      if (!u?.user) return json({ error: 'not_allowed' }, 401)
      const { data: prof } = await sb.from('profiles').select('role').eq('id', u.user.id).single()
      if (!prof || !['waiter', 'manager', 'admin'].includes(prof.role)) return json({ error: 'not_allowed' }, 403)
      const { data: o } = await sb.from('orders').select('id, number, total_due, payment_status, client_id').eq('id', b.order_id).single()
      if (!o || o.payment_status !== 'pending' || !(Number(o.total_due) > 0)) return json({ error: 'nothing_to_pay' }, 400)
      const id = crypto.randomUUID()
      const c = await createCheckout(Number(o.total_due), id)
      await sb.from('hp_payments').insert({ id, checkout_id: c.checkout_id, kind: 'waiter', client_id: o.client_id, order_id: o.id, amount: o.total_due, currency: CURRENCY, created_by: u.user.id })
      return json({ payment_id: id, checkout_id: c.checkout_id, widget: widget(c.checkout_id), total: o.total_due, currency: CURRENCY, test: HOST.includes('test') })
    }

    if (b.action === 'status') {
      const { data: p } = await sb.from('hp_payments').select('*').or(`id.eq.${b.payment_id || '00000000-0000-0000-0000-000000000000'},checkout_id.eq.${b.checkout_id || '-'}`).maybeSingle()
      if (!p) return json({ error: 'not_found' }, 404)
      if (p.status === 'paid') return json({ status: 'paid', payment_id: p.id, order_id: p.order_id })
      const s = await readStatus(p.checkout_id)
      if (s.pending) return json({ status: 'pending', code: s.code })
      const status = s.paid ? 'paid' : 'failed'
      await sb.from('hp_payments').update({ status, result_code: s.code, result_desc: s.description, paid_at: s.paid ? new Date().toISOString() : null }).eq('id', p.id)
      // a waiter payment closes the order's payment straight away
      if (s.paid && p.kind === 'waiter' && p.order_id) {
        await sb.from('orders').update({ payment_status: 'paid', payment_method: 'hyperpay', payment_ref: p.checkout_id, paid_at: new Date().toISOString() }).eq('id', p.order_id).eq('payment_status', 'pending')
      }
      return json({ status, payment_id: p.id, code: s.code, description: s.description, brand: s.brand, last4: s.last4 })
    }

    return json({ error: 'unknown_action' }, 400)
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500)
  }
})
