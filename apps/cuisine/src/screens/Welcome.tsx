import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Smartphone, Sparkles, CheckCircle2, Hand, UtensilsCrossed, ShieldCheck, Globe } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, errCode } from '../lib/sb'
import { useT } from '../lib/i18n'
import type { Info } from '../lib/session'
import { Logo, Btn, Sheet, haptic, cx, Spinner } from '../ui/kit'

export const DEMO_GUESTS = [
  { phone: '0555000222', name: 'ريم العنزي', note: ['مع أخيها محمد', 'with her brother'] },
  { phone: '0501234567', name: 'سعود الغامدي', note: ['GVIP · مع العائلة', 'GVIP · with family'] },
  { phone: '0555000777', name: 'فيصل الشمري', note: ['ملكي', 'Royal'] },
  { phone: '0555000111', name: 'ليلى الحربي', note: ['VIP', 'VIP'] },
]

/** Verifies a checked-in guest by mobile + OTP (demo mode shows the code), then hands back the table session token. */
export async function quickSignIn(code: string, g: { phone: string; name: string }) {
  const d = await rpc<any>('wl_request_otp', { p_code: code, p_phone: g.phone })
  const c = (d.contacts as any[]).find((x) => x.name === g.name) || d.contacts[0]
  const v = await rpc<any>('wl_verify', { p_code: code, p_phone: g.phone, p_client: c.id, p_otp: d.demo_code })
  return v.token as string
}

export default function Welcome({ info, code, onToken, intent }: { info: Info; code: string; onToken: (t: string, call?: boolean) => void; intent?: 'call' }) {
  const { t, pick, lang, setLang } = useT()
  const [open, setOpen] = useState<null | 'order' | 'call'>(intent || null)
  const [busy, setBusy] = useState<string | null>(null)
  const Fwd = lang === 'ar' ? ArrowLeft : ArrowRight

  const quick = async (g: (typeof DEMO_GUESTS)[number]) => {
    setBusy(g.phone)
    try { onToken(await quickSignIn(code, g), open === 'call') } catch (e) { toast.error(t(`e_${errCode(e)}`)) } finally { setBusy(null) }
  }

  return (
    <div className="ink-hero relative min-h-dvh overflow-hidden text-white">
      <div className="arch -end-40 -top-40 size-[420px]" /><div className="arch -end-20 -top-20 size-[260px]" /><div className="arch -bottom-56 -start-48 size-[520px]" />
      <div className="relative mx-auto flex min-h-dvh max-w-lg flex-col px-6 safe-t safe-b">
        <div className="flex items-center justify-between pt-2">
          <span className="text-[12px] text-white/50">{pick(info.terminal, 'name')}</span>
          <button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} className="press glass inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px]"><Globe className="size-4" />{lang === 'ar' ? 'English' : 'العربية'}</button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <Logo dark className="a-up h-36 w-auto" />
          <div className="a-up mt-10 text-[13px] uppercase tracking-[.25em] text-copper-300" style={{ animationDelay: '.1s' }}>{pick(info.lounge, 'name')}</div>
          <h1 className="a-up mt-3 text-[40px] font-bold leading-tight tracking-tight" style={{ animationDelay: '.15s' }}>{t('welcome')}</h1>
          <p className="a-up mt-3 max-w-xs text-[16px] leading-relaxed text-white/65" style={{ animationDelay: '.2s' }}>{t('welcome_sub')}</p>
          <div className="a-up glass mt-7 inline-flex items-center gap-2.5 rounded-full px-4 py-2.5 text-[14px]" style={{ animationDelay: '.25s' }}>
            <CheckCircle2 className="size-5 text-copper-300" />{t('seat_linked')}
          </div>
        </div>

        <div className="a-up space-y-3 pb-2" style={{ animationDelay: '.3s' }}>
          <Btn onClick={() => setOpen('order')}><UtensilsCrossed className="size-5" />{t('start')}<Fwd className="size-5 opacity-70" /></Btn>
          <button onClick={() => { haptic(); setOpen('call') }} className="press glass flex h-[54px] w-full items-center justify-center gap-2 rounded-[20px] text-[16px] font-semibold">
            <Hand className="size-5 text-copper-300" />{t('call_waiter')}
          </button>
          <div className="flex items-center justify-center gap-1.5 pt-2 text-[12px] text-white/40"><ShieldCheck className="size-4" />ALTANFEETHI · {lang === 'ar' ? 'كل طلب يُسجّل باسمك' : 'every order is linked to you'}</div>
        </div>
      </div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={t('verify_title')}>
        <Verify code={code} onToken={(tk) => onToken(tk, open === 'call')} />
        <div className="mx-5 mb-6 rounded-[22px] border border-dashed border-copper-300 bg-blush-50 p-4 safe-b">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-copper-800"><Sparkles className="size-4" />{t('demo_quick')}<span className="font-normal text-ink-400">· {t('no_code')}</span></div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_GUESTS.map((g) => (
              <button key={g.phone + g.name} disabled={!!busy} onClick={() => quick(g)} className="press flex items-center gap-2.5 rounded-2xl bg-white p-2.5 text-start shadow-sm disabled:opacity-50">
                <span className="grid size-10 shrink-0 place-items-center rounded-full copper text-[15px] font-bold text-white">{busy === g.phone ? <Spinner className="size-4" /> : g.name.slice(0, 1)}</span>
                <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-ink-900">{g.name.split(' ')[0]}</span><span className="block truncate text-[11px] text-ink-500">{g.note[lang === 'ar' ? 0 : 1]}</span></span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  )
}

