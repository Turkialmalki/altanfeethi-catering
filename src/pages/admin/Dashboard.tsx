import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ReceiptText, Wallet, CalendarHeart, AlertTriangle, ChefHat, Timer, Boxes, TrendingUp, Trash2, FileClock, ArrowUpLeft, Sparkles } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime } from '../../lib/hooks'
import { money, num, fmtDateTime, fmtDate, hijri } from '../../lib/format'
import { Badge, Card, Stat, statusTone, Skeleton, Empty } from '../../components/ui'

type Stats = Record<string, any>

export default function Dashboard() {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const s = useQuery<Stats>(() => supabase.rpc('dashboard_stats'))
  const live = useQuery<any[]>(() => supabase.from('orders').select('id, number, status, table_label, total, created_at, channel').in('status', ['pending', 'confirmed', 'preparing', 'ready']).order('created_at', { ascending: false }).limit(8))
  const events = useQuery<any[]>(() => supabase.from('events').select('id, number, title, starts_at, guests, status, clients(name)').gte('starts_at', new Date().toISOString()).in('status', ['confirmed', 'quoted', 'inquiry']).order('starts_at').limit(6))
  const low = useQuery<any[]>(() => supabase.from('v_inventory_status').select('id, name_ar, name_en, qty_on_hand, reorder_level, unit, stock_state').neq('stock_state', 'ok').limit(6))
  useRealtime(['orders', 'inventory_items'], () => { s.refetch(); live.refetch(); low.refetch() }, 'dash')

  const d = s.data
  const series = (d?.revenue_series || []).map((x: any) => ({ d: new Date(x.d).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' }), v: Number(x.v) }))
  const maxTop = Math.max(1, ...(d?.top_items || []).map((x: any) => Number(x.qty)))

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="hero-dark relative overflow-hidden rounded-3xl p-7 text-white">
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="text-sm text-white/55">{fmtDate(new Date(), lang)} · {hijri(new Date())}</div>
            <h1 className="mt-2 text-3xl font-semibold">{t('greeting')}، {profile?.full_name.split(' ')[0]} <Sparkles className="inline size-6 text-copper-400" /></h1>
            <p className="mt-2 text-white/60">{t('hero_sub')}</p>
          </div>
          <div className="flex gap-3">
            <div className="glass rounded-2xl px-5 py-3"><div className="text-xs text-white/55">{t('d_revenue_today')}</div><div className="mt-1 text-2xl font-semibold num brand-text">{d ? money(d.revenue_today, lang) : '…'}</div></div>
            <div className="glass rounded-2xl px-5 py-3"><div className="text-xs text-white/55">{t('d_active_kitchen')}</div><div className="mt-1 text-2xl font-semibold num">{d ? d.active_kitchen : '…'}</div></div>
          </div>
        </div>
        <div className="pointer-events-none absolute -top-24 -end-16 size-72 rounded-full border border-copper-500/25" />
        <div className="pointer-events-none absolute -top-10 -end-2 size-44 rounded-full border border-copper-500/20" />
      </div>

      {/* KPIs */}
      {!d ? <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div> : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label={t('d_orders_today')} value={num(d.orders_today, lang)} icon={<ReceiptText className="size-5" />} />
          <Stat label={t('d_revenue_month')} value={money(d.revenue_month, lang)} icon={<TrendingUp className="size-5" />} tone="dark" />
          <Stat label={t('d_outstanding')} value={money(d.outstanding, lang)} icon={<Wallet className="size-5" />} tone="warning" />
          <Stat label={t('d_avg_prep')} value={`${num(d.avg_prep_min, lang, 1)} ${t('minutes')}`} icon={<Timer className="size-5" />} tone="success" />
          <Stat label={t('d_events_week')} value={num(d.events_week, lang)} sub={`${d.open_inquiries} ${t('d_inquiries')}`} icon={<CalendarHeart className="size-5" />} />
          <Stat label={t('d_conversion')} value={`${num(d.quote_conversion, lang, 1)}%`} icon={<FileClock className="size-5" />} tone="dark" />
          <Stat label={t('d_stock_value')} value={money(d.stock_value, lang)} sub={`${d.low_stock} ${t('d_low_stock')}`} icon={<Boxes className="size-5" />} tone={d.low_stock > 0 ? 'warning' : 'success'} />
          <Stat label={t('d_waste')} value={money(d.waste_month, lang)} icon={<Trash2 className="size-5" />} tone="danger" />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-6 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between"><h3 className="font-semibold">{t('d_revenue_14')}</h3><Badge tone="copper">{t('sar')}</Badge></div>
          <div className="h-72" dir="ltr">
            {!d ? <Skeleton className="h-full" /> : (
              <ResponsiveContainer>
                <AreaChart data={series} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                  <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#CE7A5B" stopOpacity={0.35} /><stop offset="100%" stopColor="#CE7A5B" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="#eff0f1" vertical={false} />
                  <XAxis dataKey="d" tick={{ fontSize: 11, fill: '#6b7680' }} axisLine={false} tickLine={false} reversed={lang === 'ar'} />
                  <YAxis tick={{ fontSize: 11, fill: '#6b7680' }} axisLine={false} tickLine={false} width={56} orientation={lang === 'ar' ? 'right' : 'left'} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v: number) => money(v, lang)} contentStyle={{ borderRadius: 12, border: '1px solid #eff0f1', fontFamily: 'Readex Pro' }} />
                  <Area type="monotone" dataKey="v" stroke="#A25436" strokeWidth={2.5} fill="url(#rev)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="mb-4 font-semibold">{t('d_top_items')}</h3>
          <div className="space-y-4">
            {(d?.top_items || []).map((x: any, i: number) => (
              <div key={i}>
                <div className="mb-1.5 flex justify-between text-sm"><span className="truncate">{lang === 'ar' ? x.name_ar : x.name_en}</span><span className="num text-ink-500">{num(x.qty, lang)}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-blush-100"><div className="h-full rounded-full brand-gradient" style={{ width: `${(Number(x.qty) / maxTop) * 100}%` }} /></div>
              </div>
            ))}
            {!d && <Skeleton className="h-48" />}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
            <h3 className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full bg-success-600 animate-pulse" />{t('d_live_orders')}</h3>
            <Link to="/kds" className="text-xs text-copper-700 hover:underline">{t('nav_kds')}</Link>
          </div>
          <div className="divide-y divide-ink-100">
            {(live.data || []).map((o) => (
              <div key={o.id} className="flex items-center justify-between px-6 py-3 text-sm">
                <div><div className="font-medium num">{o.number}</div><div className="text-xs text-ink-500">{o.table_label || t(`ch_${o.channel}`)} · {fmtDateTime(o.created_at, lang)}</div></div>
                <Badge tone={statusTone(o.status)} dot>{t(`st_${o.status}`)}</Badge>
              </div>
            ))}
            {live.data?.length === 0 && <Empty icon={<ChefHat className="size-6" />} text={t('kds_empty')} />}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4"><h3 className="font-semibold">{t('d_upcoming')}</h3><Link to="/admin/events" className="text-xs text-copper-700 hover:underline">{t('nav_events')}</Link></div>
          <div className="divide-y divide-ink-100">
            {(events.data || []).map((e) => (
              <Link to={`/admin/events/${e.id}`} key={e.id} className="flex items-center gap-4 px-6 py-3 hover:bg-blush-50">
                <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-ink-900 text-center leading-none text-white">
                  <div><div className="text-lg font-semibold num">{new Date(e.starts_at).getDate()}</div><div className="text-[10px] text-copper-400">{new Date(e.starts_at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en', { month: 'short' })}</div></div>
                </div>
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{e.title}</div><div className="truncate text-xs text-ink-500">{e.clients?.name} · {e.guests} {t('guests')}</div></div>
                <Badge tone={statusTone(e.status)}>{t(`ev_${e.status}`)}</Badge>
              </Link>
            ))}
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
          <Link to="/admin/purchasing" className="flex items-center justify-center gap-1 border-t border-ink-100 py-3 text-xs font-medium text-copper-700 hover:bg-blush-50">{t('auto_reorder')}<ArrowUpLeft className="size-3.5 ltr:rotate-90" /></Link>
        </Card>
      </div>
    </div>
  )
}
