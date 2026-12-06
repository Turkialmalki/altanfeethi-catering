import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams, Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Eye, EyeOff, Loader2, QrCode, ChevronDown, Lock, Mail, LogOut } from 'lucide-react'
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
  const [demoOpen, setDemoOpen] = useState(true)
  const L = lang === 'ar' ? 0 : 1

  const dest = (r: Role) => (r === 'customer' && member ? next! : homeFor(r))
  if (!loading && session && profile && !busy) return <Navigate to={dest(profile.role)} replace />

  const signIn = async (e: string, p: string) => {
    if (!e || !p) return
    setBusy(e)
    const { data, error } = await supabase.auth.signInWithPassword({ email: e.trim(), password: p })
    if (error) { setBusy(null); return toast.error(t(errKey(error) === 'err_generic' ? 'err_bad_login' : errKey(error))) }
    const { data: prof } = await supabase.from('profiles').select('role, active, full_name').eq('id', data.user.id).single()
    const role = prof?.role as Role | undefined
    if (!prof?.active) { await supabase.auth.signOut(); setBusy(null); return toast.error(t('err_account_inactive')) }
    if (role === 'customer' && !member) { await supabase.auth.signOut(); setBusy(null); return toast.info(t('guest_no_account')) }
    if (role !== 'customer' && member) { await supabase.auth.signOut(); setBusy(null); return toast.error(t('err_not_member')) }
    setBusy(null)
    toast.success(`${t('hello')} ${(prof?.full_name || '').replace(/^الشيف\s+/, '').split(' ')[0]} 👋`)
    nav(dest(role!), { replace: true })
  }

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
            <h2 className="text-[34px] font-bold leading-tight tracking-tight">{member ? t('member_login') : t('sign_in')}</h2>
            <p className="mt-1.5 text-[15px] text-ink-500">{member ? t('member_login_hint') : t('one_login_hint')}</p>

            <form className="mt-7 overflow-hidden rounded-[22px] bg-white shadow-[var(--shadow-card)]" onSubmit={(e) => { e.preventDefault(); signIn(email, password) }}>
              <label className="flex items-center gap-3 px-4">
                <Mail className="size-[18px] shrink-0 text-ink-400" />
                <input required type="email" inputMode="email" autoComplete="username" dir="ltr" placeholder={t('email')} value={email} onChange={(e) => setEmail(e.target.value)}
                  className="h-14 w-full bg-transparent text-[16px] outline-none placeholder:text-ink-400" />
              </label>
              <div className="ms-12 h-px bg-ink-100" />
              <label className="flex items-center gap-3 px-4">
                <Lock className="size-[18px] shrink-0 text-ink-400" />
                <input required type={show ? 'text' : 'password'} autoComplete="current-password" dir="ltr" placeholder={t('password')} value={password} onChange={(e) => setPassword(e.target.value)}
                  className="h-14 w-full bg-transparent text-[16px] outline-none placeholder:text-ink-400" />
                <button type="button" onClick={() => setShow(!show)} className="press grid size-9 place-items-center rounded-full text-ink-400" aria-label="show">{show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}</button>
              </label>
              <div className="p-3 pt-1">
                <button type="submit" disabled={!!busy} className="press brand-gradient flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold text-white shadow-[0_8px_22px_rgb(162_84_54/.35)] disabled:opacity-70">
                  {busy === email.trim() && busy ? <Loader2 className="size-5 animate-spin" /> : t('continue')}
                </button>
              </div>
            </form>
            <p className="mt-3 px-1 text-[13px] text-ink-500">{t('forgot_contact_admin')}</p>

            {!member && (
              <div className="mt-6 flex items-center gap-3 rounded-[22px] bg-ink-900 p-4 text-white">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl brand-gradient"><QrCode className="size-5" /></span>
                <span className="min-w-0"><span className="block text-[15px] font-semibold">{t('guest_q')}</span><span className="block text-[13px] text-white/60">{t('guest_no_account')}</span></span>
              </div>
            )}

            {/* demo */}
            <div className="mt-8">
              <button onClick={() => setDemoOpen(!demoOpen)} className="press flex w-full items-center justify-between px-1 text-[13px] font-semibold uppercase tracking-wide text-ink-500">
                {t('demo_accounts')}<ChevronDown className={cx('size-4 transition', demoOpen && 'rotate-180')} />
              </button>
              {demoOpen && (
                <div className="anim-pop mt-2 overflow-hidden rounded-[22px] bg-white shadow-[var(--shadow-card)]">
                  {member ? (
                    <DemoRow name={MEMBER_DEMO.name} sub={`${t('member')} · ${MEMBER_DEMO.fr}`} accent="#CE7A5B" soft="rgba(206,122,91,.16)" Icon={Emblem} busy={busy === MEMBER_DEMO.email}
                      onClick={() => signIn(MEMBER_DEMO.email, DEMO_PASSWORD)} />
                  ) : groups.map(({ p, list }, gi) => (
                    <div key={p.key} className={cx(gi > 0 && 'border-t border-ink-100')}>
                      <div className="px-4 pb-1 pt-3 text-[11px] font-semibold text-ink-400">{p.name[L]}</div>
                      {list.map((d) => (
                        <DemoRow key={d.email} name={d.name} sub={d.where ? d.where[L] : d.email} accent={p.accent} soft={p.accentSoft} Icon={p.icon} busy={busy === d.email}
                          onClick={() => signIn(d.email, DEMO_PASSWORD)} />
                      ))}
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 px-1 text-[12px] text-ink-400">{t('demo_hint')} · <span dir="ltr">Demo@2026</span></p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

function DemoRow({ name, sub, accent, soft, Icon, busy, onClick }: { name: string; sub: string; accent: string; soft: string; Icon: any; busy: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="press flex w-full items-center gap-3 px-4 py-2.5 text-start transition hover:bg-ink-50">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: soft, color: accent }}><Icon className="size-[18px]" /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{name}</span><span className="block truncate text-[12px] text-ink-400">{sub}</span></span>
      {busy ? <Loader2 className="size-4 animate-spin text-ink-400" /> : <ArrowLeft className="size-4 text-ink-300 ltr:rotate-180" />}
    </button>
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
