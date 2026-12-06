import { useMemo, useState } from 'react'
import { Plus, Minus, Search, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useI18n } from '../lib/i18n'
import { useQuery, useRealtime, haptic } from '../lib/hooks'
import { money } from '../lib/format'
import { Button, Modal, Textarea, cx, Skeleton } from './ui'
import { CatIcon, DishTile } from './common'

export type Mod = { id: string; name_ar: string; name_en: string; price_delta: number }
export type MenuItem = { id: string; category_id: string; name_ar: string; name_en: string; desc_ar: string | null; desc_en: string | null; price: number; station: string; available: boolean; featured: boolean; allergens: string[]; image_url: string | null; modifiers: Mod[] }
export type Cat = { id: string; name_ar: string; name_en: string; icon: string; sort: number }
export type CartLine = { key: string; item: MenuItem; qty: number; mods: Mod[]; notes: string }

/** Add a line to the cart, merging with an identical line (same item, modifiers and notes). */
export const mergeLine = (cart: CartLine[], l: Omit<CartLine, 'key'>): CartLine[] => {
  const sig = (x: Omit<CartLine, 'key'>) => `${x.item.id}|${x.mods.map((m) => m.id).sort().join(',')}|${x.notes || ''}`
  const i = cart.findIndex((x) => sig(x) === sig(l))
  if (i >= 0) return cart.map((x, j) => (j === i ? { ...x, qty: x.qty + l.qty } : x))
  return [...cart, { ...l, key: `${Date.now()}-${Math.random()}` }]
}

export const lineTotal = (l: CartLine) => (Number(l.item.price) + l.mods.reduce((s, m) => s + Number(m.price_delta), 0)) * l.qty

export function useMenu() {
  const cats = useQuery<Cat[]>(() => supabase.from('menu_categories').select('*').order('sort'))
  const items = useQuery<MenuItem[]>(() => supabase.from('menu_items').select('*, modifiers(*)').order('name_ar'))
  const avail = useQuery<{ menu_item_id: string; portions_left: number }[]>(() => supabase.rpc('menu_availability'))
  useRealtime(['inventory_items'], () => avail.refetch(), 'avail')
  const left = (id: string) => avail.data?.find((a) => a.menu_item_id === id)?.portions_left
  return { cats: cats.data || [], items: items.data || [], loading: cats.loading || items.loading, left }
}

