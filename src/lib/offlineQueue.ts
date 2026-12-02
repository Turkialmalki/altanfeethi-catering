import { supabase } from './supabase'

/**
 * Offline-first order queue for waiters.
 * Orders are stored in localStorage with a client_ref (idempotency key);
 * place_order on the server returns the existing order if the ref was already synced,
 * so retries can never create duplicates.
 */
const KEY = 'order_queue_v1'
export type QueuedOrder = { client_ref: string; payload: any; created_at: string; error?: string }

const read = (): QueuedOrder[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const write = (q: QueuedOrder[]) => { try { localStorage.setItem(KEY, JSON.stringify(q)) } catch { /* ignore */ }; window.dispatchEvent(new Event('queue-changed')) }

export const queue = {
  list: read,
  add(o: QueuedOrder) { write([...read(), o]) },
  async flush(): Promise<number> {
    let synced = 0
    for (const o of read()) {
      if (!navigator.onLine) break
      const { error } = await supabase.rpc('place_order', { p: o.payload })
      if (!error) { write(read().filter((x) => x.client_ref !== o.client_ref)); synced++ }
      else if (!/fetch|network|Failed/i.test(error.message)) {
        // permanent error — keep but mark so the waiter can see it
        write(read().map((x) => x.client_ref === o.client_ref ? { ...x, error: error.message } : x))
      }
    }
    return synced
  },
  remove(ref: string) { write(read().filter((x) => x.client_ref !== ref)) },
}
