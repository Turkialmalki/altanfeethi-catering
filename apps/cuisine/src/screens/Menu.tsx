import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, ShoppingBag, Hand, Flame, Clock, AlertTriangle, Sparkles, Plus, SlidersHorizontal, X, ChefHat, PackageCheck, ConciergeBell } from 'lucide-react'
import { toast } from 'sonner'
import { rpc, errCode, priceFor, type Item, type Menu as M, type Person, type State } from '../lib/sb'
import { useT } from '../lib/i18n'
import type { Line } from '../lib/session'
import { Avatar, Money, cx, haptic, Logo, useNow, bell } from '../ui/kit'

type Props = {
  token: string; state: State; menu: M | null; people: Person[]; lines: Line[]
  openItem: (it: Item) => void; openCart: () => void; openTracker: () => void; openProfile: () => void; refresh: () => void
}

export default function Menu({ token, state, menu, people, lines, openItem, openCart, openTracker, openProfile, refresh }: Props) {
  const { t, pick, lang } = useT()
  const [q, setQ] = useState('')
  const [active, setActive] = useState<string>('')
  const [calling, setCalling] = useState(false)
  const refs = useRef<Record<string, HTMLElement | null>>({})
  const me = people[0]
  const allergies = state.prefs.allergies || []
  const count = lines.reduce((a, l) => a + l.qty, 0)
  const byId = useMemo(() => Object.fromEntries((menu?.items || []).map((i) => [i.id, i])), [menu])
  const due = lines.reduce((a, l) => a + priceFor(byId[l.item_id] || ({} as Item), people.find((p) => p.id === l.for)?.membership_type) * l.qty, 0)

  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (menu?.items || []).filter((i) => !s || i.name_ar.includes(s) || i.name_en.toLowerCase().includes(s) || (i.desc_en || '').toLowerCase().includes(s))
  }, [menu, q])
  const focus = items.filter((i) => i.focus)
  const cats = (menu?.categories || []).filter((c) => items.some((i) => i.category_id === c.id))

  // scroll-spy for the category bar
  useEffect(() => {
    const obs = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id) }, { rootMargin: '-140px 0px -60% 0px' })
    Object.values(refs.current).forEach((el) => el && obs.observe(el))
    return () => obs.disconnect()
  }, [cats.length])

  const live = state.orders.find((o) => !['served', 'completed', 'cancelled'].includes(o.status))
  const wr = state.waiter_request && ['requested', 'accepted', 'on_the_way'].includes(state.waiter_request.status) ? state.waiter_request : null
  const call = async () => {
    if (wr) return toast(t(wr.status === 'on_the_way' ? 'waiter_on_way' : 'waiter_wait'))
    setCalling(true)
    try { await rpc('wl_call_waiter', { p_token: token }); bell(); haptic(40); toast.success(t('waiter_sent'), { description: t('waiter_wait') }); refresh() }
    catch (e) { toast.error(t(`e_${errCode(e)}`)) } finally { setCalling(false) }
  }

  return (
    <div className="min-h-dvh bg-cream pb-40">
      {/* header */}
      <header className="ink-hero relative overflow-hidden px-5 pb-6 text-white safe-t">
        <div className="arch -end-28 -top-32 size-80" />
        <div className="relative mx-auto max-w-lg">
          <div className="flex items-center justify-between pt-1">
            <Logo dark className="h-12 w-auto" />
            <button onClick={openProfile} className="press flex items-center -space-x-2 rtl:space-x-reverse">
              {people.slice(0, 3).map((p) => <Avatar key={p.id} name={p.name} size={36} className="ring-2 ring-ink-900" />)}
              <span className="ms-3 grid size-9 place-items-center rounded-full glass"><SlidersHorizontal className="size-4" /></span>
            </button>
          </div>
          <div className="mt-5">
            <div className="text-[13px] text-white/55">{pick(state.lounge, 'name')}</div>
            <h1 className="text-[27px] font-bold leading-tight">{lang === 'ar' ? `أهلاً ${state.me.first_name}` : `Hello ${state.me.first_name}`} <span className="copper-text">.</span></h1>
          </div>
          <label className="mt-4 flex h-12 items-center gap-2.5 rounded-2xl glass px-4">
            <Search className="size-[18px] text-white/60" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-full flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-white/45" />
            {q && <button onClick={() => setQ('')}><X className="size-4 text-white/60" /></button>}
          </label>
        </div>
      </header>

      <div className="mx-auto max-w-lg">
        {/* live order + waiter call */}
        {(live || wr) && (
          <div className="space-y-2 px-4 pt-4">
            {live && <LiveCard o={live} onOpen={openTracker} />}
            {wr && (
              <div className="card a-pop flex items-center gap-3 p-3.5">
                <span className="relative grid size-11 place-items-center rounded-full copper text-white"><span className="a-ring absolute inset-0 rounded-full bg-copper-500/30" /><Hand className="relative size-5" /></span>
                <div className="flex-1"><div className="text-[15px] font-semibold">{t(wr.status === 'on_the_way' ? 'waiter_on_way' : 'waiter_sent')}</div><div className="text-[12px] text-ink-500">{wr.waiter || t('waiter_wait')}</div></div>
                {wr.status === 'requested' && <button onClick={async () => { await rpc('wl_cancel_waiter', { p_token: token, p_id: wr.id }).catch(() => {}); refresh() }} className="press rounded-full bg-ink-900/[.06] px-3 py-1.5 text-[12px] font-medium">{t('cancel')}</button>}
              </div>
            )}
          </div>
        )}

        {/* category bar */}
        <nav className="frost sticky top-0 z-20 mt-3 border-b border-black/5">
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3">
            {cats.map((c) => (
              <button key={c.id} onClick={() => { haptic(); refs.current[c.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
                className={cx('press shrink-0 rounded-full px-4 py-2 text-[14px] font-medium transition', active === c.id ? 'bg-ink-900 text-white' : 'bg-white text-ink-700 shadow-sm')}>{pick(c, 'name')}</button>
            ))}
          </div>
        </nav>

        {!menu && <div className="space-y-3 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skel h-28 rounded-[22px]" />)}</div>}

        {/* focus items */}
        {focus.length > 0 && !q && (
          <section className="pt-5">
            <h2 className="flex items-center gap-2 px-5 text-[19px] font-bold"><Sparkles className="size-5 text-copper-500" />{t('focus')}</h2>
            <div className="no-scrollbar mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
              {focus.map((it) => (
                <button key={it.id} onClick={() => openItem(it)} className="press a-glow relative h-60 w-[78%] max-w-[300px] shrink-0 snap-start overflow-hidden rounded-[26px] bg-ink-900 text-start text-white">
                  {it.image_url && <img src={it.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
                  <div className="absolute inset-0 bg-gradient-to-t from-ink-950/95 via-ink-950/30 to-transparent" />
                  <span className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full copper px-2.5 py-1 text-[11px] font-semibold"><Flame className="size-3.5" />{t('focus')}</span>
                  <div className="absolute inset-x-4 bottom-4">
                    <div className="text-[20px] font-bold leading-tight">{pick(it, 'name')}</div>
                    <div className="mt-1 flex items-center justify-between text-[13px] text-white/75">
                      <PriceTag it={it} t={me?.membership_type} dark />
                      <span className="grid size-9 place-items-center rounded-full bg-white text-ink-900"><Plus className="size-5" /></span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* menu */}
        {cats.map((c) => (
          <section key={c.id} id={c.id} ref={(el) => { refs.current[c.id] = el }} className="scroll-mt-16 px-4 pt-6">
            <h2 className="mb-3 px-1 text-[19px] font-bold">{pick(c, 'name')}</h2>
            <div className="space-y-3">
              {items.filter((i) => i.category_id === c.id).map((it) => {
                const warn = (it.allergens || []).some((a) => allergies.includes(a))
                const inCart = lines.filter((l) => l.item_id === it.id).reduce((a, l) => a + l.qty, 0)
                return (
                  <button key={it.id} onClick={() => openItem(it)} className={cx('press card flex w-full gap-3.5 p-3 text-start', it.focus && 'ring-1 ring-copper-300')}>
                    <div className="min-w-0 flex-1 py-1">
                      <div className="flex items-center gap-1.5">
                        {it.focus && <Flame className="size-4 shrink-0 text-copper-500" />}
                        <span className="truncate text-[16px] font-semibold">{pick(it, 'name')}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-ink-500">{pick(it, 'desc')}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-500">
                        <PriceTag it={it} t={me?.membership_type} />
                        {it.prep_max && <span className="inline-flex items-center gap-1 num"><Clock className="size-3.5" />{it.prep_min}–{it.prep_max} {t('min')}</span>}
                        {warn && <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 font-medium text-warn"><AlertTriangle className="size-3.5" />{lang === 'ar' ? 'حساسية' : 'Allergy'}</span>}
                      </div>
                    </div>
                    <div className="relative size-[104px] shrink-0 overflow-hidden rounded-[18px] bg-blush-100">
                      {it.image_url ? <img src={it.image_url} alt="" loading="lazy" className="size-full object-cover" /> : <ChefHat className="m-auto mt-9 size-8 text-copper-300" />}
                      <span className={cx('absolute bottom-1.5 end-1.5 grid size-8 place-items-center rounded-full shadow-md', inCart ? 'copper text-white' : 'bg-white text-ink-900')}>
                        {inCart ? <span className="text-[13px] font-bold num">{inCart}</span> : <Plus className="size-4.5" />}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>

      {/* bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 px-4 safe-b">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button onClick={call} disabled={calling} aria-label={t('call_waiter')}
            className={cx('press relative grid size-[60px] shrink-0 place-items-center rounded-[20px] shadow-[0_12px_30px_rgb(28_37_44/.25)]', wr ? 'copper text-white' : 'bg-ink-900 text-white')}>
            {wr && <span className="a-ring absolute inset-0 rounded-[20px] bg-copper-500/40" />}
            <Hand className={cx('relative size-6', wr && 'a-wiggle')} />
          </button>
          {count > 0 ? (
            <button onClick={() => { haptic(); openCart() }} className="press copper flex h-[60px] flex-1 items-center gap-3 rounded-[20px] px-4 text-white shadow-[0_14px_34px_rgb(162_84_54/.4)]">
              <span key={count} className="a-bump grid size-9 place-items-center rounded-full bg-white/20 text-[15px] font-bold num">{count}</span>
              <span className="flex-1 text-start text-[17px] font-semibold">{t('view_order')}</span>
              <span className="text-[15px] font-semibold">{due > 0 ? <Money v={due} /> : t('complimentary')}</span>
              <ShoppingBag className="size-5 opacity-80" />
            </button>
          ) : (
            <button onClick={openTracker} className="press frost flex h-[60px] flex-1 items-center justify-center gap-2 rounded-[20px] text-[15px] font-semibold text-ink-700 shadow-[0_8px_24px_rgb(28_37_44/.1)]">
              <ConciergeBell className="size-5" />{t('orders')}{state.orders.length > 0 && <span className="rounded-full bg-ink-900 px-2 text-[12px] text-white num">{state.orders.length}</span>}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function PriceTag({ it, t: mt, dark }: { it: Item; t?: any; dark?: boolean }) {
  const { t } = useT()
  const p = priceFor(it, mt)
  if (p > 0) return <span className={cx('font-semibold', dark ? 'text-white' : 'text-ink-900')}><Money v={p} /> <span className="text-[10px] font-normal opacity-60">{t('excl_vat')}</span></span>
  return <span className={cx('font-medium', dark ? 'text-copper-300' : 'text-copper-700')}>{t('complimentary')}</span>
}

function LiveCard({ o, onOpen }: { o: State['orders'][number]; onOpen: () => void }) {
  const { t } = useT()
  const now = useNow(1000)
  const left = o.eta_at ? Math.max(0, Math.round((new Date(o.eta_at).getTime() - now) / 1000)) : null
  const at = ({ pending: 0, confirmed: 1, preparing: 1, ready: 2, served: 3, completed: 3 } as any)[o.status] ?? 0
  return (
    <button onClick={onOpen} className="press a-pop block w-full overflow-hidden rounded-[22px] bg-ink-900 p-4 text-start text-white shadow-[0_14px_34px_rgb(28_37_44/.25)]">
      <div className="flex items-center gap-3">
        <span className={cx('grid size-11 place-items-center rounded-2xl', o.status === 'ready' ? 'bg-ok' : 'copper')}>
          {o.status === 'ready' ? <PackageCheck className="size-5" /> : <ChefHat className={cx('size-5', at === 1 && 'animate-pulse')} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[15px] font-semibold">{t(`st_${o.status}`)}<span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-copper-300"><span className="size-1.5 animate-pulse rounded-full bg-copper-400" />{t('live')}</span></div>
          <div className="truncate text-[12px] text-white/55 num">{o.number} · {o.items.map((i) => `${i.qty}× ${i.name_ar}`).join(' · ')}</div>
        </div>
        {left !== null && o.status !== 'ready' && <div className="text-end"><div className="text-[22px] font-bold leading-none num">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div><div className="mt-1 text-[10px] text-white/50">{t('ready_in')}</div></div>}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className={cx('h-1.5 rounded-full', i <= at ? 'copper' : 'bg-white/12')} />)}</div>
    </button>
  )
}
