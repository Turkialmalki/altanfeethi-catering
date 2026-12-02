import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, Wallet, Flame, AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime } from '../../lib/hooks'
import { money, num, fmtTime } from '../../lib/format'
import { Badge, Card, Progress, Stat, Skeleton, Empty, cx } from '../../components/ui'

const WATCH = ['BV-PEPSI', 'BV-7UP', 'BV-WATER', 'BV-LABANB', 'MT-LAMB', 'PL-CHK', 'DY-RICE', 'BV-COFFEE']

type Item = { id: string; sku: string; name_ar: string; name_en: string; unit: string; qty_on_hand: number; par_level: number; reorder_level: number; unit_cost: number; stock_value: number; stock_state: string; category: string }
type Move = { id: string; item_id: string; movement: string; qty: number; unit_cost: number | null; note: string | null; created_at: string; inventory_items: { name_ar: string; name_en: string; unit: string } }

/** Live stock board: every order deducts stock in real time; this page shows it happen. */
export default function LiveStock() {
  const { t, lang, pick } = useI18n()
  const items = useQuery<Item[]>(() => supabase.from('v_inventory_status').select('*').eq('active', true))
  const startOfDay = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString() }, [])
  const moves = useQuery<any[]>(() => supabase.from('stock_movements').select('id, item_id, movement, qty, unit_cost, note, created_at, inventory_items(name_ar, name_en, unit)')
    .neq('qty', 0).order('created_at', { ascending: false }).limit(40))
  const today = useQuery<any[]>(() => supabase.from('stock_movements').select('id, item_id, movement, qty, unit_cost, note, created_at, inventory_items(name_ar, name_en, unit)')
    .gte('created_at', startOfDay).neq('qty', 0).limit(2000))
  const [flash, setFlash] = useState<Record<string, number>>({})
  const prev = useRef<Map<string, number> | null>(null)
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set())
  const seenMoves = useRef<Set<string> | null>(null)

  useRealtime(['inventory_items', 'stock_movements'], () => { items.refetch(); moves.refetch(); today.refetch() }, 'live-stock')

  // detect quantity changes -> flash the tile with the delta
  useEffect(() => {
    if (!items.data) return
    const now = new Map(items.data.map((i) => [i.id, Number(i.qty_on_hand)]))
    if (prev.current) {
      const f: Record<string, number> = {}
      now.forEach((q, id) => { const p = prev.current!.get(id); if (p !== undefined && Math.abs(p - q) > 1e-9) f[id] = q - p })
      if (Object.keys(f).length) { setFlash(f); setTimeout(() => setFlash({}), 4000) }
    }
    prev.current = now
  }, [items.data])
  useEffect(() => {
    if (!moves.data) return
    if (seenMoves.current) {
      const fresh = new Set(moves.data.filter((m) => !seenMoves.current!.has(m.id)).map((m) => m.id))
      if (fresh.size) { setFreshIds(fresh); setTimeout(() => setFreshIds(new Set()), 4000) }
    }
    seenMoves.current = new Set(moves.data.map((m) => m.id))
  }, [moves.data])

  const all = items.data || []
  const watched = WATCH.map((s) => all.find((i) => i.sku === s)).filter(Boolean) as Item[]
  const todayList: Move[] = today.data || []
  const consumedCost = todayList.filter((m) => m.movement === 'consumption' || m.movement === 'waste').reduce((s, m) => s + Math.abs(m.qty) * Number(m.unit_cost || 0), 0)
  const byHour = useMemo(() => {
    const h = Array.from({ length: 24 }, (_, i) => ({ h: `${String(i).padStart(2, '0')}:00`, v: 0 }))
    todayList.filter((m) => m.movement === 'consumption').forEach((m) => { h[new Date(m.created_at).getHours()].v += Math.abs(m.qty) * Number(m.unit_cost || 0) })
    const nowH = new Date().getHours()
    return h.slice(Math.max(0, nowH - 11), nowH + 1).map((x) => ({ ...x, v: Math.round(x.v * 100) / 100 }))
  }, [todayList])
  const lowList = all.filter((i) => i.stock_state !== 'ok').sort((a, b) => a.qty_on_hand / Math.max(1, a.par_level) - b.qty_on_hand / Math.max(1, b.par_level))

  return (
    <div className="space-y-6">
      <div className="hero-dark relative overflow-hidden rounded-3xl p-7 text-white">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-success-600/20 px-3 py-1 text-xs text-[#7ee0b0]"><span className="size-2 animate-pulse rounded-full bg-[#3ecf8e]" />{t('live')}</div>
            <h1 className="mt-3 text-3xl font-semibold">{t('live_stock_title')}</h1>
            <p className="mt-1 text-white/60">{t('live_stock_sub')}</p>
          </div>
          <Link to="/admin/inventory" className="glass rounded-full px-4 py-2 text-sm hover:bg-white/15">{t('nav_inventory')}</Link>
        </div>
        <div className="pointer-events-none absolute -top-24 -end-16 size-72 rounded-full border border-copper-500/25" />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('stock_value')} value={money(all.reduce((s, i) => s + Number(i.stock_value), 0), lang)} icon={<Wallet className="size-5" />} tone="dark" />
        <Stat label={t('value_out_today')} value={money(consumedCost, lang)} icon={<Flame className="size-5" />} />
        <Stat label={t('moves_today')} value={num(todayList.length, lang)} icon={<Activity className="size-5" />} tone="success" />
        <Stat label={`${t('s_low')} / ${t('s_out')}`} value={num(lowList.length, lang)} icon={<AlertTriangle className="size-5" />} tone={lowList.length ? 'warning' : 'success'} />
      </div>

      <div>
        <h3 className="mb-3 font-semibold">{t('tracked_items')}</h3>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {items.loading ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />) : watched.map((i) => {
            const d = flash[i.id]
            const pct = (Number(i.qty_on_hand) / Math.max(1, Number(i.par_level))) * 100
            const isPcs = i.unit === 'pcs' || i.unit === 'box'
            return (
              <Card key={i.id} className={cx('relative overflow-hidden p-5 transition-all duration-500', d !== undefined && (d < 0 ? 'ring-4 ring-copper-500/40 scale-[1.02]' : 'ring-4 ring-success-600/40 scale-[1.02]'))}>
                {d !== undefined && (
                  <div className={cx('absolute end-3 top-3 rounded-full px-2.5 py-1 text-sm font-bold num animate-[var(--animate-fade-up)]', d < 0 ? 'bg-copper-500 text-white' : 'bg-success-600 text-white')}>
                    {d > 0 ? '+' : ''}{num(d, lang, isPcs ? 0 : 2)}
                  </div>
                )}
                <div className="truncate text-sm text-ink-500">{pick(i, 'name')}</div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className={cx('text-4xl font-semibold num tracking-tight transition-colors', d !== undefined && d < 0 && 'text-copper-700')}>{num(i.qty_on_hand, lang, isPcs ? 0 : 1)}</span>
                  <span className="text-sm text-ink-400">{i.unit}</span>
                </div>
                <div className="mt-3"><Progress value={pct} tone={i.stock_state === 'ok' ? 'success' : i.stock_state === 'low' ? 'warning' : 'danger'} /></div>
                <div className="mt-1.5 flex justify-between text-[11px] text-ink-400 num"><span>{t('reorder_level')} {num(i.reorder_level, lang)}</span><span>{t('par_level')} {num(i.par_level, lang)}</span></div>
              </Card>
            )
          })}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="overflow-hidden xl:col-span-3">
          <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
            <h3 className="flex items-center gap-2 font-semibold"><span className="size-2 animate-pulse rounded-full bg-success-600" />{t('live_feed')}</h3>
          </div>
          <div className="max-h-[460px] divide-y divide-ink-100 overflow-y-auto scroll-thin">
            {(moves.data as Move[] || []).map((m) => {
              const out = Number(m.qty) < 0
              return (
                <div key={m.id} className={cx('flex items-center gap-3 px-6 py-3 text-sm transition-colors duration-1000', freshIds.has(m.id) && 'bg-blush-100')}>
                  <div className={cx('grid size-9 shrink-0 place-items-center rounded-xl', out ? 'bg-blush-100 text-copper-700' : 'bg-success-100 text-success-600')}>
                    {out ? <ArrowDownRight className="size-4" /> : <ArrowUpRight className="size-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{pick(m.inventory_items, 'name')}</div>
                    <div className="truncate text-xs text-ink-500">{m.note || t(`mv_${m.movement}`)}</div>
                  </div>
                  <Badge tone={m.movement === 'consumption' ? 'copper' : m.movement === 'waste' ? 'danger' : m.movement === 'purchase' ? 'success' : 'info'}>{t(`mv_${m.movement}`)}</Badge>
                  <div className={cx('w-24 text-end font-semibold num', out ? 'text-copper-700' : 'text-success-600')}>{out ? '' : '+'}{num(m.qty, lang, 3)} <span className="text-xs font-normal text-ink-400">{m.inventory_items?.unit}</span></div>
                  <div className="hidden w-14 text-end text-xs text-ink-400 num sm:block">{fmtTime(m.created_at, lang)}</div>
                </div>
              )
            })}
            {moves.data?.length === 0 && <Empty icon={<Boxes className="size-6" />} />}
          </div>
        </Card>
        <div className="space-y-6 xl:col-span-2">
          <Card className="p-6">
            <h3 className="mb-4 font-semibold">{t('by_hour')}</h3>
            <div className="h-52" dir="ltr">
              <ResponsiveContainer>
                <BarChart data={byHour} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
                  <CartesianGrid stroke="#eff0f1" vertical={false} />
                  <XAxis dataKey="h" tick={{ fontSize: 10, fill: '#6b7680' }} axisLine={false} tickLine={false} reversed={lang === 'ar'} />
                  <YAxis tick={{ fontSize: 10, fill: '#6b7680' }} axisLine={false} tickLine={false} width={40} orientation={lang === 'ar' ? 'right' : 'left'} />
                  <Tooltip formatter={(v: number) => money(v, lang)} contentStyle={{ borderRadius: 12, fontFamily: 'Readex Pro' }} />
                  <Bar dataKey="v" fill="#CE7A5B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4"><h3 className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-warning-600" />{t('d_low_stock')}</h3><Link to="/admin/purchasing" className="text-xs text-copper-700 hover:underline">{t('auto_reorder')}</Link></div>
            <div className="divide-y divide-ink-100">
              {lowList.slice(0, 6).map((i) => (
                <div key={i.id} className="flex items-center justify-between px-6 py-3 text-sm">
                  <span className="font-medium">{pick(i, 'name')}</span>
                  <span className="flex items-center gap-2 num"><span className="text-ink-500">{num(i.qty_on_hand, lang, 2)} {i.unit}</span><Badge tone={i.stock_state === 'out' ? 'danger' : 'warning'}>{t(`s_${i.stock_state}`)}</Badge></span>
                </div>
              ))}
              {lowList.length === 0 && <Empty text={t('s_ok')} />}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
