import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { Inbox, PlusCircle, ListChecks, ShoppingBag, Trash2, Send, CloudOff, RefreshCw, CheckCheck, Receipt, Hand, Footprints, CheckCircle2, ScanLine, KeyRound, ShieldCheck, Crown, Clock, UserRound, ChefHat, BellRing, MapPin, Camera, ShieldOff, Timer, Hourglass, Utensils } from 'lucide-react'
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
import { enablePush, pushPermission, needsInstall } from '../../lib/push'
import { bell } from '../../lib/sound'

type Tab = 'inbox' | 'new' | 'cart' | 'mine'
type Shift = { on_shift: boolean; shift: { starts_at: string; ends_at: string } | null; next: { starts_at: string; ends_at: string } | null; zones: { id: string; name_ar: string; name_en: string; lounge_ar: string; lounge_en: string; tables: { id: string; label: string; seats: number; code: string }[] | null }[] }
type Guest = { client_id: string | null; name: string; fr_number: string; tier: string | null; member: boolean; method: 'qr' | 'fr' | 'bypass' }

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
      client_ref: uid(), table_id: table.id, client_id: guest.client_id, verified_by: guest.method, guest_name: guest.method === 'bypass' ? guest.name : undefined, guests: 1, order_type: 'dine_in', notes: orderNotes || null,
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
          <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 truncate text-[15px] font-semibold">{guest.name}{guest.tier && <Crown className="size-3.5 text-copper-500" />}</div><div className="truncate text-[12px] text-ink-500">{table.zone}{guest.fr_number ? ` · ${guest.fr_number}` : ''}</div></div>
          {guest.method === 'bypass'
            ? <span className="inline-flex items-center gap-1 rounded-full bg-warning-100 px-2 py-1 text-[11px] font-medium text-warning-600"><ShieldOff className="size-3.5" />{t('bypass_short')}</span>
            : <span className="inline-flex items-center gap-1 rounded-full bg-success-100 px-2 py-1 text-[11px] font-medium text-success-600"><ShieldCheck className="size-3.5" />{guest.method === 'qr' ? 'QR' : 'FR'}</span>}
          <button onClick={() => { setGuest(null); setTable(null); setCart([]) }} className="text-[12px] text-copper-700">{t('change')}</button>
        </div>
      ) : undefined}>
      <IncomingCall inbox={inbox} />
      <ReadyPickup inbox={inbox} />
      {tab === 'inbox' && <PushBanner />}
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
  const { t } = useI18n()
  const tRef = useRef(t); tRef.current = t
  const key = zoneIds.join(',')
  const calls = useQuery<any[]>(() => zoneIds.length ? supabase.from('waiter_requests').select('id, number, status, created_at, accepted_by, accepted_at, reminded_at, accept_late, zone_id, table_id, routed_to, dining_tables(label), zones(name_ar, name_en), clients(name)')
    .in('zone_id', zoneIds).in('status', ['requested', 'accepted', 'on_the_way']).order('created_at') : Promise.resolve({ data: [], error: null }) as any, [key])
  const orders = useQuery<any[]>(() => zoneIds.length ? supabase.from('orders').select('id, number, status, created_at, ready_at, assigned_to, table_id, table_label, source, total, guest_verified_by, zones(name_ar, name_en), clients(name), order_items(qty, status, name_ar, name_en)')
    .in('zone_id', zoneIds).not('status', 'in', '(served,completed,cancelled)').order('created_at') : Promise.resolve({ data: [], error: null }) as any, [key])
  useRealtime(['waiter_requests', 'orders', 'order_items'], () => { calls.refetch(); orders.refetch() }, 'inbox')
  const myCalls = (calls.data || []).filter((c) => c.status === 'requested' || c.accepted_by === me)
  const myOrders = (orders.data || []).filter((o) => !o.assigned_to || o.assigned_to === me)
  const newCount = myCalls.filter((c) => c.status === 'requested').length + myOrders.filter((o) => !o.assigned_to).length
  const seen = useRef<number | null>(null)
  useEffect(() => { if (seen.current !== null && newCount > seen.current) { beep(); haptic(80) } seen.current = newCount }, [newCount])
  // the kitchen set one of my orders to Ready: chime, vibrate and say which table
  const readySeen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!orders.data) return
    const ready = (orders.data as any[]).filter((o) => o.status === 'ready' && (o.assigned_to === me || !o.assigned_to))
    if (readySeen.current) {
      const fresh = ready.filter((o) => !readySeen.current!.has(o.id))
      if (fresh.length) {
        // orders nobody was notified about by name (unassigned) still get the bell here; assigned ones get the banner
        // the full-screen ReadyPickup rings for these
        void tRef
      }
    }
    readySeen.current = new Set(ready.map((o) => o.id))
  }, [orders.data, me])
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
      {inbox.calls.map((c) => <CallCard key={c.id} c={c} mine={c.accepted_by === profile!.id} run={run} />)}
      {inbox.orders.map((o) => {
        const mine = o.assigned_to === profile!.id
        const items = o.order_items.reduce((s: number, i: any) => s + i.qty, 0)
        return (
          <div key={o.id} className={cx('anim-pop ios-card overflow-hidden', o.status === 'ready' && 'ring-2 ring-success-600')}>
            <div className="flex items-center gap-3 p-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink-900 text-[20px] font-bold text-white">{o.table_label}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[16px] font-semibold"><ChefHat className="size-4 text-copper-600" />{t('food_order')} <span className="text-[13px] font-normal text-ink-400 num">{o.number}</span>{o.guest_verified_by === 'bypass' && <ShieldOff className="size-3.5 text-warning-600" />}</div>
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
  const [mode, setMode] = useState<'qr' | 'fr' | 'bypass'>('qr')
  const [bypassName, setBypassName] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [cam, setCam] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { setValue(''); setErr(''); setMode('qr'); setBypassName('') }, [table?.id])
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
      <Segmented value={mode} onChange={(m) => { setMode(m); setErr(''); setValue('') }} items={[{ value: 'qr', label: <span className="inline-flex items-center gap-1.5"><ScanLine className="size-4" />{t('membership_qr')}</span> }, { value: 'fr', label: <span className="inline-flex items-center gap-1.5"><KeyRound className="size-4" />{t('membership_id')}</span> }, { value: 'bypass', label: <span className="inline-flex items-center gap-1.5"><ShieldOff className="size-4" />{t('bypass_short')}</span> }]} />
      {mode === 'bypass' ? (
        <div className="mt-4 space-y-3">
          <div className="flex gap-3 rounded-2xl bg-warning-100 p-3.5 text-[13px] leading-relaxed text-warning-600"><ShieldOff className="mt-0.5 size-5 shrink-0" /><span>{t('bypass_warning')}</span></div>
          <input value={bypassName} onChange={(e) => setBypassName(e.target.value)} placeholder={t('guest_name_optional')} className="h-12 w-full rounded-xl bg-white px-4 text-[15px] outline-none" />
          <Cta onClick={() => { haptic(30); onVerified({ client_id: null, name: bypassName.trim() || t('guest_unverified'), fr_number: '', tier: null, member: false, method: 'bypass' }) }} icon={<ShieldOff className="size-5" />}>{t('bypass_continue')}</Cta>
        </div>
      ) : mode === 'qr' ? (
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
    ;(window as any).__callRinging = true
    const ring = () => { beep(); setTimeout(beep, 450); try { navigator.vibrate?.([220, 120, 220, 120, 220]) } catch { /* ignore */ } }
    ring()
    const x = setInterval(ring, 4000)
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification(`🛎️ ${t('waiter_call')} — ${call.dining_tables?.label ?? ''}`,
        { body: `${call.clients?.name ?? ''} · ${pick(call.zones, 'name')}`, tag: `call-${call.id}`, data: { link: '/app/waiter' } })).catch(() => {})
    }
    return () => { clearInterval(x); (window as any).__callRinging = false }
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

/** Waiter-call card: a different shape from order cards (bell badge, copper edge, countdown to accept). */
function CallCard({ c, mine, run }: { c: any; mine: boolean; run: (fn: string, a: any) => void }) {
  const { t, pick } = useI18n()
  const now = useNow(1000)
  const limit = 120
  const waited = Math.max(0, Math.floor((now - new Date(c.created_at).getTime()) / 1000))
  const left = limit - waited
  const requested = c.status === 'requested'
  const mmss = (x: number) => `${Math.floor(Math.abs(x) / 60)}:${String(Math.abs(x) % 60).padStart(2, '0')}`
  return (
    <div className={cx('anim-pop relative overflow-hidden rounded-[26px] border-2', requested ? 'border-copper-400 bg-[linear-gradient(135deg,#2a2220_0%,#1C252C_70%)] text-white shadow-[0_14px_34px_rgb(162_84_54/.28)]' : 'border-dashed border-copper-300 bg-blush-50')}>
      <div className={cx('absolute inset-y-0 start-0 w-1.5', requested ? 'brand-gradient' : 'bg-copper-300')} />
      <div className="flex items-center gap-3 p-4 ps-5">
        <span className={cx('relative grid size-14 shrink-0 place-items-center rounded-full', requested ? 'brand-gradient' : 'bg-white text-copper-600 ring-1 ring-copper-200')}>
          {requested && <span className="ring-pulse absolute inset-0 rounded-full bg-copper-500/30" />}
          <Hand className={cx('relative size-6', requested && 'bell-shake')} />
        </span>
        <div className="min-w-0 flex-1">
          <div className={cx('text-[11px] font-semibold uppercase tracking-[.14em]', requested ? 'text-copper-300' : 'text-copper-700')}>{t('waiter_call')}{c.reminded_at && <span className="ms-2 rounded-full bg-warning-600 px-1.5 py-0.5 text-[10px] normal-case tracking-normal text-white">{t('reminder')}</span>}</div>
          <div className="flex items-baseline gap-2"><span className="text-[13px] opacity-70">{t('table')}</span><span className="text-[28px] font-bold leading-none">{c.dining_tables?.label}</span></div>
          <div className={cx('truncate text-[13px]', requested ? 'text-white/65' : 'text-ink-500')}>{c.clients?.name || t('guest')} · {pick(c.zones, 'name').split('—')[0]} · <span className="num">{c.number}</span></div>
        </div>
        {requested ? (
          <span className={cx('flex flex-col items-center rounded-2xl px-2.5 py-1.5 text-center num', left > 30 ? 'bg-white/10' : left > 0 ? 'bg-warning-600' : 'bg-danger-600')} title={t('call_accept_within')}>
            {left > 0 ? <Timer className="size-4" /> : <Hourglass className="size-4" />}
            <b className="text-[17px] leading-tight">{left > 0 ? mmss(left) : `+${mmss(left)}`}</b>
          </span>
        ) : (
          <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-copper-700 ring-1 ring-copper-200">{t(c.status === 'on_the_way' ? 'wr_on_the_way' : 'wr_accepted')}</span>
        )}
      </div>
      <div className="flex gap-2 px-4 pb-4 ps-5">
        {requested && <button onClick={() => run('accept_request', { p_kind: 'waiter_request', p_id: c.id })} className="press h-12 flex-1 rounded-full bg-white text-[15px] font-semibold text-ink-900">{t('accept')}</button>}
        {requested && <button onClick={async () => { await run('accept_request', { p_kind: 'waiter_request', p_id: c.id }); run('set_waiter_call_on_the_way', { p_id: c.id }) }} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-full brand-gradient text-[15px] font-semibold text-white"><Footprints className="size-5" />{t('call_go_now')}</button>}
        {c.status === 'accepted' && mine && <button onClick={() => run('set_waiter_call_on_the_way', { p_id: c.id })} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[15px] font-semibold text-white"><Footprints className="size-5" />{t('wr_on_the_way')}</button>}
        {c.status === 'on_the_way' && mine && <button onClick={() => run('complete_waiter_request', { p_id: c.id })} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-success-600 text-[15px] font-semibold text-white"><CheckCircle2 className="size-5" />{t('wr_close_call')}</button>}
      </div>
      {!requested && mine && <div className="-mt-2 px-5 pb-3 text-[11px] text-ink-400">{t('close_call_hint')}</div>}
    </div>
  )
}

/** Calls and Ready alerts reach a locked phone only through device notifications; ask once, plainly. */
function PushBanner() {
  const { t } = useI18n()
  const [perm, setPerm] = useState(pushPermission())
  if (perm === 'granted') return null
  const on = async () => {
    try {
      const r = await enablePush()
      if (r === 'install') return toast.info(t('push_install_hint'))
      if (r === 'unsupported') return toast.info(t('push_unsupported'))
      setPerm(pushPermission())
      if (r === 'granted') { toast.success(t('push_on')); beep() } else toast.warning(t('push_denied'))
    } catch { toast.error(t('push_failed')) }
  }
  return (
    <div className="mx-4 mb-3">
      <button onClick={on} className="press flex w-full items-center gap-3 rounded-2xl bg-white p-3.5 text-start shadow-[0_1px_2px_rgb(0,0,0,.05)] ring-1 ring-copper-200">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl brand-gradient text-white"><BellRing className="size-5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{t('waiter_push_title')}</span><span className="block text-[12px] text-ink-500">{needsInstall() ? t('push_install_hint') : perm === 'denied' ? t('push_denied') : t('waiter_push_sub')}</span></span>
        <Utensils className="size-4 text-copper-500" />
      </button>
    </div>
  )
}

/**
 * The kitchen set an order to Ready: a full-screen pickup card with the bell, the table and the items,
 * and one tap to deliver. Waiter calls come first; a kitchen "call waiter" ping brings this back if it was put off.
 */
function ReadyPickup({ inbox }: { inbox: ReturnType<typeof useInbox> }) {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const [later, setLater] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const callOpen = inbox.calls.some((c) => c.status === 'requested')
  const order = callOpen ? undefined : inbox.orders.find((o) => o.status === 'ready' && (!o.assigned_to || o.assigned_to === profile!.id) && !later.has(o.id))
  const now = useNow(1000)
  // a kitchen ping (or a new Ready) re-opens orders that were put off
  useEffect(() => {
    const h = (e: Event) => { const n = (e as CustomEvent).detail; if (n?.kind === 'ready' || /جاهز|ready/i.test(`${n?.title} ${n?.title_en}`)) { setLater(new Set()); inbox.refetch() } }
    window.addEventListener('app-notification', h); return () => window.removeEventListener('app-notification', h)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!order) return
    ;(window as any).__callRinging = true
    const ring = () => { bell('urgent'); try { navigator.vibrate?.([300, 120, 300]) } catch { /* ignore */ } }
    ring(); const x = setInterval(ring, 6000)
    return () => { clearInterval(x); (window as any).__callRinging = false }
  }, [order?.id])
  if (done) return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-success-600 text-white anim-fade">
      <div className="text-center anim-pop"><CheckCircle2 className="mx-auto size-24" /><div className="mt-4 text-[26px] font-bold">{t('delivered_done')}</div><div className="mt-1 text-white/80 num">{done}</div></div>
    </div>, document.body)
  if (!order) return null
  const secs = Math.max(0, Math.floor((now - new Date(order.ready_at || order.created_at).getTime()) / 1000))
  const deliver = async () => {
    setBusy(true)
    if (!order.assigned_to) {
      const a = await supabase.rpc('accept_request', { p_kind: 'order', p_id: order.id })
      if (a.error) { setBusy(false); setLater((d) => new Set(d).add(order.id)); return toast.error(errKey(a.error) === 'err_already_taken' ? t('err_already_taken') : t(errKey(a.error))) }
    }
    const b = await supabase.rpc('set_order_status', { p_order: order.id, p_status: 'served' })
    setBusy(false)
    if (b.error) return toast.error(t(errKey(b.error)))
    haptic(40); bell('soft'); setDone(order.number); setTimeout(() => setDone(null), 1600); inbox.refetch()
  }
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-[radial-gradient(120%_80%_at_50%_0%,#1f5a43_0%,#16332a_55%,#0f1f1a_100%)] text-white anim-fade">
      <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1.25rem)] text-[13px] text-white/60">
        <span className="inline-flex items-center gap-2"><span className="size-2 animate-pulse rounded-full bg-success-100" />{t('order_ready_pickup')}</span>
        <span className="num">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="relative grid size-36 place-items-center">
          <span className="ring-wave absolute inset-0 rounded-full bg-success-600/30" />
          <span className="ring-wave absolute inset-0 rounded-full bg-success-600/20 [animation-delay:.6s]" />
          <span className="relative grid size-28 place-items-center rounded-full bg-gradient-to-br from-[#3E9A72] to-[#1f6b4c] shadow-[0_18px_50px_rgb(62_154_114/.5)]"><BellRing className="bell-shake size-12" /></span>
        </div>
        <div className="mt-7 text-[15px] font-medium text-success-100">{t('kitchen_says_ready')}</div>
        <div className="mt-1 text-[13px] uppercase tracking-[.2em] text-white/50">{t('table')}</div>
        <div className="text-[84px] font-bold leading-none tracking-tight">{order.table_label}</div>
        <div className="mt-2 text-[16px] font-semibold">{order.clients?.name || t('guest')} · <span className="num text-white/60">{order.number}</span></div>
        <div className="mt-4 w-full max-w-sm space-y-1.5 rounded-2xl bg-white/8 p-3 text-start ring-1 ring-white/10">
          {order.order_items.filter((i: any) => i.status !== 'cancelled').map((i: any, k: number) => (
            <div key={k} className="flex items-center gap-2 text-[15px]"><span className="grid size-7 place-items-center rounded-lg bg-white/12 text-[13px] font-bold num">{i.qty}</span>{lang === 'ar' ? i.name_ar : i.name_en}</div>
          ))}
        </div>
        <div className="mt-2 text-[12px] text-white/45">{pick(order.zones, 'name')}</div>
      </div>
      <div className="space-y-3 px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <button disabled={busy} onClick={deliver} className="press flex h-[64px] w-full items-center justify-center gap-3 rounded-full bg-white text-[19px] font-bold text-ink-900 shadow-[0_12px_30px_rgb(0_0_0/.35)] disabled:opacity-70">
          <CheckCheck className="size-6 text-success-600" />{t('deliver_now')}
        </button>
        <button onClick={() => setLater((d) => new Set(d).add(order.id))} className="press h-12 w-full rounded-full text-[15px] font-medium text-white/60">{t('call_later')}</button>
      </div>
    </div>,
    document.body,
  )
}
