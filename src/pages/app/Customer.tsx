import { useState } from 'react'
import { toast } from 'sonner'
import { Home, UtensilsCrossed, ShoppingBag, CalendarHeart, Trash2, ChefHat, CheckCircle2, Clock, PackageCheck, Sparkles, FileText, ArrowLeft, RotateCcw, X } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime, haptic } from '../../lib/hooks'
import { money, fmtDateTime, fmtDate, uid, toLocalInput } from '../../lib/format'
import { MobileShell } from '../../layouts/MobileShell'
import { MenuPicker, QtyStepper, lineTotal, useMenu, type CartLine } from '../../components/MenuPicker'
import { DishTile } from '../../components/common'
import { Badge, Button, Empty, Field, Input, Modal, Select, Textarea, statusTone, cx } from '../../components/ui'

type Tab = 'home' | 'menu' | 'cart' | 'orders' | 'events'

export default function CustomerApp() {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const [tab, setTab] = useState<Tab>('home')
  const [cart, setCart] = useState<CartLine[]>([])
  const [orderType, setOrderType] = useState<'pickup' | 'delivery'>('pickup')
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [reqPkg, setReqPkg] = useState<string | null>(null)
  const { items, cats } = useMenu()
  const pkgs = useQuery<any[]>(() => supabase.from('packages').select('*').eq('active', true).order('price_per_person'))
  const total = cart.reduce((s, l) => s + lineTotal(l), 0)
  const count = cart.reduce((s, l) => s + l.qty, 0)
  const add = (l: Omit<CartLine, 'key'>) => { setCart((c) => [...c, { ...l, key: uid() }]); haptic(); toast.success(`+ ${pick(l.item, 'name')}`, { duration: 900 }) }

  const checkout = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('place_order', { p: {
      client_ref: uid(), order_type: orderType, delivery_address: orderType === 'delivery' ? address : null,
      items: cart.map((l) => ({ menu_item_id: l.item.id, qty: l.qty, modifier_ids: l.mods.map((m) => m.id), notes: l.notes || null })),
    } })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    setCart([]); setTab('orders'); toast.success(t('order_placed')); haptic(40)
  }

  return (
    <MobileShell title={`${t('greeting')}، ${profile?.full_name.split(' ')[0]}`} subtitle={t('app_tag')} tab={tab} onTab={setTab}
      tabs={[
        { key: 'home', label: t('home'), icon: Home },
        { key: 'menu', label: t('menu'), icon: UtensilsCrossed },
        { key: 'cart', label: t('cart'), icon: ShoppingBag, badge: count },
        { key: 'orders', label: t('my_orders'), icon: Clock },
        { key: 'events', label: t('my_events'), icon: CalendarHeart },
      ]}>
      {tab === 'home' && (
        <div className="space-y-6 pb-4">
          <div className="relative mx-4 mt-4 overflow-hidden rounded-3xl brand-gradient p-6 text-white shadow-[var(--shadow-glow)]">
            <Sparkles className="mb-3 size-6 text-white/80" />
            <h2 className="text-2xl font-semibold leading-snug">{t('hero_title')}</h2>
            <p className="mt-2 text-sm text-white/80">{t('hero_sub')}</p>
            <div className="mt-5 flex gap-2">
              <Button variant="light" size="sm" onClick={() => setTab('menu')}>{t('menu')}</Button>
              <Button variant="dark" size="sm" onClick={() => setReqPkg('')}>{t('request_event')}</Button>
            </div>
            <div className="pointer-events-none absolute -bottom-14 -end-10 size-44 rounded-full border-[18px] border-white/10" />
          </div>
          <section>
            <div className="mb-3 flex items-center justify-between px-4"><h3 className="font-semibold">{t('featured')}</h3><button onClick={() => setTab('menu')} className="text-xs text-copper-700">{t('all')}</button></div>
            <div className="flex gap-3 overflow-x-auto px-4 no-scrollbar">
              {items.filter((i) => i.featured).map((i) => (
                <button key={i.id} onClick={() => add({ item: i, qty: 1, mods: [], notes: '' })} className="w-40 shrink-0 overflow-hidden rounded-2xl bg-white text-start shadow-[var(--shadow-card)] active:scale-[.98] transition">
                  <DishTile item={i} icon={cats.find((c) => c.id === i.category_id)?.icon} className="h-28 w-full" />
                  <div className="p-3"><div className="line-clamp-1 text-sm font-medium">{pick(i, 'name')}</div><div className="mt-1 text-sm font-semibold text-copper-700 num">{money(i.price, lang)}</div></div>
                </button>
              ))}
            </div>
          </section>
          <section className="px-4">
            <h3 className="mb-3 font-semibold">{t('packages_title')}</h3>
            <div className="space-y-3">
              {(pkgs.data || []).map((p) => (
                <div key={p.id} className="flex items-center gap-4 rounded-2xl bg-ink-900 p-4 text-white">
                  <div className="grid size-14 shrink-0 place-items-center rounded-2xl brand-gradient"><PackageCheck className="size-6" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{pick(p, 'name')}</div>
                    <div className="line-clamp-1 text-xs text-white/55">{pick(p, 'desc')}</div>
                    <div className="mt-1 text-sm num text-copper-300">{money(p.price_per_person, lang)} <span className="text-white/45">/ {t('per_person')}</span></div>
                  </div>
                  <button onClick={() => setReqPkg(p.id)} className="grid size-9 place-items-center rounded-full bg-white/10"><ArrowLeft className="size-4 ltr:rotate-180" /></button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'menu' && <MenuPicker variant="grid" onAdd={add} />}

      {tab === 'cart' && (
        <div className="space-y-3 p-4">
          {cart.length === 0 ? <Empty icon={<ShoppingBag className="size-6" />} text={t('your_cart_empty')} /> : <>
            {cart.map((l) => (
              <div key={l.key} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-[var(--shadow-card)]">
                <DishTile item={l.item} className="size-16 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{pick(l.item, 'name')}</div>
                  {l.mods.length > 0 && <div className="truncate text-xs text-copper-700">+ {l.mods.map((m) => pick(m, 'name')).join('، ')}</div>}
                  <div className="mt-2 flex items-center justify-between"><QtyStepper qty={l.qty} onChange={(n) => setCart(n < 1 ? cart.filter((x) => x.key !== l.key) : cart.map((x) => x.key === l.key ? { ...x, qty: n } : x))} /><span className="text-sm font-semibold num">{money(lineTotal(l), lang)}</span></div>
                </div>
                <button onClick={() => setCart(cart.filter((x) => x.key !== l.key))} className="self-start text-ink-300"><Trash2 className="size-4" /></button>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2">
              {(['pickup', 'delivery'] as const).map((k) => (
                <button key={k} onClick={() => setOrderType(k)} className={cx('h-12 rounded-xl border text-sm font-medium', orderType === k ? 'border-copper-500 bg-blush-100 text-copper-700' : 'border-ink-200 bg-white')}>{t(`ot_${k}`)}</button>
              ))}
            </div>
            {orderType === 'delivery' && <Field label={t('address')}><Input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>}
            <div className="rounded-2xl bg-white p-4 text-sm shadow-[var(--shadow-card)]">
              <div className="flex justify-between py-1"><span className="text-ink-500">{t('subtotal')}</span><span className="num">{money(total, lang)}</span></div>
              <div className="flex justify-between py-1"><span className="text-ink-500">{t('vat')}</span><span className="num">{money(total * 0.15, lang)}</span></div>
              <div className="mt-1 flex justify-between border-t border-ink-100 pt-2 text-base font-semibold"><span>{t('total')}</span><span className="num">{money(total * 1.15, lang)}</span></div>
            </div>
            <Button size="xl" className="w-full" loading={busy} onClick={checkout} disabled={orderType === 'delivery' && !address}>{t('checkout')}</Button>
          </>}
        </div>
      )}

      {tab === 'orders' && <CustomerOrders onReorder={(lines) => { setCart(lines); setTab('cart') }} />}
      {tab === 'events' && <CustomerEvents onRequest={() => setReqPkg('')} />}
      <RequestEvent pkgId={reqPkg} onClose={() => setReqPkg(null)} onDone={() => { setReqPkg(null); setTab('events') }} />
    </MobileShell>
  )
}

const steps = ['pending', 'confirmed', 'preparing', 'ready', 'completed'] as const
function CustomerOrders({ onReorder }: { onReorder: (l: CartLine[]) => void }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const { items } = useMenu()
  const q = useQuery<any[]>(() => supabase.from('orders').select('id, number, status, total, order_type, created_at, order_items(menu_item_id, name_ar, name_en, qty)').eq('customer_id', profile!.id).order('created_at', { ascending: false }).limit(20))
  useRealtime(['orders'], () => q.refetch(), 'cust')
  const icon = [Clock, CheckCircle2, ChefHat, PackageCheck, CheckCircle2]
  return (
    <div className="space-y-3 p-4">
      {(q.data || []).map((o) => {
        const idx = o.status === 'served' ? 4 : steps.indexOf(o.status)
        const active = !['completed', 'cancelled', 'served'].includes(o.status)
        return (
          <div key={o.id} className={cx('rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]', active && 'ring-2 ring-copper-500/30')}>
            <div className="flex items-center justify-between">
              <div><div className="font-semibold num">{o.number}</div><div className="text-xs text-ink-500">{fmtDateTime(o.created_at, lang)} · {t(`ot_${o.order_type}`)}</div></div>
              <Badge tone={statusTone(o.status)} dot>{t(`st_${o.status}`)}</Badge>
            </div>
            {o.status !== 'cancelled' && (
              <div className="mt-4 flex items-center">
                {steps.map((s, i) => {
                  const I = icon[i]; const on = i <= idx
                  return (
                    <div key={s} className="flex flex-1 items-center last:flex-none">
                      <div className={cx('grid size-8 place-items-center rounded-full transition', on ? 'brand-gradient text-white' : 'bg-ink-100 text-ink-300', i === idx && active && 'animate-[var(--animate-pulse-ring)]')}><I className="size-4" /></div>
                      {i < steps.length - 1 && <div className={cx('mx-1 h-0.5 flex-1 rounded', i < idx ? 'bg-copper-500' : 'bg-ink-100')} />}
                    </div>
                  )
                })}
              </div>
            )}
            <div className="mt-3 text-xs text-ink-500">{o.order_items.map((i: any) => `${i.qty}× ${lang === 'ar' ? i.name_ar : i.name_en}`).join('، ')}</div>
            <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3">
              <span className="font-semibold num">{money(o.total, lang)}</span>
              <div className="flex gap-2">
                {o.status === 'pending' && <Button size="sm" variant="outline" icon={<X className="size-4" />} onClick={async () => { const { error } = await supabase.rpc('set_order_status', { p_order: o.id, p_status: 'cancelled' }); if (error) toast.error(t(errKey(error))); q.refetch() }}>{t('cancel')}</Button>}
                {!active && <Button size="sm" variant="outline" icon={<RotateCcw className="size-4" />} onClick={() => onReorder(o.order_items.map((x: any) => ({ key: uid(), item: items.find((m) => m.id === x.menu_item_id)!, qty: x.qty, mods: [], notes: '' })).filter((l: CartLine) => l.item))}>{t('reorder')}</Button>}
              </div>
            </div>
          </div>
        )
      })}
      {q.data?.length === 0 && <Empty text={t('empty')} />}
    </div>
  )
}

function CustomerEvents({ onRequest }: { onRequest: () => void }) {
  const { t, lang } = useI18n()
  const ev = useQuery<any[]>(() => supabase.from('events').select('id, number, title, starts_at, guests, status, packages(name_ar, name_en), quotes(id, number, status, total)').order('starts_at', { ascending: false }))
  const inv = useQuery<any[]>(() => supabase.from('invoices').select('id, number, total, paid, status, issued_at').order('issued_at', { ascending: false }).limit(20))
  const accept = async (id: string) => { const { error } = await supabase.rpc('accept_quote', { p_quote: id }); if (error) toast.error(t(errKey(error))); else { toast.success(t('quote_accepted')); ev.refetch(); inv.refetch() } }
  return (
    <div className="space-y-5 p-4">
      <Button className="w-full" size="lg" icon={<CalendarHeart className="size-5" />} onClick={onRequest}>{t('request_event')}</Button>
      <div className="space-y-3">
        {(ev.data || []).map((e) => (
          <div key={e.id} className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-start justify-between gap-2"><div><div className="font-semibold">{e.title}</div><div className="text-xs text-ink-500">{fmtDateTime(e.starts_at, lang)} · {e.guests} {t('guests')}</div></div><Badge tone={statusTone(e.status)}>{t(`ev_${e.status}`)}</Badge></div>
            {e.quotes?.filter((q: any) => q.status !== 'draft').map((q: any) => (
              <div key={q.id} className="mt-3 flex items-center justify-between rounded-xl bg-blush-50 p-3">
                <div className="text-sm"><div className="font-medium">{t('quote')} {q.number}</div><div className="num text-copper-700">{money(q.total, lang)}</div></div>
                {q.status === 'sent' ? <Button size="sm" onClick={() => accept(q.id)}>{t('accept_quote_client')}</Button> : <Badge tone={statusTone(q.status)}>{t(`q_${q.status}`)}</Badge>}
              </div>
            ))}
          </div>
        ))}
        {ev.data?.length === 0 && <Empty icon={<CalendarHeart className="size-6" />} />}
      </div>
      {(inv.data || []).length > 0 && <>
        <h3 className="font-semibold">{t('my_invoices')}</h3>
        {(inv.data || []).map((i) => (
          <a key={i.id} href={`/print/invoice/${i.id}`} target="_blank" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]">
            <FileText className="size-5 text-copper-600" /><div className="flex-1"><div className="text-sm font-medium num">{i.number}</div><div className="text-xs text-ink-500">{fmtDate(i.issued_at, lang)}</div></div>
            <div className="text-end"><div className="text-sm font-semibold num">{money(i.total, lang)}</div><Badge tone={statusTone(i.status)}>{t(`inv_${i.status}`)}</Badge></div>
          </a>
        ))}
      </>}
    </div>
  )
}

function RequestEvent({ pkgId, onClose, onDone }: { pkgId: string | null; onClose: () => void; onDone: () => void }) {
  const { t, pick, lang } = useI18n()
  const pkgs = useQuery<any[]>(() => supabase.from('packages').select('*').eq('active', true))
  const d = new Date(Date.now() + 7 * 864e5); d.setHours(19, 0, 0, 0)
  const [f, setF] = useState({ title: '', starts_at: toLocalInput(d), guests: 50, package_id: '', venue_text: '', service_style: 'buffet', notes: '' })
  const [busy, setBusy] = useState(false)
  if (pkgId === null) return null
  const pkg = (pkgs.data || []).find((p) => p.id === (f.package_id || pkgId))
  const submit = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('request_event', { p: { ...f, package_id: f.package_id || pkgId || null, starts_at: new Date(f.starts_at).toISOString() } })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('event_requested')); onDone()
  }
  return (
    <Modal open onClose={onClose} title={t('request_event')} footer={<Button size="lg" className="w-full" loading={busy} disabled={!f.title} onClick={submit}>{t('confirm')}</Button>}>
      <div className="space-y-4">
        <Field label={t('event')}><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="حفل عشاء، استقبال وفد…" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('starts_at')}><Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
          <Field label={t('guests')}><Input type="number" min={1} value={f.guests} onChange={(e) => setF({ ...f, guests: +e.target.value })} /></Field>
        </div>
        <Field label={t('package')}>
          <Select value={f.package_id || pkgId || ''} onChange={(e) => setF({ ...f, package_id: e.target.value })}>
            <option value="">—</option>{(pkgs.data || []).map((p) => <option key={p.id} value={p.id}>{pick(p, 'name')} · {money(p.price_per_person, lang)}</option>)}
          </Select>
        </Field>
        {pkg && <div className="rounded-xl bg-blush-50 p-3 text-sm">≈ <span className="font-semibold num">{money(pkg.price_per_person * f.guests, lang)}</span> <span className="text-ink-500">({f.guests} × {money(pkg.price_per_person, lang)})</span></div>}
        <Field label={t('venue')}><Input value={f.venue_text} onChange={(e) => setF({ ...f, venue_text: e.target.value })} /></Field>
        <Field label={t('service_style')}>
          <Select value={f.service_style} onChange={(e) => setF({ ...f, service_style: e.target.value })}><option value="buffet">بوفيه / Buffet</option><option value="plated">تقديم على الطاولة / Plated</option><option value="family">سفرة / Family style</option></Select>
        </Field>
        <Field label={t('notes')}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}
