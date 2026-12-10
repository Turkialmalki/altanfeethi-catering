// Sends one queued device notification (push_outbox), SMS (sms_outbox) or email (email_outbox, through Resend).
// Called by a database trigger right after the row is inserted, and again by a one-minute retry job.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
// VAPID keys are created here on first use and kept in the database vault; the private key never leaves the server.
let VAPID_PUBLIC: string | undefined
let VAPID_PRIVATE: string | undefined
async function ensureVapid() {
  if (VAPID_PUBLIC && VAPID_PRIVATE) return
  const { data } = await sb.rpc('dispatch_config')
  if (data?.vapid_public && data?.vapid_private) { VAPID_PUBLIC = data.vapid_public; VAPID_PRIVATE = data.vapid_private }
  else {
    const k = webpush.generateVAPIDKeys()
    const { error } = await sb.rpc('dispatch_store_vapid', { p_public: k.publicKey, p_private: k.privateKey })
    if (error) throw error
    const again = await sb.rpc('dispatch_config')   // another instance may have won the race
    VAPID_PUBLIC = again.data?.vapid_public; VAPID_PRIVATE = again.data?.vapid_private
  }
  webpush.setVapidDetails('mailto:support@altanfeethi.com.sa', VAPID_PUBLIC!, VAPID_PRIVATE!)
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function sendPush(id: number) {
  // claim the row so a retry never sends twice
  const { data: row } = await sb.from('push_outbox').update({ status: 'sending' }).eq('id', id).eq('status', 'pending').select().maybeSingle()
  if (!row) return { skipped: true }
  await ensureVapid()
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) { await sb.from('push_outbox').update({ status: 'failed', error: 'vapid_not_configured' }).eq('id', id); return { error: 'vapid' } }
  const q = sb.from('push_subscriptions').select('*')
  const { data: subs } = row.profile_id ? await q.eq('profile_id', row.profile_id) : await q.eq('client_id', row.client_id)
  const payload = JSON.stringify({ title_ar: row.title_ar, body_ar: row.body_ar, title_en: row.title_en, body_en: row.body_en, link: row.link || '/', tag: row.tag })
  let ok = 0; const errors: string[] = []
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' })
      ok++
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subscriptions').delete().eq('id', s.id)  // device unsubscribed
      else errors.push(String(e?.statusCode || e?.message || e))
    }
  }
  await sb.from('push_outbox').update({ status: ok ? 'sent' : errors.length ? 'failed' : 'no_devices', devices: ok, error: errors.join('; ') || null, sent_at: new Date().toISOString() }).eq('id', id)
  return { devices: ok }
}

// SMS providers: Unifonic (Saudi), Taqnyat (Saudi) or Twilio. With none configured the message is logged as "simulated".
async function sendSmsVia(phone: string, body: string): Promise<{ provider: string; id?: string }> {
  const intl = phone.replace(/^0/, '966')
  const unifonic = Deno.env.get('UNIFONIC_APP_SID')
  const taqnyat = Deno.env.get('TAQNYAT_BEARER')
  const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID')
  const sender = Deno.env.get('SMS_SENDER') || 'ALTANFEETHI'
  if (unifonic) {
    const r = await fetch('https://el.cloud.unifonic.com/rest/SMS/messages', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ AppSid: unifonic, SenderID: sender, Recipient: intl, Body: body }) })
    const j = await r.json(); if (!r.ok || j.success === false || j.success === 'false') throw new Error(j.message || `unifonic_${r.status}`)
    return { provider: 'unifonic', id: String(j.data?.MessageID ?? '') }
  }
  if (taqnyat) {
    const r = await fetch('https://api.taqnyat.sa/v1/messages', { method: 'POST', headers: { Authorization: `Bearer ${taqnyat}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipients: [intl], body, sender }) })
    const j = await r.json(); if (!r.ok) throw new Error(j.message || `taqnyat_${r.status}`)
    return { provider: 'taqnyat', id: String(j.messageId ?? '') }
  }
  if (twilioSid) {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, { method: 'POST',
      headers: { Authorization: 'Basic ' + btoa(`${twilioSid}:${Deno.env.get('TWILIO_AUTH_TOKEN')}`), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: '+' + intl, From: Deno.env.get('TWILIO_FROM') || sender, Body: body }) })
    const j = await r.json(); if (!r.ok) throw new Error(j.message || `twilio_${r.status}`)
    return { provider: 'twilio', id: j.sid }
  }
  return { provider: 'simulated' }
}

async function sendSms(id: number) {
  const { data: row } = await sb.from('sms_outbox').update({ status: 'sending' }).eq('id', id).eq('status', 'pending').select().maybeSingle()
  if (!row) return { skipped: true }
  try {
    const r = await sendSmsVia(row.phone, row.body)
    await sb.from('sms_outbox').update({ status: r.provider === 'simulated' ? 'simulated' : 'sent', provider: r.provider, provider_id: r.id || null, sent_at: new Date().toISOString() }).eq('id', id)
    return r
  } catch (e: any) {
    await sb.from('sms_outbox').update({ status: 'failed', error: String(e?.message || e) }).eq('id', id)
    return { error: String(e?.message || e) }
  }
}

// Email through Resend. Until RESEND_API_KEY is set (and the sending domain is verified) mails wait in the outbox.
async function sendEmail(id: number) {
  const { data: row } = await sb.from('email_outbox').update({ status: 'sending' }).eq('id', id).in('status', ['queued', 'waiting_domain']).select().maybeSingle()
  if (!row) return { skipped: true }
  const key = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('EMAIL_FROM') || 'ALTANFEETHI Cuisine <cuisine@altanfeethi.com.sa>'
  const mark = async (status: string, extra: Record<string, unknown> = {}) => {
    await sb.from('email_outbox').update({ status, ...extra }).eq('id', id)
    if (row.kind === 'feedback' && row.ref) await sb.from('feedback_requests').update({ status: status === 'sent' ? 'sent' : status === 'waiting_domain' ? 'waiting_domain' : 'failed', sent_at: status === 'sent' ? new Date().toISOString() : null, error: (extra as any).error ?? null, provider_id: (extra as any).provider_id ?? null }).eq('id', row.ref)
  }
  if (!key) { await mark('waiting_domain', { error: 'RESEND_API_KEY not set' }); return { waiting: true } }
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [row.to_email], subject: row.subject, html: row.html, text: row.text_body || undefined }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    const msg = String(j?.message || `resend_${r.status}`)
    await mark(/domain|verify/i.test(msg) ? 'waiting_domain' : 'failed', { error: msg })
    return { error: msg }
  }
  await mark('sent', { provider_id: j.id, sent_at: new Date().toISOString() })
  return { sent: j.id }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ ok: true })
  try {
    const { table, id } = await req.json()
    if (table === 'init') { await ensureVapid(); return json({ public_key: VAPID_PUBLIC }) }
    if (table === 'push_outbox') return json(await sendPush(Number(id)))
    if (table === 'sms_outbox') return json(await sendSms(Number(id)))
    if (table === 'email_outbox') return json(await sendEmail(Number(id)))
    return json({ error: 'unknown_table' }, 400)
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
