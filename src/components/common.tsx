import { useEffect, useRef, useState } from 'react'
import { Bell, BellRing, Share, Globe, Check, Utensils, Salad, Flame, Fish, CakeSlice, Coffee, ChefHat } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { MARK } from './mark'
import { useI18n } from '../lib/i18n'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useQuery, useRealtime } from '../lib/hooks'
import { fmtDateTime } from '../lib/format'
import { cx } from './ui'
import { enablePush, pushPermission, needsInstall, syncPush } from '../lib/push'

/** ALTANFEETHI Cuisine wordmark — light artwork for dark backgrounds, dark artwork for light ones; follows the UI language. */
export function Logo({ light = true, className }: { light?: boolean; className?: string }) {
  const { lang } = useI18n()
  return <img src={`/brand/cuisine-${lang === 'ar' ? 'ar' : 'en'}-${light ? 'light' : 'dark'}.png`} alt={lang === 'ar' ? 'التنفيذي كوزين' : 'ALTANFEETHI Cuisine'} className={cx('h-10 w-auto', className)} draggable={false} />
}
/** The emblem draws itself, fills with copper and catches a shine; then the name wipes in. `onDark` uses the light wordmark. */
export function AnimatedLogo({ onDark = true, className, loop, markOnly }: { onDark?: boolean; className?: string; loop?: boolean; markOnly?: boolean }) {
  const { lang } = useI18n()
  return (
    <div className={cx('anim-logo flex flex-col items-center', loop && 'is-loop', className)} role="img" aria-label={lang === 'ar' ? 'التنفيذي كوزين' : 'ALTANFEETHI Cuisine'}>
      <svg viewBox={`-4 -4 ${MARK.w + 8} ${MARK.h + 8}`} className={markOnly ? 'w-full overflow-visible' : 'w-[58%] overflow-visible'}>
        <defs><clipPath id="al-clip"><path d={MARK.d} /></clipPath><linearGradient id="al-sh" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
        <path className="al-draw" pathLength={1} d={MARK.d} />
        <path className="al-fill" d={MARK.d} />
        <g clipPath="url(#al-clip)"><rect className="al-shine" y={-30} height={MARK.h + 60} width={70} fill="url(#al-sh)" /></g>
      </svg>
      {!markOnly && <img className={cx('al-word mt-[10%] w-full', lang === 'ar' ? 'al-rtl' : 'al-ltr')} src={`/brand/cuisine-${lang === 'ar' ? 'ar' : 'en'}-${onDark ? 'light' : 'dark'}-word.png`} alt="" draggable={false} />}
    </div>
  )
}

export function Emblem({ className }: { className?: string }) {
  return <img src="/brand/emblem.png" alt="" className={cx('h-7 w-auto', className)} draggable={false} />
}

