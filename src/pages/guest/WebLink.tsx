import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { UtensilsCrossed, ShoppingBag, ReceiptText, Smartphone, UserRound, ChevronLeft, ScanLine, BellRing as Bell, CheckCircle2, MapPin, ShieldCheck, Plane, QrCode, LogOut, MessageSquareText, BellRing, X, Sparkles } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/hooks'
import { Emblem, LangToggle } from '../../components/common'
import { Cta } from '../../components/ios'
import { cx } from '../../components/ui'
import { enablePush, pushPermission, needsInstall, syncPush } from '../../lib/push'
import {
  useGuestMenu, useGuestState, MenuBrowser, CartView, OrderCard, WaiterCall, PlacedSheet, RateSheet, CartPill, ErrorState, LiveStrip, submitOrder, mergeLine, lineTotal,
  type GLine, type GOrder,
} from './shared'

type Info = { table_id: string; code: string; label: string; zone: { name_ar: string; name_en: string }; lounge: { name_ar: string; name_en: string; provider: string }; terminal: { name_ar: string; name_en: string } }
type Step = 'loading' | 'error' | 'welcome' | 'browse' | 'mobile' | 'pick' | 'otp' | 'blocked' | 'app'

/** Checked-in demo guests at Riyadh (see the demo script). */
export const DEMO_GUESTS = [
  { phone: '0555000222', name: 'ريم العنزي' },
  { phone: '0555000111', name: 'ليلى الحربي' },
  { phone: '0555000555', name: 'هند الدوسري' },
]

