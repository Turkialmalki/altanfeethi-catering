import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Hand, Coffee, Footprints, CheckCircle2, Clock, Volume2, VolumeX, LayoutDashboard, ArrowRight, BellRing, MonitorPlay } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { useAuth, isManager } from '../lib/auth'
import { useQuery, useRealtime, useNow, beep } from '../lib/hooks'
import { minsSince, fmtTime } from '../lib/format'
import { Emblem, LangToggle, NotificationsBell } from '../components/common'
import { cx } from '../components/ui'

/** Bar device: live waiter calls (table, zone, guest, time) and drinks to prepare. */
export default function Bar() {
  const { t, lang } = useI18n()
  const { profile, signOut } = useAuth()
  const now = useNow(10000)
  const [sound, setSound] = useState(true)
  const [flash, setFlash] = useState(0)
  const calls = useQuery<any[]>(() => supabase.from('waiter_requests').select('id, number, status, created_at, accepted_at, on_the_way_at, reminded_at, escalated_at, routed_to, dining_tables(label), zones(name_ar, name_en), lounges(name_ar, name_en), clients(name), accepted:profiles!waiter_requests_accepted_by_fkey(full_name)')
    .or(`status.in.(requested,accepted,on_the_way),and(status.eq.completed,completed_at.gt.${new Date(Date.now() - 15 * 60000).toISOString()})`).order('created_at'))
  const drinks = useQuery<any[]>(() => supabase.from('order_items').select('id, qty, name_ar, name_en, status, modifiers, notes, orders!inner(number, table_label, status, created_at, clients(name))')
    .eq('station', 'drinks').in('status', ['new', 'preparing']).in('orders.status', ['confirmed', 'preparing']).order('created_at'))
  useRealtime(['waiter_requests', 'order_items', 'orders'], () => { calls.refetch(); drinks.refetch() }, 'bar')
  const known = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!calls.data) return
    const ids = new Set(calls.data.filter((c) => c.status === 'requested').map((c) => c.id))
    if (known.current && [...ids].some((i) => !known.current!.has(i))) { if (sound) { beep(); setTimeout(beep, 400) } setFlash(Date.now()) }
    known.current = ids
  }, [calls.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const z = (r: any) => (r ? (lang === 'ar' ? r.name_ar : r.name_en) : '')
  const st = (s: string) => ({ requested: ['bg-copper-500', Hand], accepted: ['bg-info-600', Hand], on_the_way: ['bg-warning-600', Footprints], completed: ['bg-success-600', CheckCircle2] } as Record<string, [string, any]>)[s]

  return (
    <div className="relative flex min-h-screen flex-col bg-ink-950 text-white">
      {flash > 0 && <div key={flash} className="anim-flash pointer-events-none fixed inset-0 z-40 border-[6px] border-copper-500" />}
      <header className="relative flex items-center gap-3 border-b border-white/10 bg-ink-900 px-4 py-3">
        <div className="absolute inset-x-0 top-0 h-1 bg-copper-500" />
        <Emblem className="h-8" />
        <div className="me-auto"><div className="text-lg font-semibold">{t('bar_title')}</div><div className="text-xs text-white/45 num">{new Date(now).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' })} · {profile?.full_name}</div></div>
        <Link to="/kds" className="glass hidden h-9 items-center gap-1.5 rounded-full px-3 text-xs sm:flex"><MonitorPlay className="size-4" />{t('nav_kds')}</Link>
        <button onClick={() => setSound(!sound)} className="glass grid size-9 place-items-center rounded-full">{sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
        <LangToggle dark /><NotificationsBell dark />
        {isManager(profile?.role) ? <Link to="/admin" className="glass grid size-9 place-items-center rounded-full"><LayoutDashboard className="size-4" /></Link>
          : <button onClick={signOut} className="glass grid size-9 place-items-center rounded-full"><ArrowRight className="size-4 ltr:rotate-180" /></button>}
      </header>
      <div className="grid flex-1 gap-px bg-white/5 lg:grid-cols-[1.4fr_1fr]">
        <section className="bg-ink-950 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><BellRing className="size-4 text-copper-400" />{t('waiter_calls')}<span className="rounded-full bg-white/10 px-2 text-xs num">{(calls.data || []).filter((c) => c.status !== 'completed').length}</span></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(calls.data || []).map((c) => {
              const [bg, I] = st(c.status)
              const age = minsSince(c.created_at)
              return (
                <div key={c.id} className={cx('anim-pop overflow-hidden rounded-2xl border-2 bg-ink-850', c.status === 'requested' ? (age >= 5 ? 'border-danger-600' : 'border-copper-500 animate-[var(--animate-pulse-ring)]') : 'border-white/10', c.status === 'completed' && 'opacity-50')}>
                  <div className={cx('flex items-center justify-between px-4 py-2.5', bg)}>
                    <div className="flex items-center gap-2"><I className="size-5" /><span className="text-2xl font-bold">{c.dining_tables?.label}</span></div>
                    <div className="flex items-center gap-1 text-lg font-bold num"><Clock className="size-4" />{age}<span className="text-xs font-normal">{t('minutes')}</span></div>
                  </div>
                  <div className="space-y-1 px-4 py-3">
                    <div className="text-[15px] font-semibold">{c.clients?.name || '—'}</div>
                    <div className="text-xs text-white/55">{z(c.zones)} · <span className="num">{c.number}</span> · {fmtTime(c.created_at, lang)}</div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                      <span className="rounded-full bg-white/10 px-2 py-0.5">{t(`wr_${c.status}`)}</span>
                      {c.accepted?.full_name && <span className="rounded-full bg-white/10 px-2 py-0.5">{c.profiles.full_name}</span>}
                      {c.routed_to === 'admin' && <span className="rounded-full bg-warning-600 px-2 py-0.5">{t('no_waiter_on_shift')}</span>}
                      {c.reminded_at && <span className="rounded-full bg-white/10 px-2 py-0.5">{t('reminder')} ✓</span>}
                      {c.escalated_at && <span className="rounded-full bg-danger-600 px-2 py-0.5">{t('escalated')}</span>}
                    </div>
                  </div>
                </div>
              )
            })}
            {calls.data?.length === 0 && <div className="col-span-full py-20 text-center text-white/30">{t('all_clear')}</div>}
          </div>
        </section>
        <section className="bg-ink-950 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Coffee className="size-4 text-copper-400" />{t('drinks_queue')}<span className="rounded-full bg-white/10 px-2 text-xs num">{drinks.data?.length || 0}</span></div>
          <div className="space-y-2">
            {(drinks.data || []).map((d) => (
              <button key={d.id} onClick={() => supabase.rpc('set_item_status', { p_item: d.id, p_status: d.status === 'new' ? 'preparing' : 'ready' }).then(() => drinks.refetch())}
                className="flex w-full items-center gap-3 rounded-2xl bg-ink-850 px-4 py-3 text-start ring-1 ring-white/5 hover:bg-ink-800">
                <span className="grid size-10 place-items-center rounded-xl bg-white/10 text-lg font-bold num">{d.qty}</span>
                <div className="min-w-0 flex-1"><div className="font-medium">{lang === 'ar' ? d.name_ar : d.name_en}</div><div className="text-xs text-white/50">{d.orders.table_label} · {d.orders.clients?.name || ''} · <span className="num">{d.orders.number}</span></div></div>
                <span className={cx('rounded-full px-2.5 py-1 text-xs', d.status === 'new' ? 'bg-info-600' : 'bg-warning-600')}>{t(d.status === 'new' ? 'kds_start' : 'kds_bump')}</span>
              </button>
            ))}
            {drinks.data?.length === 0 && <div className="py-16 text-center text-white/30">—</div>}
          </div>
        </section>
      </div>
    </div>
  )
}
