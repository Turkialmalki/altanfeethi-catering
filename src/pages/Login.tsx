import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ShieldCheck, Briefcase, ChefHat, ConciergeBell, Users, Warehouse, User, ArrowLeft } from 'lucide-react'
import { supabase, errKey } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { useAuth, homeFor } from '../lib/auth'
import { Button, Field, Input } from '../components/ui'
import { LangToggle, Logo } from '../components/common'

const demos = [
  { email: 'admin@altanfeethi.demo', role: 'role_admin', icon: ShieldCheck },
  { email: 'manager@altanfeethi.demo', role: 'role_manager', icon: Briefcase },
  { email: 'chef@altanfeethi.demo', role: 'role_chef', icon: ChefHat },
  { email: 'waiter@altanfeethi.demo', role: 'role_waiter', icon: ConciergeBell },
  { email: 'store@altanfeethi.demo', role: 'role_storekeeper', icon: Warehouse },
  { email: 'staff@altanfeethi.demo', role: 'role_staff', icon: Users },
  { email: 'customer@altanfeethi.demo', role: 'role_customer', icon: User },
]
export const DEMO_PASSWORD = 'Demo@2026'

export default function Login() {
  const { t } = useI18n()
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  if (session && profile) return <Navigate to={homeFor(profile.role)} replace />

  const signIn = async (e: string, p: string) => {
    setBusy(e)
    const { error } = await supabase.auth.signInWithPassword({ email: e, password: p })
    setBusy(null)
    if (error) toast.error(t(errKey(error))); else nav('/')
  }
  const signUp = async () => {
    setBusy('up')
    const { error, data } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, phone } } })
    setBusy(null)
    if (error) return toast.error(error.message)
    if (!data.session) toast.success('تحقق من بريدك لتفعيل الحساب / Check your email to confirm')
    else nav('/')
  }

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel */}
      <div className="hero-dark relative hidden overflow-hidden lg:flex flex-col justify-between p-12 text-white">
        <div className="flex items-center justify-between"><Logo className="h-14" /><LangToggle dark /></div>
        <div className="relative z-10 max-w-lg">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-xs text-copper-300">
            <span className="size-1.5 rounded-full bg-copper-400" />{t('app_tag')}
          </div>
          <h1 className="text-5xl font-semibold leading-tight">{t('login_sub')}<span className="brand-text">.</span></h1>
          <p className="mt-5 text-lg text-white/60 leading-relaxed">
            {t('hero_sub')}
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[['nav_kds', ChefHat], ['nav_inventory', Warehouse], ['nav_events', ConciergeBell]].map(([k, I]: any) => (
              <div key={k} className="glass rounded-2xl p-4"><I className="mb-3 size-5 text-copper-400" /><div className="text-sm text-white/80">{t(k)}</div></div>
            ))}
          </div>
        </div>
        <div className="text-xs text-white/40">© {new Date().getFullYear()} Altanfeethi</div>
        <div className="pointer-events-none absolute -bottom-40 -end-40 size-[520px] rounded-full border border-copper-500/20" />
        <div className="pointer-events-none absolute -bottom-24 -end-24 size-[360px] rounded-full border border-copper-500/25" />
      </div>

      {/* Form */}
      <div className="flex min-h-full flex-col">
        <div className="hero-dark flex items-center justify-between px-5 py-4 lg:hidden"><Logo className="h-11" /><LangToggle dark /></div>
        <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md animate-[var(--animate-fade-up)]">
            <h2 className="text-3xl font-semibold">{mode === 'in' ? t('welcome_back') : t('sign_up')}</h2>
            <p className="mt-2 text-ink-500">{t('app_tag')}</p>
            <form className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); mode === 'in' ? signIn(email, password) : signUp() }}>
              {mode === 'up' && <>
                <Field label={t('full_name')}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label={t('phone')}><Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="+9665..." /></Field>
              </>}
              <Field label={t('email')}><Input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label={t('password')}><Input required type="password" dir="ltr" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <Button type="submit" size="lg" className="w-full" loading={busy === email || busy === 'up'}>{mode === 'in' ? t('sign_in') : t('sign_up')}</Button>
            </form>
            <p className="mt-4 text-center text-sm text-ink-500">
              {mode === 'in' ? t('no_account') : t('have_account')}{' '}
              <button className="font-medium text-copper-700 hover:underline" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? t('sign_up') : t('sign_in')}</button>
            </p>

            <div className="mt-10">
              <div className="mb-1 flex items-center gap-3 text-xs font-medium text-ink-500"><span className="h-px flex-1 bg-ink-200" />{t('demo_accounts')}<span className="h-px flex-1 bg-ink-200" /></div>
              <p className="mb-4 text-center text-xs text-ink-400">{t('demo_hint')}</p>
              <div className="grid grid-cols-2 gap-2">
                {demos.map((d) => (
                  <button key={d.email} onClick={() => signIn(d.email, DEMO_PASSWORD)} disabled={!!busy}
                    className="group flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-start text-sm transition hover:border-copper-400 hover:shadow-[var(--shadow-card)] disabled:opacity-60">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blush-100 text-copper-700 group-hover:brand-gradient group-hover:text-white"><d.icon className="size-4" /></span>
                    <span className="truncate font-medium">{t(d.role)}</span>
                    {busy === d.email && <ArrowLeft className="ms-auto size-4 animate-pulse flip-rtl" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
