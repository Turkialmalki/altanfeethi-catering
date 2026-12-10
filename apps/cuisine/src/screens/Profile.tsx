import { useEffect, useState } from 'react'
import { Check, Globe, LogOut, Users, ListOrdered, Zap, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, errCode, type State, type Person } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Avatar, Btn, Sheet, TierBadge, cx, haptic } from '../ui/kit'

const ALLERGENS = ['gluten', 'dairy', 'nuts', 'egg', 'sesame', 'fish', 'shellfish', 'soy']

export default function Profile({ open, onClose, token, state, people, onParty, onSignOut, refresh }: { open: boolean; onClose: () => void; token: string; state: State; people: Person[]; onParty: () => void; onSignOut: () => void; refresh: () => void }) {
  const { t, lang, setLang } = useT()
  const [al, setAl] = useState<string[]>(state.prefs.allergies || [])
  const [so, setSo] = useState(state.prefs.serving_order)
  const [email, setEmail] = useState(state.me.email || '')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setAl(state.prefs.allergies || []); setSo(state.prefs.serving_order); setEmail(state.me.email || '') } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true)
    try { await rpc('wl_set_prefs', { p_token: token, p_serving_order: so, p_allergies: al, p_email: email.trim() || null }); toast.success(t('saved')); refresh(); onClose() }
    catch (e) { toast.error(t(`e_${errCode(e)}`)) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('profile')} full>
      <div className="space-y-6 px-5 pb-6 pt-2">
        <div className="ink-hero relative flex items-center gap-3 overflow-hidden rounded-[24px] p-4 text-white">
          <div className="arch -end-10 -top-16 size-40" />
          <Avatar name={state.me.name} size={52} />
          <div className="min-w-0 flex-1"><div className="truncate text-[18px] font-bold">{state.me.name}</div><div className="text-[12px] text-white/55 num">{state.me.fr_number || ''}</div></div>
          <TierBadge t={state.me.membership_type} dark />
        </div>

        <section>
          <div className="text-[16px] font-semibold">{t('allergies')}</div>
          <p className="mt-0.5 text-[13px] text-ink-500">{t('allergies_sub')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {ALLERGENS.map((a) => { const on = al.includes(a); return (
              <button key={a} onClick={() => { haptic(); setAl(on ? al.filter((x) => x !== a) : [...al, a]) }} className={cx('press inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[14px] font-medium', on ? 'bg-warn text-white' : 'bg-white text-ink-700 shadow-sm')}>
                {on && <Check className="size-4" />}{t(`a_${a}`)}
              </button>) })}
          </div>
        </section>

        <section>
          <div className="mb-2 text-[16px] font-semibold">{t('serving_order')}</div>
          <div className="card divide-y divide-ink-100 overflow-hidden">
            {([['sequential', ListOrdered], ['asap', Zap]] as const).map(([k, I]) => (
              <button key={k} onClick={() => setSo(k)} className="press flex w-full items-center gap-3 p-3.5 text-start">
                <span className="grid size-9 place-items-center rounded-xl bg-blush-100 text-copper-700"><I className="size-4.5" /></span>
                <span className="flex-1"><span className="block text-[15px] font-semibold">{t(k)}</span><span className="block text-[12px] text-ink-500">{t(`${k}_sub`)}</span></span>
                <span className={cx('grid size-6 place-items-center rounded-full border-2', so === k ? 'border-transparent copper text-white' : 'border-ink-300')}>{so === k && <Check className="size-3.5" />}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-2 text-[16px] font-semibold">{t('companions')}</div>
          <button onClick={onParty} className="press card flex w-full items-center gap-3 p-3.5 text-start">
            <span className="flex -space-x-2 rtl:space-x-reverse">{people.map((p) => <Avatar key={p.id} name={p.name} size={34} className="ring-2 ring-white" />)}</span>
            <span className="flex-1 text-[14px] text-ink-600">{people.length > 1 ? people.slice(1).map((p) => p.name.split(' ')[0]).join('، ') : t('just_me')}</span>
            <Users className="size-5 text-ink-400" />
          </button>
        </section>

        <section className="space-y-2">
          <label className="card flex h-14 items-center gap-3 px-4"><Mail className="size-5 text-ink-400" /><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" dir="ltr" placeholder={t('email')} className="h-full flex-1 bg-transparent text-[15px] outline-none" /></label>
          <button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} className="press card flex h-14 w-full items-center gap-3 px-4 text-[15px]"><Globe className="size-5 text-ink-400" /><span className="flex-1 text-start">{t('language')}</span><span className="text-ink-500">{lang === 'ar' ? 'العربية' : 'English'}</span></button>
          <button onClick={onSignOut} className="press card flex h-14 w-full items-center gap-3 px-4 text-[15px] text-bad"><LogOut className="size-5" />{t('sign_out')}</button>
        </section>
      </div>
      <div className="frost sticky bottom-0 border-t border-black/5 px-5 pt-3 safe-b"><Btn busy={busy} onClick={save}>{t('saved').replace('تم الحفظ', 'حفظ').replace('Saved', 'Save')}</Btn></div>
    </Sheet>
  )
}
