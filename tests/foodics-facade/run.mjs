// Foodics facade tests: loads stand-ins for Supabase and the base schema (stub_schema.sql), the real
// migration 19 and seed.sql into PGlite (Postgres in WebAssembly, no database needed), serves the real
// api/foodics.ts handler on 127.0.0.1:5099, then checks every endpoint, the webhook outbox and privileges.
//   npm run test:facade
// Optional: node tests/foodics-facade/run.mjs <repo> <harness.dll> also runs a .NET harness built on the
// ALTANFEETHI API's generated FoodicsService client against the same server (kept outside this repo).
import { PGlite } from '@electric-sql/pglite'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = new URL('.', import.meta.url)
const repo = process.argv[2] ?? fileURLToPath(new URL('../..', here)).replace(/[\\/]$/, '')
const harness = process.argv[3]
const KEY = 'test-facade-key-0123456789abcdef'
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + detail}`) }

const db = new PGlite()
const read = (p) => readFileSync(p, 'utf8')
const mig14 = read(`${repo}/supabase/migrations/14_portal_roles_table.sql`)
const extract = (src, start, end) => { const i = src.indexOf(start); return src.slice(i, src.indexOf(end, i) + end.length) }

await db.exec(read(new URL('stub_schema.sql', here)))
await db.exec(extract(mig14, 'create or replace function public.lounge_item_ok', '$$;'))
await db.exec(extract(mig14, 'create or replace function public.check_lounge_lines', 'end $$;'))
try {
  await db.exec(read(`${repo}/supabase/migrations/19_foodics_facade.sql`))
  check('migration 19 applies', true)
} catch (e) { check('migration 19 applies', false, e.message); process.exit(1) }
// applying it twice, unchanged, must also work (create or replace / if not exists / drop if exists)
try { await db.exec(read(`${repo}/supabase/migrations/19_foodics_facade.sql`)); check('migration 19 re-runs', true) }
catch (e) { check('migration 19 re-runs', false, e.message) }
// a failing run must leave nothing behind (the file is one transaction)
try {
  await db.exec(read(`${repo}/supabase/migrations/19_foodics_facade.sql`)
    .replace('create table if not exists public.fx_settings', 'create table public.fx_rollback_probe(id int); select 1/0; create table if not exists public.fx_settings'))
  check('a failing run rolls back', false, 'the broken migration did not fail')
} catch {
  try { await db.exec('rollback') } catch { /* no open transaction */ }
  const probe = await db.query(`select to_regclass('public.fx_rollback_probe') as t`)
  check('a failing run rolls back', probe.rows[0].t === null, 'a table created before the error was kept')
}
await db.exec(read(new URL('seed.sql', here)))

const { handleFoodicsRequest, parseTarget } = await import(pathToFileURL(`${repo}/api/foodics.ts`).href)
const rpc = async (fn, args) => {
  if (fn !== 'fx_handle') throw new Error('unexpected rpc ' + fn)
  const r = await db.query('select public.fx_handle($1, $2, $3::jsonb, $4::jsonb) as r',
    [args.p_method, args.p_path, JSON.stringify(args.p_query ?? {}), args.p_body == null ? null : JSON.stringify(args.p_body)])
  return r.rows[0].r
}
const server = createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const request = new Request(`http://127.0.0.1:5099${req.url}`, { method: req.method, headers: req.headers,
    body: req.method === 'POST' ? Buffer.concat(chunks) : undefined })
  const response = await handleFoodicsRequest(request, { rpc, facadeKey: KEY })
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(await response.text())
})
await new Promise((ok) => server.listen(5099, '127.0.0.1', ok))
const base = `http://127.0.0.1:5099/foodics/${KEY}/`
const get = async (p) => { const r = await fetch(base + p); return { http: r.status, json: await r.json() } }
const post = async (p, body, raw) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ?? JSON.stringify(body) }); return { http: r.status, json: await r.json() } }
const one = async (sql, params = []) => (await db.query(sql, params)).rows

// ---------- HTTP checks ----------
let r = await fetch(`http://127.0.0.1:5099/foodics/wrong-key/api/Category/listCategories?page=1`)
check('wrong key -> 401', r.status === 401)
const noKey = await handleFoodicsRequest(new Request(base + 'api/Category/listCategories'), { rpc, facadeKey: undefined })
check('no key configured -> 503', noKey.status === 503)

