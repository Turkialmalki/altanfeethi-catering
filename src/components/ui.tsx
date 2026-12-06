import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { X, Loader2, Inbox } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useI18n } from '../lib/i18n'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'outline' | 'ghost' | 'danger' | 'success' | 'light'
  size?: 'sm' | 'md' | 'lg' | 'xl'; loading?: boolean; icon?: ReactNode
}
export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...p }: BtnProps) {
  const v = {
    primary: 'brand-gradient text-white shadow-[var(--shadow-glow)] hover:brightness-110',
    dark: 'bg-ink-900 text-white hover:bg-ink-800',
    outline: 'border border-ink-200 bg-white text-ink-900 hover:border-copper-400 hover:text-copper-700',
    ghost: 'text-ink-700 hover:bg-ink-100',
    danger: 'bg-danger-600 text-white hover:brightness-110',
    success: 'bg-success-600 text-white hover:brightness-110',
    light: 'bg-white text-ink-900 hover:bg-blush-100',
  }[variant]
  const s = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-5 text-base gap-2', xl: 'h-14 px-6 text-lg gap-2.5' }[size]
  return (
    <button {...p} disabled={disabled || loading}
      className={cx('inline-flex items-center justify-center rounded-full font-medium transition-all active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap', v, s, className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}{children}
    </button>
  )
}

export function Card({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx('rounded-2xl bg-white shadow-[var(--shadow-card)] border border-ink-100', className)}>{children}</div>
}

const tones = {
  neutral: 'bg-ink-100 text-ink-700', copper: 'bg-blush-100 text-copper-700', success: 'bg-success-100 text-success-600',
  warning: 'bg-warning-100 text-warning-600', danger: 'bg-danger-100 text-danger-600', info: 'bg-info-100 text-info-600', dark: 'bg-ink-900 text-white',
}
export type Tone = keyof typeof tones
export function Badge({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}{children}
    </span>
  )
}

export const statusTone = (s: string): Tone => ({
  pending: 'warning', confirmed: 'info', new: 'info', preparing: 'warning', ready: 'success', served: 'neutral', completed: 'neutral', cancelled: 'danger',
  inquiry: 'copper', quoted: 'info', in_progress: 'warning', lost: 'danger', draft: 'neutral', sent: 'info', accepted: 'success', rejected: 'danger', expired: 'neutral',
  issued: 'info', partially_paid: 'warning', paid: 'success', void: 'danger', partially_received: 'warning', received: 'success',
  ok: 'success', low: 'warning', out: 'danger', open: 'copper', scheduled: 'info', todo: 'neutral', done: 'success',
} as Record<string, Tone>)[s] || 'neutral'

export function Field({ label, children, hint, className }: { label?: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-xs font-medium text-ink-600">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-500">{hint}</span>}
    </label>
  )
}
const inputCls = 'w-full h-11 rounded-xl border border-ink-200 bg-white px-3.5 text-sm outline-none transition focus:border-copper-500 focus:ring-4 focus:ring-copper-500/15 placeholder:text-ink-400'
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, className)} />
export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, 'pe-8', className)}>{children}</select>
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, 'h-auto min-h-[88px] py-2.5', className)} />

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm" onClick={onClose} />
      <div className={cx('relative w-full animate-[var(--animate-fade-up)] rounded-t-3xl sm:rounded-3xl bg-white shadow-[var(--shadow-pop)] max-h-[92vh] flex flex-col', wide ? 'sm:max-w-4xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-full p-1.5 text-ink-500 hover:bg-ink-100" aria-label="close"><X className="size-5" /></button>
        </div>
        <div className="overflow-y-auto scroll-thin px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-ink-100 px-6 py-4">{footer}</div>}
      </div>
    </div>, document.body)
}

export function Stat({ label, value, icon, sub, tone = 'copper' }: { label: string; value: ReactNode; icon?: ReactNode; sub?: ReactNode; tone?: 'copper' | 'dark' | 'success' | 'warning' | 'danger' }) {
  const ic = { copper: 'bg-blush-100 text-copper-700', dark: 'bg-ink-900 text-copper-400', success: 'bg-success-100 text-success-600', warning: 'bg-warning-100 text-warning-600', danger: 'bg-danger-100 text-danger-600' }[tone]
  return (
    <Card className="p-5 animate-[var(--animate-fade-up)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-ink-500">{label}</div>
          <div className="mt-2 text-2xl font-semibold num tracking-tight truncate">{value}</div>
          {sub && <div className="mt-1 text-xs text-ink-500">{sub}</div>}
        </div>
        {icon && <div className={cx('grid size-11 shrink-0 place-items-center rounded-2xl', ic)}>{icon}</div>}
      </div>
    </Card>
  )
}

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-500">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cx('inline-flex flex-wrap gap-1 rounded-full bg-ink-100 p-1', className)}>
      {items.map((i) => (
        <button key={i.value} onClick={() => onChange(i.value)}
          className={cx('rounded-full px-4 py-1.5 text-sm font-medium transition', value === i.value ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800')}>
          {i.label}{i.count !== undefined && <span className={cx('ms-1.5 rounded-full px-1.5 text-xs', value === i.value ? 'bg-blush-100 text-copper-700' : 'bg-ink-200')}>{i.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Empty({ text, icon }: { text?: string; icon?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-center text-ink-400">
      <div className="grid size-14 place-items-center rounded-2xl bg-blush-100 text-copper-500">{icon || <Inbox className="size-6" />}</div>
      <div className="text-sm">{text || t('empty')}</div>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) { return <div className={cx('skeleton h-4', className)} /> }
export function SkeletonRows({ n = 5 }: { n?: number }) {
  return <div className="space-y-3 p-5">{Array.from({ length: n }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
}

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto scroll-thin', className)}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-ink-100 text-start text-xs text-ink-500">{head.map((h, i) => <th key={i} className="px-4 py-3 text-start font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
    </div>
  )
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cx('px-4 py-3 align-middle', className)}>{children}</td>

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const { t } = useI18n()
  return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || t('search')} className={cx('h-10 rounded-full max-w-xs', className)} />
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-11 rounded-full transition', checked ? 'bg-copper-500' : 'bg-ink-300')}>
      <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'start-[22px]' : 'start-0.5')} />
    </button>
  )
}

export function Progress({ value, tone = 'copper' }: { value: number; tone?: 'copper' | 'success' | 'warning' | 'danger' }) {
  const c = { copper: 'bg-copper-500', success: 'bg-success-600', warning: 'bg-warning-600', danger: 'bg-danger-600' }[tone]
  return <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100"><div className={cx('h-full rounded-full transition-all', c)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
}
