import { useState } from 'react'
import { initials } from '../lib/format'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, ReceiptText, MonitorPlay, UtensilsCrossed, Gift, CalendarHeart, FileText, Building2, Boxes, Truck,
  Users, Settings, Smartphone, ConciergeBell, UserRound, LogOut, Menu as MenuIcon, X, Activity, Radar, MapPinned, CalendarClock, Cable, Store,
} from 'lucide-react'
import { portalForRole } from '../lib/portals'
import { useI18n } from '../lib/i18n'
import { useAuth, type Role } from '../lib/auth'
import { Logo, LangToggle, NotificationsBell } from '../components/common'
import { cx } from '../components/ui'

type Item = { to: string; key: string; icon: any; roles?: Role[]; ext?: boolean }
const MGR: Role[] = ['admin', 'manager']
const groups: { key: string; items: Item[] }[] = [
  { key: 'grp_ops', items: [
    { to: '/admin', key: 'nav_dashboard', icon: LayoutDashboard, roles: MGR },
    { to: '/kds', key: 'nav_kds', icon: MonitorPlay, roles: [...MGR, 'chef'], ext: true },
  ] },
  { key: 'grp_lounge', items: [
    { to: '/admin/service', key: 'nav_service', icon: Radar, roles: MGR },
    { to: '/admin/lounges', key: 'nav_lounges', icon: MapPinned, roles: MGR },
    { to: '/admin/shifts', key: 'nav_shifts', icon: CalendarClock, roles: MGR },
    { to: '/admin/integration', key: 'nav_integration', icon: Cable, roles: MGR },
  ] },
  { key: 'grp_backoffice', items: [
    { to: '/admin/menu', key: 'nav_menu', icon: UtensilsCrossed, roles: [...MGR, 'chef'] },
    { to: '/admin/lounge-stock', key: 'nav_lounge_stock', icon: Store, roles: MGR },
    { to: '/admin/orders', key: 'nav_orders', icon: ReceiptText, roles: MGR },
  ] },
  { key: 'grp_sales', items: [
    { to: '/admin/events', key: 'nav_events', icon: CalendarHeart, roles: MGR },
    { to: '/admin/packages', key: 'nav_packages', icon: Gift, roles: MGR },
    { to: '/admin/invoices', key: 'nav_invoices', icon: FileText, roles: MGR },
    { to: '/admin/clients', key: 'nav_clients', icon: Building2, roles: MGR },
  ] },
  { key: 'grp_stock', items: [
    { to: '/admin/stock-live', key: 'nav_stock_live', icon: Activity, roles: [...MGR, 'storekeeper', 'chef'] },
    { to: '/admin/inventory', key: 'nav_inventory', icon: Boxes, roles: [...MGR, 'storekeeper', 'chef'] },
    { to: '/admin/purchasing', key: 'nav_purchasing', icon: Truck, roles: [...MGR, 'storekeeper'] },
  ] },
  { key: 'grp_team', items: [
    { to: '/admin/team', key: 'nav_staff', icon: Users, roles: MGR },
    { to: '/admin/settings', key: 'nav_settings', icon: Settings, roles: MGR },
  ] },
  { key: 'grp_apps', items: [
    { to: '/app/waiter', key: 'nav_waiter', icon: ConciergeBell, roles: MGR, ext: true },
    { to: '/app/customer', key: 'nav_customer', icon: Smartphone, roles: MGR, ext: true },
    { to: '/app/staff', key: 'nav_staffapp', icon: UserRound, ext: true },
  ] },
]

export default function AdminLayout() {
  const { t } = useI18n()
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const role = profile!.role
  const portal = portalForRole(role)
  const { lang } = useI18n()

  const nav = (
    <nav className="flex-1 space-y-6 overflow-y-auto no-scrollbar px-3 py-4">
      {groups.map((g) => {
        const items = g.items.filter((i) => !i.roles || i.roles.includes(role))
        if (!items.length) return null
        return (
          <div key={g.key}>
            <div className="mb-2 px-3 text-[11px] font-medium uppercase tracking-wider text-white/35">{t(g.key)}</div>
            <div className="space-y-0.5">
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === '/admin'} onClick={() => setOpen(false)}
                  className={({ isActive }) => cx('group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition',
                    isActive ? 'bg-white/10 text-white shadow-[inset_3px_0_0_var(--color-copper-500)] rtl:shadow-[inset_-3px_0_0_var(--color-copper-500)]' : 'text-white/60 hover:bg-white/5 hover:text-white')}>
                  <i.icon className="size-[18px] shrink-0 text-copper-400" />
                  <span className="truncate">{t(i.key)}</span>
                </NavLink>
              ))}
            </div>
          </div>
        )
      })}
    </nav>
  )

  return (
    <div className="flex min-h-full">
      {/* Sidebar */}
      <aside className={cx('hero-dark fixed inset-y-0 start-0 z-40 flex w-64 flex-col transition-transform',
        !open && 'max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full')}>
        <div className="absolute inset-x-0 top-0 h-1" style={{ background: portal.accent }} />
        <div className="flex h-20 items-center justify-between px-5">
          <Logo className="h-11" />
          <button className="text-white/70 lg:hidden" onClick={() => setOpen(false)}><X /></button>
        </div>
        {nav}
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-full brand-gradient text-sm font-semibold text-white">{initials(profile!.full_name)}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-white">{profile!.full_name}</div>
              <div className="text-xs text-white/45">{t(`role_${role}`)}</div>
            </div>
            <button onClick={signOut} title={t('sign_out')} className="rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white"><LogOut className="size-4 flip-rtl" /></button>
          </div>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-ink-950/50 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col lg:ms-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-100 bg-blush-50/85 px-4 backdrop-blur-md sm:px-8">
          <button className="rounded-full p-2 hover:bg-ink-100 lg:hidden" onClick={() => setOpen(true)}><MenuIcon className="size-5" /></button>
          <div className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-ink-800" style={{ background: portal.accentSoft }}>
            <portal.icon className="size-3.5" />{portal.name[lang === 'ar' ? 0 : 1]}
          </div>
          <div className="hidden text-sm text-ink-500 md:block">{t('app_tag')}</div>
          <div className="ms-auto flex items-center gap-2">
            <LangToggle />
            <NotificationsBell />
          </div>
        </header>
        <main key={loc.pathname} className="flex-1 p-4 sm:p-8 animate-[var(--animate-fade-up)]">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
