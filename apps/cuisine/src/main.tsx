import { StrictMode, lazy, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'sonner'
import './index.css'
import { I18n, useT } from './lib/i18n'
import Table from './screens/Table'
import Home from './screens/Home'

const PayReturn = lazy(() => import('./screens/PayReturn'))
const Feedback = lazy(() => import('./screens/Feedback'))

function App() {
  const { lang } = useT()
  // fade the HTML splash out once React has painted
  useEffect(() => { const s = document.getElementById('splash'); if (s) { s.classList.add('gone'); setTimeout(() => s.remove(), 600) } }, [])
  return (
    <>
      <Toaster position="top-center" offset={74} dir={lang === 'ar' ? 'rtl' : 'ltr'} toastOptions={{ style: { borderRadius: 18, fontFamily: 'inherit', background: '#1C252C', color: '#fff', border: 0 } }} />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/t/:code" element={<Table />} />
          <Route path="/pay/return" element={<PayReturn />} />
          <Route path="/f/:token" element={<Feedback />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><I18n><BrowserRouter><App /></BrowserRouter></I18n></StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
