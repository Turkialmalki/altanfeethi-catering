import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, LayoutDashboard, WifiOff } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { useAuth, isManager } from '../lib/auth'
import { useOnline } from '../lib/hooks'
import { Emblem, LangToggle, NotificationsBell } from '../components/common'
import { cx } from '../components/ui'
import { portalForRole } from '../lib/portals'

export type Tab<T extends string> = { key: T; label: string; icon: any; badge?: number }

/** Phone-first app frame: dark branded header, scrollable content, bottom tab bar. Centered on desktop. */
export function MobileShell<T extends string>({ title, subtitle, tabs, tab, onTab, children, headerExtra }: {
  title: ReactNode; subtitle?: ReactNode; tabs: Tab<T>[]; tab: T; onTab: (t: T) => void; children: ReactNode; headerExtra?: ReactNode
}) {
  const { t, lang } = useI18n()
  const { profile, signOut } = useAuth()
  const portal = portalForRole(profile?.role)
  const online = useOnline()
  return (
    <div className="min-h-full bg-ink-900 sm:py-6">
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col bg-blush-50 sm:h-[calc(100vh-3rem)] sm:min-h-0 sm:overflow-hidden sm:rounded-[2.2rem] sm:shadow-[var(--shadow-pop)] sm:ring-8 sm:ring-ink-800">
        <header className="hero-dark relative overflow-hidden px-5 pb-6 pt-[max(env(safe-area-inset-top),1rem)] text-white">
          <div className="absolute inset-x-0 top-0 h-1" style={{ background: portal.accent }} />
          <div className="flex items-center gap-2">
            <Emblem className="h-7" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold">{title}</div>
              <div className="flex items-center gap-1.5 truncate text-xs text-white/55"><span className="size-1.5 shrink-0 rounded-full" style={{ background: portal.accent }} />{portal.name[lang === 'ar' ? 0 : 1]}{subtitle && <> · {subtitle}</>}</div>
            </div>
            <LangToggle dark />
            <NotificationsBell dark />
            {isManager(profile?.role)
              ? <Link to="/admin" className="glass grid size-9 place-items-center rounded-full"><LayoutDashboard className="size-4" /></Link>
              : <button onClick={signOut} aria-label={t('sign_out')} className="glass grid size-9 place-items-center rounded-full"><LogOut className="size-4 flip-rtl" /></button>}
          </div>
          {headerExtra && <div className="mt-4">{headerExtra}</div>}
          <div className="pointer-events-none absolute -end-16 -top-16 size-48 rounded-full border border-copper-500/25" />
        </header>
        {!online && <div className="flex items-center gap-2 bg-warning-600 px-4 py-2 text-xs font-medium text-white"><WifiOff className="size-4" />{t('offline')}</div>}
        <main className="flex-1 overflow-y-auto pb-28 sm:min-h-0">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-ink-100 bg-white/95 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur sm:absolute sm:rounded-b-[2.2rem]">
          <div className="flex justify-around">
            {tabs.map((x) => (
              <button key={x.key} onClick={() => onTab(x.key)} className={cx('relative flex flex-1 flex-col items-center gap-1 py-1 text-[11px] font-medium transition', tab === x.key ? 'text-copper-700' : 'text-ink-400')}>
                <span className={cx('grid h-8 w-14 place-items-center rounded-full transition', tab === x.key && 'bg-blush-100')}><x.icon className="size-5" /></span>
                {x.label}
                {!!x.badge && <span className="absolute top-0 start-1/2 ms-3 grid min-w-5 h-5 place-items-center rounded-full bg-copper-500 px-1 text-[10px] text-white num">{x.badge}</span>}
              </button>
            ))}
          </div>
        </nav>
      </div>
    </div>
  )
}
