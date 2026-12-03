import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react'
import { supabase, errKey } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { useAuth, homeFor, type Role } from '../lib/auth'
import { PORTALS, portalByKey, portalForRole } from '../lib/portals'
import { Button, Field, Input } from '../components/ui'
import { LangToggle, Logo } from '../components/common'

export const DEMO_PASSWORD = 'Demo@2026'

/** Public landing: one door per platform. */
export function PortalChooser() {
  const { t, lang } = useI18n()
  const { session, profile } = useAuth()
  if (session && profile) return <Navigate to={homeFor(profile.role)} replace />
  const L = lang === 'ar' ? 0 : 1
  return (
    <div className="hero-dark relative min-h-full overflow-hidden text-white">
      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-6 sm:px-10">
        <header className="flex items-center justify-between"><Logo className="h-12 sm:h-14" /><LangToggle dark /></header>
        <div className="mt-12 max-w-2xl sm:mt-16">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-xs text-copper-300"><span className="size-1.5 rounded-full bg-copper-400" />{t('app_tag')}</div>
          <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">{t('login_sub')}<span className="brand-text">.</span></h1>
          <p className="mt-4 text-lg text-white/60">{t('choose_portal')}</p>
        </div>
        <div className="mt-10 grid gap-4 pb-10 sm:grid-cols-2 lg:grid-cols-3">
          {PORTALS.map((p, i) => (
            <Link key={p.key} to={`/login/${p.key}`} style={{ animationDelay: `${i * 60}ms` }}
              className="group glass relative overflow-hidden rounded-3xl p-6 transition hover:-translate-y-1 hover:bg-white/10 animate-[var(--animate-fade-up)]">
              <div className="absolute inset-x-0 top-0 h-1" style={{ background: p.accent }} />
              <div className="flex items-start justify-between">
                <div className="grid size-12 place-items-center rounded-2xl" style={{ background: p.accentSoft, color: p.accent }}><p.icon className="size-6" /></div>
                <ArrowLeft className="size-5 text-white/30 transition group-hover:text-white ltr:rotate-180" />
              </div>
              <div className="mt-5 text-xl font-semibold">{p.name[L]}</div>
              <div className="mt-1 text-sm text-white/55">{p.tagline[L]}</div>
            </Link>
          ))}
        </div>
        <div className="mt-auto text-xs text-white/35">© {new Date().getFullYear()} Altanfeethi</div>
      </div>
      <div className="pointer-events-none absolute -bottom-48 -end-40 size-[620px] rounded-full border border-copper-500/15" />
      <div className="pointer-events-none absolute -bottom-28 -end-24 size-[420px] rounded-full border border-copper-500/20" />
    </div>
  )
}

