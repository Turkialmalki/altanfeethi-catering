import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, animate, useMotionValue } from 'motion/react'
import { ChevronDown, ChefHat, Hand, CheckCircle2, Clock, RotateCcw, Star, ConciergeBell, UtensilsCrossed } from 'lucide-react'
import type { Order } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Avatar, Money, cx, haptic, useNow } from '../ui/kit'
import { progress, clock } from '../ui/Pass'
import { Rolling, spring, soft } from '../ui/motion'

const ROUTE = 'M300 64 C 304 146, 196 140, 186 206 S 96 262, 92 318'

/** Uber-style live order: a dark lounge "map" with the route from the kitchen to the table, and a sheet with the countdown, the waiter and the dishes. */
export default function Live({ o, table, onClose, onCallWaiter, onRate, onAgain }: { o: Order | null; table: string; onClose: () => void; onCallWaiter: () => void; onRate: (o: Order) => void; onAgain: (o: Order) => void }) {
  return (
    <AnimatePresence>
      {o && (
        <motion.div key="live-bg" className="fixed inset-0 z-[59] bg-ink-950/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      )}
      {o && (
        <motion.div key="live" className="fixed inset-y-0 left-0 right-0 z-[60] mx-auto flex w-full max-w-lg flex-col overflow-hidden bg-ink-900 sm:inset-y-4 sm:rounded-[32px]"
          initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
          <Body o={o} table={table} onClose={onClose} onCallWaiter={onCallWaiter} onRate={onRate} onAgain={onAgain} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Body({ o, table, onClose, onCallWaiter, onRate, onAgain }: { o: Order; table: string; onClose: () => void; onCallWaiter: () => void; onRate: (o: Order) => void; onAgain: (o: Order) => void }) {
  const { t, lang } = useT()
  const now = useNow(1000)
  const { p, left } = progress(o, now)
  const served = ['served', 'completed'].includes(o.status)
  const at = ({ pending: 0, confirmed: 1, preparing: 1, ready: 2, served: 3, completed: 3 } as Record<string, number>)[o.status] ?? 0
  const steps = t('steps').split('|')
  const name = (i: Order['items'][number]) => (lang === 'ar' ? i.name_ar : i.name_en)
  const many = new Set(o.items.map((i) => i.for_id)).size > 1

  return (
    <>
      {/* the lounge map */}
      <div className="relative h-[54dvh] shrink-0">
        <Map p={p} table={table} status={o.status} />
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 safe-t">
          <motion.button whileTap={{ scale: 0.9 }} onClick={onClose} className="mt-1 grid size-11 place-items-center rounded-full bg-white text-ink-900 shadow-lg" aria-label="close"><ChevronDown className="size-5" /></motion.button>
          <span className="mt-1 rounded-full bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-white backdrop-blur num" dir="ltr">{o.number}</span>
        </div>
      </div>

      {/* the sheet, pulled up over the map */}
      <motion.div className="relative z-10 -mt-8 flex min-h-0 flex-1 flex-col rounded-t-[30px] bg-white"
        drag="y" dragConstraints={{ top: -220, bottom: 0 }} dragElastic={0.08} dragSnapToOrigin={false}
        initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...soft, delay: 0.15 }}>
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-ink-200" />
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <AnimatePresence mode="wait">
                <motion.h2 key={o.status} className="text-[24px] font-bold leading-tight" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={spring}>
                  {t(`live_${o.status}`)}
                </motion.h2>
              </AnimatePresence>
              <p className="mt-1 text-[14px] text-ink-500">{t(`live_${o.status}_sub`)}</p>
            </div>
            <div className="shrink-0 text-end">
              {served ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} className="grid size-14 place-items-center rounded-full bg-ok text-white"><CheckCircle2 className="size-8" /></motion.span>
                : o.status === 'ready' ? <span className="grid size-14 place-items-center rounded-full bg-ok-soft text-ok"><ConciergeBell className="a-wiggle size-7" /></span>
                : left !== null ? <><Rolling value={clock(left)} className="text-[34px] font-bold leading-none" /><div className="mt-1 text-[12px] text-ink-500">{t('min_left')}</div></>
                : <><div className="text-[24px] font-bold leading-none num">{o.prep_min ?? 5}–{o.prep_max ?? 15}</div><div className="mt-1 text-[12px] text-ink-500">{t('min_estimate')}</div></>}
            </div>
          </div>

          {/* progress, Uber-style segments */}
          <div className="mt-5 grid grid-cols-4 gap-1.5">
            {steps.map((s, i) => (
              <div key={s}>
                <div className="relative h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <motion.div className="absolute inset-y-0 start-0 rounded-full bg-ink-900" initial={{ width: 0 }} animate={{ width: i < at || served ? '100%' : i === at ? '55%' : 0 }} transition={soft} />
                  {i === at && !served && <span className="live-sweep absolute inset-0" />}
                </div>
                <div className={cx('mt-1.5 text-[11px]', i <= at ? 'font-semibold text-ink-900' : 'text-ink-400')}>{s}</div>
              </div>
            ))}
          </div>

          {/* who is serving */}
          <div className="mt-6 flex items-center gap-3 rounded-[20px] bg-ink-50 p-3.5">
            {o.waiter ? <Avatar name={o.waiter} size={46} /> : <span className="grid size-[46px] place-items-center rounded-full bg-white"><UtensilsCrossed className="size-5 text-ink-500" /></span>}
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{o.waiter ? `${o.waiter}` : t('waiter_soon')}</div>
              <div className="text-[13px] text-ink-500">{o.waiter ? t('serving_you') : t('waiter_soon_sub')}</div>
            </div>
            {!served && <motion.button whileTap={{ scale: 0.92 }} onClick={() => { haptic(30); onCallWaiter() }} className="flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-[14px] font-semibold shadow-sm"><Hand className="size-4" />{t('call')}</motion.button>}
          </div>

          {served && (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {!o.rating && <motion.button whileTap={{ scale: 0.96 }} onClick={() => onRate(o)} className="flex h-14 items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-semibold text-white"><Star className="size-4.5" />{t('rate_now')}</motion.button>}
              <motion.button whileTap={{ scale: 0.96 }} onClick={() => onAgain(o)} className={cx('flex h-14 items-center justify-center gap-2 rounded-full text-[15px] font-semibold hair', !!o.rating && 'col-span-2')}><RotateCcw className="size-4.5" />{t('again')}</motion.button>
            </div>
          )}

          {/* the dishes */}
          <div className="mt-6 text-[16px] font-semibold">{t('your_dishes')}</div>
          <div className="mt-1 divide-y divide-ink-100">
            {o.items.map((i, k) => (
              <motion.div key={k} className="flex items-center gap-3 py-3" initial={{ opacity: 0, x: lang === 'ar' ? 20 : -20 }} animate={{ opacity: 1, x: 0 }} transition={{ ...soft, delay: 0.25 + k * 0.05 }}>
                <div className="size-12 shrink-0 overflow-hidden rounded-xl bg-blush-100">{i.image_url && <img src={i.image_url} alt="" className="size-full object-cover" />}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium"><span className="text-ink-400 num">{i.qty}× </span>{name(i)}</div>
                  {((many && i.for) || i.notes) && <div className="truncate text-[12px] text-ink-500">{[many ? i.for : null, i.notes].filter(Boolean).join(' — ')}</div>}
                </div>
                <ItemState s={i.status} />
              </motion.div>
            ))}
          </div>
          {o.total_due > 0 && <div className="mt-2 flex justify-between border-t border-ink-100 pt-3 text-[14px]"><span className="text-ink-500">{o.payment_status === 'paid' ? t('paid_card') : t('amount_due')}</span><Money v={o.total_due} className="font-semibold" /></div>}
        </div>
      </motion.div>
    </>
  )
}

function ItemState({ s }: { s: string }) {
  const { t } = useT()
  if (s === 'ready' || s === 'served') return <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-[11px] font-semibold text-ok"><CheckCircle2 className="size-3.5" />{t(`st_${s}`)}</span>
  if (s === 'preparing') return <span className="inline-flex items-center gap-1 rounded-full bg-copper-100 px-2.5 py-1 text-[11px] font-semibold text-copper-700"><Clock className="a-blink size-3.5" />{t('st_preparing')}</span>
  return <span className="rounded-full bg-ink-50 px-2.5 py-1 text-[11px] text-ink-500">{t('st_pending')}</span>
}

/** The dark lounge map: runway-light grid, the route, the kitchen, the table, and the order travelling between them. */
function Map({ p, table, status }: { p: number; table: string; status: string }) {
  const path = useRef<SVGPathElement>(null)
  const mv = useMotionValue(0)
  const [pt, setPt] = useState({ x: 300, y: 64, a: 90 })
  const [len, setLen] = useState(0)
  useEffect(() => { if (path.current) setLen(path.current.getTotalLength()) }, [])
  useEffect(() => {
    const c = animate(mv, p, { type: 'spring', stiffness: 40, damping: 18 })
    return () => c.stop()
  }, [p]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => mv.on('change', (v) => {
    const el = path.current; if (!el) return
    const L = el.getTotalLength(), at = Math.max(0, Math.min(1, v)) * L
    const a = el.getPointAtLength(at), b = el.getPointAtLength(Math.min(L, at + 1))
    setPt({ x: a.x, y: a.y, a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI })
  }), [mv])
  const lights = Array.from({ length: 22 }, (_, i) => i / 21)
  const done = status === 'served' || status === 'completed'
  return (
    <svg viewBox="0 0 390 420" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <defs>
        <pattern id="grid" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0V26" fill="none" stroke="rgb(255 255 255 / .05)" /></pattern>
        <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#CE7A5B" stopOpacity=".55" /><stop offset="1" stopColor="#CE7A5B" stopOpacity="0" /></radialGradient>
        <radialGradient id="vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stopColor="#1c252c" stopOpacity="0" /><stop offset="1" stopColor="#10161b" stopOpacity=".9" /></radialGradient>
      </defs>
      <rect width="390" height="420" fill="#1c252c" />
      <rect width="390" height="420" fill="url(#grid)" />
      {/* lounge furniture, faint */}
      {[[40, 90, 60, 34], [250, 250, 90, 40], [30, 200, 46, 46], [290, 340, 70, 50], [150, 40, 70, 26]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="10" fill="rgb(255 255 255 / .035)" stroke="rgb(255 255 255 / .06)" />)}
      {/* full route, then the travelled part */}
      <path d={ROUTE} fill="none" stroke="rgb(255 255 255 / .14)" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
      <path ref={path} d={ROUTE} fill="none" stroke="transparent" />
      {len > 0 && <motion.path d={ROUTE} fill="none" stroke="#CE7A5B" strokeWidth="4" strokeLinecap="round" style={{ pathLength: mv }} />}
      {/* runway lights ahead of the order */}
      {len > 0 && lights.map((f, i) => {
        const q = path.current!.getPointAtLength(f * len)
        return <motion.circle key={i} cx={q.x} cy={q.y} r="2" fill="#E5B29D" animate={{ opacity: [0.15, 0.9, 0.15] }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.07 }} />
      })}
      {/* kitchen */}
      <g transform="translate(300 64)">
        <circle r="24" fill="#273038" stroke="rgb(255 255 255 / .15)" />
        <foreignObject x="-12" y="-12" width="24" height="24"><ChefHat className="size-6 text-white/80" /></foreignObject>
      </g>
      {/* the table */}
      <g transform="translate(92 318)">
        {!done && [0, 1].map((k) => <motion.circle key={k} r="26" fill="none" stroke="#CE7A5B" strokeWidth="2" initial={{ scale: 0.8, opacity: 0.8 }} animate={{ scale: 2.1, opacity: 0 }} transition={{ duration: 2.2, repeat: Infinity, delay: k * 1.1, ease: 'easeOut' }} />)}
        <circle r="26" fill={done ? '#1f7a54' : '#fff'} />
        <text textAnchor="middle" dy="6" fontSize="17" fontWeight="700" fill={done ? '#fff' : '#1c252c'} fontFamily="inherit">{table}</text>
      </g>
      {/* the order, travelling */}
      {!done && (
        <g transform={`translate(${pt.x} ${pt.y})`}>
          <circle r="34" fill="url(#glow)" />
          <motion.g animate={{ y: [0, -2.5, 0] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}>
            <circle r="17" fill="#CE7A5B" stroke="#fff" strokeWidth="3" />
            <foreignObject x="-9" y="-9" width="18" height="18"><ConciergeBell className="size-[18px] text-white" /></foreignObject>
          </motion.g>
        </g>
      )}
      <rect width="390" height="420" fill="url(#vig)" pointerEvents="none" />
    </svg>
  )
}