function Verify({ code, onToken }: { code: string; onToken: (t: string) => void }) {
  const { t } = useT()
  const [step, setStep] = useState<'mobile' | 'pick' | 'otp'>('mobile')
  const [phone, setPhone] = useState('')
  const [contacts, setContacts] = useState<{ id: string; name: string; member: boolean }[]>([])
  const [who, setWho] = useState('')
  const [demo, setDemo] = useState('')
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLInputElement>(null)

  const send = async () => {
    setBusy(true)
    try {
      const d = await rpc<any>('wl_request_otp', { p_code: code, p_phone: phone })
      setContacts(d.contacts); setDemo(d.demo_code); setOtp('')
      if (d.contacts.length > 1) setStep('pick'); else { setWho(d.contacts[0].id); setStep('otp'); setTimeout(() => box.current?.focus(), 300) }
    } catch (e) { haptic(60); toast.error(t(`e_${errCode(e)}`)) } finally { setBusy(false) }
  }
  const verify = async (v: string) => {
    setBusy(true)
    try { const r = await rpc<any>('wl_verify', { p_code: code, p_phone: phone, p_client: who, p_otp: v }); haptic(30); onToken(r.token) }
    catch (e) { haptic(60); toast.error(t(`e_${errCode(e)}`)); setOtp('') } finally { setBusy(false) }
  }

  return (
    <div className="px-5 pb-4 pt-2">
      {step === 'mobile' && (
        <div className="a-fade">
          <p className="text-[15px] leading-relaxed text-ink-500">{t('verify_sub')}</p>
          <label className="mt-4 flex h-[60px] items-center gap-3 rounded-[18px] bg-white px-4 shadow-sm ring-1 ring-ink-200 focus-within:ring-2 focus-within:ring-copper-500">
            <Smartphone className="size-5 text-ink-400" />
            <input dir="ltr" inputMode="tel" autoComplete="tel" placeholder="05X XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()}
              className="h-full flex-1 bg-transparent text-[19px] tracking-wide outline-none placeholder:text-ink-300" aria-label={t('mobile')} />
          </label>
          <Btn className="mt-4" busy={busy} disabled={phone.replace(/\D/g, '').length < 9} onClick={send}>{t('send_code')}</Btn>
        </div>
      )}
      {step === 'pick' && (
        <div className="a-fade">
          <div className="text-[17px] font-semibold">{t('who_are_you')}</div>
          <p className="mt-1 text-[14px] text-ink-500">{t('shared_mobile')}</p>
          <div className="card mt-4 divide-y divide-ink-100 overflow-hidden">
            {contacts.map((c) => (
              <button key={c.id} onClick={() => { setWho(c.id); setStep('otp'); setTimeout(() => box.current?.focus(), 300) }} className="press flex w-full items-center gap-3 px-4 py-4 text-start">
                <span className="grid size-11 place-items-center rounded-full bg-blush-100 font-bold text-copper-700">{c.name.slice(0, 1)}</span>
                <span className="flex-1 text-[17px] font-medium">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {step === 'otp' && (
        <div className="a-fade">
          <div className="text-[17px] font-semibold">{t('enter_code')}</div>
          <p className="mt-1 text-[14px] text-ink-500">{t('code_sent')} <span dir="ltr" className="font-semibold text-ink-900 num">•••• {phone.replace(/\D/g, '').slice(-4)}</span></p>
          <div className="relative mt-5" onClick={() => box.current?.focus()}>
            <input ref={box} inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={otp} dir="ltr"
              onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setOtp(v); if (v.length === 4) verify(v) }}
              className="absolute inset-0 opacity-0" aria-label={t('enter_code')} />
            <div className="flex justify-center gap-3" dir="ltr">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={cx('grid h-16 w-14 place-items-center rounded-2xl bg-white text-[28px] font-semibold shadow-sm ring-1 num', otp.length === i ? 'ring-2 ring-copper-500' : 'ring-ink-200')}>{otp[i] || ''}</div>
              ))}
            </div>
          </div>
          {busy && <div className="mt-4 flex justify-center text-copper-600"><Spinner /></div>}
          {demo && <button onClick={() => { setOtp(demo); verify(demo) }} className="press mx-auto mt-5 flex items-center gap-2 rounded-full bg-blush-100 px-4 py-2 text-[13px] text-copper-800">{t('demo_code')}: <b className="num tracking-widest" dir="ltr">{demo}</b></button>}
        </div>
      )}
    </div>
  )
}
