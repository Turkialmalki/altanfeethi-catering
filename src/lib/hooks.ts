import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

/** Generic loader with refetch; `deps` re-run the query. */
export function useQuery<T>(fn: () => PromiseLike<{ data: T | null; error: any }>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const fnRef = useRef(fn); fnRef.current = fn
  const run = useCallback(async () => {
    const { data, error } = await fnRef.current()
    if (error) setError(error.message); else { setData(data); setError(null) }
    setLoading(false)
  }, [])
  useEffect(() => { setLoading(true); run() }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return { data, loading, error, refetch: run, setData }
}

/** Subscribe to postgres changes on given tables; calls onChange (debounced). */
export function useRealtime(tables: string[], onChange: () => void, key = 'rt') {
  const cb = useRef(onChange); cb.current = onChange
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const ch = supabase.channel(`${key}-${tables.join('-')}-${Math.random().toString(36).slice(2, 7)}`)
    tables.forEach((tb) => ch.on('postgres_changes', { event: '*', schema: 'public', table: tb }, () => {
      clearTimeout(t); t = setTimeout(() => cb.current(), 150)
    }))
    ch.subscribe()
    return () => { clearTimeout(t); supabase.removeChannel(ch) }
  }, [tables.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
}

export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(i) }, [intervalMs])
  return now
}

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

/** Get device GPS position (resolves null if denied/unavailable). */
export const getPosition = () => new Promise<{ lat: number; lng: number } | null>((res) => {
  if (!navigator.geolocation) return res(null)
  navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { timeout: 6000 })
})

export const beep = () => {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
    const play = (f: number, at: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = f; o.type = 'sine'; o.connect(g); g.connect(ctx.destination)
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at)
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + at + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.25)
      o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.3)
    }
    play(880, 0); play(1320, 0.18)
  } catch { /* ignore */ }
}
export const haptic = (ms = 12) => { try { navigator.vibrate?.(ms) } catch { /* ignore */ } }
