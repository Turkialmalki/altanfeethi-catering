import { StrictMode, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { Toaster } from 'sonner'
import Demo from './pages/Demo'
import { LiveNotifier } from './components/LiveNotifier'
import { AnimatedLogo } from './components/common'
import './index.css'
import { I18nProvider, useI18n } from './lib/i18n'
import { AuthProvider, homeFor, useAuth, type Role } from './lib/auth'
import Login, { GuestOnly } from './pages/Login'
import { GUEST_APP } from './lib/format'
const AdminLayout = lazy(() => import('./layouts/AdminLayout'))

const Dashboard = lazy(() => import('./pages/admin/Dashboard'))
const Orders = lazy(() => import('./pages/admin/Orders'))
const MenuPage = lazy(() => import('./pages/admin/Menu'))
const Packages = lazy(() => import('./pages/admin/Packages'))
const Events = lazy(() => import('./pages/admin/Events'))
const EventDetail = lazy(() => import('./pages/admin/EventDetail'))
const Invoices = lazy(() => import('./pages/admin/Invoices'))
const Clients = lazy(() => import('./pages/admin/Clients'))
const Inventory = lazy(() => import('./pages/admin/Inventory'))
const Purchasing = lazy(() => import('./pages/admin/Purchasing'))
const LiveStock = lazy(() => import('./pages/admin/LiveStock'))
const Team = lazy(() => import('./pages/admin/Team'))
const Settings = lazy(() => import('./pages/admin/Settings'))
const Kds = lazy(() => import('./pages/Kds'))
const Lounges = lazy(() => import('./pages/admin/Lounges'))
const LoungeStockPage = lazy(() => import('./pages/admin/LoungeStockPage'))
const ShiftsPage = lazy(() => import('./pages/admin/Shifts'))
const Service = lazy(() => import('./pages/admin/Service'))
const Integration = lazy(() => import('./pages/admin/Integration'))
const WaiterApp = lazy(() => import('./pages/app/Waiter'))
const StaffApp = lazy(() => import('./pages/app/Staff'))
const InvoicePrint = lazy(() => import('./pages/print/InvoicePrint'))
const TableCardsPrint = lazy(() => import('./pages/print/TableCards'))
const BeoPrint = lazy(() => import('./pages/print/BeoPrint'))

function Splash() {
  return (
    <div className="hero-dark grid h-full place-items-center">
      <AnimatedLogo loop className="w-36" />
    </div>
  )
}

function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { session, profile, loading } = useAuth()
  if (loading || (session && !profile)) return <Splash />
  if (!session || !profile) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (roles && !roles.includes(profile.role)) return <Navigate to={homeFor(profile.role)} replace />
  return <Suspense fallback={<Splash />}>{children}</Suspense>
}

function Home() {
  const { session, profile, loading } = useAuth()
  if (loading || (session && !profile)) return <Splash />
  if (!session || !profile) return <Login />
  return <Navigate to={homeFor(profile.role)} replace />
}

const MGR: Role[] = ['admin', 'manager']
const STOCK: Role[] = ['admin', 'manager', 'storekeeper']

function App() {
  const { dir } = useI18n()
  return (
    <>
      <Toaster position="top-center" richColors dir={dir} toastOptions={{ style: { fontFamily: 'Readex Pro' } }} />
      <LiveNotifier />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/demo" element={<Demo />} />
        <Route path="/login/*" element={<Navigate to="/" replace />} />
        <Route path="/guest" element={<Guard roles={['customer']}><GuestOnly /></Guard>} />
        <Route path="/admin" element={<Guard roles={[...MGR, 'caterer', 'storekeeper', 'chef']}><AdminLayout /></Guard>}>
          <Route index element={<Guard roles={MGR}><Dashboard /></Guard>} />
          <Route path="orders" element={<Guard roles={[...MGR, 'caterer']}><Orders /></Guard>} />
          <Route path="menu" element={<Guard roles={[...MGR, 'caterer', 'chef']}><MenuPage /></Guard>} />
          <Route path="packages" element={<Guard roles={MGR}><Packages /></Guard>} />
          <Route path="events" element={<Guard roles={MGR}><Events /></Guard>} />
          <Route path="events/:id" element={<Guard roles={MGR}><EventDetail /></Guard>} />
          <Route path="invoices" element={<Guard roles={MGR}><Invoices /></Guard>} />
          <Route path="clients" element={<Guard roles={MGR}><Clients /></Guard>} />
          <Route path="inventory" element={<Guard roles={[...STOCK, 'chef', 'caterer']}><Inventory /></Guard>} />
          <Route path="purchasing" element={<Guard roles={STOCK}><Purchasing /></Guard>} />
          <Route path="stock-live" element={<Guard roles={[...STOCK, 'chef']}><LiveStock /></Guard>} />
          <Route path="team" element={<Guard roles={MGR}><Team /></Guard>} />
          <Route path="settings" element={<Guard roles={MGR}><Settings /></Guard>} />
          <Route path="service" element={<Guard roles={MGR}><Service /></Guard>} />
          <Route path="lounges" element={<Guard roles={MGR}><Lounges /></Guard>} />
          <Route path="lounge-stock" element={<Guard roles={[...MGR, 'caterer']}><LoungeStockPage /></Guard>} />
          <Route path="shifts" element={<Guard roles={MGR}><ShiftsPage /></Guard>} />
          <Route path="integration" element={<Guard roles={MGR}><Integration /></Guard>} />
        </Route>
        <Route path="/kds" element={<Guard roles={[...MGR, 'chef']}><Kds /></Guard>} />
        <Route path="/bar" element={<Guard roles={[...MGR, 'chef']}><Kds device="bar" /></Guard>} />
        <Route path="/t/:code" element={<ToGuestApp />} />
        <Route path="/app/waiter" element={<Guard roles={[...MGR, 'waiter']}><WaiterApp /></Guard>} />
        <Route path="/app/staff" element={<Guard roles={['admin', 'manager', 'caterer', 'staff', 'waiter', 'chef', 'storekeeper']}><StaffApp /></Guard>} />
        <Route path="/print/invoice/:id" element={<Guard><InvoicePrint /></Guard>} />
        <Route path="/print/tables" element={<Guard roles={[...MGR]}><TableCardsPrint /></Guard>} />
        <Route path="/print/beo/:id" element={<Guard roles={[...MGR, 'chef']}><BeoPrint /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter><App /></BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  </StrictMode>,
)

/** Table QR codes printed before the guest app moved keep working: send them to ALTANFEETHI Cuisine with the same table and query. */
function ToGuestApp() {
  const { code } = useParams()
  useEffect(() => { window.location.replace(`${GUEST_APP}/t/${code}${window.location.search}`) }, [code])
  return <Splash />
}