r = await get('api/Category/listCategories?page=1')
check('listCategories: active categories only', r.http === 200 && r.json.status === true && r.json.data.length === 2, JSON.stringify(r.json))
check('listCategories: mapped Foodics id', r.json.data[0]?.id === 'fdx-cat-drinks', JSON.stringify(r.json.data[0]))
r = await get('api/Category/listCategories?page=2')
check('listCategories page 2 empty', r.json.data?.length === 0)

r = await get('api/Category/categoryById?categoryId=fdx-cat-drinks')
const drinkIds = (r.json.data?.products ?? []).map((p) => p.id)
check('categoryById: products of the category', drinkIds.includes('fdx-prod-latte') && drinkIds.length === 3, JSON.stringify(drinkIds))
r = await get('api/Category/categoryById?categoryId=nope')
check('categoryById unknown -> 400', r.http === 400 && r.json.status === false && r.json.data === 'CATEGORY_NOT_FOUND', JSON.stringify(r.json))

r = await get('api/Product/listProducts')
const cat = r.json.data ?? []
const byName = Object.fromEntries(cat.map((p) => [p.name, p]))
const branch = (p, id) => p.branches.find((b) => b.id === id)
check('listProducts: whole catalogue', cat.length === 6, String(cat.length))
check('listProducts: every product has category, branches[], modifiers[]', cat.every((p) => p.category?.id && Array.isArray(p.branches) && Array.isArray(p.modifiers)))
check('listProducts: Latte keeps its Foodics id', byName.Latte?.id === 'fdx-prod-latte')
check('listProducts: lounge listed under Foodics branch id and own id', !!branch(byName.Latte, 'fdx-branch-77310') && !!branch(byName.Latte, '22222222-2222-4222-8222-222222222201'))
check('listProducts: Latte available in RUH', byName.Latte.is_active && branch(byName.Latte, 'fdx-branch-77310').pivot.is_active && branch(byName.Latte, 'fdx-branch-77310').pivot.is_in_stock)
check('listProducts: Eggs out of stock in RUH only', branch(byName.Eggs, 'fdx-branch-77310').pivot.is_in_stock === false && byName.Eggs.is_active === true)
check('listProducts: lounge still on Foodics is inactive', branch(byName.Latte, 'fdx-branch-77320').pivot.is_active === false)
check('listProducts: unavailable item inactive', byName.Pancake.is_active === false)
check('listProducts: item in inactive category inactive', byName.Cake.is_active === false)
check('listProducts: no recipe portions -> out of stock', byName.Water.branches.every((b) => b.pivot.is_in_stock === false))
const latteOpts = byName.Latte.modifiers[0]?.options ?? []
check('listProducts: modifier group with active options only', latteOpts.length === 2 && latteOpts.some((o) => o.id === 'fdx-opt-shot') && !latteOpts.some((o) => o.name === 'Oat milk'), JSON.stringify(latteOpts))
check('listProducts: numbers typed for the client', byName.Latte.preparation_time === 5 && byName.Latte.calories === 120 && byName.Latte.price === 18)
check('listProducts: tags', byName.Latte.tags.length === 2 && byName.Tea.tags.length === 0)
r = await get(`api/Product/listProducts?ids=fdx-prod-latte&ids=${byName.Tea.id}`)
check('listProducts: by ids', r.json.data?.length === 2)
r = await get('api/Product/listProducts?ids=fdx-prod-latte')
check('listProducts: one id', r.json.data?.length === 1 && r.json.data[0].id === 'fdx-prod-latte')

r = await get('api/Product/productById?productId=fdx-prod-latte')
check('productById', r.http === 200 && r.json.data?.name === 'Latte')
r = await get('api/Product/productById?productId=nope')
check('productById unknown -> 400 PRODUCT_NOT_FOUND', r.http === 400 && r.json.data === 'PRODUCT_NOT_FOUND')

