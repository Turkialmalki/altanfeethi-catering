import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { PlusCircle, ListChecks, ShoppingBag, Trash2, Send, CloudOff, RefreshCw, CheckCheck, Receipt, Users, Clock } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth, isManager } from '../../lib/auth'
import { useQuery, useRealtime, useOnline, haptic, useNow } from '../../lib/hooks'
import { money, minsSince, uid } from '../../lib/format'
import { queue, type QueuedOrder } from '../../lib/offlineQueue'
import { MobileShell } from '../../layouts/MobileShell'
import { MenuPicker, QtyStepper, lineTotal, type CartLine } from '../../components/MenuPicker'
import { Badge, Button, Empty, Field, Input, Modal, Select, statusTone, cx } from '../../components/ui'

type Tab = 'new' | 'cart' | 'orders'
const TABLES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'VIP-1', 'VIP-2', 'مجلس 1', 'مجلس 2']

export default function WaiterApp() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const online = useOnline()
  const [tab, setTab] = useState<Tab>('new')
  const [cart, setCart] = useState<CartLine[]>([])
  const [table, setTable] = useState('T1')
  const [guests, setGuests] = useState(2)
  const [eventId, setEventId] = useState('')
  const [orderNotes, setOrderNotes] = useState('')
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState<QueuedOrder[]>(queue.list())

  const events = useQuery<any[]>(() => supabase.from('events').select('id, title, starts_at').in('status', ['confirmed', 'in_progress']).order('starts_at').limit(20))
  useEffect(() => {
    const h = () => setPending(queue.list())
    window.addEventListener('queue-changed', h)
    return () => window.removeEventListener('queue-changed', h)
  }, [])
  useEffect(() => { if (online) queue.flush().then((n) => n && toast.success(`${t('synced')} (${n})`)) }, [online]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = cart.reduce((s, l) => s + lineTotal(l), 0)
  const count = cart.reduce((s, l) => s + l.qty, 0)

  const send = async () => {
    if (!cart.length) return
    const payload = {
      client_ref: uid(), table_label: eventId ? null : table, guests, event_id: eventId || null, order_type: eventId ? 'event' : 'dine_in', notes: orderNotes || null,
      items: cart.map((l) => ({ menu_item_id: l.item.id, qty: l.qty, modifier_ids: l.mods.map((m) => m.id), notes: l.notes || null })),
    }
    setSending(true)
    const reset = () => { setCart([]); setOrderNotes(''); setTab('orders'); haptic(30) }
    if (!navigator.onLine) {
      queue.add({ client_ref: payload.client_ref, payload, created_at: new Date().toISOString() })
      toast.warning(t('pending_sync')); reset(); setSending(false); return
    }
    const { error } = await supabase.rpc('place_order', { p: payload })
    setSending(false)
    if (error) {
      if (/fetch|network/i.test(error.message)) { queue.add({ client_ref: payload.client_ref, payload, created_at: new Date().toISOString() }); toast.warning(t('pending_sync')); reset() }
      else toast.error(t(errKey(error)))
      return
    }
    toast.success(t('order_sent')); reset()
  }

  return (
    <MobileShell
      title={t('nav_waiter')} subtitle={`${profile?.full_name} · ${t(`role_${profile?.role}`)}`}
      tab={tab} onTab={setTab}
      tabs={[
        { key: 'new', label: t('new_order'), icon: PlusCircle },
        { key: 'cart', label: t('cart'), icon: ShoppingBag, badge: count },
        { key: 'orders', label: t('my_orders'), icon: ListChecks, badge: pending.length || undefined },
      ]}
      headerExtra={tab !== 'orders' && (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <select value={eventId || table} onChange={(e) => { const v = e.target.value; if (events.data?.some((x) => x.id === v)) setEventId(v); else { setEventId(''); setTable(v) } }}
            className="glass h-11 rounded-xl px-3 text-sm text-white outline-none [&>option]:text-ink-900 [&>optgroup]:text-ink-900">
            <optgroup label={t('table')}>{TABLES.map((x) => <option key={x} value={x}>{t('table')} {x}</option>)}</optgroup>
            {(events.data || []).length > 0 && <optgroup label={t('events')}>{events.data!.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</optgroup>}
          </select>
          <div className="glass flex h-11 items-center gap-2 rounded-xl px-3 text-sm">
            <Users className="size-4 text-copper-300" />
            <button onClick={() => setGuests(Math.max(1, guests - 1))} className="px-1">−</button><span className="w-5 text-center num">{guests}</span><button onClick={() => setGuests(guests + 1)} className="px-1">+</button>
          </div>
        </div>
      )}>
      {tab === 'new' && (
        <>
          <MenuPicker onAdd={(l) => { setCart((c) => [...c, { ...l, key: uid() }]); toast.success(`+ ${lang === 'ar' ? l.item.name_ar : l.item.name_en}`, { duration: 900 }) }} />
          {count > 0 && (
            <div className="fixed inset-x-0 bottom-24 z-20 mx-auto max-w-md px-4">
              <button onClick={() => setTab('cart')} className="flex h-14 w-full items-center justify-between rounded-2xl bg-ink-900 px-5 text-white shadow-[var(--shadow-pop)] animate-[var(--animate-fade-up)]">
                <span className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full brand-gradient text-sm num">{count}</span>{t('cart')}</span>
                <span className="font-semibold num">{money(total * 1.15, lang)}</span>
              </button>
            </div>
          )}
        </>
      )}

      {tab === 'cart' && (
        <div className="space-y-3 p-4">
          {cart.length === 0 ? <Empty icon={<ShoppingBag className="size-6" />} text={t('your_cart_empty')} /> : <>
            {cart.map((l) => (
              <div key={l.key} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-[var(--shadow-card)]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{lang === 'ar' ? l.item.name_ar : l.item.name_en}</div>
                    {l.mods.length > 0 && <div className="text-xs text-copper-700">+ {l.mods.map((m) => (lang === 'ar' ? m.name_ar : m.name_en)).join('، ')}</div>}
                    {l.notes && <div className="text-xs text-ink-500">“{l.notes}”</div>}
                  </div>
                  <button onClick={() => setCart(cart.filter((x) => x.key !== l.key))} className="text-ink-400 hover:text-danger-600"><Trash2 className="size-4" /></button>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <QtyStepper qty={l.qty} onChange={(n) => setCart(n < 1 ? cart.filter((x) => x.key !== l.key) : cart.map((x) => x.key === l.key ? { ...x, qty: n } : x))} />
                  <span className="font-semibold num">{money(lineTotal(l), lang)}</span>
                </div>
              </div>
            ))}
            <Field label={t('notes')}><Input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="…" /></Field>
            <div className="rounded-2xl bg-white p-4 text-sm shadow-[var(--shadow-card)]">
              <div className="flex justify-between py-1"><span className="text-ink-500">{t('subtotal')}</span><span className="num">{money(total, lang)}</span></div>
              <div className="flex justify-between py-1"><span className="text-ink-500">{t('vat')}</span><span className="num">{money(total * 0.15, lang)}</span></div>
              <div className="mt-1 flex justify-between border-t border-ink-100 pt-2 text-base font-semibold"><span>{t('total')}</span><span className="num">{money(total * 1.15, lang)}</span></div>
            </div>
            <Button size="xl" className="w-full" loading={sending} icon={<Send className="size-5 flip-rtl" />} onClick={send}>{t('send_kitchen')}</Button>
          </>}
        </div>
      )}

      {tab === 'orders' && <MyOrders pending={pending} />}
    </MobileShell>
  )
}

function MyOrders({ pending }: { pending: QueuedOrder[] }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  useNow(20000)
  const [invoiceFor, setInvoiceFor] = useState<any>(null)
  const q = useQuery<any[]>(() => {
    let b = supabase.from('orders').select('id, number, status, table_label, total, created_at, event_id, events(title), order_items(id, name_ar, name_en, qty, status)')
      .in('status', ['confirmed', 'preparing', 'ready', 'served']).order('created_at', { ascending: false }).limit(30)
    if (!isManager(profile?.role)) b = b.eq('waiter_id', profile!.id)
    return b
  })
  useRealtime(['orders', 'order_items'], () => q.refetch(), 'waiter')
  const call = async (fn: string, args: any) => { const { error } = await supabase.rpc(fn, args); if (error) toast.error(t(errKey(error))); else { haptic(); q.refetch() } }
  const sorted = useMemo(() => [...(q.data || [])].sort((a, b) => (a.status === 'ready' ? -1 : 0) - (b.status === 'ready' ? -1 : 0)), [q.data])

  return (
    <div className="space-y-3 p-4">
      {pending.length > 0 && (
        <div className="rounded-2xl border border-warning-600/30 bg-warning-100 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-warning-600"><CloudOff className="size-4" />{t('pending_sync')} ({pending.length})</div>
            <button onClick={() => queue.flush()} className="inline-flex items-center gap-1 text-xs font-medium text-warning-600"><RefreshCw className="size-3.5" />Sync</button>
          </div>
          {pending.map((p) => <div key={p.client_ref} className="mt-2 text-xs text-ink-600">{p.payload.table_label || t('event')} · {p.payload.items.length} {t('items')}{p.error && <span className="text-danger-600"> — {p.error}</span>}</div>)}
        </div>
      )}
      {sorted.map((o) => (
        <div key={o.id} className={cx('overflow-hidden rounded-2xl border bg-white shadow-[var(--shadow-card)] animate-[var(--animate-fade-up)]', o.status === 'ready' ? 'border-success-600 ring-4 ring-success-600/10' : 'border-ink-100')}>
          <div className="flex items-center justify-between px-4 pt-4">
            <div>
              <div className="text-lg font-semibold">{o.table_label || o.events?.title}</div>
              <div className="flex items-center gap-1 text-xs text-ink-500 num"><Clock className="size-3" />{o.number} · {minsSince(o.created_at)} {t('minutes')}</div>
            </div>
            <Badge tone={statusTone(o.status)} dot>{t(`st_${o.status}`)}</Badge>
          </div>
          <div className="mt-3 space-y-1.5 px-4">
            {o.order_items.map((i: any) => (
              <div key={i.id} className="flex items-center justify-between text-sm">
                <span className={cx(i.status === 'cancelled' && 'line-through text-ink-400')}><span className="num text-ink-500">{i.qty}×</span> {lang === 'ar' ? i.name_ar : i.name_en}</span>
                <span className={cx('size-2 rounded-full', i.status === 'ready' ? 'bg-success-600' : i.status === 'preparing' ? 'bg-warning-600 animate-pulse' : i.status === 'served' ? 'bg-ink-300' : 'bg-info-600')} />
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-ink-100 p-3">
            <span className="me-auto ps-1 font-semibold num">{money(o.total, lang)}</span>
            {o.status === 'ready' && <Button size="sm" variant="success" icon={<CheckCheck className="size-4" />} onClick={() => call('set_order_status', { p_order: o.id, p_status: 'served' })}>{t('mark_served')}</Button>}
            {(o.status === 'served' || o.status === 'ready') && <Button size="sm" variant="dark" icon={<Receipt className="size-4" />} onClick={() => setInvoiceFor(o)}>{t('create_invoice')}</Button>}
          </div>
        </div>
      ))}
      {q.data?.length === 0 && pending.length === 0 && <Empty text={t('empty')} />}
      <CheckoutModal order={invoiceFor} onClose={() => { setInvoiceFor(null); q.refetch() }} />
    </div>
  )
}

export function CheckoutModal({ order, onClose }: { order: any; onClose: () => void }) {
  const { t, lang } = useI18n()
  const [method, setMethod] = useState('mada')
  const [busy, setBusy] = useState(false)
  if (!order) return null
  const go = async () => {
    setBusy(true)
    const { data: invId, error } = await supabase.rpc('create_invoice_from_order', { p_order: order.id })
    if (error) { setBusy(false); return toast.error(t(errKey(error))) }
    const { data: inv } = await supabase.from('invoices').select('total').eq('id', invId).single()
    const { error: e2 } = await supabase.rpc('record_payment', { p_invoice: invId, p_amount: inv!.total, p_method: method })
    setBusy(false)
    if (e2) return toast.error(t(errKey(e2)))
    toast.success(t('done'))
    window.open(`/print/invoice/${invId}`, '_blank')
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={`${t('invoice')} · ${order.number}`}
      footer={<Button size="lg" className="w-full" loading={busy} onClick={go}>{t('record_payment')} · {money(order.total, lang)}</Button>}>
      <Field label={t('method')}>
        <Select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="mada">مدى / mada</option><option value="card">Visa / Mastercard</option><option value="cash">نقداً / Cash</option><option value="bank_transfer">تحويل / Transfer</option>
        </Select>
      </Field>
    </Modal>
  )
}
