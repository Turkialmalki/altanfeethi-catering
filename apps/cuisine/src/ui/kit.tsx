import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, Minus, Plus, Crown } from 'lucide-react'
import { useT } from '../lib/i18n'
import type { MType } from '../lib/sb'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')
export const haptic = (ms = 12) => { try { navigator.vibrate?.(ms) } catch { /* ignore */ } }

/** The ALTANFEETHI Cuisine mark: Arabic or English lock-up, for light or dark backgrounds. */
export function Logo({ dark = false, className }: { dark?: boolean; className?: string }) {
  const { lang } = useT()
  return <img src={`/brand/cuisine-${lang}-${dark ? 'light' : 'dark'}.png`} alt={lang === 'ar' ? 'التنفيذي كوزين' : 'ALTANFEETHI Cuisine'} className={className} draggable={false} />
}
export const Emblem = ({ className }: { className?: string }) => <img src="/brand/emblem.png" alt="" className={className} draggable={false} />

export function Money({ v, className, plain }: { v: number; className?: string; plain?: boolean }) {
  const { t, lang } = useT()
  const s = Number(v).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })
  return <span className={cx('num', className)}>{s}{plain ? '' : <span className="ms-1 text-[.78em] font-normal opacity-70">{t('sar')}</span>}</span>
}

export function TierBadge({ t: mt, dark }: { t: MType; dark?: boolean }) {
  const { t } = useT()
  if (mt === 'guest') return null
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide', dark ? 'bg-white/12 text-copper-300' : 'bg-ink-900 text-copper-300')}><Crown className="size-3" />{t(`m_${mt}`)}</span>
}

export function Avatar({ name, size = 40, ring, className }: { name: string; size?: number; ring?: boolean; className?: string }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 4
  const bg = ['linear-gradient(135deg,#d78a6b,#a25436)', 'linear-gradient(135deg,#364049,#1c252c)', 'linear-gradient(135deg,#c9a27f,#8c6a4d)', 'linear-gradient(135deg,#7d6b63,#4b3f3a)'][hue]
  return <span className={cx('grid shrink-0 place-items-center rounded-full font-semibold text-white', ring && 'ring-2 ring-cream', className)} style={{ width: size, height: size, background: bg, fontSize: size * 0.4 }}>{name.trim().slice(0, 1)}</span>
}

export function Stepper({ v, set, min = 1, max = 20 }: { v: number; set: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-ink-100 p-1">
      <button onClick={() => { haptic(); set(Math.max(min, v - 1)) }} className="press grid size-10 place-items-center rounded-full bg-white shadow-sm disabled:opacity-40" disabled={v <= min} aria-label="-"><Minus className="size-4" /></button>
      <span key={v} className="a-bump w-9 text-center text-[17px] font-semibold num">{v}</span>
      <button onClick={() => { haptic(); set(Math.min(max, v + 1)) }} className="press grid size-10 place-items-center rounded-full bg-white shadow-sm" aria-label="+"><Plus className="size-4" /></button>
    </div>
  )
}

/** Bottom sheet with a grab handle; drag down or tap the backdrop to close. */
export function Sheet({ open, onClose, children, title, full, dark }: { open: boolean; onClose: () => void; children: ReactNode; title?: ReactNode; full?: boolean; dark?: boolean }) {
  const [drag, setDrag] = useState(0)
  const start = useRef<number | null>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="a-fade absolute inset-0 bg-ink-950/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx('a-sheet absolute inset-x-0 bottom-0 mx-auto flex max-w-lg flex-col overflow-hidden rounded-t-[30px] shadow-[0_-20px_60px_rgb(0_0_0/.25)]', full ? 'top-[max(env(safe-area-inset-top),24px)]' : 'max-h-[92dvh]', dark ? 'bg-ink-900 text-white' : 'bg-cream')}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: start.current === null ? 'transform .25s' : undefined }}>
        <div className="relative shrink-0 cursor-grab touch-none px-5 pt-2.5"
          onPointerDown={(e) => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId) }}
          onPointerMove={(e) => { if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current)) }}
          onPointerUp={() => { if (drag > 120) onClose(); start.current = null; setDrag(0) }}>
          <div className={cx('mx-auto h-1.5 w-10 rounded-full', dark ? 'bg-white/25' : 'bg-ink-300')} />
          {title && <div className="flex items-center justify-between pb-1 pt-3"><div className="text-[20px] font-bold tracking-tight">{title}</div>
            <button onClick={onClose} className={cx('press grid size-9 place-items-center rounded-full', dark ? 'bg-white/10' : 'bg-ink-900/[.06]')} aria-label="close"><X className="size-4.5" /></button></div>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx('inline-block size-5 animate-spin rounded-full border-2 border-current border-t-transparent', className)} />
}

export function Btn({ children, onClick, disabled, busy, variant = 'copper', className, type = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; busy?: boolean; variant?: 'copper' | 'ink' | 'ghost' | 'white'; className?: string; type?: 'button' | 'submit' }) {
  return (
    <button type={type} onClick={() => { haptic(); onClick?.() }} disabled={disabled || busy}
      className={cx('press flex h-[58px] w-full items-center justify-center gap-2.5 rounded-[20px] text-[17px] font-semibold disabled:opacity-50',
        variant === 'copper' && 'copper text-white shadow-[0_12px_28px_rgb(162_84_54/.35)]', variant === 'ink' && 'bg-ink-900 text-white',
        variant === 'ghost' && 'bg-ink-900/[.06] text-ink-900', variant === 'white' && 'bg-white text-ink-900 shadow-[0_8px_24px_rgb(0_0_0/.12)]', className)}>
      {busy ? <Spinner /> : children}
    </button>
  )
}

/** Countdown ring for the order ETA. */
export function Ring({ pct, size = 132, stroke = 9, children }: { pct: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs><linearGradient id="cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e5b29d" /><stop offset=".5" stopColor="#ce7a5b" /><stop offset="1" stopColor="#a25436" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / .1)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#cg)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} style={{ transition: 'stroke-dashoffset 1s linear' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const x = setInterval(() => setN(Date.now()), ms); return () => clearInterval(x) }, [ms])
  return n
}

/** A soft service-bell strike (Web Audio, no files). */
let actx: AudioContext | null = null
export function bell(double = false) {
  try {
    actx ||= new (window.AudioContext || (window as any).webkitAudioContext)()
    if (actx.state === 'suspended') actx.resume()
    const strike = (at: number) => {
      const out = actx!.createGain(); out.gain.value = 0.25; out.connect(actx!.destination)
      for (const [r, a, d] of [[1, 1, 1.4], [2.32, .5, 1], [4.25, .3, .6], [6.8, .15, .4]] as const) {
        const o = actx!.createOscillator(), g = actx!.createGain()
        o.frequency.value = 1245 * r; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(a, at + .005); g.gain.exponentialRampToValueAtTime(.0001, at + d)
        o.connect(g); g.connect(out); o.start(at); o.stop(at + d + .05)
      }
    }
    const t = actx.currentTime + .01; strike(t); if (double) strike(t + .26)
  } catch { /* ignore */ }
}
