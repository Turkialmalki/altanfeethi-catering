import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Plus, Minus, Flame, Clock3, Star, ConciergeBell, ChefHat, PackageCheck, CheckCircle2, Footprints, Hand, RotateCcw, Search, AlertTriangle, ShoppingBag, Trash2, Wheat, X, RefreshCw,
} from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { haptic } from '../../lib/hooks'
import { bell } from '../../lib/sound'
import { money, fmtTime, uid } from '../../lib/format'
import { DishTile, CatIcon } from '../../components/common'
import { Sheet, Cta, Chip, Tracker, SuccessMark } from '../../components/ios'
import { cx, Skeleton } from '../../components/ui'

// ---------- types ----------
export type GMod = { id: string; name_ar: string; name_en: string; price_delta: number }
export type GItem = { id: string; category_id: string; name_ar: string; name_en: string; desc_ar: string | null; desc_en: string | null; price: number; image_url: string | null; allergens: string[] | null; tags: string[] | null; station?: string; prep_minutes: number | null; calories: number | null; featured: boolean; left: number; modifiers: GMod[] }
export type GCat = { id: string; name_ar: string; name_en: string; icon: string }
export type GLine = { key: string; item: GItem; qty: number; mods: GMod[]; notes: string; unavailable?: boolean }
export type GOrder = { id: string; number: string; status: string; total: number; created_at: string; table: string; decline_reason: string | null; items: { name_ar: string; name_en: string; qty: number; status: string }[] }
export type GWaiter = { id: string; number: string; status: string; created_at: string; accepted_at: string | null; completed_at: string | null; waiter: string | null } | null
export type GState = {
  table_id: string; code: string; label: string; seats: number
  zone: { id: string; name_ar: string; name_en: string }; lounge: { id: string; name_ar: string; name_en: string; provider: string }; terminal: { name_ar: string; name_en: string }
  guest: { id: string; name: string; member: boolean; tier: string | null; verified_by: string }; checked_in: boolean; orders: GOrder[]; waiter_request: GWaiter
}

export const lineTotal = (l: GLine) => (Number(l.item.price) + l.mods.reduce((s, m) => s + Number(m.price_delta), 0)) * l.qty
export const mergeLine = (cart: GLine[], l: Omit<GLine, 'key'>): GLine[] => {
  const sig = (x: Omit<GLine, 'key'>) => `${x.item.id}|${x.mods.map((m) => m.id).sort().join(',')}|${x.notes || ''}`
  const i = cart.findIndex((x) => sig(x) === sig(l))
  if (i >= 0) return cart.map((x, j) => (j === i ? { ...x, qty: x.qty + l.qty } : x))
  return [...cart, { ...l, key: uid() }]
}

// ---------- data hooks ----------
/** Live session state (orders, waiter call, check-in). Web-link guests follow status on the page by polling. */
export function useGuestState(token: string | null, pollMs = 4000) {
  const [state, setState] = useState<GState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!token) return
    const { data, error } = await supabase.rpc('wl_state', { p_token: token })
    if (error) setError(errKey(error)); else { setState(data as GState); setError(null) }
  }, [token])
  useEffect(() => { load(); if (!token) return; const i = setInterval(load, pollMs); return () => clearInterval(i) }, [load, token, pollMs])
  return { state, error, reload: load }
}

/** Menu with the catering cache time (Catering_Menu_Cache_Seconds, default 60 s). */
export function useGuestMenu(token: string | null, code?: string) {
  const [data, setData] = useState<{ items: GItem[]; categories: GCat[] } | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const load = useCallback(async (force = false) => {
    if (!token && !code) return
    const key = `menu-cache-${token || code}`
    try {
      const c = JSON.parse(sessionStorage.getItem(key) || 'null')
      if (!force && c && Date.now() - c.at < c.ttl * 1000) { setData(c.data); setLoading(false); return }
    } catch { /* ignore */ }
    setLoading(true); setError(false)
    const { data, error } = token ? await supabase.rpc('wl_menu', { p_token: token }) : await supabase.rpc('wl_public_menu', { p_code: code })
    setLoading(false)
    if (error || !data) { setError(true); return }
    const d = { items: (data as any).items || [], categories: (data as any).categories || [] }
    setData(d)
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), ttl: (data as any).cache_seconds || 60, data: d })) } catch { /* ignore */ }
  }, [token, code])
  useEffect(() => { load() }, [load])
  return { items: data?.items || [], cats: data?.categories || [], loading, error, reload: () => load(true) }
}

