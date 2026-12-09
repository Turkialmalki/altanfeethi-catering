import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  Home, UtensilsCrossed, ShoppingBag, CalendarHeart, Clock, PackageCheck, FileText, ArrowLeft, Nfc, QrCode, Plane, Crown, MapPin, Hand, Star, ChevronLeft, RotateCcw, Sparkles, Lock, CheckCircle2,
} from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime, haptic } from '../../lib/hooks'
import { money, fmtDateTime, fmtDate, toLocalInput, minsSince } from '../../lib/format'
import { MobileShell } from '../../layouts/MobileShell'
import { Sheet, Cta, Segmented } from '../../components/ios'
import { Badge, Button, Empty, Field, Input, Modal, Select, Textarea, statusTone, cx } from '../../components/ui'
import {
  useGuestMenu, useGuestState, MenuBrowser, CartView, OrderCard, WaiterCall, PlacedSheet, RateSheet, CartPill, LiveStrip, submitOrder, mergeLine, lineTotal,
  type GLine, type GOrder,
} from '../guest/shared'

type Tab = 'home' | 'menu' | 'cart' | 'orders' | 'events'
type Lounge = { checkin_id: string; checked_in_at: string; flight: string | null; client_id: string; client_name: string; fr_number: string | null; tier: string | null; lounge: { id: string; name_ar: string; name_en: string; provider: string }; terminal: { name_ar: string; name_en: string } }
type TableRef = { code: string; label: string; zone_ar: string; zone_en: string; token: string }

