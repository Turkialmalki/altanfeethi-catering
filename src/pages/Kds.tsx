import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Volume2, VolumeX, Maximize, Clock, Undo2, Check, Play, X, ArrowRight, StickyNote, LayoutDashboard, CookingPot, Coffee, Hourglass, Timer, BellRing, ListOrdered, Zap } from 'lucide-react'
import { supabase, errKey } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { useAuth, isManager } from '../lib/auth'
import { useQuery, useRealtime, useNow, beep } from '../lib/hooks'
import { minsSince, fmtTime, money } from '../lib/format'
import { Emblem, LangToggle, NotificationsBell } from '../components/common'
import { cx } from '../components/ui'

type Item = { id: string; name_ar: string; name_en: string; qty: number; status: string; station: string; device: 'kitchen' | 'bar'; notes: string | null; modifiers: any[]; course: number | null; for_client_id: string | null; menu_items: { prep_min_minutes: number | null; prep_max_minutes: number | null } | null }
type Ticket = { id: string; number: string; status: string; table_label: string | null; order_type: string; channel: string; guests: number; notes: string | null; created_at: string; ready_at: string | null; total: number; source: string | null; kitchen_late: boolean; kitchen_accepted_at: string | null; serving_order: string | null; zones: { name_ar: string; name_en: string } | null; lounges: { name_ar: string; name_en: string } | null; clients: { name: string } | null; order_items: Item[] }

const STATIONS = ['all', 'hot', 'grill', 'cold', 'pastry', 'drinks'] as const
const BAR_STATIONS = ['all', 'drinks'] as const

