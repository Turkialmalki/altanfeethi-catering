import { useState } from 'react'
import { Star, ChefHat, PackageCheck, CheckCircle2, Clock, Receipt, Heart } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, type Order } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Btn, Money, Ring, Sheet, cx, haptic, useNow, bell } from '../ui/kit'

export default function Tracker({ open, onClose, orders, token, refresh }: { open: boolean; onClose: () => void; orders: Order[]; token: string; refresh: () => void }) {
  const { t } = useT()
  return (
    <Sheet open={open} onClose={onClose} title={t('orders')} full>
      <div className="space-y-4 px-5 pb-10 pt-2">
        {orders.length === 0 && <div className="py-20 text-center text-ink-500"><Receipt className="mx-auto mb-3 size-10 text-copper-300" />{t('no_orders')}</div>}
        {orders.map((o) => <OrderCard key={o.id} o={o} token={token} refresh={refresh} />)}
      </div>
    </Sheet>
  )
}

function OrderCard({ o, token, refresh }: { o: Order; token: string; refresh: () => void }) {
  const { t, lang } = useT()
  const now = useNow(1000)
  const done = ['served', 'completed'].includes(o.status)
  const at = ({ pending: 0, confirmed: 1, preparing: 1, ready: 2, served: 3, completed: 3 } as any)[o.status] ?? 0
  const steps = t('steps').split('|')
  const start = o.kitchen_accepted_at ? new Date(o.kitchen_accepted_at).getTime() : null
  const end = o.eta_at ? new Date(o.eta_at).getTime() : null
  const left = end ? Math.max(0, Math.round((end - now) / 1000)) : null
  const pct = start && end ? (now - start) / (end - start) : 0
  const courses = [...new Set(o.items.map((i) => i.course ?? 2))].sort()
  const name = (i: Order['items'][number]) => (lang === 'ar' ? i.name_ar : i.name_en)

  return (
    <div className="a-up overflow-hidden rounded-[26px] bg-white shadow-[0_1px_2px_rgb(28_37_44/.05),0_12px_30px_rgb(28_37_44/.07)]">
      {!done && o.status !== 'cancelled' && (
        <div className="ink-hero relative overflow-hidden px-5 pb-5 pt-6 text-center text-white">
          <div className="arch -end-16 -top-20 size-52" />
          <div className="mx-auto w-fit">
            <Ring pct={o.status === 'ready' ? 1 : pct}>
              {o.status === 'ready' ? <PackageCheck className="size-10 text-copper-300" />
                : o.status === 'pending' ? <span className="relative"><ChefHat className="size-9 text-copper-300" /><span className="absolute -top-3 start-3 h-4 w-1 rounded-full bg-white/40" style={{ animation: 'steam 1.6s infinite' }} /></span>
                : <div><div className="text-[30px] font-bold leading-none num">{left !== null ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '—'}</div><div className="mt-1 text-[11px] text-white/55">{left === 0 ? t('almost') : t('ready_in')}</div></div>}
            </Ring>
          </div>
          <div className="mt-4 text-[19px] font-bold">{t(`st_${o.status}`)}</div>
          <div className="mt-1 text-[12px] text-white/55 num">{o.number} · {o.serving_order === 'asap' ? t('asap') : t('sequential')}</div>
          <div className="mt-5 grid grid-cols-4 gap-2">
            {steps.map((s, i) => (
              <div key={s}><div className={cx('h-1.5 overflow-hidden rounded-full', i <= at ? 'copper' : 'bg-white/12')} /><div className={cx('mt-1.5 text-[10px]', i <= at ? 'text-white/85' : 'text-white/35')}>{s}</div></div>
            ))}
          </div>
        </div>
      )}
      <div className="p-4">
        {done && <div className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-ok"><CheckCircle2 className="size-5" />{t('st_served')}<span className="ms-auto text-[12px] font-normal text-ink-400 num">{o.number}</span></div>}
        {o.status === 'cancelled' && <div className="mb-3 text-[14px] font-semibold text-bad">{t('st_cancelled')}{o.decline_reason ? ` · ${o.decline_reason}` : ''}</div>}
        {courses.map((c) => (
          <div key={c} className="mb-2">
            {o.serving_order === 'sequential' && courses.length > 1 && <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-copper-700">{t(`course_${c}`)}</div>}
            {o.items.filter((i) => (i.course ?? 2) === c).map((i, k) => (
              <div key={k} className="flex items-center gap-2.5 py-1.5 text-[14px]">
                <span className="grid size-7 place-items-center rounded-lg bg-blush-100 text-[12px] font-bold text-copper-800 num">{i.qty}</span>
                <span className="flex-1">{name(i)}{i.for && <span className="text-ink-400"> · {i.for}</span>}</span>
                {i.status === 'ready' || i.status === 'served' ? <CheckCircle2 className="size-4 text-ok" /> : i.status === 'preparing' ? <Clock className="size-4 animate-pulse text-copper-500" /> : null}
              </div>
            ))}
          </div>
        ))}
        {o.total_due > 0 && <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2.5 text-[13px]"><span className="text-ink-500">{o.payment_status === 'paid' ? '✓ HyperPay' : ''}</span><Money v={o.total_due} className="font-semibold" /></div>}
        {done && <RateBox o={o} token={token} refresh={refresh} />}
      </div>
    </div>
  )
}

function RateBox({ o, token, refresh }: { o: Order; token: string; refresh: () => void }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  if (o.rating) return <div className="mt-3 flex items-center gap-1 rounded-2xl bg-blush-50 px-3 py-2.5 text-[13px] text-copper-800">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cx('size-4', i <= o.rating! ? 'fill-copper-500 text-copper-500' : 'text-ink-300')} />)}<span className="ms-2">{t('feedback_done')}</span></div>
  return (
    <>
      <Btn variant="ink" className="mt-3 h-12 rounded-2xl text-[15px]" onClick={() => setOpen(true)}><Heart className="size-4" />{t('rate_now')}</Btn>
      <Sheet open={open} onClose={() => setOpen(false)}>
        <RateForm onSubmit={async (v) => {
          if (o.feedback_token) await rpc('submit_feedback', { p_token: o.feedback_token, p_rating: v.rating, p_food: v.food, p_speed: v.speed, p_service: v.service, p_liked: v.liked, p_comment: v.comment, p_source: 'app' })
          else await rpc('wl_rate_order', { p_token: token, p_order: o.id, p_rating: v.rating, p_comment: v.comment })
          bell(); setOpen(false); toast.success(t('thanks')); refresh()
        }} />
      </Sheet>
    </>
  )
}

