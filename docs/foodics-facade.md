# Foodics facade: the ALTANFEETHI API talks to this platform instead of Foodics

The ALTANFEETHI API (Altanfeethi_API) never calls Foodics directly. It calls the internal **Foodics wrapper**
(`integration` repo, `Foodics/Aeo.Foodics.API`) through two base URLs. The facade answers the same calls with
the same JSON, from this platform's data, so the mobile app, the catering web link, the ALTANFEETHI API and CRM
need **no code change**. Only those two URLs change.

```
App / catering web link
  ├─ GraphQL cateringTools (Aeo.Web.Api) ── FoodicsSettings:url ────┐
  └─ REST waiterRequest (Aeo.Web.RestApi) ── CRM key FoodicsBaseUrl ┤   before: https://devweb.altanfeethi.com.sa/Foodics
                                                                    ▼   after:  https://<vercel host>/foodics/<FOODICS_FACADE_KEY>
                               api/foodics.ts  →  public.fx_handle (SQL)  →  orders / waiter_requests / menu
Kitchen / waiter change the order ── fx_webhook_outbox ── pg_net ──► Aeo.Foodics.Webhook ──► CRM ntw_externalbooking
                                                                      (same "application.order.updated" Foodics sent)
```

## What is answered

| Wrapper endpoint (all `GET` but the last) | Called by the API for | Facade |
|---|---|---|
| `api/Category/listCategories?page=` | categories (50 a page) | active categories |
| `api/Category/categoryById?categoryId=` | dishes of a category | `products[].id` |
| `api/Product/listProducts?ids=` | menu, favourites, stock check (no ids = whole catalogue, cached by the API) | every dish with `category`, `branches[].pivot.is_active / is_in_stock` per lounge, one "Extras" modifier group |
| `api/Product/productById?productId=` | dish details | same shape |
| `api/ModifierOptions/modifierOptions?ids=` | option names when an order is placed | modifiers |
| `api/Table/tableById?tableId=` | table check and name | table + zone |
| `POST api/Order/createOrder` | food order, and **call waiter** (one-product order with the waiter product) | creates a kitchen order (`source = 'altanfeethi_api'`, status `pending`) or a waiter request; returns `id` (stored in CRM as `ntw_bookingintegrationreferenceid`) and `reference` |

Also answered, though the API does not call them today: `modifierOptionsById`, `listTables`, `listBranches`,
`branchById`. Anything else returns 404 `{status:false}`. Errors return HTTP 400 `{status:false, data:"<CODE>"}`,
as the wrapper does (`BRANCH_NOT_FOUND`, `BRANCH_NOT_ON_NEW_SYSTEM`, `TABLE_NOT_FOUND`, `TABLE_NOT_IN_BRANCH`,
`ITEM_NOT_FOUND:<id>`, `OPTION_NOT_FOUND:<id>`, `item_unavailable:<id>`, `out_of_stock:<name>`, `PRODUCT_NOT_FOUND` ...).

Orders relayed by the API carry **no guest**: Foodics never received one either. The API checked the guest
(member token / OTP / skip) and puts the contact on the CRM booking it creates after `createOrder` returns.
So these orders skip this platform's own "verified guest + checked in" rule (`create_order_core` and
`create_waiter_request_core` allow `p_source = 'altanfeethi_api'`); every other channel keeps the rule.

### Status sent back (as Foodics webhooks)

| Order here | `order.status` / `delivery_status` | CRM booking (via Aeo.Foodics.Webhook) | App stage |
|---|---|---|---|
| confirmed (kitchen accepted), preparing | 2 / 1 sent to kitchen | In progress (8) | Preparing |
| ready | 2 / 2 ready | In progress | Preparing |
| served → completed (same step) | 4 / 6 closed | Completed (9) | Completed |
| declined by the kitchen | 3 | Canceled (11) | |
| cancelled | 7 | Canceled (11) | |

Sent at commit, so "served" (which closes the order in the same step) sends only the closed state. A status with
the same values as the previous one is not sent again, so CRM does not repeat the guest notification. Delivery is
confirmed every minute from pg_net's responses and retried up to 6 times (`fx_webhook_reconcile`, pg_cron).

## Files

| Path | What |
|---|---|
| `api/foodics.ts` | Vercel function: checks the key in the path, passes the call to `fx_handle` with the Supabase secret key |
| `vercel.json` | `/foodics/<key>/<path>` → the function (and kept out of the SPA rewrite) |
| `supabase/migrations/19_foodics_facade.sql` | all logic: id mapping, menu in Foodics shapes, order / waiter creation, webhook outbox, request log, settings |
| `tests/foodics-facade/` | `npm run test:facade`: PGlite (Postgres in WebAssembly) + the real migration and handler, 60 checks |

## Set it up on DEV

1. **Database.** Run `supabase/migrations/19_foodics_facade.sql` in the Supabase SQL editor (after 18). It runs as one
   transaction (a failure applies nothing) and can be run again. Do not use `supabase db push`: the file names are not
   in the CLI format, so it may try to run 10-18 again. It
   re-creates `create_order_core` (from 11) and `create_waiter_request_core` (from 12) with the one exception
   above. If those functions were changed in the live database after 11 / 12, merge that change first.
