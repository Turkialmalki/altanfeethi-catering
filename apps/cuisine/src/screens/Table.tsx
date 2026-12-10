import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { CheckCircle2, Plane } from 'lucide-react'
import { rpc, errCode, type Item, type Order } from '../lib/sb'
import { useT } from '../lib/i18n'
import { useTable, loadCart, saveCart, type Line } from '../lib/session'
import { Btn, Sheet, bell, haptic, Spinner } from '../ui/kit'
import Welcome, { quickSignIn, DEMO_GUESTS } from './Welcome'
import Party from './Party'
import Menu from './Menu'
import ItemSheet from './ItemSheet'
import Cart, { uid } from './Cart'
import Tracker from './Tracker'
import Profile from './Profile'
import Live from './Live'
import RatePrompt from './RatePrompt'
import { Confetti, MotionLogo, useFly } from '../ui/motion'

export default function Table() {
  const { code = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const { t } = useT()
  const T = useTable(code)
  const [lines, setLinesState] = useState<Line[]>(() => loadCart(code))
  const setLines = (l: Line[]) => { setLinesState(l); saveCart(code, l) }
  const [item, setItem] = useState<Item | null>(null)
  const [origin, setOrigin] = useState('r')
  const [liveId, setLiveId] = useState<string | null>(null)
  const [rateFor, setRateFor] = useState<Order | null>(null)
  const [boom, setBoom] = useState(0)
  const fly = useFly()
  const [cart, setCart] = useState(params.get('cart') === '1')
  const [tracker, setTracker] = useState(false)
  const [profile, setProfile] = useState(false)
  const [party, setParty] = useState(false)
  const [placed, setPlaced] = useState<string | null>(params.get('placed'))
  const [booting, setBooting] = useState(!!params.get('guest'))
  const prevStatus = useRef<Record<string, string>>({})

  // demo links: /t/ruh-a1?guest=0555000222[&call=1]
  useEffect(() => {
    const g = params.get('guest'); if (!g) return
    const guest = DEMO_GUESTS.find((x) => x.phone === g) || { phone: g, name: params.get('name') || '' }
    const call = params.get('call') === '1'
    setParams({}, { replace: true })
    quickSignIn(code, guest).then(async (tk) => { T.signOut(); setLines([]); T.signIn(tk); setParty(true); if (call) await rpc('wl_call_waiter', { p_token: tk }).catch(() => {}) })
      .catch((e) => toast.error(t(`e_${errCode(e)}`))).finally(() => setBooting(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // like Uber: coming back after being served opens the rating, once per order
  useEffect(() => {
    if (!T.state || rateFor || liveId) return
    const o = T.state.orders.find((x) => ['served', 'completed'].includes(x.status) && !x.rating && !rateDismissed(x.id))
    if (!o) return
    const tm = setTimeout(() => setRateFor((r) => r || o), 1600)
    return () => clearTimeout(tm)
  }, [T.token, T.state?.orders.map((x) => x.status + x.rating).join()]) // eslint-disable-line react-hooks/exhaustive-deps

  // tell the guest when an order moves on
  useEffect(() => {
    for (const o of T.state?.orders || []) {
      const p = prevStatus.current[o.id]
      if (p && p !== o.status) {
        haptic(40); bell(o.status === 'ready'); toast.success(`${o.number} · ${t(`st_${o.status}`)}`)
        if (o.status === 'served') { setBoom(Date.now()); if (!o.rating) setTimeout(() => setRateFor((r) => r || o), 4200) }
      }
      prevStatus.current[o.id] = o.status
    }
  }, [T.state]) // eslint-disable-line react-hooks/exhaustive-deps

  if (T.error && !T.info) return <Center><Plane className="size-10 text-copper-500" /><div className="mt-4 text-[18px] font-semibold">{t(`e_${errCode(T.error)}`)}</div></Center>
  if (!T.info || booting) return <Center><MotionLogo loop className="w-44" /></Center>
  if (!T.token) return <Welcome info={T.info} code={code} intent={params.get('intent') === 'call' ? 'call' : undefined}
    onToken={async (tk, call) => { T.signIn(tk); setParty(true); if (call) { await rpc('wl_call_waiter', { p_token: tk }).catch(() => {}); bell(); toast.success(t('waiter_sent')) } }} />
  if (!T.state) return <Center><Spinner className="size-7 text-ink-900" /></Center>
  if (!T.state.checked_in) return <Center><Plane className="size-10 text-copper-500" /><div className="mt-4 text-[18px] font-semibold">{t('e_not_checked_in')}</div><Btn variant="white" className="mt-6 w-56" onClick={T.signOut}>{t('back')}</Btn></Center>

  const me = T.people[0] || { id: T.state.me.id, name: T.state.me.name, membership_type: T.state.me.membership_type }
  // "another round": the same dishes, for the same people, back in the basket
  const again = (o: Order) => {
    const add = o.items.filter((i) => i.menu_item_id && i.status !== 'cancelled').map((i) => ({ key: uid(), item_id: i.menu_item_id!, qty: i.qty, for: i.for_id || me.id, notes: i.notes || '' }))
    setLines([...lines, ...add]); setLiveId(null); haptic(30); toast.success(t('added_again')); setCart(true)
  }
  if (party) return <Party token={T.token} me={me} companions={T.companions} initial={T.state.party_ids || []} onDone={() => { setParty(false); T.refresh() }} />

  return (
    <>
      <Menu token={T.token} table={T.info.label} openLive={setLiveId} state={T.state} menu={T.menu} people={T.people.length ? T.people : [me]} lines={lines}
        openItem={(it, o) => { setOrigin(o); setItem(it) }} openCart={() => setCart(true)} openTracker={() => setTracker(true)} openProfile={() => setProfile(true)} refresh={() => T.refresh()} />
      <ItemSheet origin={origin} item={item} people={T.people.length ? T.people : [me]} allergies={T.state.prefs.allergies || []} onClose={() => setItem(null)}
        onAdd={(who, qty, notes, img) => {
          fly.launch(item!.image_url, img)
          const ex = lines.find((l) => l.item_id === item!.id && l.for === who && l.notes === notes)
          setLines(ex ? lines.map((l) => (l === ex ? { ...l, qty: l.qty + qty } : l)) : [...lines, { key: uid(), item_id: item!.id, qty, for: who, notes }])
          haptic(25); setItem(null)
        }} />
      <Cart open={cart} onClose={() => setCart(false)} code={code} token={T.token} state={T.state} items={T.menu?.items || []} vat={T.menu?.vat_rate ?? 0.15}
        people={T.people.length ? T.people : [me]} lines={lines} setLines={setLines} onPlaced={(n) => { setCart(false); setPlaced(n); bell(); T.refresh() }} />
      <Tracker open={tracker} onClose={() => setTracker(false)} onOpen={(id) => { setTracker(false); setLiveId(id) }} orders={T.state.orders} token={T.token} table={T.info.label} refresh={() => T.refresh()} />
      <Profile open={profile} onClose={() => setProfile(false)} token={T.token} state={T.state} people={T.people} refresh={() => T.refresh()}
        onParty={() => { setProfile(false); setParty(true) }} onSignOut={() => { setProfile(false); T.signOut(); setLines([]); nav(`/t/${code}`, { replace: true }) }} />
      <Sheet open={!!placed} onClose={() => { setPlaced(null); setParams({}, { replace: true }) }}>
        <div className="px-6 pb-8 pt-6 text-center safe-b">
          <div className="relative mx-auto grid size-24 place-items-center"><span className="a-ring absolute inset-0 rounded-full bg-ok/25" /><span className="relative grid size-24 place-items-center rounded-full bg-ok text-white"><CheckCircle2 className="size-12" /></span></div>
          <div className="mt-6 text-[26px] font-bold">{t('order_placed')}</div>
          <div className="mt-1 text-[15px] text-ink-500 num" dir="ltr">{placed}</div>
          <p className="mx-auto mt-3 max-w-xs text-[14px] text-ink-500">{t('placed_sub')}</p>
          <Btn className="mt-7" onClick={() => { const o = T.state?.orders.find((x) => x.number === placed); setPlaced(null); setParams({}, { replace: true }); if (o) setLiveId(o.id); else setTracker(true) }}>{t('track')}</Btn>
        </div>
      </Sheet>
      <Live o={T.state.orders.find((x) => x.id === liveId) || null} table={T.info.label} onClose={() => setLiveId(null)}
        onCallWaiter={async () => { try { await rpc('wl_call_waiter', { p_token: T.token }); bell(); toast.success(t('waiter_sent')); T.refresh() } catch (e) { toast.error(t(`e_${errCode(e)}`)) } }}
        onRate={(o) => setRateFor(o)} onAgain={again} />
      <RatePrompt o={rateFor} token={T.token!} onClose={() => { T.state?.orders.filter((x) => ['served', 'completed'].includes(x.status) && !x.rating).forEach((x) => dismissRate(x.id)); setRateFor(null) }} onDone={() => { setRateFor(null); T.refresh() }} />
      <Confetti fire={boom} />
      {fly.node}
    </>
  )
}

const dismissKey = (id: string) => `cx-rate-later-${id}`
function dismissRate(id: string) { try { localStorage.setItem(dismissKey(id), '1') } catch { /* ignore */ } }
function rateDismissed(id: string) { try { return !!localStorage.getItem(dismissKey(id)) } catch { return false } }

export function Center({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-dvh place-items-center bg-white p-8 text-center"><div className="flex flex-col items-center">{children}</div></div>
}
