import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronLeft, X } from 'lucide-react'
import { cx } from './ui'

/** Bottom sheet with grabber, spring entrance and drag-to-dismiss. */
export function Sheet({ open, onClose, title, children, footer, tall }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; tall?: boolean }) {
  const [dy, setDy] = useState(0)
  const start = useRef<number | null>(null)
  useEffect(() => { if (open) setDy(0) }, [open])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="anim-fade absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx('anim-sheet relative flex w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-[#f7f4f2] shadow-[var(--shadow-pop)] sm:rounded-[28px]', tall ? 'h-[92vh] sm:h-[86vh]' : 'max-h-[92vh]')}
        style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: start.current === null ? 'transform .25s' : 'none' }}>
        <div className="shrink-0 cursor-grab touch-none pt-2.5"
          onPointerDown={(e) => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId) }}
          onPointerMove={(e) => { if (start.current !== null) setDy(Math.max(0, e.clientY - start.current)) }}
          onPointerUp={() => { const d = dy; start.current = null; if (d > 110) onClose(); else setDy(0) }}>
          <div className="mx-auto h-1.5 w-10 rounded-full bg-black/15" />
          {title && (
            <div className="flex items-center justify-between px-5 pb-2 pt-3">
              <div className="text-[17px] font-semibold">{title}</div>
              <button onClick={onClose} className="press grid size-8 place-items-center rounded-full bg-black/[.06] text-ink-500" aria-label="close"><X className="size-4" /></button>
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 scroll-thin">{children}</div>
        {footer && <div className="shrink-0 border-t hairline bg-white/70 px-5 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 backdrop-blur">{footer}</div>}
      </div>
    </div>, document.body)
}

/** iOS segmented control with a sliding thumb. */
export function Segmented<T extends string>({ value, onChange, items, dark, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; dark?: boolean; className?: string }) {
  const idx = Math.max(0, items.findIndex((i) => i.value === value))
  return (
    <div className={cx('relative grid rounded-[11px] p-[3px]', dark ? 'bg-white/10' : 'bg-black/[.06]', className)} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
      <div className={cx('absolute bottom-[3px] top-[3px] rounded-[9px] transition-all duration-300 ease-[cubic-bezier(.2,.8,.2,1)]', dark ? 'bg-white/20' : 'bg-white shadow-[0_3px_8px_rgb(0,0,0,.12)]')}
        style={{ width: `calc((100% - 6px) / ${items.length})`, insetInlineStart: `calc(3px + (100% - 6px) / ${items.length} * ${idx})` }} />
      {items.map((i) => (
        <button key={i.value} onClick={() => onChange(i.value)} className={cx('relative z-10 h-8 rounded-[9px] px-2 text-[13px] font-medium transition', value === i.value ? (dark ? 'text-white' : 'text-ink-900') : (dark ? 'text-white/60' : 'text-ink-500'))}>{i.label}</button>
      ))}
    </div>
  )
}

export function Group({ title, children, footer, className }: { title?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <section className={className}>
      {title && <div className="mb-1.5 px-4 text-[13px] font-medium uppercase tracking-wide text-ink-500">{title}</div>}
      <div className="ios-group">{children}</div>
      {footer && <div className="mt-1.5 px-4 text-xs text-ink-500">{footer}</div>}
    </section>
  )
}

export function Row({ icon, iconBg = 'bg-copper-500', title, sub, value, onClick, chevron, danger, right }: {
  icon?: ReactNode; iconBg?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; onClick?: () => void; chevron?: boolean; danger?: boolean; right?: ReactNode
}) {
  const C: any = onClick ? 'button' : 'div'
  return (
    <C onClick={onClick} className={cx('flex w-full items-center gap-3 px-4 py-3 text-start', onClick && 'press active:bg-black/[.03]')}>
      {icon && <span className={cx('grid size-8 shrink-0 place-items-center rounded-[9px] text-white', iconBg)}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-[15px]', danger ? 'text-danger-600' : 'text-ink-900')}>{title}</span>
        {sub && <span className="block truncate text-[13px] text-ink-500">{sub}</span>}
      </span>
      {value && <span className="shrink-0 text-[15px] text-ink-500">{value}</span>}
      {right}
      {chevron && <ChevronLeft className="size-4 shrink-0 text-ink-300 ltr:rotate-180" />}
    </C>
  )
}

/** Horizontal step tracker (Requested → On the way → Completed, Received → Preparing → Ready …). */
export function Tracker({ steps, active, cancelled, accent = 'copper' }: { steps: { label: ReactNode; icon: any; time?: ReactNode }[]; active: number; cancelled?: boolean; accent?: 'copper' | 'green' }) {
  const on = accent === 'green' ? 'bg-success-600' : 'brand-gradient'
  return (
    <div className="flex items-start">
      {steps.map((s, i) => {
        const done = !cancelled && i <= active
        const cur = !cancelled && i === active
        return (
          <div key={i} className="flex flex-1 flex-col items-center last:flex-none" style={{ flex: i === steps.length - 1 ? '0 0 auto' : undefined }}>
            <div className="flex w-full items-center">
              <div className={cx('relative grid size-10 shrink-0 place-items-center rounded-full text-white transition-all duration-500', done ? on : 'bg-black/[.06] text-ink-300', cur && 'anim-ring')}>
                {done && i < active ? <Check className="size-5" /> : <s.icon className="size-5" />}
              </div>
              {i < steps.length - 1 && <div className="mx-1 h-1 flex-1 overflow-hidden rounded-full bg-black/[.06]"><div className={cx('h-full rounded-full transition-all duration-700', on)} style={{ width: !cancelled && i < active ? '100%' : '0%' }} /></div>}
            </div>
            <div className={cx('mt-1.5 w-16 text-center text-[11px] leading-tight', done ? 'font-semibold text-ink-900' : 'text-ink-400')} style={{ marginInlineEnd: i < steps.length - 1 ? 'auto' : undefined }}>{s.label}</div>
            {s.time && <div className="w-16 text-center text-[10px] text-ink-400 num">{s.time}</div>}
          </div>
        )
      })}
    </div>
  )
}

export function SuccessMark({ className }: { className?: string }) {
  return (
    <div className={cx('anim-pop grid size-20 place-items-center rounded-full bg-success-600 text-white shadow-[0_12px_30px_rgb(47,125,91,.35)]', className)}>
      <svg viewBox="0 0 24 24" className="check-draw size-10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </div>
  )
}

/** Big pill call-to-action at the bottom of a screen. */
export function Cta({ children, onClick, disabled, loading, tone = 'brand', className, icon }: { children: ReactNode; onClick?: () => void; disabled?: boolean; loading?: boolean; tone?: 'brand' | 'dark' | 'light'; className?: string; icon?: ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled || loading}
      className={cx('press flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold transition disabled:opacity-40',
        tone === 'brand' ? 'brand-gradient copper-glow text-white' : tone === 'dark' ? 'bg-ink-900 text-white' : 'bg-white text-ink-900', className)}>
      {loading ? <span className="size-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : icon}{children}
    </button>
  )
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button onClick={onClick} className={cx('press flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium transition', active ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 shadow-[0_1px_2px_rgb(0,0,0,.05)]')}>{children}</button>
  )
}
