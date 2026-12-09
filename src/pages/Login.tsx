import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { Navigate, useNavigate, useSearchParams, Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Eye, EyeOff, Loader2, QrCode, Lock, Mail, LogOut, PlayCircle } from 'lucide-react'
import { supabase, errKey } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { useAuth, homeFor, type Role } from '../lib/auth'
import { PORTALS, DEMO_ACCOUNTS, MEMBER_DEMO, portalForRole } from '../lib/portals'
import { LangToggle, Logo, Emblem } from '../components/common'
import { cx } from '../components/ui'

export const DEMO_PASSWORD = 'Demo@2026'

/**
 * The single sign-in for everyone who works in the platform. The account's role decides what opens next.
 * Guests never sign up: they scan the table code (web link). Members reach this page only from a table,
 * via "Member login", and are sent straight back to that table.
 */
export default function Login() {
  const { t, lang } = useI18n()
  const { session, profile, loading } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')
  const member = params.get('member') === '1' && !!next?.startsWith('/t/')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
    const L = lang === 'ar' ? 0 : 1

  const dest = (r: Role) => (r === 'customer' && member ? next! : r !== 'customer' && next?.startsWith('/') && !next.startsWith('//') ? next : homeFor(r))
  const signIn = async (e: string, p: string) => {
    if (!e || !p) return
    setBusy(e)
    const { data, error } = await supabase.auth.signInWithPassword({ email: e.trim(), password: p })
    if (error) { setBusy(null); return toast.error(t(errKey(error) === 'err_generic' ? 'err_bad_login' : errKey(error))) }
    const { data: prof } = await supabase.from('profiles').select('role, active, full_name').eq('id', data.user.id).single()
    const role = prof?.role as Role | undefined
    if (!prof?.active) { await supabase.auth.signOut({ scope: 'local' }); setBusy(null); return toast.error(t('err_account_inactive')) }
    if (role === 'customer' && !member) { await supabase.auth.signOut({ scope: 'local' }); setBusy(null); return toast.info(t('guest_no_account')) }
    if (role !== 'customer' && member) { await supabase.auth.signOut({ scope: 'local' }); setBusy(null); return toast.error(t('err_not_member')) }
    setBusy(null)
    toast.success(`${t('hello')} ${(prof?.full_name || '').replace(/^الشيف\s+/, '').split(' ')[0]} 👋`)
    nav(dest(role!), { replace: true })
  }
  // one-click demo links: /login?as=waiter2&next=/app/waiter signs in as that demo person (and switches if someone else is signed in here)
  const as = params.get('as')
  const asAcc = as ? [...DEMO_ACCOUNTS, MEMBER_DEMO].find((d) => d.email.split('@')[0] === as) || null : null
  const asMismatch = !!asAcc && !!session && session.user.email !== asAcc.email
  const autoRan = useRef(false)
  useEffect(() => {
    if (!asAcc || loading || autoRan.current) return
    if (session && session.user.email === asAcc.email) return
    autoRan.current = true
    ;(async () => {
      if (session) await supabase.auth.signOut({ scope: 'local' })
      signIn(asAcc.email, DEMO_PASSWORD)
    })()
  }, [loading, session?.user.email]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!loading && session && profile && !busy && !asMismatch) return <Navigate to={dest(profile.role)} replace />
  if (asAcc) return (
    <div className="ios-bg grid min-h-dvh place-items-center p-6 text-center">
      <div className="anim-pop">
        <div className="mx-auto grid size-20 place-items-center rounded-full brand-gradient text-[28px] font-bold text-white shadow-[var(--shadow-pop)]">{asAcc.name.slice(0, 1)}</div>
        <div className="mt-5 text-[22px] font-bold">{lang === 'ar' ? `الدخول كـ ${asAcc.name}` : `Signing in as ${asAcc.name}`}</div>
        <div className="mt-2 inline-flex items-center gap-2 text-[14px] text-ink-500"><Loader2 className="size-4 animate-spin" />{lang === 'ar' ? 'لحظة…' : 'One moment…'}</div>
      </div>
    </div>
  )


  const groups = PORTALS.map((p) => ({ p, list: DEMO_ACCOUNTS.filter((d) => p.roles.includes(d.role)) })).filter((g) => g.list.length)

  return (
    <div className="min-h-dvh bg-ink-950 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-start">
      {/* brand side */}
      <aside className="hero-dark relative hidden overflow-hidden p-12 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-center justify-between"><Logo className="h-14" /><LangToggle dark /></div>
        <div className="relative z-10 my-auto max-w-xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-xs text-copper-300"><span className="size-1.5 rounded-full bg-copper-400" />{t('app_tag')}</div>
          <h1 className="text-[56px] font-bold leading-[1.1] tracking-tight">{t('login_sub')}<span className="text-copper-400">.</span></h1>
          <p className="mt-5 max-w-md text-lg text-white/60">{t('one_login_sub')}</p>
          <div className="mt-10 grid max-w-lg grid-cols-2 gap-2.5">
            {PORTALS.map((p) => (
              <div key={p.key} className="flex items-center gap-3 rounded-2xl glass px-3.5 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: p.accentSoft, color: p.accent }}><p.icon className="size-[18px]" /></span>
                <span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{p.name[L]}</span><span className="block truncate text-[11px] text-white/45">{p.tagline[L]}</span></span>
              </div>
            ))}
          </div>
        </div>
        <div className="text-xs text-white/35">© {new Date().getFullYear()} Altanfeethi</div>
        <div className="pointer-events-none absolute -bottom-48 -end-40 size-[620px] rounded-full border border-copper-500/15" />
        <div className="pointer-events-none absolute -bottom-28 -end-24 size-[420px] rounded-full border border-copper-500/20" />
      </aside>

      {/* form side */}
      <main className="ios-bg relative flex min-h-dvh flex-col">
        <header className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1rem)] lg:hidden">
          <span className="flex items-center gap-2"><Emblem className="h-8" /><span className="text-[15px] font-semibold">{t('app_name')}</span></span><LangToggle compact />
        </header>
        <div className="flex flex-1 items-start justify-center px-5 py-8 sm:items-center sm:py-12">
          <div className="anim-slide w-full max-w-[420px]">
            {member && (
              <button onClick={() => nav(next!)} className="press mb-5 inline-flex items-center gap-1.5 text-[14px] font-medium text-copper-700"><ArrowLeft className="size-4 ltr:rotate-180" />{t('back_to_table')}</button>
            )}
            {!member && (
              <Link to="/demo" className="press mb-5 flex items-center gap-3 rounded-2xl bg-ink-900 px-4 py-3 text-white shadow-[var(--shadow-card)]">
                <span className="grid size-9 place-items-center rounded-xl brand-gradient"><PlayCircle className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{lang === 'ar' ? 'مركز العرض التجريبي' : 'Demo control center'}</span><span className="block text-[12px] text-white/60">{lang === 'ar' ? 'كل شاشة بنقرة واحدة' : 'Every screen in one click'}</span></span>
                <ArrowLeft className="size-4 text-white/60 ltr:rotate-180" />
              </Link>
            )}
            <h2 className="text-[34px] font-bold leading-tight tracking-tight">{member ? t('member_login') : t('sign_in')}</h2>
            <p className="mt-1.5 text-[15px] text-ink-500">{member ? t('member_login_hint') : t('one_login_hint')}</p>

            <form className="mt-8 space-y-3" onSubmit={(e) => { e.preventDefault(); signIn(email, password) }}>
              <FloatField label={t('email')} icon={<Mail className="size-[18px]" />}>
                {(id) => <input id={id} required type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder=" "
                  value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" className="peer float-input" />}
              </FloatField>
              <FloatField label={t('password')} icon={<Lock className="size-[18px]" />}
                trailing={<button type="button" onClick={() => setShow(!show)} className="press grid size-10 place-items-center rounded-full text-ink-400 hover:text-ink-700" aria-label={t('show_password')}>{show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}</button>}>
                {(id) => <input id={id} required type={show ? 'text' : 'password'} autoComplete="current-password" placeholder=" "
                  value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" className="peer float-input" />}
              </FloatField>
              <button type="submit" disabled={!!busy || !email || !password}
                className="press !mt-5 flex h-[56px] w-full items-center justify-center gap-2 rounded-full bg-ink-900 text-[17px] font-semibold text-white transition disabled:bg-ink-900/35">
                {busy && busy === email.trim() ? <Loader2 className="size-5 animate-spin" /> : <>{t('continue')}<ArrowLeft className="size-[18px] ltr:rotate-180" /></>}
              </button>
            </form>
            <p className="mt-3 px-1 text-[13px] text-ink-500">{t('forgot_contact_admin')}</p>

            {!member && (
              <div className="mt-6 flex items-center gap-3 rounded-[22px] bg-ink-900 p-4 text-white">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl brand-gradient"><QrCode className="size-5" /></span>
                <span className="min-w-0"><span className="block text-[15px] font-semibold">{t('guest_q')}</span><span className="block text-[13px] text-white/60">{t('guest_no_account')}</span></span>
              </div>
            )}

            {/* demo */}
            <section className="mt-10">
              <div className="flex items-end justify-between px-1">
                <div><div className="text-[17px] font-semibold tracking-tight">{t('demo_try')}</div><div className="text-[12px] text-ink-500">{t('demo_hint')}</div></div>
                <span className="rounded-full bg-white px-2.5 py-1 font-mono text-[11px] text-ink-500 shadow-sm" dir="ltr">Demo@2026</span>
              </div>
              {member ? (
                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  <Person name={MEMBER_DEMO.name} sub={MEMBER_DEMO.fr} accent="#CE7A5B" Icon={QrCode} busy={busy === MEMBER_DEMO.email} onClick={() => signIn(MEMBER_DEMO.email, DEMO_PASSWORD)} />
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {groups.flatMap(({ p, list }) => list.map((d) => (
                    <Person key={d.email} name={d.name} sub={d.where ? `${p.name[L]} · ${d.where[L].split(' · ')[0]}` : p.name[L]} accent={p.accent} Icon={p.icon}
                      busy={busy === d.email} onClick={() => signIn(d.email, DEMO_PASSWORD)} />
                  )))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  )
}

/** A demo person: avatar with the platform badge, first name, and where they work. One tap signs in. */
function Person({ name, sub, accent, Icon, busy, onClick }: { name: string; sub: string; accent: string; Icon: any; busy: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={busy}
      className="press group flex flex-col items-center rounded-[20px] bg-white px-2 pb-3 pt-4 text-center shadow-[0_1px_2px_rgb(28_37_44/.04),0_6px_18px_rgb(28_37_44/.06)] transition hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgb(28_37_44/.05),0_14px_30px_rgb(28_37_44/.10)]">
      <span className="relative">
        <span className="grid size-14 place-items-center rounded-full text-[22px] font-bold text-white" style={{ background: `linear-gradient(145deg, ${accent}, ${accent}cc)` }}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : name.charAt(0)}
        </span>
        <span className="absolute -bottom-1 -end-1 grid size-6 place-items-center rounded-full bg-white text-ink-700 shadow ring-2 ring-white"><Icon className="size-3.5" style={{ color: accent }} /></span>
      </span>
      <span className="mt-2.5 block w-full truncate text-[15px] font-semibold">{name}</span>
      <span className="block w-full truncate text-[11px] text-ink-500">{sub}</span>
    </button>
  )
}

/** iOS/Revolut-style field: the label sits inside and floats up when focused or filled — no placeholder clash in Arabic or English. */
function FloatField({ label, icon, trailing, children }: { label: string; icon: React.ReactNode; trailing?: React.ReactNode; children: (id: string) => React.ReactNode }) {
  const id = `f-${label.replace(/\s+/g, '-')}`
  return (
    <div className="group relative flex h-[60px] items-center rounded-[18px] bg-white ps-4 pe-1.5 shadow-[0_1px_2px_rgb(28_37_44/.05)] ring-1 ring-ink-200/80 transition focus-within:ring-2 focus-within:ring-copper-500">
      <span className="text-ink-400 transition group-focus-within:text-copper-600">{icon}</span>
      <div className="relative h-full flex-1 ps-3">
        {children(id)}
        <label htmlFor={id} className="float-label">{label}</label>
      </div>
      {trailing}
    </div>
  )
}

/** Shown if a member account ends up outside a table: guests only order from the table link. */
export function GuestOnly() {
  const { t } = useI18n()
  const { signOut, profile } = useAuth()
  if (profile && profile.role !== 'customer') return <Navigate to={homeFor(profile.role)} replace />
  return (
    <div className="ios-bg flex min-h-dvh items-center justify-center p-6">
      <div className="anim-pop w-full max-w-sm text-center">
        <div className="mx-auto grid size-20 place-items-center rounded-[26px] brand-gradient text-white shadow-[var(--shadow-card)]"><QrCode className="size-9" /></div>
        <h1 className="mt-6 text-[28px] font-bold tracking-tight">{t('guest_q')}</h1>
        <p className="mt-2 text-[15px] text-ink-500">{t('guest_scan_hint')}</p>
        <button onClick={signOut} className="press mt-8 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[15px] font-semibold shadow-[var(--shadow-card)]"><LogOut className="size-4" />{t('sign_out')}</button>
        <div className="mt-4"><Link to="/" className="text-[13px] text-ink-500">{t('staff_sign_in')}</Link></div>
      </div>
    </div>
  )
}

export { portalForRole }
