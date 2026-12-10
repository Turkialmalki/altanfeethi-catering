import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, animate, useMotionValue, useTransform, AnimatePresence } from 'motion/react'
import { useT } from '../lib/i18n'
import { MARK } from './mark'
import { cx } from './kit'

export const spring = { type: 'spring', stiffness: 420, damping: 34, mass: 0.9 } as const
export const soft = { type: 'spring', stiffness: 260, damping: 30 } as const
const ease = [0.2, 0.8, 0.2, 1] as const

/** The emblem draws itself stroke by stroke, fills with copper, catches a shine; then the name wipes in (from the right in Arabic). */
export function MotionLogo({ className, onDark, loop, compact, delay = 0 }: { className?: string; onDark?: boolean; loop?: boolean; compact?: boolean; delay?: number }) {
  const { lang } = useT()
  const id = useMemo(() => Math.random().toString(36).slice(2, 8), [])
  const word = `/brand/cuisine-${lang}-${onDark ? 'light' : 'dark'}-word.png`
  const from = lang === 'ar' ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)'
  return (
    <div className={cx('flex flex-col items-center', className)} aria-label={lang === 'ar' ? 'التنفيذي كوزين' : 'ALTANFEETHI Cuisine'} role="img">
      <svg viewBox={`-4 -4 ${MARK.w + 8} ${MARK.h + 8}`} className={cx('overflow-visible', compact ? 'w-full' : 'w-[58%]')}>
        <defs>
          <clipPath id={`mk${id}`}><path d={MARK.d} /></clipPath>
          <linearGradient id={`sh${id}`} x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        <motion.path d={MARK.d} fill="none" stroke="#CE7A5B" strokeWidth={2.4} strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 1 }} animate={{ pathLength: 1, opacity: [1, 1, 0] }} transition={{ delay, duration: 1.5, ease: [0.65, 0, 0.35, 1], opacity: { delay, duration: 2, times: [0, 0.8, 1] } }} />
        <motion.path d={MARK.d} fill="#CE7A5B" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: delay + 1.05, duration: 0.7 }} />
        <g clipPath={`url(#mk${id})`}>
          <motion.rect y={-30} height={MARK.h + 60} width={70} fill={`url(#sh${id})`} style={{ skewX: -18 }}
            initial={{ x: -140 }} animate={{ x: MARK.w + 80 }}
            transition={{ delay: delay + 1.7, duration: 1.1, ease: 'easeInOut', repeat: loop ? Infinity : 0, repeatDelay: 2.2 }} />
        </g>
      </svg>
      {!compact && (
        <motion.img src={word} alt="" draggable={false} className="mt-[10%] w-full"
          initial={{ opacity: 0, y: 8, clipPath: from }} animate={{ opacity: 1, y: 0, clipPath: 'inset(0 0 0 0%)' }}
          transition={{ delay: delay + 1.25, duration: 0.95, ease }} />
      )}
    </div>
  )
}

/** A hand-drawn copper scribble under a word, drawn once (sunday-style). */
export function Scribble({ className, delay = 0.4 }: { className?: string; delay?: number }) {
  return (
    <svg viewBox="0 0 200 18" preserveAspectRatio="none" className={cx('pointer-events-none absolute inset-x-0 -bottom-2 h-3 w-full overflow-visible', className)} aria-hidden>
      <motion.path d="M3 12 C 40 3, 70 3, 100 9 S 160 16, 197 5" fill="none" stroke="#CE7A5B" strokeWidth={4} strokeLinecap="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay, duration: 0.9, ease: [0.65, 0, 0.35, 1] }} />
    </svg>
  )
}

/** Each digit rolls to its new value, like a departures board. */
export function Rolling({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cx('inline-flex num', className)} dir="ltr">
      {value.split('').map((ch, i) => /\d/.test(ch) ? <Digit key={i} d={+ch} /> : <span key={i}>{ch}</span>)}
    </span>
  )
}
function Digit({ d }: { d: number }) {
  return (
    <span className="relative inline-block h-[1em] w-[0.62em] overflow-hidden leading-none">
      <motion.span className="absolute inset-x-0 top-0 flex flex-col" animate={{ y: `${-d}em` }} transition={spring}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n} className="block h-[1em] text-center leading-none">{n}</span>)}
      </motion.span>
    </span>
  )
}

/** A number that counts smoothly to its new value (totals, prices). */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const mv = useMotionValue(value)
  const text = useTransform(mv, (v) => format(Math.round(v * 100) / 100))
  const [s, setS] = useState(format(value))
  useEffect(() => text.on('change', setS), [text])
  useEffect(() => { const c = animate(mv, value, { duration: 0.6, ease }); return () => c.stop() }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="num">{s}</span>
}

/** A burst of copper, navy and blush confetti from the centre of the screen. */
export function Confetti({ fire }: { fire: number }) {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    i, x: (Math.random() - 0.5) * 520, y: -(160 + Math.random() * 380), r: Math.random() * 720 - 360,
    c: ['#CE7A5B', '#1C252C', '#E5B29D', '#A25436', '#F5EAE7', '#7fd6ad'][i % 6], w: 6 + Math.random() * 6, h: 8 + Math.random() * 10, d: Math.random() * 0.15,
  })), [fire]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <AnimatePresence>
      {fire > 0 && (
        <motion.div key={fire} className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: 2.4, times: [0, 0.75, 1] }}>
          {bits.map((b) => (
            <motion.span key={b.i} className="absolute left-1/2 top-1/2 rounded-[2px]" style={{ width: b.w, height: b.h, background: b.c }}
              initial={{ x: 0, y: 0, rotate: 0, scale: 0.4 }}
              animate={{ x: [0, b.x * 0.7, b.x], y: [0, b.y, b.y + 620], rotate: b.r, scale: 1 }}
              transition={{ duration: 2.3, delay: b.d, times: [0, 0.32, 1], ease: ['easeOut', 'easeIn'] }} />
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Fly a dish photo from where it was tapped into the order bar. */
export function useFly() {
  const [fly, setFly] = useState<{ src: string; from: DOMRect; key: number } | null>(null)
  const node = fly && <Flyer key={fly.key} src={fly.src} from={fly.from} onDone={() => setFly(null)} />
  return { launch: (src: string | null, el: Element | null) => { if (src && el) setFly({ src, from: el.getBoundingClientRect(), key: Date.now() }) }, node }
}
function Flyer({ src, from, onDone }: { src: string; from: DOMRect; onDone: () => void }) {
  const target = useRef<DOMRect | null>(document.getElementById('order-bar')?.getBoundingClientRect() || null)
  const t = target.current
  const tx = t ? t.left + 28 - (from.left + from.width / 2) : 0, ty = t ? t.top + 28 - (from.top + from.height / 2) : 300
  return (
    <motion.img src={src} alt="" className="pointer-events-none fixed z-[90] rounded-2xl object-cover shadow-xl"
      style={{ left: from.left, top: from.top, width: from.width, height: from.height }}
      initial={{ x: 0, y: 0, scale: 1, opacity: 1, borderRadius: 16 }}
      animate={{ x: [0, tx * 0.5, tx], y: [0, ty * 0.2 - 120, ty], scale: [1, 0.6, 0.12], opacity: [1, 1, 0.6], borderRadius: 999 }}
      transition={{ duration: 0.75, ease: [0.5, 0, 0.3, 1] }} onAnimationComplete={onDone} />
  )
}
