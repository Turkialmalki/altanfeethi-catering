import { supabase } from './supabase'

/** Web Push: works on Android, desktop browsers, and iPhone/iPad when the app is added to the Home Screen (iOS 16.4+). */
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true
/** iPhone/iPad Safari only allows push for apps installed to the Home Screen. */
export const needsInstall = () => isIos() && !isStandalone()
export const pushPermission = (): NotificationPermission | 'unsupported' => (pushSupported() ? Notification.permission : 'unsupported')

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function publicKey(): Promise<string> {
  const { data } = await supabase.rpc('push_public_key')
  if (data) return data as string
  const r = await supabase.functions.invoke('dispatch', { body: { table: 'init' } })
  return (r.data as any)?.public_key
}

async function subscription(): Promise<PushSubscription> {
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('/sw.js'))
  await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  if (existing) return existing
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(await publicKey()) })
}

/** Ask permission and register this device. `guestToken` registers a web-link guest instead of the signed-in user. */
export async function enablePush(guestToken?: string): Promise<'granted' | 'denied' | 'unsupported' | 'install'> {
  if (needsInstall()) return 'install'
  if (!pushSupported()) return 'unsupported'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'denied'
  const sub = (await subscription()).toJSON() as any
  const args = { p_endpoint: sub.endpoint, p_p256dh: sub.keys.p256dh, p_auth: sub.keys.auth, p_ua: navigator.userAgent.slice(0, 200) }
  const { error } = guestToken ? await supabase.rpc('wl_push_subscribe', { p_token: guestToken, ...args }) : await supabase.rpc('push_subscribe', args)
  if (error) throw error
  return 'granted'
}

/** Re-attach an existing permission to the current user silently (after sign-in on a device that already allowed it). */
export async function syncPush(guestToken?: string) {
  if (!pushSupported() || Notification.permission !== 'granted') return
  try { await enablePush(guestToken) } catch { /* ignore */ }
}
