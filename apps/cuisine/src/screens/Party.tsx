import { useState } from 'react'
import { Check, UserRound, Users, UserPlus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, errCode, type Person } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Avatar, Btn, TierBadge, cx, haptic, Logo } from '../ui/kit'

/** After verifying: just me, or me with companions — registered travelling family, or anyone added by FR or mobile. */
export default function Party({ token, me, companions, initial, onDone }: { token: string; me: Person; companions: Person[]; initial: string[]; onDone: () => void }) {
  const { t, lang } = useT()
  const [mode, setMode] = useState<'me' | 'party'>(initial.length ? 'party' : 'me')
  const [list, setList] = useState<Person[]>(companions)
  const [sel, setSel] = useState<string[]>(initial)
  const [fr, setFr] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)

  const add = async () => {
    setAdding(true)
    try {
      const p = await rpc<Person>('wl_add_companion', { p_token: token, p_fr: fr || null, p_phone: phone || null })
      setList((l) => (l.some((x) => x.id === p.id) ? l : [...l, { ...p, checked_in: true }])); setSel((s) => [...new Set([...s, p.id])])
      setFr(''); setPhone(''); haptic(30); toast.success(`${p.name.split(' ')[0]} ✓`)
    } catch (e) { toast.error(t(`e_${errCode(e)}`)) } finally { setAdding(false) }
  }
  const done = async () => {
    setBusy(true)
    try { await rpc('wl_set_party', { p_token: token, p_ids: mode === 'me' ? [] : sel }); onDone() } catch (e) { toast.error(t(`e_${errCode(e)}`)) } finally { setBusy(false) }
  }
  const rel = (r?: string | null) => (r ? ({ spouse: ['الزوج/ة', 'Spouse'], son: ['ابن', 'Son'], daughter: ['ابنة', 'Daughter'], family: ['العائلة', 'Family'], companion: ['مرافق', 'Companion'] } as any)[r]?.[lang === 'ar' ? 0 : 1] ?? r : '')

  return (
    <div className="min-h-dvh bg-white">
      <div className="mx-auto max-w-lg px-5 pb-36 safe-t">
        <div className="flex h-14 items-center"><Logo className="h-10 w-auto" /></div>
        <h1 className="a-up mt-4 text-[30px] font-bold leading-tight">{t('party_title')}</h1>
        <p className="a-up mt-1.5 text-[15px] leading-relaxed text-ink-500">{t('party_sub')}</p>

        <div className="a-up mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-ink-50 p-1">
          {([['me', UserRound, t('just_me')], ['party', Users, t('with_party')]] as const).map(([k, I, l]) => (
            <button key={k} onClick={() => { haptic(); setMode(k) }} className={cx('press flex items-center justify-center gap-2 rounded-xl py-3 text-[15px] font-semibold transition', mode === k ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500')}>
              <I className="size-4.5" />{l}
            </button>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-3 border-b border-ink-100 pb-4">
          <Avatar name={me.name} size={44} />
          <div className="min-w-0 flex-1"><div className="truncate text-[16px] font-semibold">{me.name}</div><div className="text-[12px] text-ink-500">{t('me')}</div></div>
          <TierBadge t={me.membership_type} />
        </div>

        {mode === 'party' && (
          <div className="a-fade">
            {list.length > 0 && (
              <div className="mt-5">
                <div className="text-[16px] font-semibold">{t('your_travellers')}</div>
                <div className="mt-1 divide-y divide-ink-100">
                  {list.map((p) => {
                    const on = sel.includes(p.id), off = p.checked_in === false
                    return (
                      <button key={p.id} disabled={off} onClick={() => { haptic(); setSel((s) => (on ? s.filter((x) => x !== p.id) : [...s, p.id])) }} className="press flex w-full items-center gap-3 py-3.5 text-start disabled:opacity-45">
                        <Avatar name={p.name} size={42} />
                        <span className="min-w-0 flex-1"><span className="block truncate text-[16px] font-medium">{p.name}</span><span className="block text-[12px] text-ink-500">{off ? t('not_in_lounge') : rel(p.relation)}</span></span>
                        <TierBadge t={p.membership_type} />
                        <span className={cx('grid size-7 place-items-center rounded-full border-2 transition', on ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200')}>{on && <Check className="size-4" />}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <div className="mt-6 rounded-[20px] bg-ink-50 p-4">
              <div className="flex items-center gap-2 text-[15px] font-semibold"><UserPlus className="size-4.5" />{t('add_by')}</div>
              <div className="mt-3 space-y-2">
                <input value={fr} onChange={(e) => setFr(e.target.value)} dir="ltr" placeholder={`${t('fr_number')} · FR-100246`} className="h-12 w-full rounded-xl bg-white px-4 text-[15px] outline-none focus:ring-2 focus:ring-ink-900" />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" placeholder={`${t('mobile')} · 05XXXXXXXX`} className="h-12 w-full rounded-xl bg-white px-4 text-[15px] outline-none focus:ring-2 focus:ring-ink-900" />
                <Btn variant="white" busy={adding} disabled={!fr.trim() && phone.replace(/\D/g, '').length < 9} onClick={add} className="h-12 text-[15px]"><Search className="size-4" />{t('add')}</Btn>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="bar-blur fixed inset-x-0 bottom-0 z-20 border-t border-ink-100 px-5 pt-3 safe-b">
        <div className="mx-auto max-w-lg">
          <Btn busy={busy} onClick={done} disabled={mode === 'party' && sel.length === 0}>{t('continue')}{mode === 'party' && sel.length > 0 && <span className="rounded-full bg-white/15 px-2 py-0.5 text-[13px] num">+{sel.length}</span>}</Btn>
        </div>
      </div>
    </div>
  )
}
