import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Role = 'admin' | 'manager' | 'caterer' | 'chef' | 'waiter' | 'staff' | 'storekeeper' | 'customer'
export type Profile = { id: string; full_name: string; role: Role; phone: string | null; job_title: string | null; locale: string; kds_device?: 'kitchen' | 'bar' | null }

type Ctx = { session: Session | null; profile: Profile | null; loading: boolean; signOut: () => Promise<void>; refresh: () => Promise<void> }
const AuthCtx = createContext<Ctx>(null as unknown as Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = async (s: Session | null) => {
    if (!s) { setProfile(null); return }
    const { data } = await supabase.from('profiles').select('id, full_name, role, phone, job_title, locale, kds_device').eq('id', s.user.id).single()
    setProfile(data as Profile)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => { setSession(data.session); await loadProfile(data.session); setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      // defer DB call out of the auth callback (supabase-js recommendation)
      setTimeout(() => loadProfile(s), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return (
    <AuthCtx.Provider value={{
      session, profile, loading,
      signOut: async () => {
        const back = profile?.role === 'customer' && sessionStorage.getItem('member_table')
        await supabase.auth.signOut({ scope: 'local' }); setProfile(null)
        window.location.assign(back ? `/t/${back}` : '/')
      },
      refresh: () => loadProfile(session),
    }}>{children}</AuthCtx.Provider>
  )
}
export const useAuth = () => useContext(AuthCtx)

/** Where each account lands after the single sign-in. Members (customers) only ever use a table web link. */
export const homeFor = (r?: Role | null) =>
  r === 'admin' ? '/admin' : r === 'manager' ? '/admin/service' : r === 'caterer' ? '/admin/menu' : r === 'chef' ? '/kds'
  : r === 'waiter' ? '/app/waiter' : r === 'staff' ? '/app/staff' : r === 'storekeeper' ? '/admin/stock-live'
  : r === 'customer' ? (sessionStorage.getItem('member_table') ? `/t/${sessionStorage.getItem('member_table')}` : '/guest') : '/'

export const isManager = (r?: Role | null) => r === 'admin' || r === 'manager'
