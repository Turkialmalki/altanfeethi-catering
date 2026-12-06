import { useState } from 'react'
import { toast } from 'sonner'
import { Send, RotateCcw, CloudOff, Cloud, Link2, Download, ShieldCheck, History, Play, Database, ArrowLeftRight, Copy } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime } from '../../lib/hooks'
import FacadeMonitor from './FacadeMonitor'
import { fmtDateTime, fmtTime } from '../../lib/format'
import { Badge, Button, Card, Field, Input, PageHeader, Select, Stat, Table, Tabs, Td, Toggle, cx } from '../../components/ui'

/** Integration with ALTANFEETHI: pushed events (idempotent, order-safe), CRM records, Foodics id mapping, API contract, reporting feed and audit. */
export default function Integration() {
  const { t, lang } = useI18n()
  const [tab, setTab] = useState<'facade' | 'events' | 'api' | 'mapping' | 'reports' | 'messages' | 'audit'>('facade')
  return (
    <div>
      <PageHeader title={t('nav_integration')} sub={t('integration_sub')} actions={<Tabs value={tab} onChange={setTab} items={[
        { value: 'facade', label: lang === 'ar' ? 'بديل Foodics' : 'Foodics facade' }, { value: 'events', label: t('pushed_events') }, { value: 'api', label: t('api_contract') }, { value: 'mapping', label: t('id_mapping') }, { value: 'reports', label: t('reporting_feed') }, { value: 'messages', label: t('sms_push') }, { value: 'audit', label: t('audit_log') },
      ]} />} />
      {tab === 'events' && <Events />}
      {tab === 'api' && <ApiContract />}
      {tab === 'mapping' && <Mapping />}
      {tab === 'reports' && <Reports />}
      {tab === 'facade' && <FacadeMonitor />}
      {tab === 'messages' && <Messages />}
      {tab === 'audit' && <Audit />}
    </div>
  )
}