r = await get('api/ModifierOptions/modifierOptions?ids=fdx-opt-shot')
check('modifierOptions', r.json.data?.length === 1 && r.json.data[0].name === 'Extra shot' && r.json.data[0].modifier.id === 'extras-fdx-prod-latte', JSON.stringify(r.json))
r = await get('api/ModifierOptions/modifierOptionsById?modifierOptionsId=fdx-opt-shot')
check('modifierOptionsById', r.json.data?.name_localized === 'شوت إضافي')

r = await get('api/Table/tableById?tableId=8f2e4b10-a7c1-4f0e-9d33-19aa5d0c71a2')
check('tableById by Foodics table id', r.http === 200 && r.json.data?.name === 'A1' && r.json.data.id === '8f2e4b10-a7c1-4f0e-9d33-19aa5d0c71a2' && r.json.data.section?.name === 'Zone A')
r = await get('api/Table/tableById?tableId=RUH-A2')
check('tableById by printed code', r.json.data?.name === 'A2')
r = await get('api/Table/tableById?tableId=nope')
check('tableById unknown -> 400', r.http === 400 && r.json.data === 'TABLE_NOT_FOUND')
r = await get('api/Branch/branchById?branchId=fdx-branch-77310')
check('branchById', r.json.data?.reference === 'RUH-INTL')

const order = { type: 1, branch_id: 'fdx-branch-77310', table_id: '8f2e4b10-a7c1-4f0e-9d33-19aa5d0c71a2', kitchen_notes: 'no sugar',
  products: [{ product_id: 'fdx-prod-latte', quantity: 2, unit_price: 0, options: [{ modifier_option_id: 'fdx-opt-shot', quantity: 1, unit_price: 0 }] },
             { product_id: byName.Tea.id, quantity: 1, unit_price: 0, options: [] }] }
r = await post('api/Order/createOrder', order)
check('createOrder', r.http === 200 && r.json.status === true && /^[0-9a-f-]{36}$/.test(r.json.data?.id) && Number.isInteger(r.json.data?.reference), JSON.stringify(r.json))
const created = r.json.data
let rows = await one(`select o.status, o.source, o.notes, o.total, o.table_label, o.client_id, (select jsonb_agg(jsonb_build_object('name', name_en, 'qty', qty, 'price', unit_price, 'mods', modifiers) order by name_en) from public.order_items where order_id = o.id) items from public.orders o where o.id = $1`, [created?.id])
check('createOrder: kitchen order pending, no contact, notes, lines, prices', rows[0]?.status === 'pending' && rows[0].source === 'altanfeethi_api' && rows[0].notes === 'no sugar'
  && rows[0].client_id === null && rows[0].table_label === 'A1' && Number(rows[0].total) === 59.8 && rows[0].items.length === 2 && rows[0].items[0].mods.length === 1, JSON.stringify(rows[0]))

r = await post('api/Order/createOrder', { ...order, products: [{ product_id: byName.Eggs.id, quantity: 1 }] })
check('createOrder: out of stock in the lounge -> 400', r.http === 400 && String(r.json.data).startsWith('item_unavailable'), JSON.stringify(r.json))
r = await post('api/Order/createOrder', { ...order, products: [{ product_id: byName.Pancake.id, quantity: 1 }] })
check('createOrder: unavailable item -> 400', r.http === 400 && String(r.json.data).startsWith('item_unavailable'), JSON.stringify(r.json))
r = await post('api/Order/createOrder', { ...order, branch_id: 'fdx-branch-77320', table_id: 'jed-b1' })
check('createOrder: lounge still on Foodics -> 400', r.http === 400 && r.json.data === 'BRANCH_NOT_ON_NEW_SYSTEM', JSON.stringify(r.json))
r = await post('api/Order/createOrder', { ...order, table_id: 'jed-b1' })
check('createOrder: table of another lounge -> 400', r.http === 400 && r.json.data === 'TABLE_NOT_IN_BRANCH')
r = await post('api/Order/createOrder', { ...order, products: [{ product_id: 'nope', quantity: 1 }] })
check('createOrder: unknown product -> 400', r.http === 400 && String(r.json.data).startsWith('ITEM_NOT_FOUND'))
r = await post('api/Order/createOrder', { ...order, products: [{ product_id: 'fdx-prod-latte', quantity: 1, options: [{ modifier_option_id: 'nope' }] }] })
check('createOrder: unknown option -> 400', r.http === 400 && String(r.json.data).startsWith('OPTION_NOT_FOUND'))
rows = await one(`select count(*)::int n from public.orders`)
check('failed orders leave nothing behind', rows[0].n === 1, JSON.stringify(rows))
r = await post('api/Order/createOrder', null, '{bad json')
check('invalid JSON -> 400', r.http === 400 && r.json.data === 'INVALID_JSON')