export type Rating = { rating: number; food: number | null; speed: number | null; service: number | null; liked: string[]; comment: string }

/** Stars, three quick aspects, a few chips and a note — the same form in the app and on the email link. */
export function RateForm({ initial = 0, onSubmit }: { initial?: number; onSubmit: (v: Rating) => Promise<void> }) {
  const { t } = useT()
  const [v, setV] = useState<Rating>({ rating: initial, food: null, speed: null, service: null, liked: [], comment: '' })
  const [busy, setBusy] = useState(false)
  const words = ['', '😞', '😐', '🙂', '😊', '🤩']
  const opts = t('liked_opts').split('|')
  return (
    <div className="px-5 pb-6 pt-3 text-center">
      <div className="text-[24px] font-bold">{t('rate_title')}</div>
      <div className="mt-1 text-[14px] text-ink-500">{t('rate_sub')}</div>
      <div className="mt-5 text-[44px] leading-none">{words[v.rating] || '✨'}</div>
      <div className="mt-4 flex justify-center gap-2" dir="ltr">
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} onClick={() => { haptic(20); setV({ ...v, rating: i }) }} className="press" aria-label={`${i}`}>
            <Star className={cx('size-11 transition', i <= v.rating ? 'scale-105 fill-copper-500 text-copper-500' : 'text-ink-300')} strokeWidth={1.5} />
          </button>
        ))}
      </div>
      {v.rating > 0 && (
        <div className="a-up mt-6 space-y-4 text-start">
          {(['food', 'speed', 'service'] as const).map((k) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-[15px] font-medium">{t(k)}</span>
              <div className="flex gap-1" dir="ltr">{[1, 2, 3, 4, 5].map((i) => <button key={i} onClick={() => setV({ ...v, [k]: i })}><Star className={cx('size-6', i <= (v[k] || 0) ? 'fill-copper-400 text-copper-400' : 'text-ink-200')} /></button>)}</div>
            </div>
          ))}
          <div>
            <div className="mb-2 text-[15px] font-medium">{t('liked')}</div>
            <div className="flex flex-wrap gap-2">
              {opts.map((o) => { const on = v.liked.includes(o); return <button key={o} onClick={() => setV({ ...v, liked: on ? v.liked.filter((x) => x !== o) : [...v.liked, o] })} className={cx('press rounded-full px-3.5 py-2 text-[13px] font-medium', on ? 'copper text-white' : 'bg-white text-ink-700 shadow-sm')}>{o}</button> })}
            </div>
          </div>
          <textarea value={v.comment} onChange={(e) => setV({ ...v, comment: e.target.value })} rows={3} placeholder={t('comment_ph')} className="w-full resize-none rounded-2xl bg-white p-3.5 text-[15px] shadow-sm outline-none focus:ring-2 focus:ring-copper-500" />
          <Btn busy={busy} onClick={async () => { setBusy(true); try { await onSubmit(v) } finally { setBusy(false) } }}>{t('send')}</Btn>
        </div>
      )}
    </div>
  )
}
