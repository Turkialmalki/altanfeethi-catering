import { Briefcase, ChefHat, ConciergeBell, Warehouse, UserRound, Store, ShieldCheck } from 'lucide-react'
import type { Role } from './auth'

/**
 * One sign-in for everyone; the account's role decides which platform opens.
 * This map gives each platform its name, accent and home screen (used by the shells and the sign-in page).
 */
export type PortalKey = 'admin' | 'manage' | 'caterer' | 'kitchen' | 'waiter' | 'store' | 'staff'
export type Portal = { key: PortalKey; roles: Role[]; home: string; icon: any; accent: string; accentSoft: string; name: [string, string]; tagline: [string, string] }

export const PORTALS: Portal[] = [
  { key: 'admin', roles: ['admin'], home: '/admin', icon: ShieldCheck, accent: '#CE7A5B', accentSoft: 'rgba(206,122,91,.16)',
    name: ['إدارة النظام', 'System administration'], tagline: ['كل الصالات والحسابات والتكامل', 'All terminals, accounts & integration'] },
  { key: 'manage', roles: ['manager'], home: '/admin/service', icon: Briefcase, accent: '#A25436', accentSoft: 'rgba(162,84,54,.16)',
    name: ['بوابة التموين', 'Catering Portal'], tagline: ['الصالات والمناطق والطاولات والنُدُل والورديات', 'Terminals, zones, tables, waiters & shifts'] },
  { key: 'caterer', roles: ['caterer'], home: '/admin/menu', icon: Store, accent: '#D19A3A', accentSoft: 'rgba(209,154,58,.16)',
    name: ['المكتب الخلفي للمتعهد', 'Caterer back office'], tagline: ['القائمة ومخزون الصالات والطلبات', 'Menu, lounge stock & orders'] },
  { key: 'kitchen', roles: ['chef'], home: '/kds', icon: ChefHat, accent: '#3E9A72', accentSoft: 'rgba(62,154,114,.16)',
    name: ['شاشة المطبخ', 'Kitchen display'], tagline: ['قبول الطلبات وتجهيزها', 'Accept & prepare orders'] },
  { key: 'waiter', roles: ['waiter'], home: '/app/waiter', icon: ConciergeBell, accent: '#4A8CC2', accentSoft: 'rgba(74,140,194,.16)',
    name: ['جهاز النادل', 'Waiter device'], tagline: ['الطلبات والنداءات والتحقق من الضيف', 'Orders, calls & guest verification'] },
  { key: 'store', roles: ['storekeeper'], home: '/admin/stock-live', icon: Warehouse, accent: '#8A7A5A', accentSoft: 'rgba(138,122,90,.16)',
    name: ['المستودع', 'Warehouse'], tagline: ['المخزون والمشتريات والجرد', 'Stock, purchasing & counts'] },
  { key: 'staff', roles: ['staff'], home: '/app/staff', icon: UserRound, accent: '#9C7FC9', accentSoft: 'rgba(156,127,201,.16)',
    name: ['الموظفون', 'Team'], tagline: ['الورديات والحضور والمهام', 'Shifts, time clock & tasks'] },
]

export const portalForRole = (r?: Role | null) => PORTALS.find((p) => r && p.roles.includes(r)) || PORTALS[0]

/** Demo accounts, one per kind of user (password Demo@2026). */
export const DEMO_ACCOUNTS: { email: string; name: string; role: Role; where?: [string, string] }[] = [
  { email: 'admin@altanfeethi.demo', name: 'أحمد', role: 'admin' },
  { email: 'manager@altanfeethi.demo', name: 'نورة', role: 'manager', where: ['الرياض', 'Riyadh'] },
  { email: 'manager.jed@altanfeethi.demo', name: 'هيفاء', role: 'manager', where: ['جدة', 'Jeddah'] },
  { email: 'caterer@altanfeethi.demo', name: 'لمى', role: 'caterer' },
  { email: 'chef@altanfeethi.demo', name: 'خالد', role: 'chef', where: ['الرياض', 'Riyadh'] },
  { email: 'chef.jed@altanfeethi.demo', name: 'سلطان', role: 'chef', where: ['جدة', 'Jeddah'] },
  { email: 'bar@altanfeethi.demo', name: 'بدر', role: 'chef', where: ['باريستا · الرياض', 'Barista · Riyadh'] },
  { email: 'waiter@altanfeethi.demo', name: 'فهد', role: 'waiter', where: ['الرياض · أ، ب', 'Riyadh · A, B'] },
  { email: 'waiter2@altanfeethi.demo', name: 'سارة', role: 'waiter', where: ['الرياض · ج', 'Riyadh · C'] },
  { email: 'waiter3@altanfeethi.demo', name: 'عبدالله', role: 'waiter', where: ['جدة', 'Jeddah'] },
  { email: 'store@altanfeethi.demo', name: 'ماجد', role: 'storekeeper' },
  { email: 'staff@altanfeethi.demo', name: 'يوسف', role: 'staff' },
]
export const MEMBER_DEMO = { email: 'customer@altanfeethi.demo', name: 'سعود', fr: 'FR-100245' }
