import { useEffect, useMemo, useState } from 'react'
import { ListOrdered, Zap, Trash2, Mail, Lock, ShieldCheck, CreditCard, ShoppingBag } from 'lucide-react'
import { toast } from 'sonner'
import { motion } from 'motion/react'
import { CountUp } from '../ui/motion'
import { rpc, fn, errCode, priceFor, type Item, type Person, type State } from '../lib/sb'
import { useT } from '../lib/i18n'
import type { Line } from '../lib/session'
import { Avatar, Btn, Money, Sheet, Stepper, cx, haptic } from '../ui/kit'

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random())

export function orderPayload(lines: Line[], serving: string, me: string) {
  return {
    client_ref: uid(), serving_order: serving,
    items: lines.map((l) => ({ menu_item_id: l.item_id, qty: l.qty, notes: l.notes || undefined, for_client_id: l.for && l.for !== me ? l.for : undefined })),
  }
}

type Props = { open: boolean; onClose: () => void; code: string; token: string; state: State; items: Item[]; vat: number; people: Person[]; lines: Line[]; setLines: (l: Line[]) => void; onPlaced: (number: string) => void }

export default function Cart({ open, onClose, code, token, state, items, vat, people, lines, setLines, onPlaced }: Props) {
  const { t, pick, lang } = useT()
  const [serving, setServing] = useState<'sequential' | 'asap'>(state.prefs.serving_order || 'sequential')
  const [email, setEmail] = useState(state.me.email || '')
  const [busy, setBusy] = useState(false)
  const [pay, setPay] = useState<{ widget: string; payment_id: string; total: number; test: boolean } | null>(null)
  useEffect(() => { if (open) setServing(state.prefs.serving_order || 'sequential') }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items])
  const tier = (id: string) => people.find((p) => p.id === id)?.membership_type
  const amount = lines.reduce((a, l) => a + priceFor(byId[l.item_id] || ({} as Item), tier(l.for)) * l.qty, 0)
  const vatAmt = Math.round(amount * vat * 100) / 100
  const total = amount + vatAmt
  const groups = people.map((p) => ({ p, lines: lines.filter((l) => l.for === p.id) })).filter((g) => g.lines.length)

  const setQty = (key: string, q: number) => setLines(q <= 0 ? lines.filter((l) => l.key !== key) : lines.map((l) => (l.key === key ? { ...l, qty: q } : l)))

  const submit = async () => {
    setBusy(true)
    try {
      if (email.trim() && email.trim() !== state.me.email) await rpc('wl_set_prefs', { p_token: token, p_email: email.trim() })
      if (serving !== state.prefs.serving_order) rpc('wl_set_prefs', { p_token: token, p_serving_order: serving }).catch(() => {})
      const payload = orderPayload(lines, serving, state.me.id)
      if (total > 0) {
        const r = await fn<any>('pay', { action: 'guest_checkout', token, items: payload.items, email: email.trim() || undefined })
        localStorage.setItem(`cx-pending-${r.payment_id}`, JSON.stringify({ code, payload }))
        setPay(r)
        return
      }
      const o = await rpc<any>('wl_place_order', { p_token: token, p: payload })
      setLines([]); onPlaced(o.number)
    } catch (e) { haptic(60); toast.error(t(`e_${errCode(e)}`)) } finally { setBusy(false) }
  }

  const n = lines.reduce((a, l) => a + l.qty, 0)
  return (
    <>
      <Sheet open={open && !pay} onClose={onClose} title={t('your_order')} full>
        {lines.length === 0 ? (
          <div className="grid place-items-center px-8 py-24 text-center">
            <span className="grid size-20 place-items-center rounded-full bg-ink-50"><ShoppingBag className="size-8 text-ink-400" /></span>
            <div className="mt-5 text-[19px] font-bold">{t('empty_cart')}</div><div className="mt-1 text-[14px] text-ink-500">{t('empty_cart_sub')}</div>
          </div>
        ) : (
          <div className="px-5 pb-6">
            {/* the bill, up front */}
            <div className="rounded-[22px] p-5 hair">
              <div className="text-[13px] text-ink-500">{total > 0 ? t('amount_due') : t('your_order')}</div>
              <div className="mt-0.5 flex items-end justify-between gap-3">
                <div className="text-[34px] font-bold leading-none">{total > 0 ? <><CountUp value={total} format={(n) => n.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} /><span className="ms-1 text-[.5em] font-normal text-ink-500">{t('sar')}</span></> : <span className="text-copper-700">{t('complimentary')}</span>}</div>
                <div className="pb-1 text-[13px] text-ink-500 num">{n === 1 ? t('one_item') : `${n} ${t('items')}`}</div>
              </div>
              {total > 0 && groups.length > 1 && (
                <div className="mt-4 space-y-2 border-t border-ink-100 pt-3.5">
                  <div className="text-[12px] text-ink-500">{t('split')}</div>
                  {groups.map(({ p, lines: ls }, k) => {
                    const share = ls.reduce((a, l) => a + priceFor(byId[l.item_id] || ({} as Item), tier(l.for)) * l.qty, 0) * (1 + vat)
                    return (
                      <motion.div key={p.id} className="flex items-center gap-2.5" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + k * 0.06 }}>
                        <Avatar name={p.name} size={26} />
                        <span className="flex-1 truncate text-[14px]">{p.id === state.me.id ? t('me') : p.name.split(' ')[0]}</span>
                        <span className="text-[14px] font-semibold">{share > 0 ? <Money v={Math.round(share * 100) / 100} /> : <span className="font-normal text-copper-700">{t('complimentary')}</span>}</span>
                      </motion.div>
                    )
                  })}
                </div>
              )}
              <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3.5 text-[13px]">
                <span className="text-ink-500">{t('payment_method')}</span>
                <span className="inline-flex items-center gap-1.5 font-semibold">{total > 0 ? <><CreditCard className="size-4" />{t('card')} · HyperPay</> : <><ShieldCheck className="size-4 text-ok" />{t('no_payment')}</>}</span>
              </div>
            </div>

            {groups.map(({ p, lines: ls }) => (
              <div key={p.id} className="mt-6">
                {people.length > 1 && <div className="mb-1 flex items-center gap-2"><Avatar name={p.name} size={24} /><span className="text-[14px] font-semibold">{p.id === state.me.id ? t('me') : p.name}</span></div>}
                <div className="divide-y divide-ink-100">
                  {ls.map((l) => {
                    const it = byId[l.item_id]; if (!it) return null
                    const pr = priceFor(it, tier(l.for))
                    return (
                      <div key={l.key} className="flex items-center gap-3 py-3">
                        <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-blush-100">{it.image_url && <img src={it.image_url} alt="" className="size-full object-cover" />}</div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold">{pick(it, 'name')}</div>
                          <div className="truncate text-[13px]">{pr ? <Money v={pr * l.qty} className="font-medium" /> : <span className="text-copper-700">{t('complimentary')}</span>}{l.notes && <span className="text-ink-400"> — {l.notes}</span>}</div>
                        </div>
                        {l.qty === 1 && <button onClick={() => setQty(l.key, 0)} className="press grid size-8 place-items-center rounded-full text-ink-400" aria-label="remove"><Trash2 className="size-4" /></button>}
                        <Stepper small v={l.qty} set={(q) => setQty(l.key, q)} min={1} />
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}

            <div className="mt-6">
              <div className="text-[16px] font-semibold">{t('serving_order')}</div>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-2xl bg-ink-50 p-1">
                {([['sequential', ListOrdered], ['asap', Zap]] as const).map(([k, I]) => (
                  <button key={k} onClick={() => { haptic(); setServing(k) }} className={cx('press flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[14px] font-semibold transition', serving === k ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500')}>
                    <I className="size-4" />{t(k)}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[13px] text-ink-500">{t(`${serving}_sub`)}</p>
            </div>

            <label className="mt-6 block">
              <span className="text-[16px] font-semibold">{t('email_title')}</span>
              <span className="mt-2 flex h-12 items-center gap-3 rounded-2xl bg-ink-50 px-4 focus-within:ring-2 focus-within:ring-ink-900">
                <Mail className="size-5 text-ink-400" />
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" dir="ltr" placeholder={t('email_ph')} className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-400" />
              </span>
            </label>

            {amount > 0 && (
              <div className="mt-6 space-y-2 text-[14px]">
                <div className="flex justify-between"><span className="text-ink-500">{t('subtotal')}</span><Money v={amount} /></div>
                <div className="flex justify-between"><span className="text-ink-500">{t('vat')} {Math.round(vat * 100)}%</span><Money v={vatAmt} /></div>
                <div className="flex justify-between border-t border-ink-100 pt-2 text-[16px] font-bold"><span>{t('total')}</span><Money v={total} /></div>
              </div>
            )}
            <p className="mt-5 flex items-center gap-2 text-[13px] text-ink-500"><ShieldCheck className="size-4 text-ok" />{t('delivered_to_you')}</p>
          </div>
        )}
        {lines.length > 0 && (
          <div className="bar-blur sticky bottom-0 border-t border-ink-100 px-5 pt-3 safe-b">
            <Btn busy={busy} onClick={submit}>{total > 0 ? <><Lock className="size-4" />{t('pay_and_order')}<span className="opacity-60">·</span><Money v={total} /></> : t('place_order')}</Btn>
          </div>
        )}
      </Sheet>
      {pay && <PaySheet pay={pay} code={code} onClose={() => setPay(null)} />}
    </>
  )
}

/** HyperPay COPYandPAY widget in a sheet; HyperPay sends the guest back to /pay/return. */
function PaySheet({ pay, code, onClose }: { pay: { widget: string; payment_id: string; total: number; test: boolean }; code: string; onClose: () => void }) {
  const { t, lang } = useT()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ;(window as any).wpwlOptions = {
      locale: lang, style: 'plain', iframeStyles: { 'card-number-placeholder': { color: '#8a949b', 'font-size': '15px' }, 'cvv-placeholder': { color: '#8a949b', 'font-size': '15px' } }, brandDetection: true, showCVVHint: true, paymentTarget: '_top',
      labels: lang === 'ar' ? { cardHolder: 'اسم حامل البطاقة', submit: `ادفع ${pay.total} ر.س` } : { submit: `Pay ${pay.total} SAR` },
      onReady: () => setReady(true),
    }
    const s = document.createElement('script'); s.src = pay.widget; s.async = true; document.body.appendChild(s)
    return () => { try { (window as any).wpwl?.unload?.() } catch { /* ignore */ } s.remove(); document.querySelectorAll('script[src*="oppwa.com"]').forEach((x) => x.remove()) }
  }, [pay.widget]) // eslint-disable-line react-hooks/exhaustive-deps
  const back = `${location.origin}/pay/return?pid=${pay.payment_id}&code=${encodeURIComponent(code)}`
  return (
    <Sheet open onClose={onClose} title={t('pay_title')} full>
      <div className="px-5 pb-8">
        <div className="rounded-[22px] p-5 hair">
          <div className="text-[13px] text-ink-500">{t('pay_sub')}</div>
          <div className="mt-0.5 text-[34px] font-bold leading-none"><Money v={pay.total} /></div>
          <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3.5 text-[13px]"><span className="flex items-center gap-1.5 text-ink-500"><Lock className="size-3.5" />{t('secure')}</span><span className="font-semibold">VISA · Mastercard</span></div>
        </div>
        {pay.test && <div className="mt-3 flex items-center gap-2 rounded-2xl bg-ink-50 px-3.5 py-3 text-[12px] text-ink-600" dir="ltr"><CreditCard className="size-4 shrink-0" />{t('test_card')}</div>}
        {!ready && <div className="skel mt-4 h-72 rounded-[22px]" />}
        <div className={cx('hp mt-5', !ready && 'hidden')} dir="ltr">
          <form action={back} className="paymentWidgets" data-brands="VISA MASTER" />
        </div>
      </div>
    </Sheet>
  )
}