/** Kitchen display, or the bar screen with device="bar": each shows only the lines of categories labelled for it. */
export default function Kds({ device: forced }: { device?: 'kitchen' | 'bar' }) {
  const { t, lang } = useI18n()
  const { profile, signOut } = useAuth()
  const nav = useNavigate()
  const device: 'kitchen' | 'bar' = forced || (profile?.kds_device === 'bar' && !isManager(profile?.role) ? 'bar' : 'kitchen')
  const bar = device === 'bar'
  const tick = useNow(1000)
  const { kitchen_accept_min: acceptMin } = useAcceptLimit()
  const [station, setStation] = useState<(typeof STATIONS)[number]>('all')
  const [sound, setSound] = useState(true)
  const [flash, setFlash] = useState(0)
  const [declining, setDeclining] = useState<string | null>(null)
  const now = useNow(10000)
  const q = useQuery<Ticket[]>(() => supabase.from('orders')
    .select('id, number, status, table_label, order_type, channel, guests, notes, created_at, ready_at, total, source, kitchen_late, kitchen_accepted_at, serving_order, zones(name_ar, name_en), lounges(name_ar, name_en), clients(name), order_items(id, name_ar, name_en, qty, status, station, device, notes, modifiers, course, for_client_id, menu_items(prep_min_minutes, prep_max_minutes))')
    .or(`status.in.(pending,confirmed,preparing),and(status.eq.ready,ready_at.gt.${new Date(Date.now() - 20 * 60000).toISOString()})`)
    .order('created_at') as any)
  const known = useRef<Set<string> | null>(null)
  useRealtime(['orders', 'order_items'], () => q.refetch(), `kds-${device}`)
  useEffect(() => {
    if (!q.data) return
    const ids = new Set(q.data.filter((o) => o.status !== 'ready').map((o) => o.id))
    if (known.current && [...ids].some((id) => !known.current!.has(id))) { if (sound) { beep(); setTimeout(beep, 450) } setFlash(Date.now()); toast.success(t('new_order')) }
    known.current = ids
  }, [q.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc(fn, args)
    if (error) return toast.error(t(errKey(error)))
    if (fn === 'ping_waiter') toast.success(Number(data) > 0 ? t('kds_waiter_called') : t('no_waiter_on_shift'))
    if (fn === 'set_order_status' && args.p_status === 'ready') toast.success(t('kds_waiter_notified'))
    q.refetch()
  }

  const tickets = useMemo(() => (q.data || []).map((o) => ({
    ...o, order_items: o.order_items.filter((i) => i.status !== 'cancelled' && (i.device || 'kitchen') === device && (station === 'all' || i.station === station)),
  })).filter((o) => o.order_items.length > 0), [q.data, station, device])

  const pending = tickets.filter((o) => o.status === 'pending')
  // repeat a short alert every 20 s while an order waits for acceptance
  useEffect(() => { if (!pending.length || !sound) return; const x = setInterval(() => beep(), 20000); return () => clearInterval(x) }, [pending.length, sound])
  const cols = [
    { key: 'confirmed', label: t('kds_new'), list: tickets.filter((o) => o.status === 'confirmed'), accent: 'bg-info-600' },
    { key: 'preparing', label: t('kds_preparing'), list: tickets.filter((o) => o.status === 'preparing'), accent: 'bg-warning-600' },
    { key: 'ready', label: t('kds_ready'), list: tickets.filter((o) => o.status === 'ready'), accent: 'bg-success-600' },
  ]
  const allDay = useMemo(() => {
    const m = new Map<string, number>()
    tickets.filter((o) => ['confirmed', 'preparing'].includes(o.status)).forEach((o) => o.order_items.filter((i) => i.status !== 'ready' && i.status !== 'served').forEach((i) => {
      const n = lang === 'ar' ? i.name_ar : i.name_en; m.set(n, (m.get(n) || 0) + i.qty)
    }))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [tickets, lang])

  return (
    <div className="relative flex h-full min-h-screen flex-col bg-ink-950 text-white">
      {flash > 0 && <div key={flash} className="anim-flash pointer-events-none fixed inset-0 z-40 border-[6px] border-copper-500" />}
      <header className="relative flex flex-wrap items-center gap-3 border-b border-white/10 bg-ink-900 px-4 py-3">
        <div className={cx('absolute inset-x-0 top-0 h-1', bar ? 'bg-[#7A5BCE]' : 'bg-[#3E9A72]')} />
        <Emblem className="h-8" />
        <div className="me-4">
          <div className="flex items-center gap-2 text-lg font-semibold leading-tight">{bar ? <Coffee className="size-5 text-copper-400" /> : <CookingPot className="size-5 text-copper-400" />}{t(bar ? 'bar_title' : 'kds_title')}</div>
          <div className="text-xs text-white/45 num">{new Date(now).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' })} · {profile?.full_name}</div>
        </div>
        {isManager(profile?.role) && (
          <div className="flex gap-1 rounded-full bg-white/5 p-1">
            {(['kitchen', 'bar'] as const).map((d) => (
              <button key={d} onClick={() => { setStation('all'); nav(d === 'bar' ? '/bar' : '/kds') }}
                className={cx('inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition', device === d ? 'bg-white text-ink-900' : 'text-white/60 hover:text-white')}>
                {d === 'bar' ? <Coffee className="size-4" /> : <CookingPot className="size-4" />}{t(`device_${d}`)}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1 rounded-full bg-white/5 p-1">
          {(bar ? BAR_STATIONS : STATIONS).map((s) => (
            <button key={s} onClick={() => setStation(s)}
              className={cx('rounded-full px-4 py-2 text-sm font-medium transition', station === s ? 'brand-gradient text-white' : 'text-white/60 hover:text-white')}>
              {s === 'all' ? t('all') : t(`station_${s}`)}
            </button>
          ))}
        </div>
        <div className="ms-auto flex items-center gap-2">
          <button onClick={() => setSound(!sound)} className="glass grid size-9 place-items-center rounded-full" title={t('kds_sound')}>{sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
          <button onClick={() => document.documentElement.requestFullscreen?.()} className="glass grid size-9 place-items-center rounded-full" title={t('fullscreen')}><Maximize className="size-4" /></button>
          <LangToggle dark />
          <NotificationsBell dark />
          {isManager(profile?.role) ? <Link to="/admin" className="glass grid size-9 place-items-center rounded-full"><LayoutDashboard className="size-4" /></Link>
            : <button onClick={signOut} className="glass grid size-9 place-items-center rounded-full"><ArrowRight className="size-4 ltr:rotate-180" /></button>}
        </div>
      </header>

      {pending.length > 0 && (
        <div className="border-b border-copper-500/30 bg-copper-800/30 px-4 py-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-copper-300">{t('kds_pending_banner')} ({pending.length}) <span className="text-xs font-normal text-white/50">· {t('accept_within')} {acceptMin} {t('minutes')}</span></div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar">
            {pending.map((o) => {
              const left = acceptMin * 60 - Math.floor((tick - new Date(o.created_at).getTime()) / 1000)
              const over = left <= 0
              return (
              <div key={o.id} className={cx('flex shrink-0 items-center gap-4 rounded-2xl px-4 py-3 animate-[var(--animate-pulse-ring)]', over ? 'bg-danger-600/30 ring-2 ring-danger-600' : 'bg-ink-800')}>
                <div className="flex flex-col items-center gap-1">
                  <div className="grid size-14 place-items-center rounded-xl bg-copper-500 text-xl font-bold">{o.table_label || '—'}</div>
                  <div className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold num', over ? 'bg-danger-600 text-white' : left <= 60 ? 'bg-warning-600 text-white' : 'bg-white/10 text-white/80')} title={t('accept_within_hint')}>
                    {over ? <Hourglass className="size-3" /> : <Timer className="size-3" />}{over ? `+${Math.floor(-left / 60)}:${String(-left % 60).padStart(2, '0')}` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
                  </div>
                </div>
                <div>
                  <div className="font-semibold num">{o.number} · {o.clients?.name || t(`ot_${o.order_type}`)}</div>
                  {o.zones && <div className="text-xs text-copper-300">{lang === 'ar' ? o.lounges?.name_ar : o.lounges?.name_en} · {lang === 'ar' ? o.zones.name_ar : o.zones.name_en}</div>}
                  <div className="text-xs text-white/55">{o.order_items.map((i) => `${i.qty}× ${lang === 'ar' ? i.name_ar : i.name_en}`).join('، ')}</div>
                </div>
                {declining === o.id ? (
                  <div className="flex items-center gap-1.5">
                    {(['decline_r_stock', 'decline_r_closed', 'decline_r_busy'] as const).map((r) => (
                      <button key={r} onClick={() => { setDeclining(null); call('decline_order', { p_order: o.id, p_reason: t(r) }) }} className="rounded-full bg-danger-600 px-3 py-2 text-xs font-medium">{t(r)}</button>
                    ))}
                    <button onClick={() => setDeclining(null)} className="rounded-full bg-white/10 p-2"><X className="size-4" /></button>
                  </div>
                ) : <>
                  <button onClick={() => call('set_order_status', { p_order: o.id, p_status: 'confirmed' })} className="rounded-full bg-success-600 px-5 py-2.5 text-sm font-semibold">{t('kds_accept')}</button>
                  <button onClick={() => setDeclining(o.id)} className="rounded-full bg-white/10 px-4 py-2.5 text-sm">{t('decline')}</button>
                </>}
              </div>
            )})}
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-white/5 md:grid-cols-3">
          {cols.map((c) => (
            <section key={c.key} className="flex min-h-0 flex-col bg-ink-950">
              <div className="flex items-center gap-2 px-4 py-3 text-sm font-semibold">
                <span className={cx('size-2.5 rounded-full', c.accent)} />{c.label}
                <span className="rounded-full bg-white/10 px-2 text-xs num">{c.list.length}</span>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto scroll-thin px-3 pb-6">
                {c.list.map((o) => <TicketCard key={o.id} o={o} call={call} now={now} />)}
                {c.list.length === 0 && <div className="py-16 text-center text-sm text-white/25">—</div>}
              </div>
            </section>
          ))}
        </div>
        <aside className="hidden w-60 shrink-0 border-s border-white/10 bg-ink-900 xl:block">
          <div className="px-4 py-3 text-sm font-semibold text-copper-300">{t('kds_all_day')}</div>
          <div className="space-y-1 px-3">
            {allDay.map(([n, c]) => (
              <div key={n} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-sm"><span className="truncate">{n}</span><span className="text-lg font-semibold num text-copper-400">{c}</span></div>
            ))}
            {allDay.length === 0 && <div className="py-6 text-center text-xs text-white/30">{t('kds_empty')}</div>}
          </div>
        </aside>
      </div>
    </div>
  )
}

function TicketCard({ o, call, now }: { o: Ticket; call: (fn: string, a: Record<string, unknown>) => void; now: number }) {
  const { t, lang } = useI18n()
  const age = minsSince(o.created_at)
  void now
  // colour by the preparation time range of the slowest open line, counted from acceptance
  const since = minsSince(o.kitchen_accepted_at || o.created_at)
  const open = o.order_items.filter((i) => i.status === 'new' || i.status === 'preparing')
  const pMin = Math.max(0, ...open.map((i) => i.menu_items?.prep_min_minutes ?? 10))
  const pMax = Math.max(0, ...open.map((i) => i.menu_items?.prep_max_minutes ?? 20))
  const late = open.length > 0 && since >= pMax, warn = open.length > 0 && since >= pMin
  const tone = o.status === 'ready' ? 'border-success-600/60' : late ? 'border-danger-600' : warn ? 'border-warning-600' : 'border-white/10'
  const header = o.status === 'ready' ? 'bg-success-600' : late ? 'bg-danger-600' : warn ? 'bg-warning-600' : 'bg-ink-700'
  return (
    <div className={cx('overflow-hidden rounded-2xl border-2 bg-ink-850 shadow-lg animate-[var(--animate-fade-up)]', tone)}>
      <div className={cx('flex items-center justify-between px-4 py-2.5', header)}>
        <div>
          <div className="text-lg font-bold num leading-tight">{o.table_label || t(`ot_${o.order_type}`)}</div>
          <div className="text-[11px] opacity-80 num">{o.number} · {o.zones ? `${(lang === 'ar' ? o.zones.name_ar : o.zones.name_en).split('—')[0]}${o.clients ? ` · ${o.clients.name}` : ''}` : `${t(`ch_${o.channel}`)}${o.guests ? ` · ${o.guests} ${t('guests')}` : ''}`}</div>
        </div>
        <div className="text-end">
          <div className="flex items-center justify-end gap-1 text-lg font-bold num">{o.kitchen_late && <span title={t('kitchen_late_hint')}><Hourglass className="size-4 text-white" /></span>}<Clock className="size-4" />{age}<span className="text-xs font-normal">{t('minutes')}</span></div>
          {open.length > 0 && <div className="text-[11px] opacity-80 num">{t('prep_target')} {pMin}–{pMax}</div>}
        </div>
      </div>
      {o.serving_order && <ServingStrip v={o.serving_order} />}
      <div className="divide-y divide-white/5">
        {(o.serving_order === 'asap' ? o.order_items : [...o.order_items].sort((a, b) => (a.course ?? 2) - (b.course ?? 2))).map((i, idx, arr) => (<Fragment key={i.id}>
          {o.serving_order !== 'asap' && (idx === 0 || (arr[idx - 1].course ?? 2) !== (i.course ?? 2)) && arr.some((x) => (x.course ?? 2) !== (arr[0].course ?? 2)) && (
            <div className="bg-white/[.04] px-4 py-1 text-[11px] font-semibold uppercase tracking-wide text-copper-300">{t(`course_${i.course ?? 2}`)}</div>
          )}
          <button key={i.id} disabled={o.status === 'ready'}
            onClick={() => call('set_item_status', { p_item: i.id, p_status: i.status === 'new' ? 'preparing' : i.status === 'preparing' ? 'ready' : 'preparing' })}
            className={cx('flex w-full items-start gap-3 px-4 py-2.5 text-start transition hover:bg-white/5', i.status === 'ready' && 'opacity-50')}>
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-base font-bold num">{i.qty}</span>
            <div className="min-w-0 flex-1">
              <div className={cx('text-[15px] font-medium leading-snug', i.status === 'ready' && 'line-through')}>{lang === 'ar' ? i.name_ar : i.name_en}{i.menu_items?.prep_min_minutes != null && <span className="ms-2 text-[11px] font-normal text-white/40 num">{i.menu_items.prep_min_minutes}–{i.menu_items.prep_max_minutes}{t('min_short')}</span>}</div>
              {i.modifiers?.length > 0 && <div className="text-xs text-copper-300">+ {i.modifiers.map((m: any) => (lang === 'ar' ? m.name_ar : m.name_en)).join('، ')}</div>}
              {i.notes && <div className="mt-0.5 flex items-center gap-1 text-xs text-warning-100"><StickyNote className="size-3" />{i.notes}</div>}
            </div>
            <span className={cx('mt-1 size-2.5 shrink-0 rounded-full', i.status === 'ready' ? 'bg-success-600' : i.status === 'preparing' ? 'bg-warning-600 animate-pulse' : 'bg-white/30')} />
          </button></Fragment>
        ))}
      </div>
      {o.notes && <div className="mx-4 mb-2 rounded-lg bg-warning-600/20 px-3 py-1.5 text-xs text-warning-100">{o.notes}</div>}
      <div className="flex gap-2 p-3">
        {o.status === 'confirmed' && <button onClick={() => call('set_order_status', { p_order: o.id, p_status: 'preparing' })} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-warning-600 text-base font-semibold"><Play className="size-4" />{t('kds_start')}</button>}
        {(o.status === 'confirmed' || o.status === 'preparing') && <button onClick={() => call('set_order_status', { p_order: o.id, p_status: 'ready' })} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-success-600 text-base font-semibold"><Check className="size-5" />{t('kds_bump')}</button>}
        {o.status === 'ready' && <>
          <button onClick={() => call('ping_waiter', { p_order: o.id })} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-success-600 text-sm font-semibold">
            <BellRing className="size-4" />{t('kds_call_waiter')} <span className="text-[11px] font-normal opacity-80 num">· {fmtTime(o.ready_at, lang)}</span>
          </button>
          <button onClick={() => Promise.all(o.order_items.map((i) => call('set_item_status', { p_item: i.id, p_status: 'preparing' })))} className="flex h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-sm"><Undo2 className="size-4" />{t('kds_recall')}</button>
        </>}
      </div>
    </div>
  )
}

/** Accept window from settings (3 minutes by default). */
function useAcceptLimit() {
  const q = useQuery<any>(() => supabase.from('settings').select('kitchen_accept_min').eq('id', 1).maybeSingle() as any)
  return { kitchen_accept_min: Number(q.data?.kitchen_accept_min) || 3 }
}

/** How the guest wants the order served: by course (starters → mains → sweets) or each dish as soon as it is ready. */
function ServingStrip({ v }: { v: string }) {
  const { t } = useI18n()
  const seq = v !== 'asap'
  return <div className={cx('flex items-center gap-2 px-4 py-1.5 text-[12px] font-semibold', seq ? 'bg-copper-600/25 text-copper-200' : 'bg-info-600/25 text-info-100')}>
    {seq ? <ListOrdered className="size-3.5" /> : <Zap className="size-3.5" />}{t(seq ? 'serve_sequential_long' : 'serve_asap_long')}
  </div>
}