function Events() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const ev = useQuery<any[]>(() => supabase.from('integration_events').select('*').order('id', { ascending: false }).limit(60))
  const crm = useQuery<any[]>(() => supabase.from('crm_records').select('*').order('updated_at', { ascending: false }).limit(40))
  const st = useQuery<any>(() => supabase.from('settings').select('integration_down').eq('id', 1).single())
  const key = useQuery<any>(() => supabase.rpc('integration_key_info'))
  useRealtime(['integration_events'], () => { ev.refetch(); crm.refetch() }, 'ie')
  const down = !!st.data?.integration_down
  const pending = (ev.data || []).filter((e) => !e.delivered_at).length
  const dups = (ev.data || []).reduce((s, e) => s + e.duplicates, 0)
  const ignored = (crm.data || []).reduce((s, c) => s + c.ignored_events, 0)
  const act = async (fn: string, args: any, ok: string) => { const { data, error } = await supabase.rpc(fn, args); if (error) toast.error(t(errKey(error))); else { toast.success(`${ok}${typeof data === 'string' ? ` — ${data}` : typeof data === 'number' ? ` (${data})` : ''}`); ev.refetch(); crm.refetch(); st.refetch(); key.refetch() } }
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('endpoint')} value={down ? t('unavailable') : t('healthy')} icon={down ? <CloudOff className="size-5" /> : <Cloud className="size-5" />} tone={down ? 'danger' : 'success'} />
        <Stat label={t('awaiting_delivery')} value={pending} icon={<Send className="size-5" />} tone={pending ? 'warning' : 'success'} />
        <Stat label={t('duplicates_blocked')} value={dups + ignored} icon={<ShieldCheck className="size-5" />} tone="dark" />
        <Stat label={t('crm_records')} value={crm.data?.length || 0} icon={<Database className="size-5" />} />
      </div>
      <Card className="flex flex-wrap items-center gap-3 border-success-600/30 bg-success-100/40 p-4">
        <ShieldCheck className="size-5 text-success-600" />
        <div className="me-auto text-sm"><b>{t('foodics_retired')}</b> — {t('foodics_retired_hint')}</div>
        <Badge tone="dark">HMAC-SHA256 · {t('key_version')} v{key.data?.active_version ?? '—'}</Badge>
        {profile?.role === 'admin' && <Button size="sm" variant="outline" icon={<RotateCcw className="size-4" />} onClick={() => act('rotate_integration_key', {}, t('key_rotated'))}>{t('rotate_key')}</Button>}
      </Card>
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="me-auto text-sm text-ink-500">{t('events_hint')}</div>
        {profile?.role === 'admin' && <label className="flex items-center gap-2 text-sm"><Toggle checked={down} onChange={(v) => act('set_integration_down', { p_down: v }, v ? t('endpoint_down_sim') : t('endpoint_restored'))} />{t('simulate_outage')}</label>}
        <Button size="sm" icon={<RotateCcw className="size-4" />} onClick={() => act('retry_events', {}, t('retried'))}>{t('retry_now')}</Button>
      </Card>
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <div className="border-b border-ink-100 px-5 py-3.5 font-semibold">{t('pushed_events')}</div>
          <Table head={['#', t('time'), t('entity'), t('event'), t('reference'), t('signature'), t('delivery'), '']}>
            {(ev.data || []).map((e) => (
              <tr key={e.id}>
                <Td className="text-ink-400 num">{e.id}</Td><Td className="num">{fmtTime(e.created_at, lang)}</Td>
                <Td><Badge tone={e.entity === 'order' ? 'info' : e.entity === 'waiter_request' ? 'copper' : 'danger'}>{t(`ent_${e.entity}`)}</Badge></Td>
                <Td className="font-mono text-xs">{e.status}</Td><Td className="num">{e.payload?.reference}</Td>
                <Td className="font-mono text-[10px] text-ink-400" >{e.signature ? `v${e.key_version} · ${e.signature.slice(0, 10)}…` : '—'}{e.last_error === 'signature_invalid' && <Badge tone="danger" className="ms-1">✗</Badge>}</Td>
                <Td>{e.delivered_at ? <Badge tone="success">✓ {e.attempts > 1 ? `${e.attempts}×` : ''}</Badge> : <Badge tone="warning" dot>{t('retrying')} · {e.attempts}</Badge>}{e.duplicates > 0 && <Badge className="ms-1">dup {e.duplicates}</Badge>}</Td>
                <Td>{e.delivered_at && <button onClick={() => act('replay_event', { p_event: e.id }, t('replayed'))} className="text-xs text-copper-700 hover:underline">{t('replay')}</button>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card>
          <div className="border-b border-ink-100 px-5 py-3.5 font-semibold">{t('crm_side')}</div>
          <Table head={[t('reference'), t('crm_entity'), t('status'), t('lines'), t('applied'), t('ignored')]}>
            {(crm.data || []).map((c) => (
              <tr key={c.entity_id}>
                <Td className="num">{c.reference}</Td><Td className="text-xs text-ink-500">{c.crm_entity}</Td>
                <Td><Badge tone={c.crm_status === 'Cancelled' ? 'danger' : c.crm_status === 'Completed' ? 'success' : 'info'}>{c.crm_status}</Badge></Td>
                <Td className="text-xs num">{c.lines ? `${c.lines.length} ntw_fooditem` : '—'}</Td>
                <Td className="num">{c.applied_events}</Td><Td className={cx('num', c.ignored_events > 0 && 'font-semibold text-copper-700')}>{c.ignored_events}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </div>
  )
}

const ENDPOINTS = [
  { key: 'session', label: 'CateringTools · cateringSession', fn: 'api_catering_session', args: (v: any) => ({ p_table: v.table }), needs: ['table'] },
  { key: 'categories', label: 'CateringTools · categories', fn: 'api_categories', args: () => ({}), needs: [] },
  { key: 'identify', label: 'REST api/cateringGuest/identify', fn: 'api_identify', args: (v: any) => ({ p_branch: v.table, p_mobile: v.mobile }), needs: ['table', 'mobile'] },
  { key: 'items', label: 'CateringTools · foodItems', fn: 'api_food_items', args: (v: any) => ({ p_token: v.token }), needs: ['token'] },
  { key: 'bookings', label: 'CateringTools · foodBookings', fn: 'api_food_bookings', args: (v: any) => ({ p_token: v.token }), needs: ['token'] },
  { key: 'tracker', label: 'REST api/waiterRequest/active', fn: 'api_waiter_tracker', args: (v: any) => ({ p_token: v.token }), needs: ['token'] },
  { key: 'query', label: 'Reconciliation · orders by lounge/status/date', fn: 'api_orders_query', args: (v: any) => ({ p_lounge: v.lounge, p_status: v.status || null }), needs: ['lounge'] },
] as const

const CONTRACT: [string, string, string, string][] = [
  ['Lounges', 'ALTANFEETHI reads', 'Lounge id ↔ CRM lounge (mapping table); printed in every NFC/QR link', 'table_info · api_catering_session'],
  ['Tables', 'ALTANFEETHI reads', 'Table id → table name (EN/AR), zone and lounge', 'table_info · resolve_table (Foodics ids mapped)'],
  ['Menu: categories, products, modifiers', 'ALTANFEETHI reads', 'Names EN/AR, decimal prices, calories, prep time, description, allergens, images, tags (cached 60 s)', 'api_categories · api_food_items'],
  ['Stock and availability', 'ALTANFEETHI reads', 'In / out of stock, inactive, deleted, per lounge', 'wl_menu (hidden items) · check_lounge_lines (ITEM_UNAVAILABLE)'],
  ['Create order', 'ALTANFEETHI writes', 'Dine-in order: lounge, table, items, modifiers, quantities, notes, guest contact → id + reference', 'api_create_food_order → CRM booking + ntw_fooditem lines'],
  ['Waiter request', 'ALTANFEETHI writes', 'Request for a table with guest contact → id + reference; cancel', 'wl_call_waiter · wl_cancel_waiter · api_waiter_tracker'],
  ['Order and waiter-request events', 'New solution pushes', 'Order: created, accepted, in progress, ready, delivered, closed, cancelled · Waiter request: accepted, on the way, completed, cancelled', 'integration_events (signed, once only) → CRM → guest notification'],
  ['Menu-change event', 'New solution pushes', 'Menu or stock changed → clear the cached menu', 'trg_menu_changed → event "menu:changed"'],
  ['Order query', 'ALTANFEETHI reads', 'Orders by lounge, status, date (reconciliation)', 'api_orders_query'],
  ['Reporting feed', 'New solution provides', 'Orders and waiter requests for the data warehouse', 'run_reporting_feed → dw_catering_requests (every 15 min)'],
  ['Guest verification for waiters', 'New solution calls ALTANFEETHI', 'Membership QR or FR number → verified contact', 'verify_guest'],
  ['Security and operations', 'Both', 'Credentials, authenticated events, logging, monitoring, CI/CD', 'HMAC-SHA256 signed events, rotatable keys, audit log'],
  ['Terminals, zones, tables', 'Master in the new solution', 'Create, update, deactivate / delete with rules; one table id for NFC/QR; admin per terminal', 'Catering Portal → الصالات والطاولات'],
  ['Waiters and shifts', 'Inside the new solution', 'Waiters assigned to zones per shift; only waiters on an active shift receive requests', 'Catering Portal → النُدُل والورديات'],
  ['New-request notifications', 'New solution + ALTANFEETHI', 'Kitchen display and on-shift zone waiters; escalations to HAYAK; guest confirmation (web link: page only)', 'route_request · escalate_to_hayak · guest_notify'],
]

function ApiContract() {
  const { t, pick } = useI18n()
  const lounges = useQuery<any[]>(() => supabase.from('lounges').select('id, name_ar, name_en'))
  const [ep, setEp] = useState<string>('session')
  const [v, setV] = useState<any>({ table: 'ruh-a2', mobile: '0555000222', token: '', lounge: '', status: '' })
  const [out, setOut] = useState<string>('')
  const [ms, setMs] = useState(0)
  const e = ENDPOINTS.find((x) => x.key === ep)!
  const run = async () => {
    const t0 = performance.now()
    const { data, error } = await supabase.rpc(e.fn, e.args({ ...v, lounge: v.lounge || lounges.data?.[0]?.id }))
    setMs(Math.round(performance.now() - t0))
    setOut(JSON.stringify(error ? { error: error.message } : data, null, 2))
  }
  return (
    <div className="space-y-5">
    <Card>
      <div className="border-b border-ink-100 px-5 py-3.5 font-semibold">{t('contract_15')}</div>
      <Table head={['#', t('interface'), t('direction'), t('carries'), t('served_by')]}>
        {CONTRACT.map((c, i) => <tr key={i}><Td className="text-ink-400 num">{i + 1}</Td><Td className="font-medium">{c[0]}</Td><Td className="text-xs">{c[1]}</Td><Td className="text-xs text-ink-600">{c[2]}</Td><Td className="font-mono text-[11px] text-copper-700">{c[3]}</Td></tr>)}
      </Table>
    </Card>
    <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
      <Card className="space-y-4 p-5">
        <div className="text-sm text-ink-500">{t('api_contract_hint')}</div>
        <Field label={t('endpoint')}><Select value={ep} onChange={(x) => { setEp(x.target.value); setOut('') }}>{ENDPOINTS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></Field>
        {e.needs.includes('table' as never) && <Field label="TableId / BranchId"><Input dir="ltr" value={v.table} onChange={(x) => setV({ ...v, table: x.target.value })} /></Field>}
        {e.needs.includes('mobile' as never) && <Field label="MobileNumber"><Input dir="ltr" value={v.mobile} onChange={(x) => setV({ ...v, mobile: x.target.value })} /></Field>}
        {e.needs.includes('token' as never) && <Field label="Guest token" hint={t('token_hint')}><Input dir="ltr" value={v.token} onChange={(x) => setV({ ...v, token: x.target.value })} placeholder={Object.keys(localStorage).filter((k) => k.startsWith('wl-token-')).map((k) => localStorage.getItem(k))[0] || ''} /></Field>}
        {e.needs.includes('lounge' as never) && <Field label={t('lounge')}><Select value={v.lounge} onChange={(x) => setV({ ...v, lounge: x.target.value })}>{(lounges.data || []).map((l) => <option key={l.id} value={l.id}>{pick(l, 'name')}</option>)}</Select></Field>}
        <Button className="w-full" icon={<Play className="size-4" />} onClick={() => { if (e.needs.includes('token' as never) && !v.token) { const k = Object.keys(localStorage).find((x) => x.startsWith('wl-token-')); if (k) setV({ ...v, token: localStorage.getItem(k) }) } run() }}>{t('send_request')}</Button>
      </Card>
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-ink-100 bg-ink-900 px-4 py-2.5 text-xs text-white/70"><span className="rounded bg-success-600 px-1.5 py-0.5 font-mono text-white">200</span><span className="font-mono">{e.fn}</span><span className="ms-auto num">{ms ? `${ms} ms` : ''}</span>
          {out && <button onClick={() => { navigator.clipboard?.writeText(out); toast.success(t('copied')) }}><Copy className="size-3.5" /></button>}</div>
        <pre dir="ltr" className="max-h-[560px] overflow-auto bg-ink-950 p-4 text-left font-mono text-[12px] leading-relaxed text-copper-200 scroll-thin">{out || '// …'}</pre>
      </Card>
    </div>
    </div>
  )
}

function Mapping() {
  const { t } = useI18n()
  const [ent, setEnt] = useState('table')
  const m = useQuery<any[]>(() => supabase.from('id_mappings').select('*').eq('entity', ent).order('foodics_id').limit(200), [ent])
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 p-4">
        <ArrowLeftRight className="size-5 text-copper-600" /><div className="me-auto text-sm text-ink-500">{t('mapping_hint')}</div>
        <Tabs value={ent} onChange={setEnt} items={['lounge', 'table', 'product', 'order', 'waiter_request'].map((x) => ({ value: x, label: t(`ent_${x}`) }))} />
      </div>
      <Table head={['Foodics ID', '→', t('new_id'), t('date'), '']}>
        {(m.data || []).map((x) => (
          <tr key={x.foodics_id}><Td className="font-mono text-xs">{x.foodics_id}</Td><Td className="text-ink-300">→</Td><Td className="font-mono text-xs text-ink-500">{x.new_id}</Td><Td className="text-xs">{fmtDateTime(x.created_at, 'en')}</Td>
            <Td>{ent === 'table' && <a href={`/t/${x.foodics_id}`} target="_blank" className="inline-flex items-center gap-1 text-xs text-copper-700 hover:underline"><Link2 className="size-3.5" />{t('open_old_qr')}</a>}</Td></tr>
        ))}
      </Table>
    </Card>
  )
}

function Reports() {
  const { t, lang } = useI18n()
  const runs = useQuery<any[]>(() => supabase.from('dw_feed_runs').select('*').order('id', { ascending: false }).limit(8))
  const rows = useQuery<any[]>(() => supabase.from('dw_catering_requests').select('*').order('created_at', { ascending: false }).limit(200))
  const [busy, setBusy] = useState(false)
  const run = async () => { setBusy(true); const { data, error } = await supabase.rpc('run_reporting_feed', { p_trigger: 'manual' }); setBusy(false); if (error) return toast.error(t(errKey(error))); toast.success(`${t('feed_exported')}: ${data}`); runs.refetch(); rows.refetch() }
  const csv = () => { const r = rows.data || []; if (!r.length) return; const h = Object.keys(r[0]); const body = [h.join(','), ...r.map((x) => h.map((k) => JSON.stringify(x[k] ?? '')).join(','))].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv' })); a.download = 'dw_catering_requests.csv'; a.click() }
  const orders = (rows.data || []).filter((r) => r.kind === 'order').length, calls = (rows.data || []).filter((r) => r.kind === 'waiter_request').length
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('dw_orders')} value={orders} icon={<Database className="size-5" />} />
        <Stat label={t('dw_calls')} value={calls} icon={<Database className="size-5" />} tone="dark" />
        <Stat label={t('last_run')} value={runs.data?.[0] ? fmtTime(runs.data[0].run_at, lang) : '—'} icon={<History className="size-5" />} sub={runs.data?.[0] ? `${runs.data[0].rows_loaded} · ${runs.data[0].trigger}` : ''} />
        <Stat label={t('schedule')} value="15 min" icon={<RotateCcw className="size-5" />} tone="success" />
      </div>
      <Card className="flex flex-wrap items-center gap-3 p-4"><div className="me-auto text-sm text-ink-500">{t('reporting_hint')}</div>
        <Button variant="outline" icon={<Download className="size-4" />} onClick={csv}>CSV</Button><Button loading={busy} icon={<Play className="size-4" />} onClick={run}>{t('run_feed')}</Button></Card>
      <Card>
        <Table head={[t('type'), t('reference'), t('terminal'), 'CRM', t('table'), t('status'), t('created'), t('delivered_at'), t('escalated'), 'Foodics']}>
          {(rows.data || []).slice(0, 40).map((r) => (
            <tr key={r.source_id}><Td><Badge tone={r.kind === 'order' ? 'info' : 'copper'}>{t(`ent_${r.kind}`)}</Badge></Td><Td className="num">{r.reference}</Td><Td className="text-xs">{r.terminal}</Td><Td className="text-xs num">{r.lounge_crm_id}</Td><Td>{r.table_label}</Td>
              <Td className="font-mono text-xs">{r.status}</Td><Td className="text-xs num">{fmtDateTime(r.created_at, lang)}</Td><Td className="text-xs num">{r.delivered_at ? fmtTime(r.delivered_at, lang) : '—'}</Td><Td>{r.escalated ? '⚠️' : ''}</Td><Td className="text-[10px] text-ink-400">{r.foodics_id}</Td></tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}

function Audit() {
  const { t, lang } = useI18n()
  const [ent, setEnt] = useState('all')
  const a = useQuery<any[]>(() => {
    let q = supabase.from('audit_log').select('id, action, entity, entity_id, details, created_at, profiles:actor(full_name)').in('entity', ['terminals', 'lounges', 'zones', 'dining_tables', 'shifts', 'shift_zones', 'profiles', 'terminal_admins', 'checkins', 'lounge_menu', 'integration_keys']).order('id', { ascending: false }).limit(80)
    if (ent !== 'all') q = q.eq('entity', ent)
    return q
  }, [ent])
  const diff = (d: any) => {
    const o = d?.old || {}, n = d?.new || {}
    const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => !['updated_at', 'created_at', 'id'].includes(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k]))
    return keys.slice(0, 5).map((k) => (
      <div key={k} className="text-xs"><span className="text-ink-500">{k}:</span> {d.old && <span className="text-danger-600 line-through">{String(o[k] ?? '∅').slice(0, 30)}</span>} {d.new && <span className="text-success-600">{String(n[k] ?? '∅').slice(0, 30)}</span>}</div>
    ))
  }
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 p-4"><History className="size-5 text-copper-600" /><div className="me-auto text-sm text-ink-500">{t('audit_hint')}</div>
        <Select value={ent} onChange={(e) => setEnt(e.target.value)} className="h-10 w-48">{['all', 'terminals', 'lounges', 'zones', 'dining_tables', 'shifts', 'shift_zones', 'profiles', 'checkins', 'lounge_menu'].map((x) => <option key={x} value={x}>{x === 'all' ? t('all') : x}</option>)}</Select></div>
      <Table head={[t('time'), t('user'), t('action'), t('entity'), t('change')]}>
        {(a.data || []).map((x) => (
          <tr key={x.id}><Td className="whitespace-nowrap num">{fmtDateTime(x.created_at, lang)}</Td><Td>{x.profiles?.full_name || t('system')}</Td>
            <Td><Badge tone={x.action === 'delete' ? 'danger' : x.action === 'insert' ? 'success' : 'info'}>{x.action}</Badge></Td><Td className="font-mono text-xs">{x.entity}</Td><Td>{diff(x.details)}</Td></tr>
        ))}
      </Table>
    </Card>
  )
}

/** SMS and device-notification log: what was sent to whom, through which provider, and the outcome. */
function Messages() {
  const { t, lang } = useI18n()
  const sms = useQuery<any[]>(() => supabase.from('sms_outbox').select('*').order('id', { ascending: false }).limit(60))
  const push = useQuery<any[]>(() => supabase.from('push_outbox').select('*').order('id', { ascending: false }).limit(60))
  useRealtime(['sms_outbox'], () => sms.refetch(), 'sms')
  const tone = (s: string) => (s === 'sent' ? 'success' : s === 'simulated' ? 'info' : s === 'failed' ? 'danger' : 'neutral') as any
  const simulated = (sms.data || []).some((x) => x.provider === 'simulated')
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t('sms_sent')} value={(sms.data || []).filter((x) => ['sent', 'simulated'].includes(x.status)).length} />
        <Stat label={t('push_sent')} value={(push.data || []).reduce((a, x) => a + (x.devices || 0), 0)} />
        <Stat label={t('failed')} value={[...(sms.data || []), ...(push.data || [])].filter((x) => x.status === 'failed').length} />
      </div>
      {simulated && <Card className="border-info-600/20 bg-info-100/50 p-4 text-sm text-info-600">{t('sms_simulated_hint')}</Card>}
      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-3 font-semibold">SMS</div>
        <Table head={[t('time'), t('mobile'), t('type'), t('message'), t('provider'), t('status')]}>
          {(sms.data || []).map((x) => (
            <tr key={x.id}>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(x.created_at, lang)}</Td>
              <Td><span dir="ltr" className="num">{x.phone}</span></Td>
              <Td><Badge tone="neutral">{x.kind}</Badge></Td>
              <Td className="max-w-md text-xs text-ink-600"><div className="line-clamp-2 whitespace-pre-line">{x.kind === 'otp' ? x.body.replace(/\d{4}/g, '••••') : x.body}</div></Td>
              <Td className="text-xs">{x.provider || '—'}</Td>
              <Td><Badge tone={tone(x.status)}>{x.status}</Badge>{x.error && <div className="mt-1 text-[11px] text-danger-600">{x.error}</div>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-3 font-semibold">{t('device_notifications')}</div>
        <Table head={[t('time'), t('title'), t('message'), t('devices'), t('status')]}>
          {(push.data || []).map((x) => (
            <tr key={x.id}>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(x.created_at, lang)}</Td>
              <Td className="text-sm">{lang === 'en' ? x.title_en : x.title_ar}</Td>
              <Td className="max-w-md text-xs text-ink-600">{lang === 'en' ? x.body_en : x.body_ar}</Td>
              <Td className="num">{x.devices ?? '—'}</Td>
              <Td><Badge tone={tone(x.status)}>{x.status}</Badge></Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}
