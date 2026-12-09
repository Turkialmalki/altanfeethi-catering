import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation } from 'react-router-dom'
import { Hand, PackageCheck, Siren, CalendarClock, ChefHat, BellRing, ConciergeBell, X, ChevronLeft } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useI18n } from '../lib/i18n'
import { bell, type BellKind } from '../lib/sound'
import { cx } from './ui'

type N = { id: string; title: string; body: string | null; title_en: string | null; body_en: string | null; link: string | null; kind: string | null; created_at: string }
type Look = { icon: typeof Hand; ring: string; chip: string; bar: string; sound: BellKind; ms: number; label: [string, string] }

const stripEmoji = (s: string) => s.replace(/^[\p{Extended_Pictographic}️‍\s✓]+/u, '').replace(/\s*✓$/, '').trim()

function lookOf(n: N): Look {
  const k = n.kind || ''
  const call = /🛎|نداء|waiter call/i.test(n.title + (n.title_en || ''))
  const ready = /جاهز|ready/i.test(n.title + (n.title_en || ''))
  if (k === 'escalation' || k === 'alert:escalation') return { icon: Siren, ring: 'from-[#d64545] to-[#9b1c1c]', chip: 'bg-danger-100 text-danger-600', bar: 'bg-danger-600', sound: 'urgent', ms: 12000, label: ['تصعيد', 'Escalation'] }
  if (k === 'ready' || (k.startsWith('alert:') && ready)) return { icon: PackageCheck, ring: 'from-[#3E9A72] to-[#1f6b4c]', chip: 'bg-success-100 text-success-600', bar: 'bg-success-600', sound: 'urgent', ms: 10000, label: ['جاهز', 'Ready'] }
  if (k === 'expiry') return { icon: CalendarClock, ring: 'from-[#e0a23a] to-[#b7741a]', chip: 'bg-warning-100 text-warning-600', bar: 'bg-warning-600', sound: 'normal', ms: 9000, label: ['صلاحية', 'Expiry'] }
  if (k.startsWith('alert:') && call) return { icon: Hand, ring: 'from-[#CE7A5B] to-[#A25436]', chip: 'bg-blush-100 text-copper-700', bar: 'brand-gradient', sound: 'urgent', ms: 12000, label: ['نداء نادل', 'Waiter call'] }
  if (k.startsWith('alert:')) return { icon: ConciergeBell, ring: 'from-[#CE7A5B] to-[#A25436]', chip: 'bg-blush-100 text-copper-700', bar: 'brand-gradient', sound: 'urgent', ms: 10000, label: ['طلب جديد', 'New request'] }
  if (k === 'kitchen') return { icon: ChefHat, ring: 'from-[#CE7A5B] to-[#A25436]', chip: 'bg-blush-100 text-copper-700', bar: 'brand-gradient', sound: 'normal', ms: 8000, label: ['المطبخ', 'Kitchen'] }
  return { icon: BellRing, ring: 'from-[#2c3a44] to-[#1C252C]', chip: 'bg-ink-100 text-ink-600', bar: 'bg-ink-700', sound: 'normal', ms: 7000, label: ['تنبيه', 'Notice'] }
}

/**
 * Live notification banners for the signed-in user: each new notification drops in from the top with a bell sound,
 * a vibration and an animated icon, counts down, and opens its page when tapped. Up to three stack at once.
 */
