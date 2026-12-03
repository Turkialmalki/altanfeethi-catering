import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Hand, ChefHat, AlertTriangle, LogOut, UserCheck, Plane, Timer, Ban, Users, Plus, ShieldAlert } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime, useNow } from '../../lib/hooks'
import { fmtTime, minsSince, money, fmtDateTime } from '../../lib/format'
import { Badge, Button, Card, Field, Modal, PageHeader, Progress, Select, Stat, Table, Tabs, Td, Input, cx } from '../../components/ui'

/** Catering Portal — live service: waiter calls (view), lounge orders vs the 45-minute rule, escalations, open orders after check-out, check-ins. */
export default function Service() {
  const { t, lang, pick } = useI18n()
  useNow(15000)
  const lounges = useQuery<any[]>(() => supabase.from('lounges').select('id, name_ar, name_en, terminal_id').order('code'))
  const lids = (lounges.data || []).map((l) => l.id)
  const key = lids.join(',')
  const calls = useQuery<any[]>(() => lids.length ? supabase.from('waiter_requests').select('id, number, status, created_at, accepted_at, reminded_at, escalated_at, routed_to, source, lounge_id, dining_tables(label), zones(name_ar, name_en), clients(name), accepted:profiles!waiter_requests_accepted_by_fkey(full_name)')
    .in('lounge_id', lids).gte('created_at', new Date(Date.now() - 12 * 3600e3).toISOString()).order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }) as any, [key])
  const orders = useQuery<any[]>(() => lids.length ? supabase.from('orders').select('id, number, status, created_at, escalated_at, table_label, source, total, lounge_id, client_id, zones(name_ar, name_en), clients(name), assignee:profiles!orders_assigned_to_fkey(full_name)')
    .in('lounge_id', lids).not('status', 'in', '(served,completed,cancelled)').order('created_at') : Promise.resolve({ data: [], error: null }) as any, [key])
  const after = useQuery<any[]>(() => supabase.rpc('open_orders_checked_out'))
  const alerts = useQuery<any[]>(() => supabase.from('request_alerts').select('id, kind, ref_id, reason, sent_at, accepted_at, profiles(full_name, role)').in('reason', ['reminder', 'handover']).order('sent_at', { ascending: false }).limit(30))
  const cases = useQuery<any[]>(() => supabase.from('hayak_cases').select('*').order('created_at', { ascending: false }).limit(50))
  useRealtime(['waiter_requests', 'orders', 'request_alerts', 'checkins', 'hayak_cases'], () => { calls.refetch(); orders.refetch(); after.refetch(); alerts.refetch(); cases.refetch() }, 'service')
  const [tab, setTab] = useState<'live' | 'checkout' | 'esc' | 'checkins'>('live')
  const st = useQuery<any>(() => supabase.from('settings').select('order_escalate_min, waiter_reminder_min, waiter_escalate_min').eq('id', 1).single())
  const lim = st.data?.order_escalate_min || 45
  const activeCalls = (calls.data || []).filter((c) => ['requested', 'accepted', 'on_the_way'].includes(c.status))
  const late = (orders.data || []).filter((o) => minsSince(o.created_at) >= lim)
  const lname = (id: string) => pick((lounges.data || []).find((l) => l.id === id), 'name')
  const ref = useMemo(() => {
    const m = new Map<string, string>()
    ;(calls.data || []).forEach((c) => m.set(c.id, `${c.number} · ${c.dining_tables?.label}`))
    ;(orders.data || []).forEach((o) => m.set(o.id, `${o.number} · ${o.table_label}`))
    return m
  }, [calls.data, orders.data])
  const cancel = async (id: string) => {
    const { error } = await supabase.rpc('set_order_status', { p_order: id, p_status: 'cancelled' })
    if (error) toast.error(t(errKey(error))); else { toast.success(t('order_cancelled_guest_notified')); after.refetch(); orders.refetch() }
  }

  return (
    <div>
      <PageHeader title={t('nav_service')} sub={t('service_sub')} actions={<>
        <Tabs value={tab} onChange={setTab} items={[{ value: 'live', label: t('live_floor') }, { value: 'checkout', label: t('open_after_checkout'), count: after.data?.length }, { value: 'esc', label: t('escalations'), count: cases.data?.length }, { value: 'checkins', label: t('checkins') }]} />
      </>} />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('active_calls')} value={activeCalls.length} icon={<Hand className="size-5" />} />
        <Stat label={t('open_lounge_orders')} value={orders.data?.length || 0} icon={<ChefHat className="size-5" />} tone="dark" />
        <Stat label={`${t('late_orders')} (≥ ${lim} ${t('minutes')})`} value={late.length} icon={<Timer className="size-5" />} tone={late.length ? 'danger' : 'success'} />
        <Stat label={t('open_after_checkout')} value={after.data?.length || 0} icon={<LogOut className="size-5" />} tone={after.data?.length ? 'warning' : 'success'} />
      </div>

      {tab === 'live' && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card>
            <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-3.5 font-semibold"><Hand className="size-4 text-copper-600" />{t('waiter_calls')}<Badge>{t('view_only')}</Badge></div>
            <div className="divide-y divide-ink-100">
              {(calls.data || []).slice(0, 14).map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                  <span className={cx('grid size-11 place-items-center rounded-xl text-sm font-bold', c.status === 'requested' ? 'bg-copper-500 text-white' : c.status === 'completed' ? 'bg-success-100 text-success-600' : c.status === 'cancelled' ? 'bg-ink-100 text-ink-400' : 'bg-info-100 text-info-600')}>{c.dining_tables?.label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium"><span className="num">{c.number}</span>· {c.clients?.name}</div>
                    <div className="truncate text-xs text-ink-500">{lname(c.lounge_id)} · {pick(c.zones, 'name')} · {fmtTime(c.created_at, lang)}{c.accepted?.full_name && ` · ${c.accepted.full_name}`}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={c.status === 'requested' ? 'warning' : c.status === 'completed' ? 'success' : c.status === 'cancelled' ? 'neutral' : 'info'}>{t(`wr_${c.status}`)}</Badge>
                    <div className="flex gap-1">{c.routed_to === 'hayak' && <Badge tone="danger">HAYAK</Badge>}{c.escalated_at && <Badge tone="danger">{t('escalated')}</Badge>}</div>
                  </div>
                </div>
              ))}
              {calls.data?.length === 0 && <div className="p-8 text-center text-sm text-ink-400">{t('empty')}</div>}
            </div>
          </Card>
          <Card>
            <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-3.5 font-semibold"><ChefHat className="size-4 text-copper-600" />{t('open_lounge_orders')}<span className="ms-auto text-xs font-normal text-ink-500">{t('rule_45').replace('{n}', String(lim))}</span></div>
            <div className="divide-y divide-ink-100">
              {(orders.data || []).map((o) => {
                const m = minsSince(o.created_at)
                return (
                  <div key={o.id} className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-sm font-bold text-white">{o.table_label}</span>
                      <div className="min-w-0 flex-1"><div className="text-sm font-medium"><span className="num">{o.number}</span> · {o.clients?.name}</div><div className="truncate text-xs text-ink-500">{lname(o.lounge_id)} · {pick(o.zones, 'name')} · {o.assignee?.full_name || t('unassigned')}</div></div>
                      <Badge tone={o.status === 'ready' ? 'success' : o.status === 'pending' ? 'warning' : 'info'}>{t(`gst_${o.status}`)}</Badge>
                    </div>
                    <div className="mt-2 flex items-center gap-2"><Progress value={(m / lim) * 100} tone={m >= lim ? 'danger' : m >= lim * 0.7 ? 'warning' : 'success'} /><span className={cx('w-14 text-end text-xs num', m >= lim ? 'font-semibold text-danger-600' : 'text-ink-500')}>{m} {t('minutes')}</span>{o.escalated_at && <ShieldAlert className="size-4 text-danger-600" />}</div>
                  </div>
                )
              })}
              {orders.data?.length === 0 && <div className="p-8 text-center text-sm text-ink-400">{t('all_clear')}</div>}
            </div>
          </Card>
        </div>
      )}

      {tab === 'checkout' && (
        <Card>
          <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-3.5 text-sm text-ink-500"><AlertTriangle className="size-4 text-warning-600" />{t('open_after_checkout_hint')}</div>
          <Table head={[t('order'), t('guest'), t('table'), t('status'), t('placed'), t('total'), '']}>
            {(after.data || []).map((o) => (
              <tr key={o.id}>
                <Td className="font-medium num">{o.number}</Td><Td><ClientName id={o.client_id} /></Td><Td>{o.table_label}</Td>
                <Td><Badge tone="warning">{t(`gst_${o.status}`)}</Badge></Td><Td className="num">{fmtDateTime(o.created_at, lang)}</Td><Td className="num">{money(o.total, lang)}</Td>
                <Td><Button size="sm" variant="danger" icon={<Ban className="size-4" />} onClick={() => cancel(o.id)}>{t('cancel_order')}</Button></Td>
              </tr>
            ))}
          </Table>
          {after.data?.length === 0 && <div className="p-10 text-center text-sm text-ink-400">{t('all_clear')}</div>}
        </Card>
      )}

      {tab === 'esc' && (
        <div className="space-y-5">
          <Card>
            <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-3.5"><ShieldAlert className="size-4 text-danger-600" /><span className="font-semibold">{t('hayak_cases')}</span><Badge>{t('view_only')}</Badge><span className="ms-auto text-xs text-ink-500">{t('escalations_hint')}</span></div>
            <Table head={[t('time'), t('hayak_case'), t('reason'), t('reference'), t('table'), t('assigned_to'), 'SLA', t('status')]}>
              {(cases.data || []).map((c) => (
                <tr key={c.id}>
                  <Td className="num">{fmtTime(c.created_at, lang)}</Td><Td className="font-semibold num">{c.case_number}</Td>
                  <Td><Badge tone={c.reason === 'no_waiter_on_shift' || c.reason === 'shift_ended_no_waiter' ? 'warning' : 'danger'}>{t(`hr_${c.reason}`)}</Badge></Td>
                  <Td className="num">{c.reference}</Td><Td>{c.table_label}</Td><Td>{t('terminal_manager')}</Td><Td className="text-xs text-ink-500">{t('hayak_sla')}</Td>
                  <Td><Badge tone="info" dot>{t('sent_to_hayak')}</Badge></Td>
                </tr>
              ))}
            </Table>
            {cases.data?.length === 0 && <div className="p-8 text-center text-sm text-ink-400">{t('empty')}</div>}
          </Card>
          <Card>
            <div className="border-b border-ink-100 px-5 py-3.5 font-semibold">{t('reminders_handover')}</div>
            <Table head={[t('time'), t('type'), t('reason'), t('reference'), t('sent_to'), t('accepted_at')]}>
              {(alerts.data || []).map((a) => (
                <tr key={a.id}>
                  <Td className="num">{fmtTime(a.sent_at, lang)}</Td>
                  <Td>{a.kind === 'order' ? <span className="inline-flex items-center gap-1"><ChefHat className="size-3.5" />{t('food_order')}</span> : <span className="inline-flex items-center gap-1"><Hand className="size-3.5" />{t('waiter_call')}</span>}</Td>
                  <Td><Badge tone={a.reason === 'handover' ? 'info' : 'neutral'}>{t(`reason_${a.reason}`)}</Badge></Td>
                  <Td className="num">{ref.get(a.ref_id) || '—'}</Td>
                  <Td>{a.profiles?.full_name}</Td>
                  <Td className="num">{a.accepted_at ? fmtTime(a.accepted_at, lang) : '—'}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}

      {tab === 'checkins' && <Checkins lounges={lounges.data || []} />}
    </div>
  )
}

function ClientName({ id }: { id: string }) {
  const q = useQuery<any>(() => supabase.from('clients').select('name').eq('id', id).single(), [id])
  return <>{q.data?.name || '—'}</>
}

/** CRM check-in mirror (for the demo): who is checked in where; catering opens only for them. */
function Checkins({ lounges }: { lounges: any[] }) {
  const { t, lang, pick } = useI18n()
  const ci = useQuery<any[]>(() => supabase.from('checkins').select('id, flight, checked_in_at, checked_out_at, lounge_id, clients(id, name, fr_number, phone, is_member, member_tier)').order('checked_in_at', { ascending: false }).limit(40))
  const clients = useQuery<any[]>(() => supabase.from('clients').select('id, name, phone, fr_number').eq('client_type', 'individual').order('name'))
  useRealtime(['checkins'], () => ci.refetch(), 'ci')
  const [add, setAdd] = useState<any>(null)
  const out = async (id: string) => { const { error } = await supabase.rpc('checkout_guest', { p_checkin: id }); if (error) toast.error(t(errKey(error))); else toast.success(t('checked_out')) }
  const save = async () => { const { error } = await supabase.rpc('checkin_guest', { p_client: add.client, p_lounge: add.lounge, p_flight: add.flight || '' }); if (error) return toast.error(t(errKey(error))); toast.success(t('checked_in')); setAdd(null) }
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3.5"><div className="flex items-center gap-2 text-sm text-ink-500"><Users className="size-4" />{t('checkins_hint')} <Badge tone="warning">{t('demo_only')}</Badge></div>
        <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setAdd({ client: clients.data?.[0]?.id, lounge: lounges[0]?.id, flight: '' })}>{t('check_in_guest')}</Button></div>
      <Table head={[t('guest'), 'FR', t('phone'), t('lounge'), t('flight'), t('checked_in'), t('status'), '']}>
        {(ci.data || []).filter((c) => lounges.some((l) => l.id === c.lounge_id)).map((c) => (
          <tr key={c.id}>
            <Td className="font-medium">{c.clients?.name}{c.clients?.is_member && <Badge tone="dark" className="ms-2">{c.clients.member_tier}</Badge>}</Td>
            <Td className="num">{c.clients?.fr_number || '—'}</Td><Td className="num">{c.clients?.phone}</Td>
            <Td>{pick(lounges.find((l) => l.id === c.lounge_id), 'name')}</Td><Td className="num"><Plane className="me-1 inline size-3.5 text-ink-400" />{c.flight || '—'}</Td>
            <Td className="num">{fmtTime(c.checked_in_at, lang)}</Td>
            <Td>{c.checked_out_at ? <Badge>{t('checked_out')} · {fmtTime(c.checked_out_at, lang)}</Badge> : <Badge tone="success" dot>{t('in_lounge')}</Badge>}</Td>
            <Td>{!c.checked_out_at && <Button size="sm" variant="ghost" icon={<LogOut className="size-3.5" />} onClick={() => out(c.id)}>{t('check_out')}</Button>}</Td>
          </tr>
        ))}
      </Table>
      {add && (
        <Modal open onClose={() => setAdd(null)} title={t('check_in_guest')} footer={<Button icon={<UserCheck className="size-4" />} onClick={save}>{t('confirm')}</Button>}>
          <div className="space-y-4">
            <Field label={t('guest')}><Select value={add.client} onChange={(e) => setAdd({ ...add, client: e.target.value })}>{(clients.data || []).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</Select></Field>
            <Field label={t('lounge')}><Select value={add.lounge} onChange={(e) => setAdd({ ...add, lounge: e.target.value })}>{lounges.map((l) => <option key={l.id} value={l.id}>{pick(l, 'name')}</option>)}</Select></Field>
            <Field label={t('flight')}><Input value={add.flight} onChange={(e) => setAdd({ ...add, flight: e.target.value })} placeholder="SV 1023" /></Field>
          </div>
        </Modal>
      )}
    </Card>
  )
}