// call waiter exactly as Aeo.Web.RestApi FoodicsOrderClient sends it
r = await post('api/Order/createOrder', { type: 1, branch_id: 'fdx-branch-77310', table_id: '8f2e4b10-a7c1-4f0e-9d33-19aa5d0c71a2',
  products: [{ product_id: 'a312bc11-879f-453d-b543-dbe0f43f875b', quantity: 1, unit_price: 0, options: [] }] })
rows = await one(`select number, source, status::text, table_id from public.waiter_requests where id::text = $1`, [r.json.data?.id ?? ''])
check('waiter product -> waiter request', r.http === 200 && r.json.status === true && rows[0]?.source === 'altanfeethi_api' && rows[0].status === 'requested'
  && rows[0].table_id === '44444444-4444-4444-8444-444444444401' && r.json.data.reference === 3001, JSON.stringify({ r: r.json, rows }))

r = await get('api/Menu/menuDisplay')
check('unsupported endpoint -> 404', r.http === 404 && r.json.status === false)
r = await fetch(`http://127.0.0.1:5099/api/foodics?fx_key=${KEY}&fx_path=api/Category/listCategories&page=1`)
check('rewritten URL form works', r.status === 200 && (await r.json()).data.length === 2)
const t = parseTarget(new URL(`http://x/api/foodics?fx_key=k&fx_path=api/Product/listProducts&ids=a&ids=b&page=1`))
check('parseTarget keeps repeated ids', t.key === 'k' && t.path === 'api/Product/listProducts' && t.query.ids.length === 2 && t.query.page === '1')
rows = await one(`select count(*)::int n, count(*) filter (where method = 'POST' and response is not null)::int posts, count(*) filter (where not ok)::int errors from public.fx_request_log`)
check('every call is logged (writes and errors with response)', rows[0].n >= 25 && rows[0].posts >= 8 && rows[0].errors >= 9, JSON.stringify(rows[0]))
rows = await one(`select has_function_privilege('anon', 'public.fx_create_order(jsonb)', 'execute') a, has_function_privilege('authenticated', 'public.fx_handle(text,text,jsonb,jsonb)', 'execute') b, has_function_privilege('service_role', 'public.fx_handle(text,text,jsonb,jsonb)', 'execute') c`)
check('browser roles cannot call the facade; service role can', rows[0].a === false && rows[0].b === false && rows[0].c === true, JSON.stringify(rows[0]))

// ---------- C# NSwag client (the ALTANFEETHI API's own FoodicsService) ----------
if (harness) {
  const code = await new Promise((ok) => {
    const p = spawn('dotnet', [harness, base], { stdio: ['ignore', 'pipe', 'pipe'] })
    p.stdout.on('data', (d) => process.stdout.write(d))
    p.stderr.on('data', (d) => process.stdout.write(d))
    p.on('exit', ok)
  })
  check('C# FoodicsService harness exit code 0', code === 0, String(code))
}

// ---------- non-API orders keep their guest rules ----------
try {
  await db.query(`select public.create_order_core('{"items":[{"menu_item_id":"66666666-6666-4666-8666-666666666602","qty":1}]}', 'customer', 'pending', null, null, null, 'app', 'member', '44444444-4444-4444-8444-444444444401')`)
  check('web-link order without guest still refused', false, 'no error')
} catch (e) { check('web-link order without guest still refused', e.message.includes('guest_not_verified'), e.message) }