// ---------- menu ----------
export function MenuBrowser({ items, cats, loading, error, onRetry, onAdd, favourites }: {
  items: GItem[]; cats: GCat[]; loading: boolean; error: boolean; onRetry: () => void; onAdd: (l: Omit<GLine, 'key'>) => void; favourites?: string[]
}) {
  const { t, pick, lang } = useI18n()
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<GItem | null>(null)
  const list = useMemo(() => items.filter((i) => (cat === 'all' || (cat === 'fav' ? favourites?.includes(i.id) : i.category_id === cat)) && (!q || `${i.name_ar} ${i.name_en}`.toLowerCase().includes(q.toLowerCase()))), [items, cat, q, favourites])
  const featured = items.filter((i) => i.featured).slice(0, 6)
  if (error) return <ErrorState text={t('ntf_menu_failed')} onRetry={onRetry} />
  return (
    <div className="pb-6">
      <div className="px-4">
        <div className="relative">
          <Search className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search_dishes')} className="h-11 w-full rounded-xl bg-black/[.06] ps-10 pe-4 text-[15px] outline-none placeholder:text-ink-400 focus:bg-white focus:ring-2 focus:ring-copper-500/30" />
        </div>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
        <Chip active={cat === 'all'} onClick={() => setCat('all')}>{t('all')}</Chip>
        {!!favourites?.length && <Chip active={cat === 'fav'} onClick={() => setCat('fav')}><Star className="size-4" />{t('favourites')}</Chip>}
        {cats.map((c) => <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}><CatIcon icon={c.icon} className="size-4" />{pick(c, 'name')}</Chip>)}
      </div>
      {loading ? (
        <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-3 xl:grid-cols-4">{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-48 rounded-[22px]" />)}</div>
      ) : (<>
        {cat === 'all' && !q && featured.length > 0 && (
          <section className="mt-4">
            <div className="mb-2 px-5 text-[20px] font-bold tracking-tight">{t('chef_picks')}</div>
            <div className="flex snap-x gap-3 overflow-x-auto px-4 pb-2 no-scrollbar">
              {featured.map((i) => (
                <button key={i.id} onClick={() => { haptic(); setSel(i) }} className="press relative h-56 w-[78%] shrink-0 snap-center md:h-64 md:w-[46%] xl:w-[32%] overflow-hidden rounded-[26px] text-start text-white">
                  <DishTile item={i} icon={cats.find((c) => c.id === i.category_id)?.icon} className="absolute inset-0 size-full" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4">
                    <div className="text-[19px] font-bold leading-tight">{pick(i, 'name')}</div>
                    <div className="mt-1 flex items-center gap-3 text-[12px] text-white/80"><Meta i={i} /></div>
                    <div className="mt-2 flex items-center justify-between"><span className="text-[17px] font-semibold num">{money(i.price, lang)}</span><span className="grid size-9 place-items-center rounded-full bg-white text-ink-900"><Plus className="size-5" /></span></div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3 px-4 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {list.map((i) => (
            <button key={i.id} onClick={() => { haptic(); setSel(i) }} className="press ios-card overflow-hidden text-start">
              <div className="relative">
                <DishTile item={i} icon={cats.find((c) => c.id === i.category_id)?.icon} className="h-28 w-full md:h-36" />
                {i.left <= 10 && <span className="absolute start-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur num">{t('left')} {i.left}</span>}
              </div>
              <div className="p-3">
                <div className="line-clamp-1 text-[15px] font-semibold">{pick(i, 'name')}</div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-500"><Meta i={i} /></div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[15px] font-semibold num">{money(i.price, lang)}</span>
                  <span className="grid size-8 place-items-center rounded-full bg-ink-900 text-white"><Plus className="size-4" /></span>
                </div>
              </div>
            </button>
          ))}
        </div>
        {list.length === 0 && <div className="p-10 text-center text-sm text-ink-400">{t('empty')}</div>}
      </>)}
      <DishSheet item={sel} onClose={() => setSel(null)} onAdd={(l) => { onAdd(l); setSel(null) }} />
    </div>
  )
}

function Meta({ i }: { i: GItem }) {
  const { t } = useI18n()
  return <>
    {i.calories != null && <span className="inline-flex items-center gap-0.5 num"><Flame className="size-3" />{i.calories} {t('kcal')}</span>}
    {i.prep_minutes != null && <span className="inline-flex items-center gap-0.5 num"><Clock3 className="size-3" />{i.prep_minutes} {t('minutes')}</span>}
  </>
}

function DishSheet({ item, onClose, onAdd }: { item: GItem | null; onClose: () => void; onAdd: (l: Omit<GLine, 'key'>) => void }) {
  const { t, pick, lang } = useI18n()
  const [qty, setQty] = useState(1)
  const [mods, setMods] = useState<GMod[]>([])
  const [notes, setNotes] = useState('')
  useEffect(() => { setQty(1); setMods([]); setNotes('') }, [item?.id])
  if (!item) return null
  const total = (Number(item.price) + mods.reduce((s, m) => s + Number(m.price_delta), 0)) * qty
  return (
    <Sheet open onClose={onClose} footer={
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 rounded-2xl bg-black/[.06] p-1">
          <button onClick={() => setQty(Math.max(1, qty - 1))} className="press grid size-11 place-items-center rounded-xl bg-white"><Minus className="size-5" /></button>
          <span className="w-8 text-center text-lg font-semibold num">{qty}</span>
          <button onClick={() => setQty(Math.min(item.left, qty + 1))} className="press grid size-11 place-items-center rounded-xl bg-white"><Plus className="size-5" /></button>
        </div>
        <Cta onClick={() => { haptic(20); onAdd({ item, qty, mods, notes }) }}>{t('add')} · <span className="num">{money(total, lang)}</span></Cta>
      </div>}>
      <div className="-mx-5 -mt-1">
        <DishTile item={item} className="h-56 w-full" />
      </div>
      <div className="pt-4">
        <h2 className="text-[26px] font-bold leading-tight tracking-tight">{pick(item, 'name')}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-500">
          <span className="text-[19px] font-semibold text-ink-900 num">{money(item.price, lang)}</span>
          {item.calories != null && <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 num"><Flame className="size-3.5 text-copper-600" />{item.calories} {t('kcal')}</span>}
          {item.prep_minutes != null && <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 num"><Clock3 className="size-3.5 text-copper-600" />{item.prep_minutes} {t('minutes')}</span>}
        </div>
        {pick(item, 'desc') && <p className="mt-3 text-[15px] leading-relaxed text-ink-600">{pick(item, 'desc')}</p>}
        {!!item.allergens?.length && (
          <div className="mt-4 rounded-2xl bg-warning-100/70 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-warning-600"><Wheat className="size-4" />{t('allergens')}</div>
            <div className="flex flex-wrap gap-1.5">{item.allergens.map((a) => <span key={a} className="rounded-full bg-white px-2.5 py-0.5 text-[12px] text-warning-600">{a}</span>)}</div>
          </div>
        )}
        {item.modifiers.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 text-[13px] font-medium uppercase tracking-wide text-ink-500">{t('modifiers')}</div>
            <div className="ios-group">
              {item.modifiers.map((m) => {
                const on = mods.some((x) => x.id === m.id)
                return (
                  <button key={m.id} onClick={() => { haptic(); setMods(on ? mods.filter((x) => x.id !== m.id) : [...mods, m]) }} className="press flex w-full items-center gap-3 px-4 py-3.5 text-start">
                    <span className={cx('grid size-6 place-items-center rounded-full border-2 transition', on ? 'border-copper-500 bg-copper-500 text-white' : 'border-ink-300')}>{on && <CheckCircle2 className="size-4" />}</span>
                    <span className="flex-1 text-[15px]">{pick(m, 'name')}</span>
                    {Number(m.price_delta) > 0 && <span className="text-[14px] text-ink-500 num">+{money(m.price_delta, lang)}</span>}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="mt-5">
          <div className="mb-2 text-[13px] font-medium uppercase tracking-wide text-ink-500">{t('notes_kitchen')}</div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder={t('notes_kitchen_ph')} className="w-full rounded-2xl bg-white p-3.5 text-[15px] outline-none focus:ring-2 focus:ring-copper-500/30" />
        </div>
      </div>
    </Sheet>
  )
}

// ---------- cart ----------
export function CartView({ cart, setCart, onSubmit, sending, tableLabel, orderNote, setOrderNote }: {
  cart: GLine[]; setCart: (c: GLine[]) => void; onSubmit: () => void; sending: boolean; tableLabel: string; orderNote: string; setOrderNote: (s: string) => void
}) {
  const { t, pick, lang } = useI18n()
  const sub = cart.reduce((s, l) => s + lineTotal(l), 0)
  const blocked = cart.some((l) => l.unavailable)
  if (!cart.length) return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <div className="grid size-20 place-items-center rounded-full bg-white text-copper-500 shadow-[var(--shadow-card)]"><ShoppingBag className="size-9" /></div>
      <div className="mt-4 text-[20px] font-semibold">{t('your_cart_empty')}</div>
      <div className="mt-1 text-[14px] text-ink-500">{t('cart_empty_hint')}</div>
    </div>
  )
  return (
    <div className="space-y-4 px-4 pb-6">
      <div className="ios-group">
        {cart.map((l) => (
          <div key={l.key} className={cx('flex items-center gap-3 px-3 py-3', l.unavailable && 'bg-danger-100/60')}>
            <DishTile item={l.item} className="size-14 shrink-0 rounded-[14px]" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium">{pick(l.item, 'name')}</div>
              {l.mods.length > 0 && <div className="truncate text-[12px] text-copper-700">+ {l.mods.map((m) => pick(m, 'name')).join('، ')}</div>}
              {l.unavailable ? <div className="text-[12px] font-medium text-danger-600">{t('item_unavailable_line')}</div> : <div className="text-[13px] font-semibold num">{money(lineTotal(l), lang)}</div>}
            </div>
            {l.unavailable
              ? <button onClick={() => setCart(cart.filter((x) => x.key !== l.key))} className="press grid size-9 place-items-center rounded-full bg-danger-600 text-white"><Trash2 className="size-4" /></button>
              : <div className="flex items-center gap-1 rounded-full bg-black/[.05] p-0.5">
                  <button onClick={() => setCart(l.qty <= 1 ? cart.filter((x) => x.key !== l.key) : cart.map((x) => x.key === l.key ? { ...x, qty: x.qty - 1 } : x))} className="press grid size-8 place-items-center rounded-full bg-white">{l.qty <= 1 ? <Trash2 className="size-3.5 text-danger-600" /> : <Minus className="size-4" />}</button>
                  <span className="w-6 text-center text-[15px] font-semibold num">{l.qty}</span>
                  <button onClick={() => setCart(cart.map((x) => x.key === l.key ? { ...x, qty: x.qty + 1 } : x))} className="press grid size-8 place-items-center rounded-full bg-white"><Plus className="size-4" /></button>
                </div>}
          </div>
        ))}
      </div>
      {blocked && <div className="flex items-start gap-2 rounded-2xl bg-danger-100 p-3.5 text-[14px] text-danger-600"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><div><div className="font-semibold">ITEM_UNAVAILABLE</div>{t('ntf_remove_unavailable')}</div></div>}
      <textarea value={orderNote} onChange={(e) => setOrderNote(e.target.value)} rows={2} placeholder={t('notes_kitchen_ph')} className="w-full rounded-2xl bg-white p-3.5 text-[15px] outline-none focus:ring-2 focus:ring-copper-500/30" />
      <div className="ios-group text-[15px]">
        {tableLabel && <div className="flex justify-between px-4 py-3"><span className="text-ink-500">{t('delivered_to')}</span><span className="inline-flex items-center gap-1.5 font-medium"><CheckCircle2 className="size-4 text-success-600" />{tableLabel}</span></div>}
        <div className="flex justify-between px-4 py-3"><span className="text-ink-500">{t('subtotal')}</span><span className="num">{money(sub, lang)}</span></div>
        <div className="flex justify-between px-4 py-3"><span className="text-ink-500">{t('vat')}</span><span className="num">{money(sub * 0.15, lang)}</span></div>
        <div className="flex justify-between px-4 py-3 text-[17px] font-semibold"><span>{t('total')}</span><span className="num">{money(sub * 1.15, lang)}</span></div>
      </div>
      <Cta onClick={onSubmit} loading={sending} disabled={blocked}>{t('place_order')}</Cta>
    </div>
  )
}

/**
 * Submit with automatic retries (up to 3, 2 s apart) for connection failures; the cart is never cleared on failure.
 * Returns the order or null. Lines that are out of stock get flagged (ITEM_UNAVAILABLE).
 */
export async function submitOrder(token: string, cart: GLine[], note: string, onUnavailable: (ids: string[]) => void, t: (k: string) => string) {
  const payload = { client_ref: uid(), notes: note || null, items: cart.map((l) => ({ menu_item_id: l.item.id, qty: l.qty, modifier_ids: l.mods.map((m) => m.id), notes: l.notes || null })) }
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { data, error } = await supabase.rpc('wl_place_order', { p_token: token, p: payload })
    if (!error) return data as any
    const msg = error.message || ''
    if (/item_unavailable|out_of_stock/.test(msg)) {
      const m = msg.match(/item_unavailable:([0-9a-f-]{36})/)
      const { data: menu } = await supabase.rpc('wl_menu', { p_token: token })
      const ok = new Set(((menu as any)?.items || []).map((i: any) => i.id))
      const bad = cart.filter((l) => !ok.has(l.item.id) || l.item.id === m?.[1]).map((l) => l.key)
      onUnavailable(bad.length ? bad : cart.map((l) => l.key).slice(0, 1))
      haptic(60); return null
    }
    if (!/fetch|network|timeout|Failed/i.test(msg) || attempt === 3) {
      toast.error(/fetch|network|timeout|Failed/i.test(msg) ? t('ntf_kitchen_connection') : t(errKey(error))); return null
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  return null
}

// ---------- order + waiter tracking ----------
const orderStep = (s: string) => (s === 'pending' || s === 'confirmed' ? 0 : s === 'preparing' ? 1 : s === 'ready' ? 2 : 3)
export function OrderCard({ o, onRate, onCancel, onReorder }: { o: GOrder; onRate?: () => void; onCancel?: () => void; onReorder?: () => void }) {
  const { t, lang } = useI18n()
  const cancelled = o.status === 'cancelled'
  const done = ['served', 'completed'].includes(o.status)
  return (
    <div className={cx('ios-card p-4', !done && !cancelled && 'ring-2 ring-copper-500/25')}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] text-ink-500">{t('order_ref')}</div>
          <div className="text-[19px] font-bold tracking-tight num">{o.number}</div>
        </div>
        <span className={cx('rounded-full px-3 py-1 text-[12px] font-semibold', cancelled ? 'bg-danger-100 text-danger-600' : done ? 'bg-success-100 text-success-600' : 'bg-blush-100 text-copper-700')}>{t(`gst_${o.status}`)}</span>
      </div>
      {!cancelled && <div className="mt-4"><Tracker active={orderStep(o.status)} steps={[
        { label: t('gst_received'), icon: ConciergeBell }, { label: t('gst_preparing'), icon: ChefHat }, { label: t('gst_ready'), icon: PackageCheck }, { label: t('gst_delivered'), icon: CheckCircle2 },
      ]} /></div>}
      {cancelled && o.decline_reason && <div className="mt-3 rounded-xl bg-danger-100/60 p-2.5 text-[13px] text-danger-600">{o.decline_reason}</div>}
      <div className="mt-3 text-[13px] text-ink-500">{o.items?.map((i) => `${i.qty}× ${lang === 'ar' ? i.name_ar : i.name_en}`).join(' · ')}</div>
      <div className="mt-3 flex items-center justify-between border-t hairline pt-3">
        <span className="text-[15px] font-semibold num">{money(o.total, lang)} <span className="text-[12px] font-normal text-ink-400">· {fmtTime(o.created_at, lang)}</span></span>
        <div className="flex gap-2">
          {o.status === 'pending' && onCancel && <button onClick={onCancel} className="press rounded-full bg-black/[.05] px-3.5 py-1.5 text-[13px] font-medium">{t('cancel')}</button>}
          {done && onRate && <button onClick={onRate} className="press inline-flex items-center gap-1 rounded-full bg-black/[.05] px-3.5 py-1.5 text-[13px] font-medium"><Star className="size-3.5" />{t('rate')}</button>}
          {(done || cancelled) && onReorder && <button onClick={onReorder} className="press inline-flex items-center gap-1 rounded-full bg-ink-900 px-3.5 py-1.5 text-[13px] font-medium text-white"><RotateCcw className="size-3.5" />{t('reorder')}</button>}
        </div>
      </div>
    </div>
  )
}

const wrStep = (s: string) => (s === 'requested' || s === 'accepted' ? 0 : s === 'on_the_way' ? 1 : 2)
export function WaiterCall({ wr, onCall, onCancel, busy }: { wr: GWaiter; onCall: () => void; onCancel: (id: string) => void; busy: boolean }) {
  const { t, lang } = useI18n()
  const active = wr && ['requested', 'accepted', 'on_the_way'].includes(wr.status)
  if (!active) return (
    <button onClick={onCall} disabled={busy} className="press revolut-hero flex w-full items-center gap-4 rounded-[24px] p-4 text-start text-white disabled:opacity-60">
      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/12 ring-1 ring-white/20"><Hand className="size-7 text-copper-300" /></span>
      <span className="flex-1"><span className="block text-[17px] font-semibold">{t('call_waiter')}</span><span className="block text-[13px] text-white/65">{wr?.status === 'completed' ? t('call_again_hint') : t('call_waiter_hint')}</span></span>
      {busy ? <span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <ConciergeBell className="size-5 text-white/70" />}
    </button>
  )
  return (
    <div className="anim-pop ios-card overflow-hidden">
      <div className="revolut-hero px-4 pb-4 pt-3.5 text-white">
        <div className="flex items-center justify-between">
          <div><div className="text-[12px] text-white/60">{t('waiter_call')}</div><div className="text-[18px] font-bold num">{wr!.number}</div></div>
          <button onClick={() => onCancel(wr!.id)} className="press inline-flex items-center gap-1 rounded-full bg-white/12 px-3 py-1.5 text-[12px] font-medium"><X className="size-3.5" />{t('cancel')}</button>
        </div>
        <div className="mt-2 text-[14px] text-white/80">{wr!.status === 'on_the_way' ? `${t('waiter_on_way')}${wr!.waiter ? ` — ${wr!.waiter}` : ''}` : t('ntf_waiter_wait')}</div>
      </div>
      <div className="px-4 py-4"><Tracker accent="green" active={wrStep(wr!.status)} steps={[
        { label: t('wr_requested'), icon: Hand, time: fmtTime(wr!.created_at, lang) }, { label: t('wr_on_the_way'), icon: Footprints, time: wr!.accepted_at ? fmtTime(wr!.accepted_at, lang) : undefined }, { label: t('wr_completed'), icon: CheckCircle2 },
      ]} /></div>
    </div>
  )
}

export function PlacedSheet({ order, onClose }: { order: { number: string } | null; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Sheet open={!!order} onClose={onClose} footer={<Cta onClick={onClose}>{t('track_order')}</Cta>}>
      <div className="flex flex-col items-center py-6 text-center">
        <SuccessMark />
        <div className="mt-5 text-[24px] font-bold tracking-tight">{t('ntf_order_placed')}</div>
        <div className="mt-2 max-w-xs text-[15px] text-ink-500">{t('ntf_order_placed_body')}</div>
        <div className="mt-5 rounded-2xl bg-white px-5 py-3"><div className="text-[12px] text-ink-500">{t('order_ref')}</div><div className="text-[22px] font-bold tracking-wide num">{order?.number}</div></div>
      </div>
    </Sheet>
  )
}

export function RateSheet({ order, onClose, onSubmit }: { order: GOrder | null; onClose: () => void; onSubmit: (r: number, c: string) => Promise<void> }) {
  const { t } = useI18n()
  const [r, setR] = useState(5)
  const [c, setC] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={!!order} onClose={onClose} title={`${t('rate')} · ${order?.number || ''}`} footer={<Cta loading={busy} onClick={async () => { setBusy(true); await onSubmit(r, c); setBusy(false) }}>{t('send')}</Cta>}>
      <div className="flex justify-center gap-2 py-4">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => { haptic(); setR(n) }} className="press"><Star className={cx('size-10 transition', n <= r ? 'fill-copper-500 text-copper-500' : 'text-ink-300')} /></button>)}
      </div>
      <textarea value={c} onChange={(e) => setC(e.target.value)} rows={3} placeholder={t('feedback_ph')} className="w-full rounded-2xl bg-white p-3.5 text-[15px] outline-none" />
    </Sheet>
  )
}

export function ErrorState({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      <div className="grid size-16 place-items-center rounded-full bg-danger-100 text-danger-600"><AlertTriangle className="size-7" /></div>
      <div className="mt-4 text-[17px] font-semibold">{text}</div>
      <button onClick={onRetry} className="press mt-4 inline-flex items-center gap-2 rounded-full bg-ink-900 px-5 py-2.5 text-[15px] font-medium text-white"><RefreshCw className="size-4" />{t('retry')}</button>
    </div>
  )
}

/** Floating cart pill shown above the dock. */
export function CartPill({ count, total, onClick, bottom = 'bottom-28', className }: { count: number; total: number; onClick: () => void; bottom?: string; className?: string }) {
  const { t, lang } = useI18n()
  const prev = useRef(count)
  const [bump, setBump] = useState(false)
  useEffect(() => { if (count > prev.current) { setBump(true); const x = setTimeout(() => setBump(false), 350); return () => clearTimeout(x) } prev.current = count }, [count])
  useEffect(() => { prev.current = count })
  if (!count) return null
  return (
    <div className={cx('fixed inset-x-0 z-20 mx-auto max-w-md px-4', bottom, className)}>
      <button onClick={onClick} className={cx('press anim-pop flex h-14 w-full items-center justify-between rounded-2xl bg-ink-900 px-4 text-white shadow-[var(--shadow-pop)]', bump && 'scale-[1.03]')}>
        <span className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-full brand-gradient text-[14px] font-bold num">{count}</span><span className="text-[15px] font-semibold">{t('view_cart')}</span></span>
        <span className="text-[16px] font-semibold num">{money(total * 1.15, lang)}</span>
      </button>
    </div>
  )
}

/**
 * Live tracking on the menu screen: every open order and the open waiter call, as compact progress rows that update in
 * real time, so guests keep browsing while they follow their order. Zone and table are never shown to the guest.
 */
export function LiveStrip({ orders, wr, onCall, onCancelWr, busy, onOpen }: { orders: GOrder[]; wr: GWaiter; onCall: () => void; onCancelWr: (id: string) => void; busy: boolean; onOpen?: () => void }) {
  const { t, lang } = useI18n()
  const open = orders.filter((o) => !['served', 'completed', 'cancelled'].includes(o.status))
  const callOpen = !!wr && ['requested', 'accepted', 'on_the_way'].includes(wr.status)
  const steps = [t('gst_received'), t('gst_preparing'), t('gst_ready'), t('gst_delivered')]
  const prev = useRef<Record<string, string>>({})
  useEffect(() => {
    open.forEach((o) => { const p = prev.current[o.id]; if (p && p !== o.status) { haptic(40); bell(o.status === 'ready' ? 'urgent' : 'soft'); toast.success(`${o.number} · ${t(`gst_${o.status}`)}`) } })
    prev.current = Object.fromEntries(orders.map((o) => [o.id, o.status]))
  }, [orders]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-2 px-4 pb-3">
      {open.map((o) => {
        const at = orderStep(o.status)
        return (
          <button key={o.id} onClick={onOpen} className="press anim-pop block w-full overflow-hidden rounded-[22px] bg-ink-900 p-3.5 text-start text-white shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-3">
              <span className={cx('grid size-10 shrink-0 place-items-center rounded-2xl', o.status === 'ready' ? 'bg-success-600' : 'brand-gradient')}>
                {o.status === 'ready' ? <PackageCheck className="size-5" /> : at === 1 ? <ChefHat className="size-5 animate-pulse" /> : <ConciergeBell className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2"><span className="text-[15px] font-semibold">{t(`gst_${o.status}`)}</span><span className="text-[12px] text-white/55 num">{o.number} · {fmtTime(o.created_at, lang)}</span></div>
                <div className="truncate text-[12px] text-white/60">{o.items?.map((i) => `${i.qty}× ${lang === 'ar' ? i.name_ar : i.name_en}`).join(' · ')}</div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {steps.map((l, i) => (
                <div key={i}>
                  <div className={cx('h-1.5 overflow-hidden rounded-full', i < at ? 'bg-copper-400' : 'bg-white/15')}>{i === at && <div className="h-full w-1/2 animate-[track-run_1.4s_ease-in-out_infinite] rounded-full bg-copper-400" />}</div>
                  <div className={cx('mt-1 truncate text-[10px]', i <= at ? 'text-white/85' : 'text-white/35')}>{l}</div>
                </div>
              ))}
            </div>
          </button>
        )
      })}
      {callOpen ? (
        <div className="anim-pop flex items-center gap-3 rounded-[22px] bg-white p-3 shadow-[0_1px_2px_rgb(0,0,0,.05)] ring-1 ring-copper-200">
          <span className="relative grid size-10 shrink-0 place-items-center rounded-full brand-gradient text-white"><span className="ring-pulse absolute inset-0 rounded-full bg-copper-500/30" /><Hand className="relative size-5" /></span>
          <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">{wr!.status === 'on_the_way' ? t('waiter_on_way') : t('wr_requested')}</div><div className="truncate text-[12px] text-ink-500">{wr!.status === 'on_the_way' ? wr!.waiter || '' : t('ntf_waiter_wait')}</div></div>
          {wr!.status === 'requested' && <button onClick={() => onCancelWr(wr!.id)} className="press rounded-full bg-black/[.05] px-3 py-1.5 text-[12px] font-medium">{t('cancel')}</button>}
        </div>
      ) : (
        <button onClick={onCall} disabled={busy} className="press flex w-full items-center gap-3 rounded-[22px] bg-white p-3 text-start shadow-[0_1px_2px_rgb(0,0,0,.05)] disabled:opacity-60">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blush-100 text-copper-600"><Hand className="size-5" /></span>
          <span className="flex-1 text-[14px] font-semibold">{t('call_waiter')}</span>
          {busy ? <span className="size-4 animate-spin rounded-full border-2 border-ink-200 border-t-copper-500" /> : <ConciergeBell className="size-4 text-ink-400" />}
        </button>
      )}
    </div>
  )
}
