import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Hand, Clock, Plus, X, ChefHat, ReceiptText } from 'lucide-react'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'motion/react'
import { rpc, errCode, priceFor, type Item, type Menu as M, type Person, type State } from '../lib/sb'
import { useT } from '../lib/i18n'
import type { Line } from '../lib/session'
import { AllergenPill, Avatar, Money, TableChip, cx, haptic, Logo, bell } from '../ui/kit'
import { Pass } from '../ui/Pass'
import { CountUp, Scribble, spring } from '../ui/motion'

type Props = {
  token: string; state: State; menu: M | null; people: Person[]; lines: Line[]; table: string
  openItem: (it: Item, origin: string) => void; openCart: () => void; openTracker: () => void; openLive: (id: string) => void; openProfile: () => void; refresh: () => void
}

export default function Menu({ token, state, menu, people, lines, table, openItem, openCart, openTracker, openLive, openProfile, refresh }: Props) {
  const { t, pick, lang } = useT()
  const [q, setQ] = useState('')
  const [active, setActive] = useState<string>('')
  const [calling, setCalling] = useState(false)
  const refs = useRef<Record<string, HTMLElement | null>>({})
  const tabs = useRef<HTMLDivElement>(null)
  const me = people[0]
  const allergies = state.prefs.allergies || []
  const count = lines.reduce((a, l) => a + l.qty, 0)
  const byId = useMemo(() => Object.fromEntries((menu?.items || []).map((i) => [i.id, i])), [menu])
  const due = lines.reduce((a, l) => a + priceFor(byId[l.item_id] || ({} as Item), people.find((p) => p.id === l.for)?.membership_type) * l.qty, 0)
  const vat = menu?.vat_rate ?? 0.15

  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (menu?.items || []).filter((i) => !s || i.name_ar.includes(s) || i.name_en.toLowerCase().includes(s) || (i.desc_ar || '').includes(s) || (i.desc_en || '').toLowerCase().includes(s))
  }, [menu, q])
  const focus = items.filter((i) => i.focus)
  const cats = (menu?.categories || []).filter((c) => items.some((i) => i.category_id === c.id))

  // scroll-spy for the category tabs, keeping the active tab in view
  useEffect(() => {
    const obs = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id) }, { rootMargin: '-120px 0px -65% 0px' })
    Object.values(refs.current).forEach((el) => el && obs.observe(el))
    return () => obs.disconnect()
  }, [cats.length])
  useEffect(() => { tabs.current?.querySelector(`[data-c="${active}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }, [active])

  const live = state.orders.filter((o) => !['served', 'completed', 'cancelled'].includes(o.status))
  const wr = state.waiter_request && ['requested', 'accepted', 'on_the_way'].includes(state.waiter_request.status) ? state.waiter_request : null
  const call = async () => {
    if (wr) return toast(t(wr.status === 'on_the_way' ? 'waiter_on_way' : 'waiter_wait'))
    setCalling(true)
    try { await rpc('wl_call_waiter', { p_token: token }); bell(); haptic(40); toast.success(t('waiter_sent'), { description: t('waiter_wait') }); refresh() }
    catch (e) { toast.error(t(`e_${errCode(e)}`)) } finally { setCalling(false) }
  }
  const hour = new Date().getHours()
  useEffect(() => { if (!active && cats[0]) setActive(cats[0].id) }, [cats.length]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-dvh bg-white pb-36">
      {/* top bar */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-xl safe-t">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Logo className="h-12 w-auto" />
          <div className="flex items-center gap-2">
            <TableChip label={table} />
            <button onClick={openProfile} className="press flex -space-x-2.5 rtl:space-x-reverse" aria-label={t('profile')}>
              {people.slice(0, 3).map((p) => <Avatar key={p.id} name={p.name} size={34} ring />)}
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-lg">
        {/* greeting + search */}
        <div className="px-5 pt-3">
          <motion.h1 className="text-[28px] font-bold leading-tight" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring}>{t(hour >= 4 && hour < 12 ? 'morning' : 'evening')}، <span className="relative inline-block">{state.me.first_name}<Scribble /></span></motion.h1>
          <p className="mt-1 text-[14px] text-ink-500">{pick(state.lounge, 'name')}</p>
          <label className="mt-4 flex h-12 items-center gap-2.5 rounded-2xl bg-ink-50 px-4 focus-within:ring-2 focus-within:ring-ink-900">
            <Search className="size-[18px] text-ink-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-400" />
            {q && <button onClick={() => setQ('')} aria-label="clear"><X className="size-4 text-ink-400" /></button>}
          </label>
        </div>

        {/* live orders as boarding passes + waiter call */}
        {(live.length > 0 || wr) && (
          <div className="space-y-2.5 px-4 pt-5">
            <AnimatePresence initial={false}>{live.slice(0, 2).map((o) => <motion.div key={o.id} layout initial={{ opacity: 0, scale: 0.94, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94 }} transition={spring}><Pass o={o} table={table} compact onClick={() => openLive(o.id)} /></motion.div>)}</AnimatePresence>
            {wr && (
              <div className="a-pop flex items-center gap-3 rounded-[20px] bg-blush-100 p-3.5">
                <span className="relative grid size-11 place-items-center rounded-full bg-copper-500 text-white"><span className="a-ring absolute inset-0 rounded-full bg-copper-500/40" /><Hand className="relative size-5" /></span>
                <div className="flex-1"><div className="text-[15px] font-semibold">{t(wr.status === 'on_the_way' ? 'waiter_on_way' : 'waiter_sent')}</div><div className="text-[12px] text-ink-600">{wr.waiter || t('waiter_wait')}</div></div>
                {wr.status === 'requested' && <button onClick={async () => { await rpc('wl_cancel_waiter', { p_token: token, p_id: wr.id }).catch(() => {}); refresh() }} className="press rounded-full bg-white px-3.5 py-2 text-[13px] font-medium">{t('cancel')}</button>}
              </div>
            )}
          </div>
        )}

        {/* category tabs */}
        <nav className="sticky top-[calc(max(env(safe-area-inset-top),10px)+56px)] z-20 mt-4 border-b border-ink-100 bg-white">
          <div ref={tabs} className="no-scrollbar flex gap-6 overflow-x-auto px-5">
            {cats.map((c) => (
              <button key={c.id} data-c={c.id} onClick={() => { haptic(); refs.current[c.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
                className={cx('relative shrink-0 py-3.5 text-[15px] transition-colors', active === c.id ? 'font-semibold text-ink-900' : 'text-ink-400')}>
                {pick(c, 'name')}
                {active === c.id && <motion.span layoutId="tab" transition={spring} className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-ink-900" />}
              </button>
            ))}
          </div>
        </nav>

        {!menu && <div className="space-y-6 p-5">{[0, 1, 2, 3].map((i) => <div key={i} className="flex gap-4"><div className="flex-1 space-y-2"><div className="skel h-4 w-2/3 rounded" /><div className="skel h-3 w-full rounded" /><div className="skel h-3 w-1/3 rounded" /></div><div className="skel size-28 rounded-2xl" /></div>)}</div>}
        {menu && items.length === 0 && <div className="px-8 py-16 text-center text-[15px] text-ink-500">{t('no_results')}</div>}

        {/* chef's picks */}
        {focus.length > 0 && !q && (
          <section className="pt-6">
            <h2 className="px-5 text-[20px] font-bold">{t('focus')}</h2>
            <p className="px-5 text-[13px] text-ink-500">{t('focus_sub')}</p>
            <div className="no-scrollbar mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-1">
              {focus.map((it) => {
                const inCart = lines.filter((l) => l.item_id === it.id).reduce((a, l) => a + l.qty, 0)
                return (
                  <button key={it.id} onClick={() => openItem(it, 'f')} className="press w-[62%] max-w-[240px] shrink-0 snap-start text-start">
                    <div className="relative aspect-[4/3] overflow-hidden rounded-[18px] bg-blush-100">
                      {it.image_url && <motion.img layoutId={`f-${it.id}`} src={it.image_url} alt="" loading="lazy" className="size-full object-cover" />}
                      <span className="absolute start-2.5 top-2.5 rounded-full bg-copper-500 px-2.5 py-1 text-[11px] font-semibold text-white">{t('chef_pick')}</span>
                      <AddDot n={inCart} />
                    </div>
                    <div className="mt-2 truncate text-[15px] font-semibold">{pick(it, 'name')}</div>
                    <div className="text-[13px]"><PriceTag it={it} t={me?.membership_type} /></div>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {/* the menu */}
        {cats.map((c) => (
          <section key={c.id} id={c.id} ref={(el) => { refs.current[c.id] = el }} className="scroll-mt-32 pt-7">
            <h2 className="px-5 text-[20px] font-bold">{pick(c, 'name')}</h2>
            <div className="mt-1 divide-y divide-ink-100 px-5">
              {items.filter((i) => i.category_id === c.id).map((it) => {
                const inCart = lines.filter((l) => l.item_id === it.id).reduce((a, l) => a + l.qty, 0)
                const sold = it.left != null && it.left <= 0
                return (
                  <button key={it.id} disabled={sold} onClick={() => openItem(it, 'r')} className="press flex w-full gap-4 py-4 text-start disabled:opacity-45">
                    <div className="min-w-0 flex-1">
                      {it.focus && <span className="mb-1 inline-block rounded-full bg-copper-100 px-2 py-0.5 text-[11px] font-semibold text-copper-700">{t('chef_pick')}</span>}
                      <div className="text-[16px] font-semibold leading-snug">{pick(it, 'name')}</div>
                      {(it.allergens || []).length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{(it.allergens || []).map((a) => <AllergenPill key={a} a={a} hit={allergies.includes(a)} />)}</div>}
                      <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-500">{pick(it, 'desc')}</p>
                      <div className="mt-2 flex items-center gap-3 text-[13px]">
                        {sold ? <span className="font-medium text-bad">{t('sold_out')}</span> : <PriceTag it={it} t={me?.membership_type} />}
                        {it.prep_max && <span className="inline-flex items-center gap-1 text-ink-400 num"><Clock className="size-3.5" />{it.prep_min}–{it.prep_max} {t('min')}</span>}
                      </div>
                    </div>
                    <div className="relative size-[112px] shrink-0 overflow-hidden rounded-2xl bg-blush-100">
                      {it.image_url ? <motion.img layoutId={`r-${it.id}`} src={it.image_url} alt="" loading="lazy" className="size-full object-cover" /> : <ChefHat className="m-auto mt-10 size-8 text-copper-300" />}
                      {!sold && <AddDot n={inCart} />}
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        <p className="px-8 pt-10 text-center text-[12px] leading-relaxed text-ink-400">{t('menu_footer')}</p>
      </div>

      {/* floating actions */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 safe-b">
        <div className="pointer-events-auto mx-auto flex max-w-lg items-center gap-2.5">
          <button onClick={call} disabled={calling} aria-label={t('call_waiter')}
            className={cx('press float relative grid size-14 shrink-0 place-items-center rounded-full', wr ? 'bg-copper-500 text-white' : 'bg-white text-ink-900')}>
            {wr && <span className="a-ring absolute inset-0 rounded-full bg-copper-500/40" />}
            <Hand className={cx('relative size-[22px]', wr && 'a-wiggle')} />
          </button>
          <AnimatePresence mode="popLayout" initial={false}>
          {count > 0 ? (
            <motion.button key="bar" id="order-bar" onClick={() => { haptic(); openCart() }} className="float flex h-14 flex-1 items-center gap-3 rounded-full bg-ink-900 pe-5 ps-2 text-white"
              initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} whileTap={{ scale: 0.97 }} transition={spring}>
              <motion.span key={count} initial={{ scale: 1.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 14 }} className="grid size-10 place-items-center rounded-full bg-copper-500 text-[15px] font-bold num">{count}</motion.span>
              <span className="flex-1 text-start text-[16px] font-semibold">{t('view_order')}</span>
              <span className="text-[15px] font-semibold">{due > 0 ? <><CountUp value={Math.round(due * (1 + vat) * 100) / 100} format={(n) => n.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { maximumFractionDigits: 2 })} /><span className="ms-1 text-[.78em] font-normal opacity-70">{t('sar')}</span></> : t('complimentary')}</span>
            </motion.button>
          ) : state.orders.length > 0 ? (
            <motion.button key="orders" id="order-bar" onClick={openTracker} className="float flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white text-[15px] font-semibold"
              initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} whileTap={{ scale: 0.97 }} transition={spring}>
              <ReceiptText className="size-5" />{t('orders')}<span className="rounded-full bg-ink-900 px-2 text-[12px] text-white num">{state.orders.length}</span>
            </motion.button>
          ) : <span key="none" id="order-bar" className="flex-1" />}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

function AddDot({ n }: { n: number }) {
  return (
    <span className={cx('absolute bottom-2 end-2 grid size-8 place-items-center rounded-full shadow-[0_2px_8px_rgb(0_0_0/.18)]', n ? 'bg-ink-900 text-white' : 'bg-white text-ink-900')}>
      {n ? <span key={n} className="a-bump text-[13px] font-bold num">{n}</span> : <Plus className="size-4.5" strokeWidth={2.5} />}
    </span>
  )
}

export function PriceTag({ it, t: mt }: { it: Item; t?: any }) {
  const { t } = useT()
  const p = priceFor(it, mt)
  if (p > 0) return <span className="font-semibold text-ink-900"><Money v={p} /><span className="ms-1 text-[10px] font-normal text-ink-400">{t('excl_vat')}</span></span>
  return <span className="font-medium text-copper-700">{t('complimentary')}</span>
}
