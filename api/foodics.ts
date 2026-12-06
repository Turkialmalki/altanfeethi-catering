// Foodics-compatible facade for the ALTANFEETHI API.
//
// The ALTANFEETHI API calls the Foodics wrapper at <base>/api/<Controller>/<action>. Its two base URLs
// (GraphQL appsettings FoodicsSettings:url and CRM app configuration FoodicsBaseUrl) point here instead:
//   https://<this host>/foodics/<FOODICS_FACADE_KEY>/
// vercel.json rewrites /foodics/<key>/<path> to this function. The Foodics client sends no auth header,
// so the key in the path is what keeps the endpoint private: treat the base URL as a secret.
//
// All business logic is in SQL (supabase/migrations/19_foodics_facade.sql, public.fx_handle), called with
// the Supabase secret key, which never reaches the browser.
//
// Vercel environment variables (server side only):
//   SUPABASE_URL          the project URL (falls back to VITE_SUPABASE_URL)
//   SUPABASE_SECRET_KEY   a secret key / service_role key (never a VITE_ variable)
//   FOODICS_FACADE_KEY    long random string, the secret path segment

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type FacadeRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>

export interface FacadeDeps {
  rpc: FacadeRpc
  facadeKey: string | undefined
}

type Query = Record<string, string | string[]>

const LIST_PARAMS = new Set(['ids'])

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function fail(status: number, message: string): Response {
  return reply(status, { status: false, data: message })
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// The function sees either the original URL (/foodics/<key>/api/...) or the rewritten one
// (/api/foodics?fx_key=<key>&fx_path=api/...); both carry the caller's own query string.
export function parseTarget(url: URL): { key: string; path: string; query: Query } {
  let key = ''
  let path = ''
  const direct = url.pathname.match(/^\/foodics\/([^/]+)\/(.*)$/)
  if (direct) {
    key = decodeURIComponent(direct[1])
    path = decodeURIComponent(direct[2])
  } else {
    key = url.searchParams.get('fx_key') ?? ''
    path = url.searchParams.get('fx_path') ?? ''
  }
  const query: Query = {}
  for (const [name, value] of url.searchParams) {
    if (name === 'fx_key' || name === 'fx_path') continue
    const current = query[name]
    if (current === undefined) query[name] = LIST_PARAMS.has(name) ? [value] : value
    else query[name] = Array.isArray(current) ? [...current, value] : [current, value]
  }
  return { key, path: path.replace(/^\/+/, ''), query }
}

export async function handleFoodicsRequest(request: Request, deps: FacadeDeps): Promise<Response> {
  const method = request.method.toUpperCase()
  if (method !== 'GET' && method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED')
  if (!deps.facadeKey) return fail(503, 'FACADE_NOT_CONFIGURED')

  const { key, path, query } = parseTarget(new URL(request.url))
  if (!sameSecret(key, deps.facadeKey)) return fail(401, 'UNAUTHORIZED')
  if (!path) return fail(404, 'NOT_SUPPORTED')

  let body: unknown = null
  if (method === 'POST') {
    const text = await request.text()
    if (text.trim()) {
      try {
        body = JSON.parse(text)
      } catch {
        return fail(400, 'INVALID_JSON')
      }
    }
  }

  try {
    const result = (await deps.rpc('fx_handle', { p_method: method, p_path: path, p_query: query, p_body: body })) as
      | { http?: number; body?: unknown }
      | null
    if (!result || typeof result.http !== 'number') return fail(502, 'FACADE_BAD_RESPONSE')
    return reply(result.http, result.body ?? null)
  } catch (error) {
    console.error('[foodics-facade]', method, path, error instanceof Error ? error.message : error)
    return fail(500, 'FACADE_ERROR')
  }
}

// ---------- Vercel wiring ----------
const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
let client: SupabaseClient | null = null

function supabase(): SupabaseClient {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL
  const secret = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !secret) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are not set')
  client ??= createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

async function handle(request: Request): Promise<Response> {
  return handleFoodicsRequest(request, {
    facadeKey: env.FOODICS_FACADE_KEY,
    rpc: async (fn, args) => {
      const { data, error } = await supabase().rpc(fn, args)
      if (error) throw new Error(error.message)
      return data
    },
  })
}

export function GET(request: Request): Promise<Response> {
  return handle(request)
}

export function POST(request: Request): Promise<Response> {
  return handle(request)
}