// ---------- status back as Foodics webhooks ----------
const oid = created.id
const outbox = async () => one(`select order_status, payload->'order'->>'status' st, payload->'order'->>'delivery_status' ds, sent_at is not null sent, superseded, request_id, attempts, last_error from public.fx_webhook_outbox where order_id = $1 order by id`, [oid])
await db.query(`update public.orders set status = 'confirmed' where id = $1`, [oid])
let ob = await outbox()
check('kitchen accepts -> queued (2, sent to kitchen), dry run', ob.length === 1 && ob[0].st === '2' && ob[0].ds === '1' && ob[0].request_id === null && /dry run/.test(ob[0].last_error), JSON.stringify(ob))
await db.query(`select public.fx_configure_webhook('https://dev.example/FoodicsWebhook/Webhook', 'k123', true)`)
await db.query(`select public.fx_webhook_reconcile()`)
let sent = await one(`select url, params, body from net.sent order by id`)
check('enabled -> reconcile sends it with the key', sent.length === 1 && sent[0].url === 'https://dev.example/FoodicsWebhook/Webhook' && sent[0].params.key === 'k123'
  && sent[0].body.event === 'application.order.updated' && sent[0].body.order.id === oid && sent[0].body.order.status === 2 && sent[0].body.order.delivery_status === 1
  && sent[0].body.order.reference === created.reference && sent[0].body.business.reference === 0, JSON.stringify(sent))
await db.query(`update public.orders set status = 'preparing' where id = $1`, [oid])
ob = await outbox()
check('preparing sends nothing new (same values)', ob.length === 1, JSON.stringify(ob))
await db.query(`update public.orders set status = 'ready' where id = $1`, [oid])
ob = await outbox()
check('ready -> (2, ready) sent at once', ob.length === 2 && ob[1].st === '2' && ob[1].ds === '2' && ob[1].request_id !== null, JSON.stringify(ob))
await db.exec(`begin; update public.orders set status = 'served' where id = '${oid}'; update public.orders set status = 'completed' where id = '${oid}'; commit;`)
ob = await outbox()
check('delivered + closed in one step -> only closed (4, 6) sent', ob.length === 3 && ob[2].order_status === 'completed' && ob[2].st === '4' && ob[2].ds === '6' && ob[1].superseded, JSON.stringify(ob))
await db.query(`insert into net._http_response(id, status_code) values ($1, 200)`, [ob[2].request_id])
await db.query(`select public.fx_webhook_reconcile()`)
ob = await outbox()
check('2xx response -> marked sent', ob[2].sent === true, JSON.stringify(ob[2]))

// declined order and a failing webhook
r = await post('api/Order/createOrder', { ...order, products: [{ product_id: 'fdx-prod-latte', quantity: 1 }] })
const oid2 = r.json.data.id
await db.query(`update public.orders set decline_reason = 'closed', status = 'cancelled' where id = $1`, [oid2])
let ob2 = await one(`select id, payload->'order'->>'status' st, request_id, attempts from public.fx_webhook_outbox where order_id = $1`, [oid2])
check('kitchen declines -> status 3 (CRM Canceled)', ob2.length === 1 && ob2[0].st === '3', JSON.stringify(ob2))
await db.query(`insert into net._http_response(id, status_code, error_msg) values ($1, 500, null)`, [ob2[0].request_id])
await db.query(`select public.fx_webhook_reconcile()`)
ob2 = await one(`select attempts, last_status, sent_at from public.fx_webhook_outbox where order_id = $1`, [oid2])
check('5xx -> retried', ob2[0].attempts === 2 && ob2[0].last_status === 500 && ob2[0].sent_at === null, JSON.stringify(ob2))

// orders that did not come from the API never call the webhook
await db.query(`insert into public.orders(id, channel, order_type, status, source, lounge_id, table_id) values ('99999999-9999-4999-8999-999999999999', 'customer', 'dine_in', 'pending', 'app', '22222222-2222-4222-8222-222222222201', '44444444-4444-4444-8444-444444444402')`)
await db.query(`update public.orders set status = 'confirmed' where id = '99999999-9999-4999-8999-999999999999'`)
rows = await one(`select count(*)::int n from public.fx_webhook_outbox where order_id = '99999999-9999-4999-8999-999999999999'`)
check('POC-only orders send no webhook', rows[0].n === 0)
rows = await one(`select count(*)::int n from cron.job where jobname like 'foodics-facade-%'`)
check('cron jobs registered', rows[0].n === 2)

server.close()
const failed = results.filter((x) => !x.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
