import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Smartphone, Sparkles, CheckCircle2, Hand, ShieldCheck, Globe } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, errCode } from '../lib/sb'
import { useT } from '../lib/i18n'
import type { Info } from '../lib/session'
import { Btn, Sheet, haptic, cx, Spinner } from '../ui/kit'
import { MotionLogo } from '../ui/motion'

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
    <div className="min-h-dvh bg-ink-50">
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 safe-t safe-b">
        <div className="flex items-center justify-end pt-1">
          <button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] hair"><Globe className="size-4" />{lang === 'ar' ? 'English' : 'العربية'}</button>
        </div>

        <div className="flex flex-1 flex-col justify-center py-6">
          <MotionLogo className="mx-auto w-44" />
          {/* the seat, as a ticket stub */}
          <div className="a-up mt-10 overflow-hidden rounded-[22px] bg-white" style={{ animationDelay: '1.5s', ['--notch' as any]: 'var(--color-ink-50)' }}>
            <div className="grid grid-cols-[1fr_auto] gap-4 px-5 pb-4 pt-5">
              <div className="min-w-0">
                <div className="text-[11px] text-ink-400">{t('lounge')}</div>
                <div className="truncate text-[17px] font-bold">{pick(info.lounge, 'name')}</div>
                <div className="mt-0.5 truncate text-[13px] text-ink-500">{pick(info.terminal, 'name')}</div>
              </div>
              <div className="text-end">
                <div className="text-[11px] text-ink-400">{t('table')}</div>
                <div className="text-[30px] font-bold leading-none num">{info.label}</div>
              </div>
            </div>
            <div className="pass-tear light" />
            <div className="flex items-center gap-2 px-5 py-3.5 text-[13px] text-ink-600"><CheckCircle2 className="size-4 text-ok" />{t('seat_linked')}</div>
          </div>
          <h1 className="a-up mt-8 text-[30px] font-bold leading-tight" style={{ animationDelay: '1.6s' }}>{t('welcome')}</h1>
          <p className="a-up mt-2 text-[16px] leading-relaxed text-ink-500" style={{ animationDelay: '1.65s' }}>{t('welcome_sub')}</p>
        </div>

        <div className="a-up space-y-2.5 pb-2" style={{ animationDelay: '1.75s' }}>
          <Btn onClick={() => setOpen('order')}>{t('start')}<Fwd className="size-5 opacity-60" /></Btn>
          <Btn variant="white" onClick={() => setOpen('call')}><Hand className="size-5" />{t('call_waiter')}</Btn>
          <div className="flex items-center justify-center gap-1.5 pt-2 text-[12px] text-ink-400"><ShieldCheck className="size-4" />{t('linked_to_you')}</div>
        </div>
      </div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={t('verify_title')}>
        <Verify code={code} onToken={(tk) => onToken(tk, open === 'call')} />
        <div className="mx-5 mb-6 rounded-[20px] bg-ink-50 p-4 safe-b">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold"><Sparkles className="size-4 text-copper-500" />{t('demo_quick')}<span className="font-normal text-ink-400">— {t('no_code')}</span></div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_GUESTS.map((g) => (
              <button key={g.phone + g.name} disabled={!!busy} onClick={() => quick(g)} className="press flex items-center gap-2.5 rounded-2xl bg-white p-2.5 text-start disabled:opacity-50">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-900 text-[15px] font-bold text-white">{busy === g.phone ? <Spinner className="size-4" /> : g.name.slice(0, 1)}</span>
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
          <label className="mt-4 flex h-14 items-center gap-3 rounded-2xl bg-ink-50 px-4 focus-within:ring-2 focus-within:ring-ink-900">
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
          <div className="mt-4 divide-y divide-ink-100 overflow-hidden rounded-2xl hair">
            {contacts.map((c) => (
              <button key={c.id} onClick={() => { setWho(c.id); setStep('otp'); setTimeout(() => box.current?.focus(), 300) }} className="press flex w-full items-center gap-3 px-4 py-4 text-start">
                <span className="grid size-11 place-items-center rounded-full bg-ink-900 font-bold text-white">{c.name.slice(0, 1)}</span>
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
                <div key={i} className={cx('grid h-16 w-14 place-items-center rounded-2xl bg-ink-50 text-[28px] font-semibold num', otp.length === i && 'ring-2 ring-ink-900')}>{otp[i] || ''}</div>
              ))}
            </div>
          </div>
          {busy && <div className="mt-4 flex justify-center text-ink-900"><Spinner /></div>}
          {demo && <button onClick={() => { setOtp(demo); verify(demo) }} className="press mx-auto mt-5 flex items-center gap-2 rounded-full bg-ink-50 px-4 py-2 text-[13px] text-ink-700">{t('demo_code')}: <b className="num tracking-widest" dir="ltr">{demo}</b></button>}
        </div>
      )}
    </div>
  )
}
