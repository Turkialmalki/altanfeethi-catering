import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { ReceiptText, AlertTriangle, ChefHat, Timer, Sparkles, Hand, Siren, CalendarClock, Coffee, CookingPot, ShieldOff, Star, CheckCheck, Hourglass } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime } from '../../lib/hooks'
import { num, fmtDateTime, fmtDate, hijri } from '../../lib/format'
import { Badge, Card, Stat, statusTone, Skeleton, Empty, cx } from '../../components/ui'

type Stats = Record<string, any>
const secs = (s: number, t: (k: string) => string) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} ${t('minutes')}` : `${Math.round(s)} ${t('seconds')}`)

/** Catering portal dashboard: live service figures only — no income, currency or other money values. */
export default function Dashboard() {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const s = useQuery<Stats>(() => supabase.rpc('catering_dashboard'))
  const live = useQuery<any[]>(() => supabase.from('orders').select('id, number, status, table_label, created_at, channel, kitchen_late, guest_verified_by').in('status', ['pending', 'confirmed', 'preparing', 'ready']).order('created_at', { ascending: false }).limit(8))
  const low = useQuery<any[]>(() => supabase.from('v_inventory_status').select('id, name_ar, name_en, qty_on_hand, reorder_level, unit, stock_state').neq('stock_state', 'ok').limit(6))
  useRealtime(['orders', 'waiter_requests', 'inventory_items'], () => { s.refetch(); live.refetch(); low.refetch() }, 'dash')

  const d = s.data
  const series = (d?.orders_series || []).map((x: any) => ({ d: new Date(x.d).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' }), orders: Number(x.orders), calls: Number(x.calls) }))
  const maxTop = Math.max(1, ...(d?.top_items || []).map((x: any) => Number(x.qty)))

  return (
    <div className="space-y-6">
      <div className="hero-dark relative overflow-hidden rounded-3xl p-7 text-white">
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="text-sm text-white/55">{fmtDate(new Date(), lang)} · {hijri(new Date())}</div>
            <h1 className="mt-2 text-3xl font-semibold">{t('greeting')}، {profile?.full_name.split(' ')[0]} <Sparkles className="inline size-6 text-copper-400" /></h1>
            <p className="mt-2 text-white/60">{t('dash_service_sub')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="glass rounded-2xl px-5 py-3"><div className="text-xs text-white/55">{t('dash_active_orders')}</div><div className="mt-1 text-2xl font-semibold num">{d ? d.active_orders : '…'}</div></div>
            <div className="glass rounded-2xl px-5 py-3"><div className="text-xs text-white/55">{t('dash_open_calls')}</div><div className="mt-1 text-2xl font-semibold num">{d ? d.open_calls : '…'}</div></div>
            <div className={cx('glass rounded-2xl px-5 py-3', d?.awaiting_accept > 0 && 'ring-2 ring-copper-400')}><div className="text-xs text-white/55">{t('dash_awaiting_accept')}</div><div className="mt-1 text-2xl font-semibold num brand-text">{d ? d.awaiting_accept : '…'}</div></div>
          </div>
        </div>
        <div className="pointer-events-none absolute -top-24 -end-16 size-72 rounded-full border border-copper-500/25" />
        <div className="pointer-events-none absolute -top-10 -end-2 size-44 rounded-full border border-copper-500/20" />
      </div>

      {!d ? <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div> : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label={t('d_orders_today')} value={num(d.orders_today, lang)} sub={`${d.served_today} ${t('dash_served')} · ${d.cancelled_today} ${t('dash_cancelled')}`} icon={<ReceiptText className="size-5" />} />
          <Stat label={t('dash_avg_accept')} value={secs(d.avg_accept_sec, t)} sub={`${d.kitchen_late_today} ${t('dash_late_accept')}`} icon={<Hourglass className="size-5" />} tone={d.kitchen_late_today > 0 ? 'warning' : 'success'} />
          <Stat label={t('d_avg_prep')} value={`${num(d.avg_prep_min, lang, 1)} ${t('minutes')}`} icon={<Timer className="size-5" />} tone="dark" />
          <Stat label={t('dash_escalations')} value={num(d.escalations_today, lang)} icon={<Siren className="size-5" />} tone={d.escalations_today > 0 ? 'danger' : 'success'} />
          <Stat label={t('dash_calls_today')} value={num(d.calls_today, lang)} sub={`${t('dash_avg')} ${secs(d.avg_call_accept_sec, t)} · ${d.calls_late_today} ${t('dash_late_accept')}`} icon={<Hand className="size-5" />} />
          <Stat label={t('dash_bypassed')} value={num(d.bypassed_today, lang)} icon={<ShieldOff className="size-5" />} tone={d.bypassed_today > 0 ? 'warning' : 'dark'} />
          <Stat label={t('dash_now_kitchen_bar')} value={<span className="inline-flex items-center gap-3"><span className="inline-flex items-center gap-1"><CookingPot className="size-4 text-copper-600" />{d.by_device?.kitchen ?? 0}</span><span className="inline-flex items-center gap-1"><Coffee className="size-4 text-copper-600" />{d.by_device?.bar ?? 0}</span></span>} icon={<ChefHat className="size-5" />} tone="dark" />
          <Stat label={t('dash_rating')} value={d.rating_today ? `${num(d.rating_today, lang, 1)} / 5` : '—'} sub={`${d.expiring?.length || 0} ${t('dash_expiring_short')} · ${d.low_stock} ${t('d_low_stock')}`} icon={<Star className="size-5" />} tone="success" />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-6 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between"><h3 className="font-semibold">{t('dash_activity_14')}</h3></div>
          <div className="h-72" dir="ltr">
            {!d ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer>
                <BarChart data={series} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} barGap={2}>
                  <CartesianGrid stroke="#eff0f1" vertical={false} />
                  <XAxis dataKey="d" tick={{ fontSize: 11, fill: '#6b7680' }} axisLine={false} tickLine={false} reversed={lang === 'ar'} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6b7680' }} axisLine={false} tickLine={false} width={32} orientation={lang === 'ar' ? 'right' : 'left'} />
                  <Tooltip cursor={{ fill: '#F5EAE7' }} contentStyle={{ borderRadius: 12, border: '1px solid #eff0f1' }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="orders" name={t('orders')} fill="#A25436" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="calls" name={t('waiter_calls')} fill="#1C252C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <ExpiryCard d={d} />
      </div>

      <WaiterPerformance />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
            <h3 className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full bg-success-600 animate-pulse" />{t('d_live_orders')}</h3>
            <Link to="/admin/orders" className="text-xs text-copper-700 hover:underline">{t('nav_orders')}</Link>
          </div>
          <div className="divide-y divide-ink-100">
            {(live.data || []).map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 px-6 py-3 text-sm">
                <div className="min-w-0"><div className="flex items-center gap-1.5 font-medium num">{o.number}{o.kitchen_late && <LateIcon />}{o.guest_verified_by === 'bypass' && <ShieldOff className="size-3.5 text-warning-600" />}</div><div className="text-xs text-ink-500">{o.table_label || t(`ch_${o.channel}`)} · {fmtDateTime(o.created_at, lang)}</div></div>
                <Badge tone={statusTone(o.status)} dot>{t(`st_${o.status}`)}</Badge>
              </div>
            ))}
            {live.data?.length === 0 && <Empty icon={<ChefHat className="size-6" />} text={t('kds_empty')} />}
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="mb-4 font-semibold">{t('d_top_items')} <span className="text-xs font-normal text-ink-400">· {t('dash_30_days')}</span></h3>
          <div className="space-y-4">
            {(d?.top_items || []).map((x: any, i: number) => (
              <div key={i}>
                <div className="mb-1.5 flex justify-between text-sm"><span className="flex items-center gap-1.5 truncate">{x.device === 'bar' ? <Coffee className="size-3.5 text-ink-400" /> : <CookingPot className="size-3.5 text-ink-400" />}{lang === 'ar' ? x.name_ar : x.name_en}</span><span className="num text-ink-500">{num(x.qty, lang)}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-blush-100"><div className="h-full rounded-full brand-gradient" style={{ width: `${(Number(x.qty) / maxTop) * 100}%` }} /></div>
              </div>
            ))}
            {!d && <Skeleton className="h-48" />}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4"><h3 className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-warning-600" />{t('d_low_stock')}</h3><Link to="/admin/inventory" className="text-xs text-copper-700 hover:underline">{t('nav_inventory')}</Link></div>
          <div className="divide-y divide-ink-100">
            {(low.data || []).map((i) => (
              <div key={i.id} className="flex items-center justify-between px-6 py-3 text-sm">
                <div><div className="font-medium">{pick(i, 'name')}</div><div className="text-xs text-ink-500 num">{num(i.qty_on_hand, lang, 2)} / {num(i.reorder_level, lang)} {i.unit}</div></div>
                <Badge tone={statusTone(i.stock_state)}>{t(`s_${i.stock_state}`)}</Badge>
              </div>
            ))}
            {low.data?.length === 0 && <Empty text={t('s_ok')} />}
          </div>
        </Card>
      </div>
    </div>
  )
}

export function LateIcon({ className }: { className?: string }) {
  const { t } = useI18n()
  return <span title={t('kitchen_late_hint')} className={cx('inline-grid size-5 place-items-center rounded-full bg-danger-100 text-danger-600', className)}><Hourglass className="size-3" /></span>
}

function ExpiryCard({ d }: { d: Stats | null }) {
  const { t, pick, lang } = useI18n()
  const list: any[] = d?.expiring || []
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
        <h3 className="flex items-center gap-2 font-semibold"><CalendarClock className="size-4 text-copper-600" />{t('dash_expiry')}</h3>
        <span className="text-xs text-ink-400">{d ? `${t('dash_next')} ${d.expiry_warn_days} ${t('days')}` : ''}</span>
      </div>
      <div className="divide-y divide-ink-100">
        {list.map((i) => {
          const tone = i.days_left < 0 ? 'danger' : i.days_left <= 2 ? 'warning' : 'neutral'
          return (
            <Link to="/admin/inventory" key={i.id} className="flex items-center justify-between gap-3 px-6 py-3 text-sm hover:bg-blush-50">
              <div className="min-w-0"><div className="truncate font-medium">{pick(i, 'name')}</div><div className="text-xs text-ink-500 num">{i.expiry_date} · {num(i.qty, lang, 2)} {i.unit}</div></div>
              <Badge tone={tone as any}>{i.days_left < 0 ? t('expired') : i.days_left === 0 ? t('expires_today') : `${i.days_left} ${t('days')}`}</Badge>
            </Link>
          )
        })}
        {d && list.length === 0 && <Empty text={t('dash_no_expiry')} />}
        {!d && <Skeleton className="m-6 h-40" />}
      </div>
    </Card>
  )
}

function WaiterPerformance() {
  const { t, lang } = useI18n()
  const [range, setRange] = useState<'today' | '7' | '30'>('today')
  const from = range === 'today' ? null : new Date(Date.now() - Number(range) * 86400000).toISOString()
  const q = useQuery<any[]>(() => supabase.rpc('waiter_performance', { p_from: from, p_to: null }), [range])
  useRealtime(['orders', 'waiter_requests'], () => q.refetch(), 'perf')
  const rows = q.data || []
  const max = Math.max(1, ...rows.map((r) => r.orders_taken + r.calls_accepted))
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-6 py-4">
        <h3 className="font-semibold">{t('waiter_performance')}</h3>
        <div className="flex rounded-full bg-ink-50 p-1 text-xs">
          {(['today', '7', '30'] as const).map((r) => (
            <button key={r} onClick={() => setRange(r)} className={cx('rounded-full px-3 py-1.5 font-medium transition', range === r ? 'bg-white shadow-sm' : 'text-ink-500')}>{r === 'today' ? t('today') : `${r} ${t('days')}`}</button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="text-start text-xs text-ink-500">
            {[t('waiter'), t('perf_orders_taken'), t('perf_served'), t('perf_calls'), t('perf_avg_accept'), t('perf_bypassed'), t('dash_rating'), ''].map((h, i) => <th key={i} className="px-6 py-3 text-start font-medium">{h}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-6 py-3"><div className="flex items-center gap-2 font-medium">{r.on_shift && <span className="size-2 rounded-full bg-success-600" title={t('on_shift')} />}{r.name}</div><div className="text-xs text-ink-400">{r.terminal}</div></td>
                <td className="px-6 py-3 font-semibold num">{r.orders_taken}<span className="ms-1 text-xs font-normal text-ink-400">({r.orders_entered} {t('perf_entered')})</span></td>
                <td className="px-6 py-3 num">{r.orders_served}</td>
                <td className="px-6 py-3 num">{r.calls_accepted}<span className="ms-1 text-xs text-ink-400">/ {r.calls_completed} {t('perf_closed')}</span></td>
                <td className="px-6 py-3 num">{r.avg_call_accept_sec != null ? secs(r.avg_call_accept_sec, t) : '—'}</td>
                <td className="px-6 py-3">{r.bypassed > 0 ? <Badge tone="warning"><ShieldOff className="me-1 inline size-3" />{num(r.bypassed, lang)}</Badge> : <span className="text-ink-300">0</span>}</td>
                <td className="px-6 py-3 num">{r.rating ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-copper-500 text-copper-500" />{r.rating}</span> : '—'}</td>
                <td className="w-40 px-6 py-3"><div className="h-2 overflow-hidden rounded-full bg-blush-100"><div className="h-full rounded-full brand-gradient" style={{ width: `${((r.orders_taken + r.calls_accepted) / max) * 100}%` }} /></div></td>
              </tr>
            ))}
            {q.data && rows.length === 0 && <tr><td colSpan={8}><Empty icon={<CheckCheck className="size-6" />} /></td></tr>}
          </tbody>
        </table>
        {q.loading && !q.data && <Skeleton className="m-6 h-32" />}
      </div>
    </Card>
  )
}
