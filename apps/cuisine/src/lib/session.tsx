import { useCallback, useEffect, useRef, useState } from 'react'
import { rpc, type Menu, type State, type Person } from './sb'

export type Line = { key: string; item_id: string; qty: number; for: string; notes: string }
export type Info = { table_id: string; code: string; label: string; lounge: { id: string; name_ar: string; name_en: string; provider: string }; terminal: { name_ar: string; name_en: string } }

const tokKey = (c: string) => `cx-token-${c.toLowerCase()}`
const cartKey = (c: string) => `cx-cart-${c.toLowerCase()}`
export const getToken = (c: string) => { try { return localStorage.getItem(tokKey(c)) } catch { return null } }
export const setToken = (c: string, t: string | null) => { try { t ? localStorage.setItem(tokKey(c), t) : localStorage.removeItem(tokKey(c)) } catch { /* ignore */ } }
export const loadCart = (c: string): Line[] => { try { return JSON.parse(localStorage.getItem(cartKey(c)) || '[]') } catch { return [] } }
export const saveCart = (c: string, l: Line[]) => { try { localStorage.setItem(cartKey(c), JSON.stringify(l)) } catch { /* ignore */ } }

/** Everything the table screen needs, refreshed every few seconds while the guest is here. */
export function useTable(code: string) {
  const [info, setInfo] = useState<Info | null>(null)
  const [token, setTok] = useState<string | null>(() => getToken(code))
  const [state, setState] = useState<State | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [companions, setCompanions] = useState<Person[]>([])
  const [error, setError] = useState<unknown>(null)
  const alive = useRef(true)

  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { rpc<Info>('table_info', { p_code: code }).then(setInfo).catch(setError) }, [code])

  const refresh = useCallback(async (t = token) => {
    if (!t) return
    try {
      const [s, p] = await Promise.all([rpc<State>('cx_state', { p_token: t }), rpc<any>('wl_party', { p_token: t })])
      if (!alive.current) return
      setState(s)
      const me: Person = { id: p.me.id, name: p.me.name, membership_type: p.me.membership_type }
      setCompanions(p.companions)
      setPeople([me, ...p.companions.filter((c: Person) => (p.party || []).includes(c.id))])
    } catch (e) {
      const m = String((e as any)?.message || e)
      if (m.includes('session_expired') || m.includes('invalid_session')) { setToken(code, null); setTok(null); setState(null) }
      else setError(e)
    }
  }, [token, code])

  useEffect(() => {
    if (!token) return
    refresh(token)
    rpc<Menu>('cx_menu', { p_token: token }).then((m) => alive.current && setMenu(m)).catch(() => {})
    const active = () => state?.orders?.some((o) => !['served', 'completed', 'cancelled'].includes(o.status)) || (state?.waiter_request && ['requested', 'accepted', 'on_the_way'].includes(state.waiter_request.status))
    const x = setInterval(() => { if (document.visibilityState === 'visible') refresh(token) }, active() ? 4000 : 9000)
    return () => clearInterval(x)
  }, [token, !!state?.orders?.some((o) => !['served', 'completed', 'cancelled'].includes(o.status))]) // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = (t: string) => { setToken(code, t); setTok(t) }
  const signOut = () => { setToken(code, null); setTok(null); setState(null); setMenu(null) }
  return { info, token, state, menu, people, companions, error, refresh, signIn, signOut }
}
