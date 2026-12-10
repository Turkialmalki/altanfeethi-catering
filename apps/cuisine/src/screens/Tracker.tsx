import { useState } from 'react'
import { Star, CheckCircle2, Clock, Receipt, Heart, Zap, ListOrdered } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, type Order } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Btn, Money, Sheet, cx, haptic, bell } from '../ui/kit'
import { Pass } from '../ui/Pass'

export default function Tracker({ open, onClose, onOpen, orders, token, table, refresh }: { open: boolean; onClose: () => void; onOpen: (id: string) => void; orders: Order[]; token: string; table: string; refresh: () => void }) {
  const { t } = useT()
  return (
    <Sheet open={open} onClose={onClose} title={t('orders')} full>
      <div className="space-y-5 px-5 pb-10 pt-1">
        {orders.length === 0 && <div className="py-24 text-center text-ink-500"><Receipt className="mx-auto mb-3 size-10 text-ink-300" />{t('no_orders')}</div>}
        {orders.map((o) => <OrderCard key={o.id} o={o} token={token} table={table} refresh={refresh} onOpen={() => onOpen(o.id)} />)}
      </div>
    </Sheet>
  )
}

function OrderCard({ o, token, table, refresh, onOpen }: { o: Order; token: string; table: string; refresh: () => void; onOpen: () => void }) {
  const { t, lang } = useT()
  const done = ['served', 'completed'].includes(o.status)
  const courses = [...new Set(o.items.map((i) => i.course ?? 2))].sort()
  const name = (i: Order['items'][number]) => (lang === 'ar' ? i.name_ar : i.name_en)
  const live = !done && o.status !== 'cancelled'
  const many = new Set(o.items.map((i) => i.for)).size > 1

  return (
    <div className="a-up">
      {live ? <Pass o={o} table={table} onClick={onOpen} /> : (
        <button onClick={onOpen} className="press relative block w-full overflow-hidden rounded-[22px] px-5 py-4 text-start hair">
          <div className="text-[11px] text-ink-400">{t('order_no')}</div>
          <div className="text-[20px] font-bold tracking-wide num" dir="ltr">{o.number}</div>
          {done
            ? <span className="a-stamp absolute end-5 top-4 rounded-lg border-2 border-ok px-2.5 py-1 text-[13px] font-bold text-ok">{t('st_served')}</span>
            : <span className="absolute end-5 top-4 rounded-lg border-2 border-bad px-2.5 py-1 text-[13px] font-bold text-bad">{t('st_cancelled')}</span>}
          {o.decline_reason && <div className="mt-1 text-[13px] text-bad">{o.decline_reason}</div>}
        </button>
      )}
      <div className="px-1 pt-3">
        <div className="mb-1 flex items-center gap-1.5 text-[12px] text-ink-500">{o.serving_order === 'asap' ? <Zap className="size-3.5" /> : <ListOrdered className="size-3.5" />}{t(o.serving_order === 'asap' ? 'asap' : 'sequential')}</div>
        {courses.map((c) => (
          <div key={c} className="mt-2">
            {o.serving_order === 'sequential' && courses.length > 1 && <div className="text-[12px] font-semibold text-copper-700">{t(`course_${c}`)}</div>}
            {o.items.filter((i) => (i.course ?? 2) === c).map((i, k) => (
              <div key={k} className="flex items-center gap-3 py-1.5 text-[14px]">
                <span className="w-6 text-[13px] font-semibold text-ink-400 num">{i.qty}×</span>
                <span className="flex-1">{name(i)}{many && i.for && <span className="text-ink-400"> — {i.for}</span>}</span>
                {i.status === 'ready' || i.status === 'served' ? <CheckCircle2 className="size-4 text-ok" /> : i.status === 'preparing' ? <Clock className="a-blink size-4 text-copper-500" /> : null}
              </div>
            ))}
          </div>
        ))}
        {o.total_due > 0 && <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2.5 text-[13px]"><span className="text-ink-500">{o.payment_status === 'paid' ? t('paid_card') : t('amount_due')}</span><Money v={o.total_due} className="font-semibold" /></div>}
        {done && <RateBox o={o} token={token} refresh={refresh} />}
      </div>
    </div>
  )
}

function RateBox({ o, token, refresh }: { o: Order; token: string; refresh: () => void }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  if (o.rating) return <div className="mt-3 flex items-center gap-1 rounded-2xl bg-ink-50 px-3 py-2.5 text-[13px] text-ink-700">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cx('size-4', i <= o.rating! ? 'fill-copper-500 text-copper-500' : 'text-ink-300')} />)}<span className="ms-2">{t('feedback_done')}</span></div>
  return (
    <>
      <Btn variant="white" className="mt-3 h-12 text-[15px]" onClick={() => setOpen(true)}><Heart className="size-4" />{t('rate_now')}</Btn>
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
              {opts.map((o) => { const on = v.liked.includes(o); return <button key={o} onClick={() => setV({ ...v, liked: on ? v.liked.filter((x) => x !== o) : [...v.liked, o] })} className={cx('press rounded-full px-3.5 py-2 text-[13px] font-medium', on ? 'bg-ink-900 text-white' : 'bg-ink-50 text-ink-700')}>{o}</button> })}
            </div>
          </div>
          <textarea value={v.comment} onChange={(e) => setV({ ...v, comment: e.target.value })} rows={3} placeholder={t('comment_ph')} className="w-full resize-none rounded-2xl bg-ink-50 p-3.5 text-[15px] outline-none focus:ring-2 focus:ring-ink-900" />
          <Btn busy={busy} onClick={async () => { setBusy(true); try { await onSubmit(v) } finally { setBusy(false) } }}>{t('send')}</Btn>
        </div>
      )}
    </div>
  )
}
