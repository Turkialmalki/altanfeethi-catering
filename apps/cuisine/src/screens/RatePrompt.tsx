import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Star, X, Check } from 'lucide-react'
import { rpc, type Order } from '../lib/sb'
import { useT } from '../lib/i18n'
import { cx, haptic, bell, Spinner } from '../ui/kit'
import { spring, soft } from '../ui/motion'

const FACES = ['', '😞', '😐', '🙂', '😊', '🤩']

/** Shown when the guest comes back after being served (like Uber / Bolt): the dishes, five big stars, a few chips, done. */
export default function RatePrompt({ o, token, onClose, onDone }: { o: Order | null; token: string; onClose: () => void; onDone: () => void }) {
  return <AnimatePresence>{o && <Card key={o.id} o={o} token={token} onClose={onClose} onDone={onDone} />}</AnimatePresence>
}

function Card({ o, token, onClose, onDone }: { o: Order; token: string; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useT()
  const [r, setR] = useState(0)
  const [aspects, setAspects] = useState<Record<'food' | 'speed' | 'service', number | null>>({ food: null, speed: null, service: null })
  const [liked, setLiked] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const pics = o.items.filter((i) => i.image_url).slice(0, 3)
  const opts = t(r >= 4 ? 'liked_opts' : 'improve_opts').split('|')

  const send = async () => {
    setBusy(true)
    try {
      if (o.feedback_token) await rpc('submit_feedback', { p_token: o.feedback_token, p_rating: r, p_food: aspects.food, p_speed: aspects.speed, p_service: aspects.service, p_liked: liked, p_comment: comment, p_source: 'app' })
      else await rpc('wl_rate_order', { p_token: token, p_order: o.id, p_rating: r, p_comment: comment })
      bell(); haptic(40); setSent(true); setTimeout(onDone, 1900)
    } finally { setBusy(false) }
  }

  return (
    <motion.div className="fixed inset-y-0 left-0 right-0 z-[70] mx-auto flex w-full max-w-lg flex-col bg-white sm:shadow-[0_0_0_100vmax_rgb(18_26_32/.55)]" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, y: 40 }} transition={soft}>
      <div className="flex justify-end px-4 safe-t"><button onClick={onClose} className="mt-1 grid size-10 place-items-center rounded-full bg-ink-50" aria-label="close"><X className="size-5" /></button></div>
      <div className="no-scrollbar mx-auto flex w-full max-w-lg flex-1 flex-col overflow-y-auto px-6 pb-8">
        <AnimatePresence mode="wait">
          {sent ? (
            <motion.div key="thanks" className="flex flex-1 flex-col items-center justify-center text-center" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={spring}>
              <motion.span className="grid size-24 place-items-center rounded-full bg-ink-900 text-white" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }}><Check className="size-12" strokeWidth={3} /></motion.span>
              <div className="mt-6 text-[26px] font-bold">{t('thanks')}</div>
              <div className="mt-1.5 max-w-xs text-[15px] text-ink-500">{t('thanks_sub')}</div>
            </motion.div>
          ) : (
            <motion.div key="ask" className="flex flex-1 flex-col" exit={{ opacity: 0, y: -20 }}>
              {/* the dishes, fanned like photos on a table */}
              <div className="relative mx-auto mt-4 h-40 w-64">
                {pics.map((i, k) => (
                  <motion.img key={k} src={i.image_url!} alt="" className="absolute left-1/2 top-2 size-32 -ml-16 rounded-[22px] border-4 border-white object-cover shadow-[0_12px_30px_rgb(28_37_44/.2)]"
                    initial={{ y: 60, opacity: 0, rotate: 0 }} animate={{ y: 0, opacity: 1, rotate: (k - (pics.length - 1) / 2) * 11, x: (k - (pics.length - 1) / 2) * 58 }}
                    transition={{ ...spring, delay: 0.1 + k * 0.08 }} style={{ zIndex: k === Math.floor(pics.length / 2) ? 3 : 1 }} />
                ))}
                {pics.length === 0 && <div className="mx-auto grid size-32 place-items-center rounded-[22px] bg-blush-100 text-[48px]">🍽️</div>}
              </div>
              <h1 className="mt-6 text-center text-[26px] font-bold leading-tight">{t('how_was')}</h1>
              <p className="mt-1 text-center text-[14px] text-ink-500 num">{o.number} · {o.items.slice(0, 2).map((i) => (lang === 'ar' ? i.name_ar : i.name_en)).join('، ')}</p>

              <div className="mt-6 flex h-14 items-center justify-center text-[46px]">
                <AnimatePresence mode="popLayout"><motion.span key={r} initial={{ scale: 0.3, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 15 }}>{FACES[r] || '✨'}</motion.span></AnimatePresence>
              </div>
              <div className="mt-2 flex justify-center gap-1.5" dir="ltr">
                {[1, 2, 3, 4, 5].map((i) => (
                  <motion.button key={i} whileTap={{ scale: 0.8 }} animate={i <= r ? { scale: [1, 1.3, 1], rotate: [0, -12, 0] } : { scale: 1 }} transition={{ duration: 0.35, delay: i <= r ? (i - 1) * 0.04 : 0 }}
                    onClick={() => { haptic(15); setR(i) }} aria-label={`${i}`} className="p-1">
                    <Star className={cx('size-12 transition-colors', i <= r ? 'fill-copper-500 text-copper-500' : 'text-ink-200')} strokeWidth={1.4} />
                  </motion.button>
                ))}
              </div>

              <AnimatePresence>
                {r > 0 && (
                  <motion.div className="mt-7 space-y-5" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
                    <div className="space-y-3">
                      {(['food', 'speed', 'service'] as const).map((k) => (
                        <div key={k} className="flex items-center justify-between">
                          <span className="text-[15px] font-medium">{t(k)}</span>
                          <div className="flex gap-1" dir="ltr">{[1, 2, 3, 4, 5].map((i) => <button key={i} onClick={() => setAspects({ ...aspects, [k]: i })} aria-label={`${k} ${i}`}><Star className={cx('size-6', i <= (aspects[k] || 0) ? 'fill-ink-900 text-ink-900' : 'text-ink-200')} /></button>)}</div>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="mb-2 text-[15px] font-semibold">{t(r >= 4 ? 'liked' : 'improve')}</div>
                      <div className="flex flex-wrap gap-2">
                        {opts.map((x) => { const on = liked.includes(x); return <motion.button key={x} whileTap={{ scale: 0.94 }} onClick={() => setLiked(on ? liked.filter((y) => y !== x) : [...liked, x])} className={cx('rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors', on ? 'bg-ink-900 text-white' : 'bg-ink-50 text-ink-700')}>{x}</motion.button> })}
                      </div>
                    </div>
                    <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder={t('comment_ph')} className="w-full resize-none rounded-2xl bg-ink-50 p-3.5 text-[15px] outline-none focus:ring-2 focus:ring-ink-900" />
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="flex-1" />
              <motion.button whileTap={{ scale: 0.97 }} disabled={!r || busy} onClick={send} className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-ink-900 text-[16px] font-semibold text-white disabled:opacity-30">{busy ? <Spinner /> : t('send')}</motion.button>
              <button onClick={onClose} className="mt-2 h-11 text-[14px] text-ink-500">{t('not_now')}</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
