import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useDragControls } from 'motion/react'
import { createPortal } from 'react-dom'
import { Clock, AlertTriangle, Check, ChefHat, Flame, X } from 'lucide-react'
import { priceFor, type Item, type Person } from '../lib/sb'
import { useT } from '../lib/i18n'
import { AllergenPill, Avatar, Btn, Money, Stepper, TierBadge, cx, haptic } from '../ui/kit'
import { soft } from '../ui/motion'

type Props = { origin: string; item: Item | null; people: Person[]; allergies: string[]; onClose: () => void; onAdd: (who: string, qty: number, notes: string, img: Element | null) => void }

/** The dish opens out of its menu photo (shared-element), and folds back into it on close. */
export default function ItemSheet(props: Props) {
  useEffect(() => {
    if (!props.item) return
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose()
    window.addEventListener('keydown', k)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k) }
  }, [props.item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(<AnimatePresence>{props.item && <Panel key={props.item.id} {...props} item={props.item} />}</AnimatePresence>, document.body)
}

function Panel({ origin, item, people, allergies, onClose, onAdd }: Props & { item: Item }) {
  const { t, pick } = useT()
  const [who, setWho] = useState(people[0]?.id || '')
  const [qty, setQty] = useState(1)
  const [notes, setNotes] = useState('')
  const img = useRef<HTMLImageElement>(null)
  const drag = useDragControls()
  const person = people.find((p) => p.id === who) || people[0]
  const unit = priceFor(item, person?.membership_type)
  const conflict = (item.allergens || []).filter((a) => allergies.includes(a))

  return (
    <div className="fixed inset-0 z-50">
      <motion.div className="absolute inset-0 bg-ink-950/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[94dvh] max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white"
        initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={soft}
        drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) onClose() }}>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
          <div className="relative aspect-[5/4] max-h-[46dvh] w-full touch-none overflow-hidden bg-blush-100" onPointerDown={(e) => drag.start(e)}>
            {item.image_url
              ? <motion.img ref={img} layoutId={`${origin}-${item.id}`} src={item.image_url} alt="" className="size-full object-cover" transition={soft} />
              : <div className="grid size-full place-items-center"><ChefHat className="size-14 text-copper-300" /></div>}
            <div className="absolute inset-x-0 top-0 flex justify-center pt-2.5"><span className="h-1.5 w-10 rounded-full bg-white/85 shadow" /></div>
            <motion.button whileTap={{ scale: 0.88 }} onClick={onClose} className="absolute end-4 top-4 grid size-10 place-items-center rounded-full bg-white/95 shadow" aria-label="close"><X className="size-5" /></motion.button>
          </div>
          <motion.div className="px-5 pb-5 pt-5" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...soft, delay: 0.08 }}>
            {item.focus && <span className="mb-2 inline-flex items-center gap-1 rounded-full bg-copper-100 px-2.5 py-1 text-[12px] font-semibold text-copper-700"><Flame className="size-3.5" />{t('chef_pick')}</span>}
            <h2 className="text-[26px] font-bold leading-tight">{pick(item, 'name')}</h2>
            <div className="mt-1.5 flex items-center gap-3 text-[15px]">
              {unit ? <span className="font-semibold"><Money v={unit} /><span className="ms-1 text-[11px] font-normal text-ink-400">{t('excl_vat')}</span></span> : <span className="font-semibold text-copper-700">{t('complimentary')}</span>}
              {item.prep_max && <span className="inline-flex items-center gap-1 text-[13px] text-ink-500 num"><Clock className="size-3.5" />{item.prep_min}–{item.prep_max} {t('min')}</span>}
              {item.calories && <span className="text-[13px] text-ink-500 num">{item.calories} {t('kcal')}</span>}
            </div>
            {pick(item, 'desc') && <p className="mt-3 text-[15px] leading-relaxed text-ink-600">{pick(item, 'desc')}</p>}
            {(item.allergens || []).length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{(item.allergens || []).map((a) => <AllergenPill key={a} a={a} hit={allergies.includes(a)} big />)}</div>}
            {conflict.length > 0 && (
              <motion.div className="mt-4 flex gap-3 rounded-2xl bg-bad-soft p-3.5 text-[14px] leading-relaxed text-bad" initial={{ x: 0 }} animate={{ x: [0, -8, 8, -5, 5, 0] }} transition={{ delay: 0.35, duration: 0.5 }}>
                <AlertTriangle className="mt-0.5 size-5 shrink-0" /><span><b>{t('may_contain')}</b> {t('contains')} {conflict.map((a) => t(`a_${a}`)).join('، ')}</span>
              </motion.div>
            )}

            {people.length > 1 && (
              <div className="mt-6">
                <div className="text-[16px] font-semibold">{t('for_whom')}</div>
                <div className="mt-2 divide-y divide-ink-100 rounded-2xl hair">
                  {people.map((p, i) => {
                    const pr = priceFor(item, p.membership_type), on = who === p.id
                    return (
                      <button key={p.id} onClick={() => { haptic(); setWho(p.id) }} className="flex w-full items-center gap-3 px-3.5 py-3 text-start">
                        <Avatar name={p.name} size={36} />
                        <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 truncate text-[15px] font-medium">{i === 0 ? t('me') : p.name}<TierBadge t={p.membership_type} /></span></span>
                        <span className={cx('text-[13px]', pr ? 'font-semibold' : 'text-copper-700')}>{pr ? <Money v={pr} /> : t('complimentary')}</span>
                        <span className={cx('grid size-6 place-items-center rounded-full border-2 transition-colors', on ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200')}>
                          <AnimatePresence>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check className="size-3.5" /></motion.span>}</AnimatePresence>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="mt-6">
              <div className="text-[16px] font-semibold">{t('notes')}</div>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder={t('notes_ph')} className="mt-2 w-full resize-none rounded-2xl bg-ink-50 p-3.5 text-[15px] outline-none focus:ring-2 focus:ring-ink-900" />
            </div>
          </motion.div>
        </div>
        <div className="bar-blur flex items-center gap-3 border-t border-ink-100 px-5 pt-3 safe-b">
          <Stepper v={qty} set={setQty} max={Math.min(20, item.left ?? 20)} />
          <Btn className="flex-1" onClick={() => onAdd(who, qty, notes, img.current)}>
            {t('add_to_order')}<span className="opacity-60">·</span>{unit ? <Money v={unit * qty} /> : t('complimentary')}
          </Btn>
        </div>
      </motion.div>
    </div>
  )
}