/** Portal-specific sign-in. Accounts of another role are refused here. */
export default function Login() {
  const { portal: key } = useParams()
  const portal = portalByKey(key)
  const { t, lang } = useI18n()
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const L = lang === 'ar' ? 0 : 1
  const next = new URLSearchParams(window.location.search).get('next')
  const dest = (r: Role) => (next && next.startsWith('/t/') && r === 'customer' ? next : homeFor(r))

  if (!portal) return <Navigate to="/" replace />
  if (session && profile && !busy) return <Navigate to={dest(profile.role)} replace />

  const signIn = async (e: string, p: string) => {
    setBusy(e)
    const { data, error } = await supabase.auth.signInWithPassword({ email: e, password: p })
    if (error) { setBusy(null); return toast.error(t(errKey(error))) }
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', data.user.id).single()
    const role = prof?.role as Role | undefined
    if (!role || !portal.roles.includes(role)) {
      await supabase.auth.signOut()
      setBusy(null)
      const right = portalForRole(role)
      toast.error(`${t('wrong_portal')} ${right.name[L]}`, { action: { label: right.name[L], onClick: () => nav(`/login/${right.key}`) } })
      return
    }
    setBusy(null)
    nav(dest(role))
  }
  const signUp = async () => {
    setBusy('up')
    const { error, data } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, phone } } })
    setBusy(null)
    if (error) return toast.error(error.message)
    if (!data.session) toast.success(t('check_email'))
    else nav('/app/customer')
  }

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[1.05fr_1fr]">
      <div className="hero-dark relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex">
        <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: portal.accent }} />
        <div className="flex items-center justify-between"><Logo className="h-14" /><LangToggle dark /></div>
        <div className="relative z-10 max-w-lg">
          <div className="mb-6 grid size-16 place-items-center rounded-3xl" style={{ background: portal.accentSoft, color: portal.accent }}><portal.icon className="size-8" /></div>
          <div className="text-sm font-medium" style={{ color: portal.accent }}>{t('app_name')}</div>
          <h1 className="mt-1 text-5xl font-semibold leading-tight">{portal.name[L]}</h1>
          <p className="mt-4 text-lg text-white/60">{portal.tagline[L]}</p>
        </div>
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-white/50 hover:text-white"><ArrowRight className="size-4 ltr:rotate-180" />{t('all_portals')}</Link>
        <div className="pointer-events-none absolute -bottom-40 -end-40 size-[520px] rounded-full border" style={{ borderColor: portal.accentSoft }} />
      </div>

      <div className="flex min-h-full flex-col">
        <div className="hero-dark relative flex items-center justify-between px-5 py-4 lg:hidden">
          <div className="absolute inset-x-0 top-0 h-1" style={{ background: portal.accent }} />
          <Logo className="h-10" /><LangToggle dark />
        </div>
        <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md animate-[var(--animate-fade-up)]">
            <Link to="/" className="mb-6 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-copper-700 lg:hidden"><ArrowRight className="size-4 ltr:rotate-180" />{t('all_portals')}</Link>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-ink-800" style={{ background: portal.accentSoft }}>
              <portal.icon className="size-3.5" />{portal.name[L]}
            </div>
            <h2 className="text-3xl font-semibold">{mode === 'in' ? t('welcome_back') : t('sign_up')}</h2>
            <p className="mt-2 text-ink-500">{portal.tagline[L]}</p>
            <form className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); mode === 'in' ? signIn(email, password) : signUp() }}>
              {mode === 'up' && <>
                <Field label={t('full_name')}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label={t('phone')}><Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="+9665..." /></Field>
              </>}
              <Field label={t('email')}><Input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label={t('password')}><Input required type="password" dir="ltr" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <Button type="submit" size="lg" className="w-full" loading={busy === email || busy === 'up'}>{mode === 'in' ? t('sign_in') : t('sign_up')}</Button>
            </form>
            {portal.signup && (
              <p className="mt-4 text-center text-sm text-ink-500">
                {mode === 'in' ? t('no_account') : t('have_account')}{' '}
                <button className="font-medium text-copper-700 hover:underline" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? t('sign_up') : t('sign_in')}</button>
              </p>
            )}
            <div className="mt-10">
              <div className="mb-3 flex items-center gap-3 text-xs font-medium text-ink-500"><span className="h-px flex-1 bg-ink-200" />{t('demo_accounts')}<span className="h-px flex-1 bg-ink-200" /></div>
              <div className="grid gap-2">
                {portal.demo.map((d) => (
                  <button key={d.email} onClick={() => signIn(d.email, DEMO_PASSWORD)} disabled={!!busy}
                    className="flex items-center gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-start transition hover:border-copper-400 hover:shadow-[var(--shadow-card)] disabled:opacity-60">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-800" style={{ background: portal.accentSoft }}><portal.icon className="size-5" /></span>
                    <span className="min-w-0 flex-1"><span className="block font-medium">{d.label[L]}</span><span className="block truncate text-xs text-ink-400" dir="ltr">{d.email}</span></span>
                    {busy === d.email ? <Loader2 className="size-4 animate-spin" /> : <ArrowLeft className="size-4 text-ink-300 ltr:rotate-180" />}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-center text-xs text-ink-400">{t('demo_hint')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