export function LangToggle({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  const { lang, setLang, t } = useI18n()
  return (
    <button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      className={cx('inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition',
        dark ? 'glass text-white hover:bg-white/15' : 'border border-ink-200 bg-white text-ink-700 hover:border-copper-400')}>
      <Globe className="size-4" />{compact ? (lang === 'ar' ? 'EN' : 'ع') : t('language')}
    </button>
  )
}

type Notif = { id: string; title: string; body: string | null; title_en?: string | null; body_en?: string | null; kind?: string | null; link: string | null; read: boolean; created_at: string }
const nt = (n: Notif, lang: string) => ({ title: (lang === 'en' && n.title_en) || n.title, body: (lang === 'en' && n.body_en) || n.body })
export function NotificationsBell({ dark }: { dark?: boolean }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const seen = useRef<Set<string> | null>(null)
  const [wiggle, setWiggle] = useState(0)
  const q = useQuery<Notif[]>(() => supabase.from('notifications').select('*').eq('profile_id', profile?.id || '').order('created_at', { ascending: false }).limit(30), [profile?.id])
  useRealtime(['notifications'], () => q.refetch(), 'notif')
  useEffect(() => {
    if (!q.data) return
    if (seen.current) {
      const fresh = q.data.filter((n) => !seen.current!.has(n.id) && !n.read)
      if (fresh.length) { setWiggle((w) => w + 1) }  // the banner and sound come from LiveNotifier
    }
    seen.current = new Set(q.data.map((n) => n.id))
  }, [q.data]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [])
  const unread = (q.data || []).filter((n) => !n.read).length
  const [perm, setPerm] = useState(pushPermission())
  useEffect(() => { if (profile?.id) syncPush() }, [profile?.id])
  const turnOn = async () => {
    try {
      const r = await enablePush()
      if (r === 'install') return toast.info(t('push_install_hint'))
      if (r === 'unsupported') return toast.info(t('push_unsupported'))
      setPerm(pushPermission())
      if (r === 'granted') toast.success(t('push_on')); else toast.warning(t('push_denied'))
    } catch { toast.error(t('push_failed')) }
  }
  const markAll = async () => { await supabase.from('notifications').update({ read: true }).eq('profile_id', profile!.id).eq('read', false); q.refetch() }
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-label={t('notifications')}
        className={cx('relative grid size-9 place-items-center rounded-full transition', dark ? 'glass text-white' : 'border border-ink-200 bg-white text-ink-700 hover:border-copper-400')}>
        <Bell key={wiggle} className={cx('size-4', wiggle > 0 && 'bell-wiggle')} />
        {unread > 0 && <span className="absolute -top-1 -end-1 grid min-w-5 h-5 place-items-center rounded-full bg-copper-500 px-1 text-[10px] font-bold text-white num animate-[var(--animate-pulse-ring)]">{unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-11 sm:w-80 border border-ink-100 bg-white text-ink-900 shadow-[var(--shadow-pop)] animate-[var(--animate-fade-up)]">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <span className="text-sm font-semibold">{t('notifications')}</span>
            {unread > 0 && <button onClick={markAll} className="inline-flex items-center gap-1 text-xs text-copper-700 hover:underline"><Check className="size-3.5" />{t('mark_all_read')}</button>}
          </div>
          {perm !== 'granted' && (
            <button onClick={turnOn} className="flex w-full items-center gap-3 border-b border-ink-100 bg-gradient-to-l from-blush-100 to-white px-4 py-3 text-start">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl brand-gradient text-white">{needsInstall() ? <Share className="size-4" /> : <BellRing className="size-4" />}</span>
              <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold">{t('push_enable')}</span>
                <span className="block text-[11px] text-ink-500">{needsInstall() ? t('push_install_hint') : perm === 'denied' ? t('push_denied') : t('push_enable_sub')}</span></span>
            </button>
          )}
          <div className="max-h-96 overflow-y-auto scroll-thin">
            {(q.data || []).length === 0 && <div className="p-6 text-center text-sm text-ink-400">{t('no_notifications')}</div>}
            {(q.data || []).map((n) => (
              <button key={n.id} onClick={async () => { await supabase.from('notifications').update({ read: true }).eq('id', n.id); setOpen(false); q.refetch(); if (n.link) nav(n.link) }}
                className={cx('block w-full border-b border-ink-100 px-4 py-3 text-start hover:bg-blush-50', !n.read && 'bg-blush-50/70')}>
                <div className="flex items-center gap-2 text-sm font-medium">{!n.read && <span className="size-2 rounded-full bg-copper-500" />}{nt(n, lang).title}</div>
                {nt(n, lang).body && <div className="mt-0.5 text-xs text-ink-500">{nt(n, lang).body}</div>}
                <div className="mt-1 text-[11px] text-ink-400">{fmtDateTime(n.created_at, lang)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

const catIcons: Record<string, any> = { salad: Salad, chef: ChefHat, flame: Flame, fish: Fish, cake: CakeSlice, coffee: Coffee }
export function CatIcon({ icon, className }: { icon?: string | null; className?: string }) {
  const I = catIcons[icon || ''] || Utensils
  return <I className={className} />
}

/** Decorative dish tile used in place of photography (swap for real photos via menu_items.image_url). */
const tileBg: Record<string, string> = {
  hot: 'from-copper-800 via-copper-600 to-copper-400', grill: 'from-ink-900 via-copper-800 to-copper-500', cold: 'from-[#3e5a4c] via-[#5b7d68] to-[#a9c3a8]',
  pastry: 'from-[#8a5a3c] via-[#c48063] to-[#efd0c3]', drinks: 'from-ink-800 via-ink-600 to-copper-400',
}
export function DishTile({ item, className, icon }: { item: { image_url?: string | null; station?: string; name_ar?: string }; className?: string; icon?: string | null }) {
  if (item.image_url) return (
    <img src={item.image_url} alt={item.name_ar || ''} loading="lazy" decoding="async"
      onLoad={(e) => (e.currentTarget.style.opacity = '1')} style={{ opacity: 0, transition: 'opacity .45s ease' }}
      className={cx('bg-blush-100 object-cover', className)} />
  )
  return (
    <div className={cx('relative grid place-items-center overflow-hidden bg-gradient-to-br', tileBg[item.station || 'hot'], className)}>
      <div className="absolute -end-6 -top-6 size-24 rounded-full bg-white/10" />
      <div className="absolute -start-4 -bottom-8 size-20 rounded-full bg-black/10" />
      <CatIcon icon={icon} className="relative size-9 text-white/90 drop-shadow" />
    </div>
  )
}