/** Compact item picker used by waiter + customer apps. */
export function MenuPicker({ onAdd, variant = 'list' }: { onAdd: (l: Omit<CartLine, 'key'>) => void; variant?: 'list' | 'grid' }) {
  const { t, pick, lang } = useI18n()
  const { cats, items, loading, left } = useMenu()
  const soldOut = (i: MenuItem) => !i.available || left(i.id) === 0
  const StockTag = ({ i }: { i: MenuItem }) => {
    const n = left(i.id)
    if (n === undefined || n > 100) return null
    return <span className={cx('rounded-full px-2 py-0.5 text-[10px] font-medium num', n === 0 ? 'bg-danger-100 text-danger-600' : n <= 10 ? 'bg-warning-100 text-warning-600' : 'bg-success-100 text-success-600')}>{n === 0 ? t('sold_out') : `${t('left')} ${n}`}</span>
  }
  const [cat, setCat] = useState<string>('all')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<MenuItem | null>(null)
  const list = useMemo(() => items.filter((i) => (cat === 'all' || i.category_id === cat) && (!q || `${i.name_ar} ${i.name_en}`.toLowerCase().includes(q.toLowerCase()))), [items, cat, q])
  const catOf = (id: string) => cats.find((c) => c.id === id)

  return (
    <div>
      <div className="sticky top-0 z-10 space-y-3 bg-blush-50/95 px-4 pb-3 pt-4 backdrop-blur">
        <div className="relative">
          <Search className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-11 w-full rounded-full border border-ink-200 bg-white ps-10 pe-4 text-sm outline-none focus:border-copper-500" />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar">
          {[{ id: 'all', name_ar: 'الكل', name_en: 'All', icon: 'utensils' } as any, ...cats].map((c) => (
            <button key={c.id} onClick={() => setCat(c.id)}
              className={cx('flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition', cat === c.id ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 border border-ink-200')}>
              <CatIcon icon={c.icon} className="size-4" />{pick(c, 'name')}
            </button>
          ))}
        </div>
      </div>
      {loading ? <div className="space-y-3 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}</div> : (
        <div className={cx('px-4', variant === 'grid' ? 'grid grid-cols-2 gap-3' : 'space-y-2.5')}>
          {list.map((i) => variant === 'grid' ? (
            <button key={i.id} disabled={soldOut(i)} onClick={() => { haptic(); setSel(i) }}
              className="overflow-hidden rounded-2xl border border-ink-100 bg-white text-start shadow-[var(--shadow-card)] transition active:scale-[.98] disabled:opacity-40">
              <DishTile item={i} icon={catOf(i.category_id)?.icon} className="h-24 w-full" />
              <div className="p-3">
                <div className="flex items-center justify-between gap-1"><div className="line-clamp-1 text-sm font-medium">{pick(i, 'name')}</div><StockTag i={i} /></div>
                <div className="mt-1 flex items-center justify-between"><span className="text-sm font-semibold text-copper-700 num">{money(i.price, lang)}</span><span className="grid size-7 place-items-center rounded-full brand-gradient text-white"><Plus className="size-4" /></span></div>
              </div>
            </button>
          ) : (
            <button key={i.id} disabled={soldOut(i)} onClick={() => { haptic(); i.modifiers.length ? setSel(i) : onAdd({ item: i, qty: 1, mods: [], notes: '' }) }}
              className="flex w-full items-center gap-3 rounded-2xl border border-ink-100 bg-white p-2.5 text-start shadow-[var(--shadow-card)] transition active:scale-[.98] disabled:opacity-40">
              <DishTile item={i} icon={catOf(i.category_id)?.icon} className="size-14 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate text-sm font-medium">{pick(i, 'name')}</span><StockTag i={i} /></div>
                <div className="truncate text-xs text-ink-500">{i.available ? pick(i, 'desc') : t('unavailable')}</div>
                <div className="mt-0.5 text-sm font-semibold text-copper-700 num">{money(i.price, lang)}</div>
              </div>
              <span className="grid size-9 shrink-0 place-items-center rounded-full brand-gradient text-white"><Plus className="size-5" /></span>
            </button>
          ))}
        </div>
      )}
      <ItemSheet item={sel} onClose={() => setSel(null)} onAdd={(l) => { onAdd(l); setSel(null) }} />
    </div>
  )
}

function ItemSheet({ item, onClose, onAdd }: { item: MenuItem | null; onClose: () => void; onAdd: (l: Omit<CartLine, 'key'>) => void }) {
  const { t, pick, lang } = useI18n()
  const [qty, setQty] = useState(1)
  const [mods, setMods] = useState<Mod[]>([])
  const [notes, setNotes] = useState('')
  if (!item) return null
  const total = (Number(item.price) + mods.reduce((s, m) => s + Number(m.price_delta), 0)) * qty
  const close = () => { setQty(1); setMods([]); setNotes(''); onClose() }
  return (
    <Modal open={!!item} onClose={close} title={pick(item, 'name')}
      footer={<Button size="lg" className="w-full" onClick={() => { onAdd({ item, qty, mods, notes }); setQty(1); setMods([]); setNotes('') }}>{t('add_to_cart')} · {money(total, lang)}</Button>}>
      <DishTile item={item} className="mb-4 h-36 w-full rounded-2xl" />
      <p className="text-sm text-ink-500">{pick(item, 'desc')}</p>
      {item.allergens?.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{item.allergens.map((a) => <span key={a} className="rounded-full bg-warning-100 px-2 py-0.5 text-[11px] text-warning-600">{a}</span>)}</div>}
      {item.modifiers.length > 0 && <>
        <div className="mb-2 mt-5 text-sm font-semibold">{t('modifiers')}</div>
        <div className="space-y-2">
          {item.modifiers.map((m) => {
            const on = mods.some((x) => x.id === m.id)
            return (
              <button key={m.id} onClick={() => setMods(on ? mods.filter((x) => x.id !== m.id) : [...mods, m])}
                className={cx('flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm transition', on ? 'border-copper-500 bg-blush-50' : 'border-ink-200')}>
                <span className="flex items-center gap-2"><span className={cx('grid size-5 place-items-center rounded-md border', on ? 'border-copper-500 bg-copper-500 text-white' : 'border-ink-300')}>{on && <Check className="size-3.5" />}</span>{pick(m, 'name')}</span>
                {Number(m.price_delta) > 0 && <span className="text-ink-500 num">+{money(m.price_delta, lang)}</span>}
              </button>
            )
          })}
        </div>
      </>}
      <div className="mb-2 mt-5 text-sm font-semibold">{t('notes')}</div>
      <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="…" />
      <div className="mt-5 flex items-center justify-center gap-5">
        <button onClick={() => setQty(Math.max(1, qty - 1))} className="grid size-11 place-items-center rounded-full border border-ink-200"><Minus className="size-5" /></button>
        <span className="w-10 text-center text-2xl font-semibold num">{qty}</span>
        <button onClick={() => setQty(qty + 1)} className="grid size-11 place-items-center rounded-full brand-gradient text-white"><Plus className="size-5" /></button>
      </div>
    </Modal>
  )
}

export function QtyStepper({ qty, onChange }: { qty: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => onChange(qty - 1)} className="grid size-8 place-items-center rounded-full border border-ink-200 bg-white"><Minus className="size-4" /></button>
      <span className="w-6 text-center font-semibold num">{qty}</span>
      <button onClick={() => onChange(qty + 1)} className="grid size-8 place-items-center rounded-full bg-ink-900 text-white"><Plus className="size-4" /></button>
    </div>
  )
}
