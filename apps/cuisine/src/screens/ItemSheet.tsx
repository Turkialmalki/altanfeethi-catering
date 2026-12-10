import { useEffect, useState } from 'react'
import { Clock, Flame, AlertTriangle, Check, ChefHat, Leaf } from 'lucide-react'
import { priceFor, type Item, type Person } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Avatar, Btn, Money, Sheet, Stepper, TierBadge, cx, haptic } from '../ui/kit'

export default function ItemSheet({ item, people, allergies, onClose, onAdd }: { item: Item | null; people: Person[]; allergies: string[]; onClose: () => void; onAdd: (who: string, qty: number, notes: string) => void }) {
  const { t, pick } = useT()
  const [who, setWho] = useState(people[0]?.id || '')
  const [qty, setQty] = useState(1)
  const [notes, setNotes] = useState('')
  useEffect(() => { if (item) { setWho(people[0]?.id || ''); setQty(1); setNotes('') } }, [item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null
  const person = people.find((p) => p.id === who) || people[0]
  const unit = priceFor(item, person?.membership_type)
  const conflict = (item.allergens || []).filter((a) => allergies.includes(a))

  return (
    <Sheet open={!!item} onClose={onClose}>
      <div className="relative -mt-7 h-64 overflow-hidden">
        {item.image_url ? <img src={item.image_url} alt="" className="size-full object-cover" /> : <div className="grid size-full place-items-center bg-blush-100"><ChefHat className="size-14 text-copper-300" /></div>}
        <div className="absolute inset-0 bg-gradient-to-t from-cream via-transparent to-transparent" />
        {item.focus && <span className="absolute start-4 top-10 inline-flex items-center gap-1 rounded-full copper px-3 py-1 text-[12px] font-semibold text-white"><Flame className="size-4" />{t('focus')}</span>}
      </div>
      <div className="px-5 pb-4">
        <h2 className="text-[26px] font-bold leading-tight tracking-tight">{pick(item, 'name')}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-500">{pick(item, 'desc')}</p>
        <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
          {item.prep_max && <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-sm num"><Clock className="size-3.5 text-copper-600" />{t('prep')} {item.prep_min}–{item.prep_max} {t('min')}</span>}
          {item.calories && <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-sm num"><Leaf className="size-3.5 text-ok" />{item.calories} {t('kcal')}</span>}
          {(item.allergens || []).map((a) => (
            <span key={a} className={cx('rounded-full px-3 py-1.5', allergies.includes(a) ? 'bg-warn-soft font-semibold text-warn' : 'bg-white text-ink-600 shadow-sm')}>{t(`a_${a}`)}</span>
          ))}
        </div>
        {conflict.length > 0 && (
          <div className="a-pop mt-4 flex gap-3 rounded-2xl bg-warn-soft p-3.5 text-[14px] text-warn">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" /><span><b>{t('may_contain')}</b> — {t('contains')} {conflict.map((a) => t(`a_${a}`)).join('، ')}</span>
          </div>
        )}

        {people.length > 1 && (
          <div className="mt-6">
            <div className="mb-2.5 text-[15px] font-semibold">{t('for_whom')}</div>
            <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
              {people.map((p, i) => {
                const pr = priceFor(item, p.membership_type)
                return (
                  <button key={p.id} onClick={() => { haptic(); setWho(p.id) }} className={cx('press relative flex w-[104px] shrink-0 flex-col items-center gap-1.5 rounded-2xl bg-white p-3 text-center shadow-sm ring-2', who === p.id ? 'ring-copper-500' : 'ring-transparent')}>
                    {who === p.id && <span className="absolute end-2 top-2 grid size-5 place-items-center rounded-full copper text-white"><Check className="size-3" /></span>}
                    <Avatar name={p.name} size={42} />
                    <span className="w-full truncate text-[13px] font-semibold">{i === 0 ? t('me') : p.name.split(' ')[0]}</span>
                    <TierBadge t={p.membership_type} />
                    <span className={cx('text-[11px]', pr ? 'font-semibold text-ink-900' : 'text-copper-700')}>{pr ? <Money v={pr} /> : t('complimentary')}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="mt-6">
          <div className="mb-2 text-[15px] font-semibold">{t('notes')}</div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder={t('notes_ph')} className="w-full resize-none rounded-2xl bg-white p-3.5 text-[15px] shadow-sm outline-none focus:ring-2 focus:ring-copper-500" />
        </div>
      </div>
      <div className="frost sticky bottom-0 flex items-center gap-3 border-t border-black/5 px-5 pt-3 safe-b">
        <Stepper v={qty} set={setQty} max={Math.min(20, item.left || 20)} />
        <Btn className="flex-1" onClick={() => onAdd(who, qty, notes)}>
          {t('add_to_order')}<span className="opacity-90">· {unit ? <Money v={unit * qty} /> : t('complimentary')}</span>
        </Btn>
      </div>
    </Sheet>
  )
}