2. **Vercel environment variables** (server side, not `VITE_`): `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (a secret
   / service_role key), `FOODICS_FACADE_KEY` (40+ random characters, e.g. `openssl rand -hex 24`). Redeploy.
   Vercel deploys from the GitHub repo named in the README. Azure DevOps is not connected to Vercel, so this
   branch has to reach that repo (or be deployed with the Vercel CLI).
3. **Map the ids the API sends.**
   ```sql
   -- each DEV lounge: CRM Airport Location "Foodics Airport Id" (ntw_airportlocation.ntw_foodicsairportid)
   insert into public.id_mappings(entity, foodics_id, new_id)
   select 'lounge', '<ntw_foodicsairportid>', id from public.lounges where code = 'RUH-INTL';
   update public.lounges set provider = 'new' where code = 'RUH-INTL';
   -- tables: the table id comes from the QR / NFC link. Our table code or id works as is; to keep the printed
   -- Foodics codes, store the Foodics table id:
   update public.dining_tables set foodics_id = '<Foodics table id>' where code = 'ruh-a1';
   -- optional: old Foodics product ids still in CRM favourites / order history (reorder, favourites)
   insert into public.id_mappings(entity, foodics_id, new_id) values ('product', '<Foodics product id>', '<menu_items.id>');
   ```
4. **Call waiter.** The REST API sends the product in CRM app configuration `Waiter_Request_Product_Id`
   (DEV: `a312bc11-879f-453d-b543-dbe0f43f875b` in the 2026-11-07 snapshot; check it):
   ```sql
   update public.fx_settings set waiter_product_id = '<Waiter_Request_Product_Id>' where id = 1;
   ```
5. **Status back.** Get the key of the environment's `Aeo.Foodics.Webhook` (its `Key` setting) from the
   integration team, and **confirm that instance writes to that environment's CRM** (the committed
   `appsettings.json` points at the production CRM). URLs are in [Environments](#environments). First check that
   Supabase can reach it (any status code, 405 included, means it can):
   ```sql
   select net.http_get('https://devweb.altanfeethi.com.sa/FoodicsWebhook/Webhook');
   select status_code, error_msg from net._http_response order by id desc limit 1;
   select public.fx_configure_webhook('https://devweb.altanfeethi.com.sa/FoodicsWebhook/Webhook', '<key>', true);   -- secrets go to the vault
   ```
   Until then it runs dry: rows in `fx_webhook_outbox` show what would be sent (`last_error = 'not sent: webhook disabled (dry run)'`).
6. **Smoke test** (before switching anything):
   ```bash
   B=https://<vercel host>/foodics/<FOODICS_FACADE_KEY>
   curl "$B/api/Category/listCategories?page=1"
   curl "$B/api/Product/listProducts"
   curl "$B/api/Table/tableById?tableId=ruh-a1"
   curl "$B/api/Product/listProducts?ids=<one product id>"   # must return 1 dish: proves the query string survives the rewrite
   ```
7. **Switch DEV.** CRM DEV app configuration `FoodicsBaseUrl` = `$B`, and the DEV GraphQL API
   `FoodicsSettings:url` = `$B` (appsettings / pipeline variable of the DEV deployment, then restart). The API
   caches the menu for `Catering_Menu_Cache_Seconds` (60 s).
8. **Roll back** by putting `https://devweb.altanfeethi.com.sa/Foodics` back in both.

## Environments

The facade serves **one environment at a time**: one webhook target, one waiter product. Move an environment
back to Foodics before pointing another one here.

| | Wrapper today (roll back to this) | Webhook for `fx_configure_webhook` |
|---|---|---|
| DEV | `https://devweb.altanfeethi.com.sa/Foodics` | `https://devweb.altanfeethi.com.sa/FoodicsWebhook/Webhook` |
| UAT | `https://uatweb.altanfeethi.com.sa/Foodics` (check the current values first) | `https://uatweb.altanfeethi.com.sa/FoodicsWebhook/Webhook` |
| Production | | `https://externalapi.altanfeethi.com.sa/FoodicsWebhook/Webhook`. **Never point the facade here.** |

On 2026-12-06 both DEV and UAT hosts resolved to a public address from public DNS, the webhook path answered
405 to a GET (it exists, POST only) and the wrapper answered 200.

**UAT** repeats steps 3 to 8 with UAT values: the UAT airport locations' `ntw_foodicsairportid` in `id_mappings`,
UAT `Waiter_Request_Product_Id` in `fx_settings`, the UAT webhook and key, then UAT CRM `FoodicsBaseUrl` and the
UAT GraphQL API's `FoodicsSettings:url`. Before switching, run on the UAT API server:
`curl.exe -sS -o NUL -w "%{http_code}" https://<vercel host>/` (200 = it can reach Vercel). UAT CRM may hold
copies of real customers: orders carry no guest identity, but confirm that UAT traffic may go to this Supabase
project (outside the Kingdom).

## Watching it

```sql
select at, method, path, query, http_status, error, ms from public.fx_request_log order by id desc limit 50;
select o.number, w.order_status, w.payload->'order' sent, w.attempts, w.sent_at, w.last_status, w.last_error
from public.fx_webhook_outbox w join public.orders o on o.id = w.order_id order by w.id desc limit 50;
```
Managers can read both tables. The log keeps 14 days.

## Known limits (DEV POC)

- **Whole environment, not per lounge.** Menu calls carry no lounge id, so once the URLs point here every lounge
  of that environment gets this menu. Lounges still on Foodics see their dishes as unavailable, and their orders
  are refused (`BRANCH_NOT_ON_NEW_SYSTEM`). Move all lounges being tested in that environment.
- **Waiter call status does not reach CRM.** The webhook updates food bookings only; `ntw_waiterrequest` is moved
  by Hayak today, so the app's waiter tracker does not follow the waiter app here yet.
- **No guest name on orders** (as with Foodics). Filling the unused `customer_notes` in the API would carry it.
- **The key is in the URL.** The API may log the full URL. Rotate `FOODICS_FACADE_KEY` if it leaks. For UAT /
  production, put the facade behind the internal gateway instead of the public internet.
- **Data location.** This Supabase project is outside the Kingdom: DEV / test data only.
