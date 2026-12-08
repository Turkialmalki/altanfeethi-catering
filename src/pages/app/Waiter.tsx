import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { Inbox, PlusCircle, ListChecks, ShoppingBag, Trash2, Send, CloudOff, RefreshCw, CheckCheck, Receipt, Hand, Footprints, CheckCircle2, ScanLine, KeyRound, ShieldCheck, Crown, Clock, UserRound, ChefHat, BellRing, MapPin, Camera } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime, useOnline, haptic, useNow, beep } from '../../lib/hooks'
import { money, minsSince, uid, fmtTime } from '../../lib/format'
import { queue, type QueuedOrder } from '../../lib/offlineQueue'
import { MobileShell } from '../../layouts/MobileShell'
import { MenuPicker, QtyStepper, lineTotal, mergeLine, type CartLine } from '../../components/MenuPicker'
import { Sheet, Segmented, Cta } from '../../components/ios'
import { Field, Modal, Select, cx, Button } from '../../components/ui'

type Tab = 'inbox' | 'new' | 'cart' | 'mine'
type Shift = { on_shift: boolean; shift: { starts_at: string; ends_at: string } | null; next: { starts_at: string; ends_at: string } | null; zones: { id: string; name_ar: string; name_en: string; lounge_ar: string; lounge_en: string; tables: { id: string; label: string; seats: number; code: string }[] | null }[] }
type Guest = { client_id: string; name: string; fr_number: string; tier: string | null; member: boolean; method: 'qr' | 'fr' }