/** Catering web link: /t/:code from the table's NFC tag or QR code. No skip — every request is tied to a contact. */
export default function WebLink() {
  const { code = '' } = useParams()
  const { t, lang, pick } = useI18n()
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const storeKey = `wl-token-${code.toLowerCase()}`
  const [step, setStep] = useState<Step>('loading')
  const [err, setErr] = useState('')
  const [info, setInfo] = useState<Info | null>(null)
  const [token, setToken] = useState<string | null>(() => { try { return localStorage.getItem(storeKey) } catch { return null } })
  const [phone, setPhone] = useState('')
  const [contacts, setContacts] = useState<{ id: string; name: string; member: boolean }[]>([])
  const [contact, setContact] = useState<string>('')
  const [demo, setDemo] = useState('')
  const [otp, setOtp] = useState(['', '', '', ''])
  const [busy, setBusy] = useState(false)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const [intent, setIntent] = useState<'order' | 'call' | null>(null)
  const pendingKey = `wl-pending-cart-${code.toLowerCase()}`
  const [params, setParams] = useSearchParams()

  /** Demo shortcut: verify a checked-in demo guest in one tap (the backend returns the code in demo mode). */
  const quickGuest = async (g: { phone: string; name: string }, call = false) => {
    setBusy(true)
    try { localStorage.removeItem(storeKey) } catch { /* ignore */ }
    const r1 = await supabase.rpc('wl_request_otp', { p_code: code, p_phone: g.phone })
    if (r1.error) { setBusy(false); setStep('welcome'); return toast.error(t(errKey(r1.error))) }
    const d = r1.data as any
    const c = (d.contacts as any[]).find((x) => x.name === g.name) || d.contacts[0]
    const r2 = await supabase.rpc('wl_verify', { p_code: code, p_phone: g.phone, p_client: c.id, p_otp: d.demo_code })
    setBusy(false)
    if (r2.error) { setStep('welcome'); return toast.error(t(errKey(r2.error))) }
    const tk = (r2.data as any).token
    try { localStorage.setItem(storeKey, tk) } catch { /* ignore */ }
    setIntent(call ? 'call' : null); setToken(tk); haptic(30); setStep('app')
    toast.success(`${t('hello')} ${(r2.data as any).first_name || ''} 👋`)
  }

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('table_info', { p_code: code })
      if (error) { setErr(errKey(error)); setStep('error'); return }
      setInfo(data as Info)
      if ((data as Info).lounge.provider !== 'new') { setErr('err_lounge_on_foodics'); setStep('error'); return }
      // a member signed in to the app opens the same session as a verified member
      if (!token && session && profile?.role === 'customer') {
        const r = await supabase.rpc('member_session', { p_code: code })
        if (r.error) { setErr(errKey(r.error)); setStep(errKey(r.error) === 'err_not_checked_in' ? 'blocked' : 'error'); return }
        const tk = (r.data as any).token; setToken(tk); try { localStorage.setItem(storeKey, tk) } catch { /* ignore */ }
        setStep('app'); return
      }
      // /t/<code>?guest=0555000222[&name=…][&call=1] — opened from the demo control center
      const gp = params.get('guest')
      if (gp) {
        const g = DEMO_GUESTS.find((x) => x.phone === gp) || { phone: gp, name: params.get('name') || '' }
        const call = params.get('call') === '1'
        setParams({}, { replace: true })
        // a demo link always starts clean: no cart left over from an earlier run
        try { localStorage.removeItem(pendingKey); Object.keys(localStorage).filter((k) => k.startsWith('cart-')).forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ }
        await quickGuest(g, call); return
      }
      setStep(token ? 'app' : 'welcome')
    })()
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  const requestOtp = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('wl_request_otp', { p_code: code, p_phone: phone })
    setBusy(false)
    if (error) { const k = errKey(error); if (k === 'err_GUEST_NOT_FOUND' || k === 'err_not_checked_in') { setStep('blocked'); return } haptic(80); return toast.error(t(k)) }
    const d = data as any
    setContacts(d.contacts); setDemo(d.demo_code); setOtp(['', '', '', ''])
    if (d.contacts.length > 1) setStep('pick')
    else { setContact(d.contacts[0].id); setStep('otp'); setTimeout(() => boxes.current[0]?.focus(), 350) }
  }
  const verify = async (code4: string) => {
    setBusy(true)
    const { data, error } = await supabase.rpc('wl_verify', { p_code: code, p_phone: phone, p_client: contact, p_otp: code4 })
    setBusy(false)
    if (error) {
      const k = errKey(error)
      if (k === 'err_not_checked_in' || k === 'err_GUEST_NOT_FOUND') { setStep('blocked'); return }
      haptic(80); toast.error(t(k)); setOtp(['', '', '', '']); boxes.current[0]?.focus(); return
    }
    const tk = (data as any).token
    try { localStorage.setItem(storeKey, tk) } catch { /* ignore */ }
    setToken(tk); haptic(30); setStep('app')
    const fn = (data as any).first_name; if (fn) toast.success(`${t('hello')} ${fn} 👋`)
  }
  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, '').slice(-1)
    const n = [...otp]; n[i] = d; setOtp(n)
    if (d && i < 3) boxes.current[i + 1]?.focus()
    if (n.every(Boolean)) verify(n.join(''))
  }

  const TableCard = () => info && (
    <div className="revolut-hero anim-pop relative overflow-hidden rounded-[28px] p-5 text-white">
      <div className="flex items-center gap-2 text-[13px] text-white/60"><MapPin className="size-4" />{pick(info.terminal, 'name')}</div>
      <div className="mt-1 text-[15px] font-medium text-white/85">{pick(info.lounge, 'name')}</div>
      <div className="mt-6 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-white/12 ring-1 ring-white/15"><CheckCircle2 className="size-6 text-copper-300" /></span>
        <div><div className="text-[17px] font-semibold leading-tight">{t('seat_linked')}</div><div className="text-[12px] text-white/55">{t('seat_linked_sub')}</div></div>
      </div>
      <div className="pointer-events-none absolute -end-10 -top-10 size-40 rounded-full border border-copper-300/30" />
    </div>
  )

  if (step === 'browse' && info) return <BrowseMenu code={code} info={info} pendingKey={pendingKey} onBack={() => setStep('welcome')} onVerify={() => { setIntent('order'); setStep('mobile') }} />
  if (step === 'app' && token) return <GuestApp key={token} token={token} pendingKey={pendingKey} startOnCall={intent === 'call'} onExpired={() => { try { localStorage.removeItem(storeKey) } catch { /* ignore */ } setToken(null); setStep('welcome') }} />

  return (
    <div className="ios-bg min-h-dvh">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col md:max-w-lg md:justify-center md:py-10">
        <header className="flex items-center gap-2 px-5 pb-2 pt-[max(env(safe-area-inset-top),1rem)] md:absolute md:inset-x-0 md:top-0 md:mx-auto md:max-w-5xl md:px-8">
          {['mobile', 'pick', 'otp'].includes(step) && <button onClick={() => setStep(step === 'otp' && contacts.length > 1 ? 'pick' : step === 'mobile' ? 'welcome' : 'mobile')} className="press grid size-9 place-items-center rounded-full bg-white shadow-sm"><ChevronLeft className="size-5 ltr:rotate-180" /></button>}
          <Emblem className="h-7" /><span className="text-[15px] font-semibold">{t('app_name')}</span>
          <span className="flex-1" /><LangToggle compact />
        </header>
        <main className="flex flex-1 flex-col px-5 pb-8 md:flex-none md:rounded-[32px] md:bg-white/60 md:p-8 md:shadow-[var(--shadow-card)] md:backdrop-blur-xl">
          {step === 'loading' && <div className="grid flex-1 place-items-center"><Emblem className="h-12 animate-pulse" /></div>}

          {step === 'error' && (
            <div className="anim-pop flex flex-1 flex-col items-center justify-center text-center">
              <div className="grid size-20 place-items-center rounded-full bg-white shadow-[var(--shadow-card)]"><QrCode className="size-9 text-copper-500" /></div>
              <div className="mt-5 text-[22px] font-bold tracking-tight">{err === 'err_lounge_on_foodics' ? t('foodics_lounge_title') : err === 'err_lounge_not_found' ? 'LOUNGE_NOT_FOUND' : t('ntf_table_not_recognized_title')}</div>
              <div className="mt-2 max-w-xs text-[15px] text-ink-500">{err === 'err_lounge_on_foodics' ? t('foodics_lounge_body') : err === 'err_lounge_not_found' ? t('err_lounge_not_found') : t('ntf_table_not_recognized')}</div>
              <button onClick={() => window.location.reload()} className="press mt-6 rounded-full bg-ink-900 px-6 py-3 text-[15px] font-medium text-white">{t('retry')}</button>
            </div>
          )}

          {step === 'blocked' && (
            <div className="anim-pop flex flex-1 flex-col items-center justify-center text-center">
              <div className="grid size-20 place-items-center rounded-full bg-white shadow-[var(--shadow-card)]"><Plane className="size-9 text-copper-500" /></div>
              <div className="mt-5 text-[22px] font-bold tracking-tight">{t('ntf_in_terminal')}</div>
              <div className="mt-2 max-w-xs text-[15px] text-ink-500">{t('catering_after_checkin')}</div>
              <button onClick={() => setStep('welcome')} className="press mt-6 rounded-full bg-ink-900 px-6 py-3 text-[15px] font-medium text-white">{t('back')}</button>
            </div>
          )}

          {step === 'welcome' && info && (
            <div className="anim-slide flex flex-1 flex-col">
              <div className="mt-2"><TableCard /></div>
              <h1 className="ios-large-title mt-7">{t('wl_welcome')}</h1>
              <p className="mt-1.5 text-[15px] text-ink-500">{t('wl_browse_sub')}</p>
              <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                {[[ScanLine, 'wl_step_scan'], [UtensilsCrossed, 'wl_step_choose'], [CheckCircle2, 'wl_step_served']].map(([I, k], i) => (
                  <div key={k as string} className="rounded-2xl bg-white/70 px-2 py-3 shadow-sm">
                    {(() => { const Ico = I as any; return <Ico className={cx('mx-auto size-5', i === 0 ? 'text-success-600' : 'text-copper-600')} /> })()}
                    <div className="mt-1.5 text-[12px] font-medium leading-tight text-ink-700">{t(k as string)}</div>
                  </div>
                ))}
              </div>
              <button onClick={() => { haptic(); setStep('browse') }} className="press brand-gradient mt-6 flex h-[58px] w-full items-center justify-center gap-2.5 rounded-[20px] text-[18px] font-semibold text-white shadow-[0_10px_26px_rgb(162_84_54/.35)]">
                <UtensilsCrossed className="size-5" />{t('wl_browse_menu')}
              </button>
              <button onClick={() => { setIntent('call'); setStep('mobile') }} className="press mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-[18px] bg-white text-[16px] font-semibold text-ink-900 shadow-[var(--shadow-card)]">
                <Bell className="size-5 text-copper-600" />{t('call_waiter')}
              </button>
              <div className="mt-6 overflow-hidden rounded-[20px] bg-white shadow-[var(--shadow-card)]">
                <button onClick={() => { setIntent(null); setStep('mobile') }} className="press flex w-full items-center gap-3 px-4 py-3.5 text-start">
                  <span className="grid size-9 place-items-center rounded-xl bg-blush-100 text-copper-700"><Smartphone className="size-[18px]" /></span>
                  <span className="flex-1"><span className="block text-[15px] font-semibold">{t('verify_mobile')}</span><span className="block text-[12px] text-ink-500">{t('verify_mobile_sub')}</span></span>
                  <ChevronLeft className="size-4 text-ink-300 ltr:rotate-180" />
                </button>
                <div className="ms-16 h-px bg-ink-100" />
                <button onClick={() => { sessionStorage.setItem('member_table', code || ''); nav(`/login?member=1&next=/t/${code}`) }} className="press flex w-full items-center gap-3 px-4 py-3.5 text-start">
                  <span className="grid size-9 place-items-center rounded-xl bg-ink-900 text-white"><UserRound className="size-[18px]" /></span>
                  <span className="flex-1"><span className="block text-[15px] font-semibold">{t('member_login')}</span><span className="block text-[12px] text-ink-500">{t('member_login_sub')}</span></span>
                  <ChevronLeft className="size-4 text-ink-300 ltr:rotate-180" />
                </button>
              </div>
              <div className="mt-6 rounded-[20px] border border-dashed border-copper-300 bg-blush-50/70 p-3.5">
                <div className="mb-2.5 flex items-center gap-2 text-[13px] font-semibold text-copper-800"><Sparkles className="size-4" />{lang === 'ar' ? 'دخول سريع للعرض التجريبي' : 'Demo quick sign-in'}<span className="text-[11px] font-normal text-ink-400">· {lang === 'ar' ? 'بدون رمز' : 'no code needed'}</span></div>
                <div className="grid grid-cols-3 gap-2">
                  {DEMO_GUESTS.map((g) => (
                    <button key={g.phone} disabled={busy} onClick={() => quickGuest(g)} className="press flex flex-col items-center gap-1 rounded-2xl bg-white px-2 py-3 shadow-sm disabled:opacity-50">
                      <span className="grid size-10 place-items-center rounded-full brand-gradient text-[15px] font-bold text-white">{g.name.slice(0, 1)}</span>
                      <span className="text-[13px] font-semibold leading-tight">{g.name.split(' ')[0]}</span>
                      <span className="text-[10px] text-ink-400 num" dir="ltr">{g.phone}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-auto flex items-center justify-center gap-1.5 pt-8 text-[12px] text-ink-400"><ShieldCheck className="size-4" />{t('wl_contact_note')}</div>
            </div>
          )}

          {step === 'mobile' && intent && (
            <div className="anim-pop mb-1 mt-2 flex items-center gap-2 rounded-2xl bg-blush-100 px-3.5 py-2.5 text-[13px] font-medium text-copper-800"><ShieldCheck className="size-4" />{t(intent === 'order' ? 'wl_verify_to_order' : 'wl_verify_to_call')}</div>
          )}
          {step === 'mobile' && (
            <div className="anim-slide flex flex-1 flex-col">
              <h1 className="ios-large-title mt-4">{t('your_mobile')}</h1>
              <p className="mt-2 text-[15px] text-ink-500">{t('your_mobile_sub')}</p>
              <div dir="ltr" className="mt-8 flex h-16 items-center gap-3 rounded-2xl bg-white px-4 shadow-[var(--shadow-card)] focus-within:ring-2 focus-within:ring-copper-500/30">
                <span className="text-[18px] font-semibold text-ink-500">🇸🇦 +966</span>
                <input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} onKeyDown={(e) => e.key === 'Enter' && requestOtp()}
                  placeholder="05X XXX XXXX" className="h-full flex-1 bg-transparent text-[22px] font-semibold tracking-wider outline-none num" />
              </div>
              <div className="mt-auto pt-8"><Cta onClick={requestOtp} loading={busy} disabled={phone.length < 9}>{t('continue')}</Cta></div>
            </div>
          )}

          {step === 'pick' && (
            <div className="anim-slide flex flex-1 flex-col">
              <h1 className="ios-large-title mt-4">{t('who_are_you')}</h1>
              <p className="mt-2 text-[15px] text-ink-500">{t('shared_mobile_sub')}</p>
              <div className="ios-group mt-6">
                {contacts.map((c) => (
                  <button key={c.id} onClick={() => { haptic(); setContact(c.id); setOtp(['', '', '', '']); setStep('otp'); setTimeout(() => boxes.current[0]?.focus(), 350) }} className="press flex w-full items-center gap-3 px-4 py-4 text-start">
                    <span className="grid size-11 place-items-center rounded-full bg-blush-100 text-[15px] font-bold text-copper-700">{c.name.trim().slice(0, 2)}</span>
                    <span className="flex-1 text-[17px] font-medium">{c.name}</span>
                    {c.member && <span className="rounded-full bg-ink-900 px-2 py-0.5 text-[11px] text-white">{t('member')}</span>}
                    <ChevronLeft className="size-5 text-ink-300 ltr:rotate-180" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 'otp' && (
            <div className="anim-slide flex flex-1 flex-col">
              <h1 className="ios-large-title mt-4">{t('enter_code')}</h1>
              <p className="mt-2 text-[15px] text-ink-500">{t('code_sent_to')} <span dir="ltr" className="font-semibold text-ink-900 num">•••• {phone.slice(-4)}</span>{contacts.length > 1 && <> · {contacts.find((c) => c.id === contact)?.name}</>}</p>
              <div dir="ltr" className="mt-8 flex justify-center gap-3">
                {otp.map((d, i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el }} value={d} inputMode="numeric" maxLength={1} className="otp-box num"
                    onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !otp[i] && i > 0) boxes.current[i - 1]?.focus() }} />
                ))}
              </div>
              {demo && <div className="mx-auto mt-6 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] text-ink-500 shadow-sm"><MessageSquareText className="size-4 text-copper-600" />{t('demo_sms')}: <b className="tracking-[.3em] text-ink-900 num">{demo}</b></div>}
              <button onClick={requestOtp} className="mx-auto mt-4 text-[14px] font-medium text-copper-700">{t('resend_code')}</button>
              {busy && <div className="mx-auto mt-6 size-6 animate-spin rounded-full border-2 border-copper-500/30 border-t-copper-500" />}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

type GTab = 'menu' | 'cart' | 'orders'
/** The catering experience once the guest is verified: menu, cart, order tracking and call waiter. Status updates show on the page only. */
export function GuestApp({ token, onExpired, embedded, pendingKey, startOnCall }: { token: string; onExpired: () => void; embedded?: boolean; pendingKey?: string; startOnCall?: boolean }) {
  const { t, lang, pick } = useI18n()
  const { state, error, reload } = useGuestState(token)
  const menu = useGuestMenu(token)
  const pending = (() => { try { return pendingKey ? JSON.parse(localStorage.getItem(pendingKey) || '[]') as GLine[] : [] } catch { return [] } })()
  const [tab, setTab] = useState<GTab>(pending.length ? 'cart' : 'menu')
  const [cart, setCart] = useState<GLine[]>(() => {
    let c: GLine[] = []
    try { c = JSON.parse(localStorage.getItem(`cart-${token}`) || '[]') } catch { /* ignore */ }
    if (pending.length) { pending.forEach((l) => { c = mergeLine(c, l) }); try { localStorage.removeItem(pendingKey!) } catch { /* ignore */ } }
    return c
  })
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [placed, setPlaced] = useState<{ number: string } | null>(null)
  const [rate, setRate] = useState<GOrder | null>(null)
  const [wrBusy, setWrBusy] = useState(false)
  useEffect(() => { try { localStorage.setItem(`cart-${token}`, JSON.stringify(cart)) } catch { /* ignore */ } }, [cart, token])
  useEffect(() => { if (error === 'err_session_expired') onExpired() }, [error]) // eslint-disable-line react-hooks/exhaustive-deps

  const count = cart.reduce((s, l) => s + l.qty, 0)
  const total = cart.reduce((s, l) => s + lineTotal(l), 0)
  const add = (l: Omit<GLine, 'key'>) => { setCart((c) => mergeLine(c, l)); haptic(); toast.success(`+ ${pick(l.item, 'name')}`, { duration: 900 }) }
  const send = async () => {
    setSending(true)
    const o = await submitOrder(token, cart, note, (keys) => { setCart((c) => c.map((l) => keys.includes(l.key) ? { ...l, unavailable: true } : l)); toast.error('ITEM_UNAVAILABLE', { description: t('ntf_remove_unavailable') }) }, t)
    setSending(false)
    if (!o) return
    setCart([]); setNote(''); setPlaced({ number: o.number }); haptic(40); reload(); menu.reload()
  }
  const call = async () => {
    setWrBusy(true)
    const { error } = await supabase.rpc('wl_call_waiter', { p_token: token })
    setWrBusy(false)
    if (error) return toast.error(t(errKey(error)))
    haptic(30); toast.success(t('ntf_waiter_wait')); reload()
  }
  const autoCalled = useRef(false)
  useEffect(() => { if (startOnCall && !autoCalled.current && state) { autoCalled.current = true; if (!state.waiter_request || ['completed', 'cancelled'].includes((state.waiter_request as any).status)) call() } }, [startOnCall, state]) // eslint-disable-line react-hooks/exhaustive-deps
  const cancelWr = async (id: string) => { const { error } = await supabase.rpc('wl_cancel_waiter', { p_token: token, p_id: id }); if (error) toast.error(t(errKey(error))); reload() }
  const cancelOrder = async (id: string) => { const { error } = await supabase.rpc('wl_cancel_order', { p_token: token, p_order: id }); if (error) toast.error(t(errKey(error))); reload() }
  const reorder = (o: GOrder) => {
    const lines: GLine[] = []
    o.items.forEach((x) => { const it = menu.items.find((m) => ((x as any).menu_item_id ? m.id === (x as any).menu_item_id : m.name_ar === x.name_ar)); if (it) lines.push({ key: `${it.id}-${Math.random()}`, item: it, qty: x.qty, mods: [], notes: '' }) })
    const missing = o.items.length - lines.length
    setCart((c) => lines.reduce((acc, l) => mergeLine(acc, l), c)); setTab('cart')
    if (missing > 0) toast.warning(t('ntf_remove_unavailable'))
  }
  const active = (state?.orders || []).filter((o) => !['served', 'completed', 'cancelled'].includes(o.status)).length

  if (state && !state.checked_in) return (
    <div className="ios-bg flex min-h-full flex-col items-center justify-center p-8 text-center">
      <Plane className="size-12 text-copper-500" />
      <div className="mt-4 text-[22px] font-bold">{t('ntf_in_terminal')}</div>
      <div className="mt-2 text-[15px] text-ink-500">{t('catering_after_checkin')}</div>
      <button onClick={onExpired} className="press mt-6 inline-flex items-center gap-2 rounded-full bg-ink-900 px-5 py-2.5 text-white"><LogOut className="size-4" />{t('back')}</button>
    </div>
  )

  const body = (
    <>
      {state && (
        <div className="px-4 pb-3">
          <div className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-[0_1px_2px_rgb(0,0,0,.05)]">
            <span className="grid size-10 place-items-center rounded-xl bg-ink-900 text-white"><UserRound className="size-5" /></span>
            <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-semibold">{state.guest.name}</div><div className="truncate text-[12px] text-ink-500">{pick(state.lounge, 'name')}</div></div>
            <span className="inline-flex items-center gap-1 rounded-full bg-success-100 px-2 py-1 text-[11px] font-medium text-success-600"><ShieldCheck className="size-3.5" />{state.guest.verified_by === 'member' ? t('member') : 'OTP'}</span>
          </div>
        </div>
      )}
      <NotifyMeCard token={token} embedded={embedded} />
      <div key={tab} className="anim-slide">
        {tab === 'menu' && state && <LiveStrip orders={state.orders || []} wr={state.waiter_request || null} onCall={call} onCancelWr={cancelWr} busy={wrBusy} onOpen={() => setTab('orders')} />}
        {tab === 'menu' && <MenuBrowser items={menu.items} cats={menu.cats} loading={menu.loading} error={menu.error} onRetry={menu.reload} onAdd={add} />}
        {tab === 'cart' && <CartView cart={cart} setCart={setCart} onSubmit={send} sending={sending} tableLabel={state ? t('your_seat') : ''} orderNote={note} setOrderNote={setNote} />}
        {tab === 'orders' && (
          <div className="space-y-3 px-4 pb-6">
            {error && !state ? <ErrorState text={t('ntf_order_failed')} onRetry={reload} /> : <>
              <WaiterCall wr={state?.waiter_request || null} onCall={call} onCancel={cancelWr} busy={wrBusy} />
              {(state?.orders || []).map((o) => <OrderCard key={o.id} o={o} onCancel={() => cancelOrder(o.id)} onRate={() => setRate(o)} onReorder={() => reorder(o)} />)}
              {state && state.orders.length === 0 && <div className="py-8 text-center text-[14px] text-ink-400">{t('no_orders_yet')}</div>}
              {!embedded && <div className="pt-2 text-center text-[12px] text-ink-400">{t('wl_status_note')}</div>}
            </>}
          </div>
        )}
      </div>
      {tab === 'menu' && <CartPill count={count} total={total} onClick={() => setTab('cart')} className={embedded ? undefined : 'lg:hidden'} />}
      <PlacedSheet order={placed} onClose={() => { setPlaced(null); setTab('menu') }} />
      <RateSheet order={rate} onClose={() => setRate(null)} onSubmit={async (r, c) => {
        const { error } = await supabase.rpc('wl_rate_order', { p_token: token, p_order: rate!.id, p_rating: r, p_comment: c })
        if (error) toast.error(t(errKey(error))); else { toast.success(t('thanks_rating')); setRate(null) }
      }} />
    </>
  )

  const dock = (
    <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md px-4 pb-[max(env(safe-area-inset-bottom),.9rem)]">
      <div className="ios-dock relative flex rounded-[26px] p-1.5">
        {(['menu', 'cart', 'orders'] as GTab[]).map((k, i) => {
          const I = [UtensilsCrossed, ShoppingBag, ReceiptText][i]
          const badge = k === 'cart' ? count : k === 'orders' ? active : 0
          return (
            <button key={k} onClick={() => setTab(k)} className={cx('press relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-medium transition', tab === k ? 'bg-ink-900 text-white' : 'text-ink-500')}>
              <I className="size-[22px]" />{t(k === 'menu' ? 'menu' : k === 'cart' ? 'cart' : 'my_orders')}
              {!!badge && <span className="absolute end-[22%] top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-copper-500 px-1 text-[10px] font-bold text-white num ring-2 ring-white">{badge}</span>}
            </button>
          )
        })}
      </div>
    </nav>
  )

  if (embedded) return <>{body}{dock}</>
  const sideCart = tab === 'menu' && (
    <aside className="hidden lg:block">
      <div className="sticky top-4 max-h-[calc(100dvh-7.5rem)] overflow-y-auto rounded-[28px] bg-white/70 pt-4 shadow-[var(--shadow-card)] backdrop-blur-xl no-scrollbar">
        <div className="px-5 pb-2 text-[20px] font-bold tracking-tight">{t('cart')}</div>
        <CartView cart={cart} setCart={setCart} onSubmit={send} sending={sending} tableLabel={state ? t('your_seat') : ''} orderNote={note} setOrderNote={setNote} />
      </div>
    </aside>
  )
  return (
    <div className="ios-bg flex h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2 px-5 pb-1 pt-[max(env(safe-area-inset-top),1rem)] md:px-8">
        <Emblem className="h-7" /><span className="text-[15px] font-semibold">{t('app_name')}</span><span className="flex-1" />
        <button onClick={() => { if (window.confirm(t('guest_sign_out_q'))) { try { localStorage.removeItem(`cart-${token}`) } catch { /* ignore */ } onExpired(); toast.success(t('guest_signed_out')) } }}
          className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-ink-600 shadow-sm"><LogOut className="size-3.5" />{t('guest_sign_out')}</button>
        <LangToggle compact />
      </header>
      <main className="flex-1 overflow-y-auto pb-32">
        <div className={cx('mx-auto w-full max-w-md md:max-w-3xl md:px-4', tab === 'menu' ? 'lg:grid lg:max-w-6xl lg:grid-cols-[1fr_380px] lg:gap-6' : 'lg:max-w-3xl')}>
          <div className="min-w-0">
            <div className="px-5 pb-3"><h1 className="ios-large-title">{tab === 'menu' ? t('menu') : tab === 'cart' ? t('cart') : t('my_orders')}</h1></div>
            {body}
          </div>
          {sideCart}
        </div>
      </main>
      {dock}
    </div>
  )
}

/** Asks a web-link guest to allow device notifications; SMS covers anyone who does not. */
function NotifyMeCard({ token, embedded }: { token: string; embedded?: boolean }) {
  const { t } = useI18n()
  const key = 'wl_push_card_hidden'
  const [perm, setPerm] = useState(pushPermission())
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  useEffect(() => { if (!embedded) syncPush(token) }, [token, embedded])
  if (embedded || hidden || perm === 'granted' || perm === 'unsupported' && !needsInstall()) return null
  const hide = () => { setHidden(true); try { localStorage.setItem(key, '1') } catch { /* ignore */ } }
  const on = async () => {
    try {
      const r = await enablePush(token)
      if (r === 'install') return toast.info(t('push_install_hint'))
      setPerm(pushPermission())
      if (r === 'granted') { haptic(30); toast.success(t('push_on')) } else hide()
    } catch { toast.error(t('push_failed')) }
  }
  return (
    <div className="anim-pop px-4 pb-3">
      <div className="flex items-center gap-3 rounded-[22px] bg-ink-900 p-3.5 text-white shadow-[var(--shadow-card)]">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl brand-gradient"><BellRing className="size-5" /></span>
        <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold leading-snug">{t('wl_notify_title')}</div><div className="text-[12px] text-white/65">{needsInstall() ? t('push_install_hint') : t('wl_notify_sub')}</div></div>
        {!needsInstall() && <button onClick={on} className="press rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-ink-900">{t('allow')}</button>}
        <button onClick={hide} aria-label="close" className="press grid size-7 place-items-center rounded-full text-white/60"><X className="size-4" /></button>
      </div>
    </div>
  )
}

/** Browse-first (scan → menu at once, like qlub): guests fill a cart, and verify only when they send it. */
function BrowseMenu({ code, info, pendingKey, onBack, onVerify }: { code: string; info: Info; pendingKey: string; onBack: () => void; onVerify: () => void }) {
  const { t, pick } = useI18n()
  const menu = useGuestMenu(null, code)
  const [cart, setCart] = useState<GLine[]>(() => { try { return JSON.parse(localStorage.getItem(pendingKey) || '[]') } catch { return [] } })
  useEffect(() => { try { localStorage.setItem(pendingKey, JSON.stringify(cart)) } catch { /* ignore */ } }, [cart, pendingKey])
  const count = cart.reduce((s, l) => s + l.qty, 0)
  const total = cart.reduce((s, l) => s + lineTotal(l), 0)
  return (
    <div className="ios-bg flex h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2 px-5 pb-1 pt-[max(env(safe-area-inset-top),1rem)] md:px-8">
        <button onClick={onBack} className="press grid size-9 place-items-center rounded-full bg-white shadow-sm"><ChevronLeft className="size-5 ltr:rotate-180" /></button>
        <span className="truncate rounded-full bg-ink-900 px-3 py-1.5 text-[13px] font-semibold text-white">{pick(info.lounge, 'name')}</span>
        <span className="flex-1" /><LangToggle compact />
      </header>
      <main className="flex-1 overflow-y-auto pb-32">
        <div className="mx-auto w-full max-w-md md:max-w-3xl md:px-4 lg:max-w-6xl">
          <div className="px-5 pb-3"><h1 className="ios-large-title">{t('menu')}</h1></div>
          <MenuBrowser items={menu.items} cats={menu.cats} loading={menu.loading} error={menu.error} onRetry={menu.reload}
            onAdd={(l) => { setCart((c) => mergeLine(c, l)); haptic(); toast.success(`+ ${pick(l.item, 'name')}`, { duration: 900 }) }} />
        </div>
      </main>
      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
        <button onClick={() => count ? onVerify() : toast.info(t('wl_add_first'))}
          className={cx('press flex h-[58px] w-full items-center justify-between rounded-[20px] px-4 text-white shadow-[var(--shadow-pop)]', count ? 'bg-ink-900' : 'bg-ink-900/70')}>
          <span className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-full brand-gradient text-[14px] font-bold num">{count}</span><span className="text-[15px] font-semibold">{t('wl_send_order')}</span></span>
          <span className="text-[13px] text-white/70">{count ? t('wl_verify_next') : ''} {count ? `· ${(total * 1.15).toFixed(2)}` : ''}</span>
        </button>
      </div>
    </div>
  )
}