/** Member app: catering appears only after check-in; the table session is opened by tapping the NFC tag or scanning the QR code. */
export default function CustomerApp() {
  const { t, lang, pick } = useI18n()
  const [tab, setTab] = useState<Tab>('home')
  const lounge = useQuery<Lounge | null>(() => supabase.rpc('my_lounge'))
  const li = lounge.data
  const [table, setTable] = useState<TableRef | null>(() => { try { return JSON.parse(localStorage.getItem('member-table') || 'null') } catch { return null } })
  const [picker, setPicker] = useState(false)
  const [reqPkg, setReqPkg] = useState<string | null>(null)
  const token = li && table ? table.token : null
  const { state, reload, error: stErr } = useGuestState(token)
  const menu = useGuestMenu(token)
  const favs = useQuery<any[]>(() => supabase.from('favorites').select('menu_item_id, foodics_product_id'))
  const pkgs = useQuery<any[]>(() => supabase.from('packages').select('*').eq('active', true).order('price_per_person'))
  const [cart, setCart] = useState<GLine[]>([])
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [placed, setPlaced] = useState<{ number: string } | null>(null)
  const [wrBusy, setWrBusy] = useState(false)
  useRealtime(['orders', 'waiter_requests', 'checkins'], () => { reload(); lounge.refetch() }, 'member')
  useEffect(() => { if (stErr === 'err_session_expired' || stErr === 'err_not_checked_in') { setTable(null); localStorage.removeItem('member-table') } }, [stErr])
  useEffect(() => { if (lounge.data === null && !lounge.loading) { setTable(null); localStorage.removeItem('member-table') } }, [lounge.data, lounge.loading])

  const count = cart.reduce((s, l) => s + l.qty, 0)
  const total = cart.reduce((s, l) => s + lineTotal(l), 0)
  const favIds = (favs.data || []).map((f) => f.menu_item_id)
  const activeOrders = (state?.orders || []).filter((o) => !['served', 'completed', 'cancelled'].includes(o.status))

  const needTable = () => { if (!li) { toast.error(t('ntf_in_terminal')); return true } if (!table) { setPicker(true); return true } return false }
  const add = (l: Omit<GLine, 'key'>) => { setCart((c) => mergeLine(c, l)); haptic(); toast.success(`+ ${pick(l.item, 'name')}`, { duration: 900 }) }
  const send = async () => {
    if (!token) return
    setSending(true)
    const o = await submitOrder(token, cart, note, (keys) => { setCart((c) => c.map((l) => keys.includes(l.key) ? { ...l, unavailable: true } : l)); toast.error('ITEM_UNAVAILABLE', { description: t('ntf_remove_unavailable') }) }, t)
    setSending(false)
    if (!o) return
    setCart([]); setNote(''); setPlaced({ number: o.number }); haptic(40); reload(); menu.reload()
  }
  const call = async () => {
    if (needTable()) return
    setWrBusy(true)
    const { error } = await supabase.rpc('wl_call_waiter', { p_token: token })
    setWrBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('ntf_waiter_wait')); haptic(30); reload(); setTab('orders')
  }
  const cancelWr = async (id: string) => { const { error } = await supabase.rpc('wl_cancel_waiter', { p_token: token, p_id: id }); if (error) toast.error(t(errKey(error))); reload() }
  const openTable = (tr: TableRef) => {
    const changed = table && table.code !== tr.code
    setTable(tr); localStorage.setItem('member-table', JSON.stringify(tr)); setPicker(false); haptic(30)
    toast.success(t('seat_linked'), { description: changed ? t('seat_changed') : t('seat_linked_sub') })
    setTab('menu')
  }
  const reorderLines = (items: { menu_item_id?: string; name_ar: string; qty: number }[]) => {
    if (needTable()) return
    const lines: GLine[] = []
    items.forEach((x) => { const it = menu.items.find((m) => (x.menu_item_id ? m.id === x.menu_item_id : m.name_ar === x.name_ar)); if (it) lines.push({ key: `${it.id}-${Math.random()}`, item: it, qty: x.qty, mods: [], notes: '' }) })
    if (lines.length < items.length) toast.warning(t('reorder_some_unavailable'))
    if (lines.length) { setCart((c) => lines.reduce((a, l) => mergeLine(a, l), c)); setTab('cart') }
  }

  const tierColor = li?.tier === 'Platinum' ? 'from-[#e9e4df] to-[#a8a19b]' : li?.tier === 'Gold' ? 'from-[#f1d59a] to-[#b98a3a]' : 'from-[#d9d9d9] to-[#9a9a9a]'

  return (
    <MobileShell title={tab === 'home' ? `${t('greeting')}، ${li?.client_name?.split(' ')[0] || ''}` : t(tab === 'menu' ? 'menu' : tab === 'cart' ? 'cart' : tab === 'orders' ? 'my_orders' : 'my_events')}
      subtitle={table && li ? pick(li.lounge, 'name') : undefined} tab={tab} onTab={(x) => { if ((x === 'menu' || x === 'cart') && needTable()) return; setTab(x) }}
      tabs={[
        { key: 'home', label: t('home'), icon: Home },
        { key: 'menu', label: t('menu'), icon: li ? UtensilsCrossed : Lock },
        { key: 'cart', label: t('cart'), icon: ShoppingBag, badge: count },
        { key: 'orders', label: t('my_orders'), icon: Clock, badge: activeOrders.length || undefined },
        { key: 'events', label: t('my_events'), icon: CalendarHeart },
      ]}>
      {tab === 'home' && (
        <div className="space-y-6 pb-6">
          {li ? (
            <div className="px-4">
              {/* lounge pass — catering card (visible only when checked in) */}
              <div className="revolut-hero anim-pop relative overflow-hidden rounded-[30px] p-5 text-white">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-[12px] text-white/60"><span className="size-1.5 rounded-full bg-success-600 anim-ring" />{t('checked_in')} · {minsSince(li.checked_in_at)} {t('minutes')}</div>
                    <div className="mt-1 text-[20px] font-bold leading-tight">{pick(li.lounge, 'name')}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[13px] text-white/65"><MapPin className="size-3.5" />{pick(li.terminal, 'name')}</div>
                  </div>
                  <div className={cx('rounded-xl bg-gradient-to-br px-2.5 py-1 text-[11px] font-bold text-ink-900 shadow', tierColor)}><Crown className="me-1 inline size-3" />{li.tier || t('member')}</div>
                </div>
                <div className="mt-5 flex items-end justify-between">
                  <div><div className="text-[11px] text-white/50">{t('flight')}</div><div className="flex items-center gap-1.5 text-[15px] font-semibold"><Plane className="size-4 text-copper-300" />{li.flight || '—'}</div></div>
                  <div className="text-end"><div className="text-[11px] text-white/50">FR</div><div className="text-[15px] font-semibold tracking-wider num">{li.fr_number}</div></div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button onClick={() => (table ? setTab('menu') : setPicker(true))} className="press flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-semibold text-ink-900">
                    {table ? <><UtensilsCrossed className="size-5" />{t('order_food')}</> : <><Nfc className="size-5" />{t('tap_table')}</>}
                  </button>
                  <button onClick={call} disabled={wrBusy} className="press flex h-14 items-center justify-center gap-2 rounded-2xl bg-white/12 text-[15px] font-semibold ring-1 ring-white/20"><Hand className="size-5 text-copper-300" />{t('call_waiter')}</button>
                </div>
                {table && <button onClick={() => setPicker(true)} className="mt-3 flex w-full items-center justify-between rounded-2xl bg-black/20 px-3.5 py-2.5 text-[13px]"><span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-4 text-copper-300" />{t('seat_linked')}</span><span className="text-copper-300">{t('change')}</span></button>}
                <div className="pointer-events-none absolute -end-12 -top-12 size-44 rounded-full border border-copper-300/25" />
              </div>
            </div>
          ) : (
            <div className="px-4">
              <div className="ios-card flex items-center gap-4 p-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-blush-100 text-copper-600"><Plane className="size-6" /></span>
                <div><div className="text-[15px] font-semibold">{t('catering_after_checkin_title')}</div><div className="text-[13px] text-ink-500">{t('catering_after_checkin')}</div></div>
              </div>
            </div>
          )}

          {activeOrders[0] && (
            <div className="px-4"><div className="mb-2 px-1 text-[20px] font-bold tracking-tight">{t('live_now')}</div><OrderCard o={activeOrders[0]} /></div>
          )}
          {state?.waiter_request && ['requested', 'accepted', 'on_the_way'].includes(state.waiter_request.status) && (
            <div className="px-4"><WaiterCall wr={state.waiter_request} onCall={call} onCancel={cancelWr} busy={wrBusy} /></div>
          )}

          {li && table && favIds.length > 0 && (
            <section>
              <div className="mb-2 flex items-center justify-between px-5"><h3 className="text-[20px] font-bold tracking-tight">{t('favourites')}</h3><button onClick={() => setTab('menu')} className="text-[14px] text-copper-700">{t('all')}</button></div>
              <div className="flex gap-3 overflow-x-auto px-4 pb-1 no-scrollbar">
                {menu.items.filter((i) => favIds.includes(i.id)).map((i) => (
                  <button key={i.id} onClick={() => add({ item: i, qty: 1, mods: [], notes: '' })} className="press ios-card w-36 shrink-0 p-3 text-start">
                    <div className="grid size-10 place-items-center rounded-xl bg-blush-100 text-copper-600"><Star className="size-5 fill-current" /></div>
                    <div className="mt-2 line-clamp-1 text-[14px] font-semibold">{pick(i, 'name')}</div>
                    <div className="text-[13px] text-ink-500 num">{money(i.price, lang)}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="px-4">
            <h3 className="mb-2 px-1 text-[20px] font-bold tracking-tight">{t('packages_title')}</h3>
            <div className="ios-group">
              {(pkgs.data || []).map((p) => (
                <button key={p.id} onClick={() => setReqPkg(p.id)} className="press flex w-full items-center gap-3 px-4 py-3 text-start">
                  <span className="grid size-11 shrink-0 place-items-center rounded-[12px] brand-gradient text-white"><PackageCheck className="size-5" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{pick(p, 'name')}</span><span className="block text-[13px] text-ink-500 num">{money(p.price_per_person, lang)} / {t('per_person')}</span></span>
                  <ChevronLeft className="size-4 text-ink-300 ltr:rotate-180" />
                </button>
              ))}
            </div>
            <button onClick={() => setReqPkg('')} className="press mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-ink-900 py-3.5 text-[15px] font-semibold text-white"><Sparkles className="size-4 text-copper-300" />{t('request_event')}</button>
          </section>
        </div>
      )}

      {tab === 'menu' && token && <LiveStrip orders={state?.orders || []} wr={state?.waiter_request || null} onCall={call} onCancelWr={cancelWr} busy={wrBusy} onOpen={() => setTab('orders')} />}
      {tab === 'menu' && token && <MenuBrowser items={menu.items} cats={menu.cats} loading={menu.loading} error={menu.error} onRetry={menu.reload} onAdd={add} favourites={favIds} />}
      {tab === 'menu' && token && <CartPill count={count} total={total} onClick={() => setTab('cart')} />}
      {tab === 'cart' && <CartView cart={cart} setCart={setCart} onSubmit={send} sending={sending} tableLabel={table ? t('your_seat') : ''} orderNote={note} setOrderNote={setNote} />}
      {tab === 'orders' && <MemberOrders token={token} state={state} onCall={call} onCancelWr={cancelWr} wrBusy={wrBusy} reload={reload} onReorder={reorderLines} />}
      {tab === 'events' && <CustomerEvents onRequest={() => setReqPkg('')} />}
      <TablePicker open={picker} onClose={() => setPicker(false)} onOpen={openTable} />
      <PlacedSheet order={placed} onClose={() => { setPlaced(null); setTab('menu') }} />
      <RequestEvent pkgId={reqPkg} onClose={() => setReqPkg(null)} onDone={() => { setReqPkg(null); setTab('events') }} />
    </MobileShell>
  )
}

/** Tap the table's NFC tag (simulated with the lounge's tables) or scan its QR code instead. */
function TablePicker({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: (t: TableRef) => void }) {
  const { t, lang } = useI18n()
  const [mode, setMode] = useState<'nfc' | 'qr'>('nfc')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const tables = useQuery<any[]>(() => supabase.rpc('lounge_tables'), [open])
  const go = async (c: string) => {
    setBusy(c)
    const { data, error } = await supabase.rpc('member_session', { p_code: c })
    if (error) { setBusy(null); haptic(80); const k = errKey(error); return toast.error(k === 'err_table_not_found' ? t('ntf_table_not_recognized') : t(k)) }
    const { data: info } = await supabase.rpc('table_info', { p_code: c })
    setBusy(null)
    onOpen({ code: (info as any).code, label: (info as any).label, zone_ar: (info as any).zone.name_ar, zone_en: (info as any).zone.name_en, token: (data as any).token })
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('choose_table')}>
      <Segmented value={mode} onChange={setMode} items={[{ value: 'nfc', label: <span className="inline-flex items-center gap-1.5"><Nfc className="size-4" />NFC</span> }, { value: 'qr', label: <span className="inline-flex items-center gap-1.5"><QrCode className="size-4" />{t('scan_qr_instead')}</span> }]} />
      {mode === 'nfc' ? (
        <div className="mt-4">
          <div className="mb-4 flex flex-col items-center py-3 text-center">
            <div className="relative grid size-24 place-items-center rounded-full bg-white shadow-[var(--shadow-card)]"><span className="absolute inset-0 rounded-full anim-ring" /><Nfc className="size-10 text-copper-600" /></div>
            <div className="mt-3 text-[15px] font-semibold">{t('hold_near_tag')}</div>
            <div className="text-[13px] text-ink-500">{t('nfc_demo_hint')}</div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(tables.data || []).map((x) => (
              <button key={x.code} onClick={() => go(x.code)} className={cx('press flex flex-col items-center rounded-2xl bg-white py-3 shadow-[0_1px_2px_rgb(0,0,0,.05)]', busy === x.code && 'ring-2 ring-copper-500')}>
                <span className="text-[19px] font-bold">{x.label}</span><span className="max-w-full truncate px-1 text-[10px] text-ink-500">{(lang === 'ar' ? x.zone_ar : x.zone_en).split('—')[0]}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          <div className="grid aspect-square place-items-center rounded-[28px] bg-ink-900 text-white/70"><div className="grid size-48 place-items-center rounded-3xl border-2 border-dashed border-copper-400/70"><QrCode className="size-14" /></div></div>
          <div className="text-center text-[13px] text-ink-500">{t('qr_manual_hint')}</div>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ruh-a2 · fdx-9a71c3" dir="ltr" className="h-12 w-full rounded-xl bg-white px-4 text-center text-[16px] tracking-wide outline-none focus:ring-2 focus:ring-copper-500/30" />
          <Cta onClick={() => go(code.trim())} loading={!!busy} disabled={!code.trim()}>{t('open_table')}</Cta>
        </div>
      )}
    </Sheet>
  )
}

function MemberOrders({ token, state, onCall, onCancelWr, wrBusy, reload, onReorder }: { token: string | null; state: any; onCall: () => void; onCancelWr: (id: string) => void; wrBusy: boolean; reload: () => void; onReorder: (items: any[]) => void }) {
  const { t, lang } = useI18n()
  const [seg, setSeg] = useState<'now' | 'history'>('now')
  const [rate, setRate] = useState<GOrder | null>(null)
  const hist = useQuery<any[]>(() => supabase.from('orders').select('id, number, status, total, created_at, rating, foodics_id, table_label, lounge_id, order_items(menu_item_id, name_ar, name_en, qty, status)').in('status', ['served', 'completed', 'cancelled']).order('created_at', { ascending: false }).limit(25))
  return (
    <div className="space-y-3 px-4 pb-6">
      <Segmented value={seg} onChange={setSeg} items={[{ value: 'now', label: t('this_visit') }, { value: 'history', label: t('history') }]} />
      {seg === 'now' ? <>
        {token ? <WaiterCall wr={state?.waiter_request || null} onCall={onCall} onCancel={onCancelWr} busy={wrBusy} /> : <div className="ios-card p-4 text-center text-[14px] text-ink-500">{t('choose_table_first')}</div>}
        {(state?.orders || []).map((o: GOrder) => <OrderCard key={o.id} o={o} onCancel={async () => { await supabase.rpc('wl_cancel_order', { p_token: token, p_order: o.id }); reload() }} onRate={() => setRate(o)} onReorder={() => onReorder(o.items)} />)}
        {state && state.orders.length === 0 && <div className="py-6 text-center text-[14px] text-ink-400">{t('no_orders_yet')}</div>}
      </> : (
        <div className="ios-group">
          {(hist.data || []).map((o) => (
            <div key={o.id} className="flex items-center gap-3 px-4 py-3">
              <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', o.status === 'cancelled' ? 'bg-danger-100 text-danger-600' : 'bg-success-100 text-success-600')}><PackageCheck className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[15px] font-medium num">{o.number}{o.foodics_id && <span className="rounded bg-black/[.06] px-1.5 text-[10px] font-medium text-ink-500">Foodics</span>}</div>
                <div className="truncate text-[12px] text-ink-500">{fmtDateTime(o.created_at, lang)} · {o.order_items.map((i: any) => `${i.qty}× ${lang === 'ar' ? i.name_ar : i.name_en}`).join('، ')}</div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="text-[14px] font-semibold num">{money(o.total, lang)}</span>
                <div className="flex gap-1">
                  {o.status !== 'cancelled' && (o.rating ? <span className="inline-flex items-center gap-0.5 text-[12px] text-copper-600"><Star className="size-3 fill-current" />{o.rating}</span>
                    : <button onClick={() => setRate({ id: o.id, number: o.number } as GOrder)} className="press rounded-full bg-black/[.05] px-2 py-0.5 text-[11px]">{t('rate')}</button>)}
                  <button onClick={() => onReorder(o.order_items)} className="press grid size-6 place-items-center rounded-full bg-ink-900 text-white"><RotateCcw className="size-3" /></button>
                </div>
              </div>
            </div>
          ))}
          {hist.data?.length === 0 && <div className="p-6 text-center text-[14px] text-ink-400">{t('empty')}</div>}
        </div>
      )}
      <RateSheet order={rate} onClose={() => setRate(null)} onSubmit={async (r, c) => {
        const { error } = await supabase.rpc('rate_order', { p_order: rate!.id, p_rating: r, p_comment: c })
        if (error) toast.error(t(errKey(error))); else { toast.success(t('thanks_rating')); setRate(null); hist.refetch() }
      }} />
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