export function LiveNotifier() {
  const { profile } = useAuth()
  const { lang } = useI18n()
  const nav = useNavigate()
  const loc = useLocation()
  const [list, setList] = useState<N[]>([])
  const path = useRef(loc.pathname); path.current = loc.pathname

  useEffect(() => {
    if (!profile?.id) return
    const ch = supabase.channel(`live-notif-${profile.id}-${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `profile_id=eq.${profile.id}` }, (p) => {
        const n = p.new as N
        window.dispatchEvent(new CustomEvent('app-notification', { detail: n }))
        setList((l) => (l.some((x) => x.id === n.id) ? l : [n, ...l].slice(0, 3)))
        const lk = lookOf(n)
        // the waiter's full-screen call and the kitchen screens ring on their own; don't ring twice
        const quiet = (window as any).__callRinging || (n.kind === 'kitchen' && /^\/(kds|bar)/.test(path.current))
        if (!quiet) bell(lk.sound)
        try { navigator.vibrate?.(lk.sound === 'urgent' ? [180, 80, 180, 80, 320] : [120, 60, 120]) } catch { /* ignore */ }
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [profile?.id])

  if (!list.length) return null
  const close = (id: string) => setList((l) => l.filter((x) => x.id !== id))
  const open = async (n: N) => {
    close(n.id)
    await supabase.from('notifications').update({ read: true }).eq('id', n.id)
    if (n.link) nav(n.link)
  }
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[90] flex flex-col items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),.75rem)]">
      {list.map((n, i) => <Banner key={n.id} n={n} lang={lang} depth={i} onOpen={() => open(n)} onClose={() => close(n.id)} />)}
    </div>,
    document.body,
  )
}

function Banner({ n, lang, depth, onOpen, onClose }: { n: N; lang: string; depth: number; onOpen: () => void; onClose: () => void }) {
  const lk = lookOf(n)
  const Icon = lk.icon
  const [leaving, setLeaving] = useState(false)
  const [paused, setPaused] = useState(false)
  const startX = useRef<number | null>(null)
  const title = stripEmoji(lang === 'ar' ? n.title : n.title_en || n.title)
  const body = lang === 'ar' ? n.body : n.body_en || n.body
  const leave = () => { setLeaving(true); setTimeout(onClose, 260) }
  useEffect(() => { if (paused) return; const x = setTimeout(leave, lk.ms); return () => clearTimeout(x) }, [paused]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onPointerDown={(e) => { startX.current = e.clientX }}
      onPointerUp={(e) => { if (startX.current != null && Math.abs(e.clientX - startX.current) > 60) leave(); startX.current = null }}
      style={{ transform: depth ? `scale(${1 - depth * 0.04})` : undefined, opacity: depth ? 1 - depth * 0.15 : 1 }}
      className={cx('pointer-events-auto relative w-full max-w-md overflow-hidden rounded-[24px] bg-white/90 text-ink-900 shadow-[0_18px_50px_rgb(28_37_44/.28)] ring-1 ring-black/5 backdrop-blur-xl transition-all duration-300',
        leaving ? 'notif-out' : 'notif-in')}>
      <button onClick={onOpen} className="flex w-full items-center gap-3.5 p-3.5 pe-11 text-start">
        <span className="relative grid size-12 shrink-0 place-items-center">
          <span className={cx('ring-wave absolute inset-0 rounded-2xl bg-gradient-to-br opacity-60', lk.ring)} />
          <span className={cx('relative grid size-12 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg', lk.ring)}>
            <Icon className={cx('size-6', lk.sound === 'urgent' ? 'bell-shake' : 'notif-pop')} />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={cx('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', lk.chip)}>{lang === 'ar' ? lk.label[0] : lk.label[1]}</span>
            <span className="text-[11px] text-ink-400">{lang === 'ar' ? 'الآن' : 'now'}</span>
          </span>
          <span className="mt-0.5 block truncate text-[15px] font-semibold leading-snug">{title}</span>
          {body && <span className="block truncate text-[13px] text-ink-500">{body}</span>}
        </span>
        {n.link && <ChevronLeft className="size-4 shrink-0 text-ink-300 ltr:rotate-180" />}
      </button>
      <button onClick={leave} aria-label="close" className="absolute end-2.5 top-2.5 grid size-7 place-items-center rounded-full text-ink-400 hover:bg-black/5"><X className="size-4" /></button>
      <span className="absolute inset-x-0 bottom-0 h-[3px] bg-black/5">
        <span className={cx('notif-progress block h-full origin-left rtl:origin-right', lk.bar)} style={{ animationDuration: `${lk.ms}ms`, animationPlayState: paused ? 'paused' : 'running' }} />
      </span>
    </div>
  )
}
