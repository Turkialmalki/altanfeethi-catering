import { Briefcase, ChefHat, ConciergeBell, Warehouse, UserRound, ShoppingBag } from 'lucide-react'
import type { Role } from './auth'

/**
 * Each user type has its own platform ("portal"): its own entry page, login, accent and home.
 * They share one brand and one database, so they stay linked, but an account only signs in
 * through the portal of its role.
 */
export type PortalKey = 'manage' | 'kitchen' | 'waiter' | 'store' | 'staff' | 'customer'
export type Portal = {
  key: PortalKey; roles: Role[]; home: string; icon: any; accent: string; accentSoft: string
  name: [string, string]; tagline: [string, string]; demo: { email: string; label: [string, string] }[]; signup?: boolean
}

export const PORTALS: Portal[] = [
  { key: 'manage', roles: ['admin', 'manager'], home: '/admin', icon: Briefcase, accent: '#CE7A5B', accentSoft: 'rgba(206,122,91,.16)',
    name: ['بوابة الإدارة', 'Management'], tagline: ['المبيعات والمناسبات والفواتير والتقارير', 'Sales, events, invoices & reports'],
    demo: [{ email: 'admin@altanfeethi.demo', label: ['مدير النظام', 'Administrator'] }, { email: 'manager@altanfeethi.demo', label: ['مدير العمليات', 'Operations manager'] }] },
  { key: 'kitchen', roles: ['chef'], home: '/kds', icon: ChefHat, accent: '#3E9A72', accentSoft: 'rgba(62,154,114,.16)',
    name: ['بوابة المطبخ', 'Kitchen'], tagline: ['شاشة الطلبات الحية والوصفات', 'Live tickets & recipes'],
    demo: [{ email: 'chef@altanfeethi.demo', label: ['الشيف', 'Chef'] }] },
  { key: 'waiter', roles: ['waiter'], home: '/app/waiter', icon: ConciergeBell, accent: '#4A8CC2', accentSoft: 'rgba(74,140,194,.16)',
    name: ['بوابة الضيافة', 'Floor & Waiters'], tagline: ['أخذ الطلبات وإرسالها للمطبخ', 'Take orders, send to kitchen'],
    demo: [{ email: 'waiter@altanfeethi.demo', label: ['النادل', 'Waiter'] }] },
  { key: 'store', roles: ['storekeeper'], home: '/admin/stock-live', icon: Warehouse, accent: '#D19A3A', accentSoft: 'rgba(209,154,58,.16)',
    name: ['بوابة المستودع', 'Warehouse'], tagline: ['المخزون والمشتريات والجرد', 'Stock, purchasing & counts'],
    demo: [{ email: 'store@altanfeethi.demo', label: ['أمين المستودع', 'Storekeeper'] }] },
  { key: 'staff', roles: ['staff'], home: '/app/staff', icon: UserRound, accent: '#9C7FC9', accentSoft: 'rgba(156,127,201,.16)',
    name: ['بوابة الموظفين', 'Team'], tagline: ['الورديات والحضور والمهام', 'Shifts, time clock & tasks'],
    demo: [{ email: 'staff@altanfeethi.demo', label: ['الموظف', 'Staff member'] }] },
  { key: 'customer', roles: ['customer'], home: '/app/customer', icon: ShoppingBag, accent: '#E5B29D', accentSoft: 'rgba(229,178,157,.18)',
    name: ['بوابة العملاء', 'Customers'], tagline: ['اطلب، تابع طلبك، واحجز مناسبتك', 'Order, track & book events'],
    demo: [{ email: 'customer@altanfeethi.demo', label: ['العميل', 'Customer'] }], signup: true },
]

export const portalByKey = (k?: string) => PORTALS.find((p) => p.key === k)
export const portalForRole = (r?: Role | null) => PORTALS.find((p) => r && p.roles.includes(r)) || PORTALS[0]
