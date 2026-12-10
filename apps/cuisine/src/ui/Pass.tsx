import { Plane } from 'lucide-react'
import type { Order } from '../lib/sb'
import { useT } from '../lib/i18n'
import { cx, useNow } from './kit'

/** Where the order is on its way to the table, 0…1, and the countdown in seconds (null when there is none). */
export function progress(o: Order, now: number) {
  const start = o.kitchen_accepted_at ? new Date(o.kitchen_accepted_at).getTime() : null
  const end = o.eta_at ? new Date(o.eta_at).getTime() : null
  const left = end ? Math.max(0, Math.round((end - now) / 1000)) : null
  const cook = start && end ? Math.max(0, Math.min(1, (now - start) / (end - start))) : 0
  const p = o.status === 'pending' ? 0.04 : o.status === 'ready' ? 0.78 : ['served', 'completed'].includes(o.status) ? 1 : 0.12 + cook * 0.6
  return { p, left }
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The live order as a boarding pass: order number and table like flight and gate, the countdown, and a flight path to the table. */
export function Pass({ o, table, compact, onClick }: { o: Order; table: string; compact?: boolean; onClick?: () => void }) {
  const { t, lang } = useT()
  const now = useNow(1000)
  const { p, left } = progress(o, now)
  const steps = t('steps').split('|')
  const ready = o.status === 'ready'
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={cx('pass block w-full text-start', onClick && 'press')}>
      <div className={cx('flex items-start justify-between gap-4 px-5', compact ? 'pt-4 pb-3.5' : 'pt-5 pb-5')}>
        <div className="min-w-0">
          <div className="text-[11px] text-white/45">{t('order_no')}</div>
          <div className={cx('font-bold tracking-wide num', compact ? 'text-[19px]' : 'text-[24px]')} dir="ltr">{o.number}</div>
          <div className={cx('mt-1.5 flex items-center gap-1.5 font-semibold', compact ? 'text-[14px]' : 'text-[16px]', ready ? 'text-[#7fd6ad]' : 'text-copper-300')}>
            <span className={cx('size-2 rounded-full', ready ? 'bg-[#7fd6ad]' : 'a-blink bg-copper-400')} />{t(`st_${o.status}`)}
          </div>
        </div>
        <div className="flex shrink-0 items-start gap-5 text-end">
          <div>
            <div className="text-[11px] text-white/45">{t('table')}</div>
            <div className={cx('font-bold num', compact ? 'text-[19px]' : 'text-[24px]')}>{table}</div>
          </div>
          <div>
            <div className="text-[11px] text-white/45">{ready ? t('pickup') : t('ready_in')}</div>
            <div className={cx('font-bold num', compact ? 'text-[19px]' : 'text-[24px]', ready && 'text-[#7fd6ad]')}>{ready ? t('now') : left !== null ? clock(left) : '—'}</div>
          </div>
        </div>
      </div>
      <div className="pass-tear" />
      <div className={cx('px-5', compact ? 'pb-4 pt-4' : 'pb-5 pt-5')}>
        <div className="relative h-6">
          <div className="absolute inset-x-0 top-1/2 h-0 -translate-y-1/2 border-t-2 border-dashed border-white/15" />
          <div className="absolute top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-copper-500 transition-[width] duration-1000 ease-linear" style={{ width: `${p * 100}%`, insetInlineStart: 0 }} />
          <span className="absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-copper-500 transition-[inset-inline-start] duration-1000 ease-linear rtl:translate-x-1/2"
            style={{ insetInlineStart: `${p * 100}%` }}>
            <Plane className={cx('size-3.5 text-white', lang === 'ar' ? '-scale-x-100 rotate-45' : 'rotate-45')} />
          </span>
          <span className="absolute end-0 top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-white/30" />
        </div>
        {!compact && (
          <div className="mt-2 flex justify-between text-[11px]">
            {steps.map((s, i) => <span key={s} className={cx(p >= [0, 0.12, 0.78, 1][i] ? 'text-white/85' : 'text-white/35')}>{s}</span>)}
          </div>
        )}
      </div>
    </Tag>
  )
}
