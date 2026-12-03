import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, LayoutDashboard, WifiOff } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { useAuth, isManager } from '../lib/auth'
import { useOnline } from '../lib/hooks'
import { Emblem, LangToggle, NotificationsBell } from '../components/common'
import { cx } from '../components/ui'
import { portalForRole } from '../lib/portals'

export type Tab<T extends string> = { key: T; label: string; icon: any; badge?: number }

/**
 * Phone-first app frame in an iOS / Revolut style: large title that collapses into a frosted bar
 * on scroll, content cards on a warm grey canvas, and a floating frosted tab dock.
 */
export function MobileShell<T extends string>({ title, subtitle, tabs, tab, onTab, children, headerExtra, hero }: {
  title: ReactNode; subtitle?: ReactNode; tabs: Tab<T>[]; tab: T; onTab: (t: T) => void; children: ReactNode; headerExtra?: ReactNode; hero?: ReactNode
}) {
  const { t, lang } = useI18n()
  const { profile, signOut } = useAuth()
  const portal = portalForRole(profile?.role)
  const online = useOnline()
  const [scrolled, setScrolled] = useState(false)
  const main = useRef<HTMLElement>(null)
  const idx = Math.max(0, tabs.findIndex((x) => x.key === tab))
  return (
    <div className="min-h-full bg-ink-950 sm:py-6">
      <div className="ios-bg relative mx-auto flex min-h-screen max-w-md flex-col sm:h-[calc(100vh-3rem)] sm:min-h-0 sm:overflow-hidden sm:rounded-[2.6rem] sm:shadow-[var(--shadow-pop)] sm:ring-[10px] sm:ring-ink-800">
        {/* collapsing bar */}
        <header className={cx('sticky top-0 z-30 flex items-center gap-2 px-4 pb-2 pt-[max(env(safe-area-inset-top),.75rem)] transition-all sm:absolute sm:inset-x-0',
          scrolled ? 'ios-bar border-b hairline' : 'bg-transparent')}>
          <span className="h-1 w-6 rounded-full" style={{ background: portal.accent }} />
          <Emblem className="h-6" />
          <div className={cx('min-w-0 flex-1 truncate text-center text-[17px] font-semibold transition-all duration-300', scrolled ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1')}>{title}</div>
          <LangToggle compact />
          <NotificationsBell />
          {isManager(profile?.role)
            ? <Link to="/admin" className="press grid size-9 place-items-center rounded-full bg-white text-ink-700 shadow-[0_1px_2px_rgb(0,0,0,.06)]"><LayoutDashboard className="size-4" /></Link>
            : <button onClick={signOut} aria-label={t('sign_out')} className="press grid size-9 place-items-center rounded-full bg-white text-ink-700 shadow-[0_1px_2px_rgb(0,0,0,.06)]"><LogOut className="size-4 flip-rtl" /></button>}
        </header>
        {!online && <div className="flex items-center gap-2 bg-warning-600 px-4 py-2 text-xs font-medium text-white"><WifiOff className="size-4" />{t('offline')}</div>}
        <main ref={main} onScroll={(e) => setScrolled((e.target as HTMLElement).scrollTop > 36)} className="flex-1 overflow-y-auto pb-32 sm:min-h-0 sm:pt-14">
          <div className="px-5 pb-3 pt-1">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink-500">
              <span className="size-2 rounded-full" style={{ background: portal.accent }} />{portal.name[lang === 'ar' ? 0 : 1]}{subtitle && <span className="truncate">· {subtitle}</span>}
            </div>
            <h1 className="ios-large-title mt-0.5 truncate">{title}</h1>
          </div>
          {hero}
          {headerExtra && <div className="px-4 pb-3">{headerExtra}</div>}
          <div key={String(tab)} className="anim-slide">{children}</div>
        </main>
        {/* floating dock */}
        <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md px-4 pb-[max(env(safe-area-inset-bottom),.9rem)] sm:absolute">
          <div className="ios-dock relative flex rounded-[26px] p-1.5">
            <div className="absolute bottom-1.5 top-1.5 rounded-[20px] bg-ink-900 transition-all duration-500 ease-[cubic-bezier(.2,.8,.2,1)]"
              style={{ width: `calc((100% - 12px) / ${tabs.length})`, insetInlineStart: `calc(6px + (100% - 12px) / ${tabs.length} * ${idx})` }} />
            {tabs.map((x) => (
              <button key={x.key} onClick={() => { onTab(x.key); main.current?.scrollTo({ top: 0, behavior: 'smooth' }) }}
                className={cx('press relative z-10 flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors', tab === x.key ? 'text-white' : 'text-ink-500')}>
                <x.icon className="size-[22px]" strokeWidth={tab === x.key ? 2.2 : 1.8} />
                <span className="max-w-full truncate px-1">{x.label}</span>
                {!!x.badge && <span className="absolute end-[18%] top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-copper-500 px-1 text-[10px] font-bold text-white num ring-2 ring-white">{x.badge}</span>}
              </button>
            ))}
          </div>
        </nav>
      </div>
    </div>
  )
}