/** Waiter device: inbox of new orders and waiter calls for my zones during my shift, then take orders at the table after verifying the guest. */
export default function WaiterApp() {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const online = useOnline()
  const [tab, setTab] = useState<Tab>('inbox')
  const [cart, setCart] = useState<CartLine[]>([])
  const [table, setTable] = useState<{ id: string; label: string; zone: string } | null>(null)
  const [guest, setGuest] = useState<Guest | null>(null)
  const [verifyFor, setVerifyFor] = useState<{ id: string; label: string; zone: string } | null>(null)
  const [orderNotes, setOrderNotes] = useState('')
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState<QueuedOrder[]>(queue.list())
  const shift = useQuery<Shift>(() => supabase.rpc('my_shift'))
  const zoneIds = (shift.data?.zones || []).map((z) => z.id)
  const inbox = useInbox(zoneIds, profile!.id)

  useEffect(() => {
    const h = () => setPending(queue.list())
    window.addEventListener('queue-changed', h)
    return () => window.removeEventListener('queue-changed', h)
  }, [])
  useEffect(() => { if (online) queue.flush().then((n) => n && toast.success(`${t('synced')} (${n})`)) }, [online]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = cart.reduce((s, l) => s + lineTotal(l), 0)
  const count = cart.reduce((s, l) => s + l.qty, 0)

  const send = async () => {
    if (!cart.length || !table || !guest) return
    const payload = {
      client_ref: uid(), table_id: table.id, client_id: guest.client_id, verified_by: guest.method, guests: 1, order_type: 'dine_in', notes: orderNotes || null,
      items: cart.map((l) => ({ menu_item_id: l.item.id, qty: l.qty, modifier_ids: l.mods.map((m) => m.id), notes: l.notes || null })),
    }
    setSending(true)
    const reset = () => { setCart([]); setOrderNotes(''); setGuest(null); setTable(null); setTab('mine'); haptic(30) }
    if (!navigator.onLine) { queue.add({ client_ref: payload.client_ref, payload, created_at: new Date().toISOString() }); toast.warning(t('pending_sync')); reset(); setSending(false); return }
    const { error } = await supabase.rpc('place_order', { p: payload })
    setSending(false)
    if (error) {
      if (/fetch|network/i.test(error.message)) { queue.add({ client_ref: payload.client_ref, payload, created_at: new Date().toISOString() }); toast.warning(t('pending_sync')); reset() }
      else toast.error(/item_unavailable|out_of_stock/.test(error.message) ? `ITEM_UNAVAILABLE — ${t('ntf_remove_unavailable')}` : t(errKey(error)))
      return
    }
    toast.success(t('order_sent')); reset()
  }

  const sh = shift.data
  const banner = (
    <div className={cx('flex items-center gap-3 rounded-2xl px-4 py-3', sh?.on_shift ? 'revolut-hero text-white' : 'bg-white')}>
      <span className={cx('grid size-10 place-items-center rounded-xl', sh?.on_shift ? 'bg-white/12' : 'bg-blush-100 text-copper-600')}><Clock className="size-5" /></span>
      <div className="min-w-0 flex-1">
        {sh?.on_shift ? <>
          <div className="flex items-center gap-1.5 text-[13px] text-white/70"><span className="size-1.5 rounded-full bg-success-600 anim-ring" />{t('on_shift')} · {t('until')} {fmtTime(sh.shift!.ends_at, lang)}</div>
          <div className="truncate text-[15px] font-semibold">{sh.zones.map((z) => pick(z, 'name').split('—')[0].trim()).join(' · ')}</div>
        </> : <>
          <div className="text-[15px] font-semibold">{t('off_shift')}</div>
          <div className="text-[13px] text-ink-500">{sh?.next ? `${t('next_shift')}: ${new Date(sh.next.starts_at).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' })}` : t('no_shift_assigned')}</div>
        </>}
      </div>
      {sh?.on_shift && <span className="text-end"><span className="block text-[22px] font-bold leading-none num">{inbox.newCount}</span><span className="text-[11px] text-white/60">{t('new_requests')}</span></span>}
    </div>
  )

  return (
    <MobileShell title={tab === 'inbox' ? t('requests') : tab === 'new' ? t('new_order') : tab === 'cart' ? t('cart') : t('my_tables')} subtitle={profile?.full_name}
      tab={tab} onTab={setTab}
      tabs={[
        { key: 'inbox', label: t('requests'), icon: Inbox, badge: inbox.newCount || undefined },
        { key: 'new', label: t('new_order'), icon: PlusCircle },
        { key: 'cart', label: t('cart'), icon: ShoppingBag, badge: count },
        { key: 'mine', label: t('my_tables'), icon: ListChecks, badge: pending.length || undefined },
      ]}
      headerExtra={tab === 'inbox' ? banner : (tab === 'new' || tab === 'cart') && table && guest ? (
        <div className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-[0_1px_2px_rgb(0,0,0,.05)]">
          <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-[16px] font-bold text-white">{table.label}</span>
          <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 truncate text-[15px] font-semibold">{guest.name}{guest.tier && <Crown className="size-3.5 text-copper-500" />}</div><div className="truncate text-[12px] text-ink-500">{table.zone} · {guest.fr_number}</div></div>
          <span className="inline-flex items-center gap-1 rounded-full bg-success-100 px-2 py-1 text-[11px] font-medium text-success-600"><ShieldCheck className="size-3.5" />{guest.method === 'qr' ? 'QR' : 'FR'}</span>
          <button onClick={() => { setGuest(null); setTable(null); setCart([]) }} className="text-[12px] text-copper-700">{t('change')}</button>
        </div>
      ) : undefined}>
      <IncomingCall inbox={inbox} />
      {tab === 'inbox' && <InboxView inbox={inbox} onShift={!!sh?.on_shift} />}

      {tab === 'new' && (!table || !guest ? (
        <div className="space-y-4 px-4 pb-6">
          <div className="text-[15px] text-ink-500">{t('pick_table_verify')}</div>
          {(sh?.zones || []).map((z) => (
            <section key={z.id}>
              <div className="mb-2 px-1 text-[13px] font-medium uppercase tracking-wide text-ink-500">{pick(z, 'name')}</div>
              <div className="grid grid-cols-4 gap-2">
                {(z.tables || []).map((tb) => {
                  const busy = inbox.tablesBusy.has(tb.id)
                  return (
                    <button key={tb.id} onClick={() => setVerifyFor({ id: tb.id, label: tb.label, zone: pick(z, 'name') })} className="press relative flex aspect-square flex-col items-center justify-center rounded-2xl bg-white shadow-[0_1px_2px_rgb(0,0,0,.05)]">
                      <span className="text-[22px] font-bold">{tb.label}</span><span className="text-[11px] text-ink-400 num">{tb.seats} <UserRound className="inline size-3" /></span>
                      {busy && <span className="absolute end-2 top-2 size-2 rounded-full bg-copper-500" />}
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
          {!sh?.zones?.length && <div className="ios-card p-6 text-center text-[14px] text-ink-500">{t('no_zones_now')}</div>}
        </div>
      ) : (
        <>
          <MenuPicker onAdd={(l) => { setCart((c) => mergeLine(c, l)); toast.success(`+ ${lang === 'ar' ? l.item.name_ar : l.item.name_en}`, { duration: 900 }) }} />
          {count > 0 && (
            <div className="fixed inset-x-0 bottom-28 z-20 mx-auto max-w-md px-4 sm:absolute">
              <button onClick={() => setTab('cart')} className="press anim-pop flex h-14 w-full items-center justify-between rounded-2xl bg-ink-900 px-5 text-white shadow-[var(--shadow-pop)]">
                <span className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-full brand-gradient text-sm num">{count}</span>{t('view_cart')}</span>
                <span className="font-semibold num">{money(total * 1.15, lang)}</span>
              </button>
            </div>
          )}
        </>
      ))}

      {tab === 'cart' && (
        <div className="space-y-3 px-4 pb-6">
          {cart.length === 0 ? <div className="py-16 text-center text-[15px] text-ink-400">{t('your_cart_empty')}</div> : <>
            <div className="ios-group">
              {cart.map((l) => (
                <div key={l.key} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-medium">{lang === 'ar' ? l.item.name_ar : l.item.name_en}</div>
                    {l.mods.length > 0 && <div className="truncate text-[12px] text-copper-700">+ {l.mods.map((m) => (lang === 'ar' ? m.name_ar : m.name_en)).join('، ')}</div>}
                    <div className="text-[13px] font-semibold num">{money(lineTotal(l), lang)}</div>
                  </div>
                  <QtyStepper qty={l.qty} onChange={(n) => setCart(n < 1 ? cart.filter((x) => x.key !== l.key) : cart.map((x) => x.key === l.key ? { ...x, qty: n } : x))} />
                  <button onClick={() => setCart(cart.filter((x) => x.key !== l.key))} className="text-ink-300"><Trash2 className="size-4" /></button>
                </div>
              ))}
            </div>
            <textarea value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} rows={2} placeholder={t('notes_kitchen_ph')} className="w-full rounded-2xl bg-white p-3.5 text-[15px] outline-none" />
            <div className="ios-group text-[15px]">
              <div className="flex justify-between px-4 py-3"><span className="text-ink-500">{t('subtotal')}</span><span className="num">{money(total, lang)}</span></div>
              <div className="flex justify-between px-4 py-3"><span className="text-ink-500">{t('vat')}</span><span className="num">{money(total * 0.15, lang)}</span></div>
              <div className="flex justify-between px-4 py-3 text-[17px] font-semibold"><span>{t('total')}</span><span className="num">{money(total * 1.15, lang)}</span></div>
            </div>
            {!guest && <div className="rounded-2xl bg-warning-100 p-3 text-[14px] text-warning-600">{t('verify_before_order')}</div>}
            <Cta onClick={send} loading={sending} disabled={!guest || !table} icon={<Send className="size-5 flip-rtl" />}>{t('send_kitchen')}</Cta>
          </>}
        </div>
      )}

      {tab === 'mine' && <MyOrders pending={pending} />}
      <VerifyGuest table={verifyFor} onClose={() => setVerifyFor(null)} onVerified={(g) => { setTable(verifyFor); setGuest(g); setVerifyFor(null); setTab('new'); haptic(30) }} />
    </MobileShell>
  )
}

/** Orders and waiter calls of my zones (unaccepted, or accepted by me). Beeps on every new one. */
function useInbox(zoneIds: string[], me: string) {
  const key = zoneIds.join(',')
  const calls = useQuery<any[]>(() => zoneIds.length ? supabase.from('waiter_requests').select('id, number, status, created_at, accepted_by, accepted_at, reminded_at, zone_id, table_id, routed_to, dining_tables(label), zones(name_ar, name_en), clients(name)')
    .in('zone_id', zoneIds).in('status', ['requested', 'accepted', 'on_the_way']).order('created_at') : Promise.resolve({ data: [], error: null }) as any, [key])
  const orders = useQuery<any[]>(() => zoneIds.length ? supabase.from('orders').select('id, number, status, created_at, assigned_to, table_id, table_label, source, total, zones(name_ar, name_en), clients(name), order_items(qty, status, name_ar, name_en)')
    .in('zone_id', zoneIds).not('status', 'in', '(served,completed,cancelled)').order('created_at') : Promise.resolve({ data: [], error: null }) as any, [key])
  useRealtime(['waiter_requests', 'orders', 'order_items'], () => { calls.refetch(); orders.refetch() }, 'inbox')
  const myCalls = (calls.data || []).filter((c) => c.status === 'requested' || c.accepted_by === me)
  const myOrders = (orders.data || []).filter((o) => !o.assigned_to || o.assigned_to === me)
  const newCount = myCalls.filter((c) => c.status === 'requested').length + myOrders.filter((o) => !o.assigned_to).length
  const seen = useRef<number | null>(null)
  useEffect(() => { if (seen.current !== null && newCount > seen.current) { beep(); haptic(80) } seen.current = newCount }, [newCount])
  const tablesBusy = new Set<string>([...myCalls.map((c) => c.table_id), ...myOrders.map((o) => o.table_id)])
  return { calls: myCalls, orders: myOrders, newCount, tablesBusy, refetch: () => { calls.refetch(); orders.refetch() } }
}

function InboxView({ inbox, onShift }: { inbox: ReturnType<typeof useInbox>; onShift: boolean }) {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  useNow(15000)
  const run = async (fn: string, args: any) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) { haptic(80); toast.error(errKey(error) === 'err_already_taken' ? t('err_already_taken') : t(errKey(error))) } else haptic(25)
    inbox.refetch()
  }
  if (!onShift && !inbox.calls.length && !inbox.orders.length) return <div className="px-4"><div className="ios-card p-8 text-center"><BellRing className="mx-auto size-10 text-ink-300" /><div className="mt-3 text-[15px] font-semibold">{t('off_shift')}</div><div className="mt-1 text-[13px] text-ink-500">{t('off_shift_hint')}</div></div></div>
  return (
    <div className="space-y-3 px-4 pb-6">
      {inbox.calls.map((c) => {
        const mine = c.accepted_by === profile!.id
        return (
          <div key={c.id} className={cx('anim-pop overflow-hidden rounded-[22px]', c.status === 'requested' ? 'revolut-hero text-white' : 'ios-card')}>
            <div className="flex items-center gap-3 p-4">
              <span className={cx('grid size-14 shrink-0 place-items-center rounded-2xl text-[20px] font-bold', c.status === 'requested' ? 'bg-white/12 ring-1 ring-white/20' : 'bg-success-100 text-success-600')}>{c.dining_tables?.label}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[16px] font-semibold"><Hand className={cx('size-4', c.status === 'requested' ? 'text-copper-300' : 'text-success-600')} />{t('waiter_call')}{c.reminded_at && <span className="rounded-full bg-warning-600 px-1.5 text-[10px] text-white">{t('reminder')}</span>}</div>
                <div className={cx('truncate text-[13px]', c.status === 'requested' ? 'text-white/70' : 'text-ink-500')}>{c.clients?.name} · {pick(c.zones, 'name').split('—')[0]} · <span className="num">{c.number}</span></div>
              </div>
              <span className={cx('text-end text-[12px] num', c.status === 'requested' ? 'text-white/70' : 'text-ink-500')}><b className="block text-[20px] leading-none">{minsSince(c.created_at)}</b>{t('minutes')}</span>
            </div>
            <div className={cx('flex gap-2 px-4 pb-4')}>
              {c.status === 'requested' && <button onClick={() => run('accept_request', { p_kind: 'waiter_request', p_id: c.id })} className="press h-12 flex-1 rounded-2xl bg-white text-[15px] font-semibold text-ink-900">{t('accept')}</button>}
              {c.status === 'accepted' && mine && <button onClick={() => run('set_waiter_call_on_the_way', { p_id: c.id })} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-ink-900 text-[15px] font-semibold text-white"><Footprints className="size-5" />{t('wr_on_the_way')}</button>}
              {c.status === 'on_the_way' && mine && <button onClick={() => run('complete_waiter_request', { p_id: c.id })} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-success-600 text-[15px] font-semibold text-white"><CheckCircle2 className="size-5" />{t('wr_completed')}</button>}
            </div>
          </div>
        )
      })}
      {inbox.orders.map((o) => {
        const mine = o.assigned_to === profile!.id
        const items = o.order_items.reduce((s: number, i: any) => s + i.qty, 0)
        return (
          <div key={o.id} className={cx('anim-pop ios-card overflow-hidden', o.status === 'ready' && 'ring-2 ring-success-600')}>
            <div className="flex items-center gap-3 p-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink-900 text-[20px] font-bold text-white">{o.table_label}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[16px] font-semibold"><ChefHat className="size-4 text-copper-600" />{t('food_order')} <span className="text-[13px] font-normal text-ink-400 num">{o.number}</span></div>
                <div className="truncate text-[13px] text-ink-500">{o.clients?.name} · {pick(o.zones, 'name').split('—')[0]} · {items} {t('items')}</div>
              </div>
              <span className={cx('rounded-full px-2.5 py-1 text-[12px] font-semibold', o.status === 'ready' ? 'bg-success-100 text-success-600' : o.status === 'pending' ? 'bg-warning-100 text-warning-600' : 'bg-blush-100 text-copper-700')}>{t(`gst_${o.status}`)}</span>
            </div>
            <div className="px-4 pb-1 text-[13px] text-ink-500">{o.order_items.map((i: any) => `${i.qty}× ${lang === 'ar' ? i.name_ar : i.name_en}`).join(' · ')}</div>
            <div className="flex gap-2 p-4">
              {!o.assigned_to && <button onClick={() => run('accept_request', { p_kind: 'order', p_id: o.id })} className="press h-12 flex-1 rounded-2xl bg-ink-900 text-[15px] font-semibold text-white">{t('accept_order')}</button>}
              {mine && o.status === 'ready' && <button onClick={() => run('set_order_status', { p_order: o.id, p_status: 'served' })} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-success-600 text-[15px] font-semibold text-white"><CheckCheck className="size-5" />{t('mark_delivered')}</button>}
              {mine && o.status !== 'ready' && <div className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-black/[.04] text-[14px] text-ink-500"><ChefHat className="size-4" />{t('waiting_kitchen')}</div>}
            </div>
          </div>
        )
      })}
      {onShift && !inbox.calls.length && !inbox.orders.length && (
        <div className="ios-card flex flex-col items-center p-8 text-center"><CheckCircle2 className="size-10 text-success-600" /><div className="mt-3 text-[15px] font-semibold">{t('all_clear')}</div><div className="mt-1 text-[13px] text-ink-500">{t('all_clear_hint')}</div></div>
      )}
    </div>
  )
}

/** Scan the membership QR or enter the FR number; ordering stays blocked until it succeeds. */
function VerifyGuest({ table, onClose, onVerified }: { table: { id: string; label: string; zone: string } | null; onClose: () => void; onVerified: (g: Guest) => void }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<'qr' | 'fr'>('qr')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [cam, setCam] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { setValue(''); setErr(''); setMode('qr') }, [table?.id])
  useEffect(() => {
    if (!cam || !table) return
    let stream: MediaStream | null = null; let stop = false
    const Det = (window as any).BarcodeDetector
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (video.current) { video.current.srcObject = stream; await video.current.play() }
        if (!Det) return
        const det = new Det({ formats: ['qr_code'] })
        while (!stop) {
          const codes = await det.detect(video.current!).catch(() => [])
          if (codes[0]?.rawValue) { setValue(codes[0].rawValue); setCam(false); check('qr', codes[0].rawValue); break }
          await new Promise((r) => setTimeout(r, 300))
        }
      } catch { setCam(false); setErr(t('scan_failed_use_fr')); setMode('fr') }
    })()
    return () => { stop = true; stream?.getTracks().forEach((x) => x.stop()) }
  }, [cam, table?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const check = async (m: 'qr' | 'fr', v: string) => {
    if (!table) return
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('verify_guest', { p_table: table.id, p_method: m, p_value: m === 'fr' && /^\d+$/.test(v.trim()) ? `FR-${v.trim()}` : v })
    setBusy(false)
    if (error) { haptic(80); const k = errKey(error); setErr(t(k)); if (k === 'err_invalid_membership_qr') { setMode('fr'); setValue('') } return }
    onVerified(data as Guest)
  }
  return (
    <Sheet open={!!table} onClose={onClose} title={`${t('verify_guest')} · ${t('table')} ${table?.label || ''}`}>
      <Segmented value={mode} onChange={(m) => { setMode(m); setErr(''); setValue('') }} items={[{ value: 'qr', label: <span className="inline-flex items-center gap-1.5"><ScanLine className="size-4" />{t('membership_qr')}</span> }, { value: 'fr', label: <span className="inline-flex items-center gap-1.5"><KeyRound className="size-4" />{t('membership_id')}</span> }]} />
      {mode === 'qr' ? (
        <div className="mt-4 space-y-3">
          <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[24px] bg-ink-900">
            {cam ? <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" /> : <button onClick={() => setCam(true)} className="press flex flex-col items-center gap-2 text-white/80"><Camera className="size-10" /><span className="text-[14px]">{t('open_camera')}</span></button>}
            <div className="pointer-events-none absolute inset-8 rounded-3xl border-2 border-copper-400/80" />
          </div>
          <input value={value} onChange={(e) => setValue(e.target.value)} dir="ltr" placeholder="ALTANFEETHI:FR-100245" className="h-12 w-full rounded-xl bg-white px-4 text-center text-[15px] outline-none" />
          <Cta onClick={() => check('qr', value)} loading={busy} disabled={!value}>{t('verify')}</Cta>
          <button onClick={() => setMode('fr')} className="w-full text-center text-[14px] font-medium text-copper-700">{t('scan_failed_use_fr')}</button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div dir="ltr" className="flex h-16 items-center gap-2 rounded-2xl bg-white px-4"><span className="text-[20px] font-semibold text-ink-400">FR-</span>
            <input autoFocus inputMode="numeric" value={value.replace(/^FR-/i, '')} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && check('fr', value)} placeholder="100245" className="h-full flex-1 bg-transparent text-[24px] font-semibold tracking-widest outline-none num" /></div>
          <Cta onClick={() => check('fr', value)} loading={busy} disabled={value.length < 4}>{t('verify')}</Cta>
        </div>
      )}
      {err && <div className="mt-3 rounded-2xl bg-danger-100 p-3 text-center text-[14px] font-medium text-danger-600">{err}</div>}
      <div className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-ink-400"><MapPin className="size-3.5" />{table?.zone}</div>
    </Sheet>
  )
}

function MyOrders({ pending }: { pending: QueuedOrder[] }) {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  useNow(20000)
  const [invoiceFor, setInvoiceFor] = useState<any>(null)
  const q = useQuery<any[]>(() => supabase.from('orders').select('id, number, status, table_label, total, created_at, lounge_id, clients(name), order_items(id, name_ar, name_en, qty, status)')
    .or(`assigned_to.eq.${profile!.id},waiter_id.eq.${profile!.id}`).in('status', ['pending', 'confirmed', 'preparing', 'ready', 'served']).order('created_at', { ascending: false }).limit(30))
  useRealtime(['orders', 'order_items'], () => q.refetch(), 'waiter-mine')
  const call = async (fn: string, args: any) => { const { error } = await supabase.rpc(fn, args); if (error) toast.error(t(errKey(error))); else { haptic(); q.refetch() } }
  const sorted = useMemo(() => [...(q.data || [])].sort((a, b) => (a.status === 'ready' ? -1 : 0) - (b.status === 'ready' ? -1 : 0)), [q.data])
  return (
    <div className="space-y-3 px-4 pb-6">
      {pending.length > 0 && (
        <div className="rounded-2xl bg-warning-100 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[14px] font-medium text-warning-600"><CloudOff className="size-4" />{t('pending_sync')} ({pending.length})</div>
            <button onClick={() => queue.flush()} className="inline-flex items-center gap-1 text-xs font-medium text-warning-600"><RefreshCw className="size-3.5" />Sync</button>
          </div>
        </div>
      )}
      {sorted.map((o) => (
        <div key={o.id} className={cx('ios-card overflow-hidden', o.status === 'ready' && 'ring-2 ring-success-600')}>
          <div className="flex items-center gap-3 p-4">
            <span className="grid size-12 place-items-center rounded-xl bg-ink-900 text-[17px] font-bold text-white">{o.table_label}</span>
            <div className="min-w-0 flex-1"><div className="text-[15px] font-semibold">{o.clients?.name || '—'}</div><div className="text-[12px] text-ink-500 num">{o.number} · {minsSince(o.created_at)} {t('minutes')}</div></div>
            <span className={cx('rounded-full px-2.5 py-1 text-[12px] font-semibold', o.status === 'ready' ? 'bg-success-100 text-success-600' : o.status === 'served' ? 'bg-black/[.05] text-ink-500' : 'bg-blush-100 text-copper-700')}>{t(`gst_${o.status}`)}</span>
          </div>
          <div className="space-y-1 px-4 text-[14px]">{o.order_items.map((i: any) => <div key={i.id} className="flex justify-between"><span><span className="text-ink-400 num">{i.qty}×</span> {lang === 'ar' ? i.name_ar : i.name_en}</span><span className={cx('size-2 self-center rounded-full', i.status === 'ready' ? 'bg-success-600' : i.status === 'preparing' ? 'bg-warning-600 animate-pulse' : i.status === 'served' ? 'bg-ink-300' : 'bg-info-600')} /></div>)}</div>
          <div className="mt-3 flex items-center gap-2 border-t hairline p-3">
            <span className="me-auto ps-1 font-semibold num">{money(o.total, lang)}</span>
            {o.status === 'ready' && <Button size="sm" variant="success" icon={<CheckCheck className="size-4" />} onClick={() => call('set_order_status', { p_order: o.id, p_status: 'served' })}>{t('mark_delivered')}</Button>}
            {o.status === 'served' && !o.lounge_id && <Button size="sm" variant="dark" icon={<Receipt className="size-4" />} onClick={() => setInvoiceFor(o)}>{t('create_invoice')}</Button>}
          </div>
        </div>
      ))}
      {q.data?.length === 0 && pending.length === 0 && <div className="py-12 text-center text-[14px] text-ink-400">{t('empty')}</div>}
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

/**
 * Incoming waiter call, like a phone call: full screen, the table in large type, a repeating chime and vibration
 * until the waiter answers. "On my way" takes the call and tells the guest in one tap; "Later" leaves it in the inbox.
 */
function IncomingCall({ inbox }: { inbox: ReturnType<typeof useInbox> }) {
  const { t, pick } = useI18n()
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const call = inbox.calls.find((c) => c.status === 'requested' && !dismissed.has(c.id))
  const now = useNow(1000)
  useEffect(() => {
    if (!call) return
    const ring = () => { beep(); setTimeout(beep, 450); try { navigator.vibrate?.([220, 120, 220, 120, 220]) } catch { /* ignore */ } }
    ring()
    const x = setInterval(ring, 4000)
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification(`🛎️ ${t('waiter_call')} — ${call.dining_tables?.label ?? ''}`,
        { body: `${call.clients?.name ?? ''} · ${pick(call.zones, 'name')}`, tag: `call-${call.id}`, data: { link: '/app/waiter' } })).catch(() => {})
    }
    return () => clearInterval(x)
  }, [call?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!call) return null
  const secs = Math.max(0, Math.floor((now - new Date(call.created_at).getTime()) / 1000))
  const hide = () => setDismissed((d) => new Set(d).add(call.id))
  const go = async () => {
    setBusy(true)
    const a = await supabase.rpc('accept_request', { p_kind: 'waiter_request', p_id: call.id })
    if (a.error) {
      setBusy(false); hide()
      return toast.error(errKey(a.error) === 'err_already_taken' ? t('err_already_taken') : t(errKey(a.error)))
    }
    const b = await supabase.rpc('set_waiter_call_on_the_way', { p_id: call.id })
    setBusy(false); haptic(30)
    if (b.error) toast.error(t(errKey(b.error))); else toast.success(t('call_on_the_way_sent'))
    inbox.refetch()
  }
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-[radial-gradient(120%_80%_at_50%_0%,#3a2a24_0%,#1C252C_55%,#11171c_100%)] text-white anim-fade">
      <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1.25rem)] text-[13px] text-white/60">
        <span className="inline-flex items-center gap-2"><span className="size-2 animate-pulse rounded-full bg-copper-400" />{t('incoming_call')}</span>
        <span className="num">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="relative grid size-40 place-items-center">
          <span className="ring-pulse absolute inset-0 rounded-full bg-copper-500/25" />
          <span className="ring-pulse absolute inset-0 rounded-full bg-copper-500/20 [animation-delay:.6s]" />
          <span className="ring-pulse absolute inset-0 rounded-full bg-copper-500/15 [animation-delay:1.2s]" />
          <span className="relative grid size-28 place-items-center rounded-full brand-gradient shadow-[0_18px_50px_rgb(162_84_54/.55)]"><Hand className="bell-shake size-12" /></span>
        </div>
        <div className="mt-8 text-[15px] font-medium text-copper-300">{t('waiter_call')}</div>
        <div className="mt-1 text-[13px] uppercase tracking-[.2em] text-white/50">{t('table')}</div>
        <div className="text-[88px] font-bold leading-none tracking-tight">{call.dining_tables?.label}</div>
        <div className="mt-3 text-[17px] font-semibold">{call.clients?.name || t('guest')}</div>
        <div className="mt-1 text-[14px] text-white/55">{pick(call.zones, 'name')} · <span className="num">{call.number}</span></div>
      </div>
      <div className="space-y-3 px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <button disabled={busy} onClick={go} className="press flex h-[64px] w-full items-center justify-center gap-3 rounded-full bg-white text-[19px] font-bold text-ink-900 shadow-[0_12px_30px_rgb(0_0_0/.35)] disabled:opacity-70">
          <Footprints className="size-6 text-copper-600" />{t('call_go_now')}
        </button>
        <button onClick={hide} className="press h-12 w-full rounded-full text-[15px] font-medium text-white/60">{t('call_later')}</button>
      </div>
    </div>,
    document.body,
  )
}
