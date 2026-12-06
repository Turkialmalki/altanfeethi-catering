# التنفيذي — Altanfeethi Catering Platform

Standalone catering for Altanfeethi lounges (replaces Foodics, per PBI 50471):
guests scan a table code to order and call a waiter, the kitchen accepts and prepares, waiters deliver,
terminal managers run the Catering Portal, and the caterer runs the back office. Arabic-first (RTL) with English.

Live demo: https://altanfeethi-catering.vercel.app

## Get started (VS Code)
```bash
git clone https://github.com/Turkialmalki/altanfeethi-catering.git
cd altanfeethi-catering
cp .env.example .env.local      # optional — defaults point at the POC backend
npm install
npm run dev                     # http://localhost:5173
code .                          # VS Code will offer the recommended extensions
```
Useful scripts: `npm run typecheck`, `npm run build`, `npm run preview`.

## How the code is organised
| Path | What it is |
|---|---|
| `src/pages/Login.tsx` | The single sign-in for every staff role (role decides what opens) |
| `src/pages/guest/` | Table web link `/t/:code`: browse → verify (OTP / member / shared-mobile name) → order, call waiter, rate |
| `src/pages/app/Waiter.tsx` | Waiter device: inbox (first to accept owns it), verify guest, deliver |
| `src/pages/Kds.tsx` | Kitchen display: accept / decline / in progress / ready |
| `src/pages/admin/` | Catering Portal (terminals, zones, tables, waiters, shifts, service, escalations, audit) and Caterer back office (menu, lounge stock, orders) |
| `src/pages/print/TableCards.tsx` | Printable QR / NFC table tent cards |
| `src/lib/` | Supabase client, auth/roles, i18n, push notifications |
| `supabase/migrations/` | Database schema, security rules (RLS) and all business logic as SQL functions |
| `supabase/functions/dispatch` | Sends device notifications (Web Push) and SMS |
| `api/foodics.ts` | Foodics-compatible facade: the ALTANFEETHI API's Foodics calls land here (see `docs/foodics-facade.md`) |
| `tests/foodics-facade/` | `npm run test:facade`: facade tests on an in-memory Postgres |
| `docs/` | Knowledge-base findings and the integration plan for the wrapper API |

## Accounts (demo password `Demo@2026`)
Guests have **no accounts** — they use the table link. Staff accounts are created by the admin in *Team → Users*.

| Platform | First name | Email |
|---|---|---|
| System administration | أحمد | admin@altanfeethi.demo |
| Catering Portal (terminal manager) | نورة (Riyadh) · هيفاء (Jeddah) | manager@ · manager.jed@ |
| Caterer back office | لمى | caterer@ |
| Kitchen display | خالد (Riyadh) · سلطان (Jeddah) | chef@ · chef.jed@ |
| Waiter device | فهد · سارة (Riyadh) · عبدالله (Jeddah) | waiter@ · waiter2@ · waiter3@ |
| Warehouse | ماجد | store@ |
| Team | يوسف | staff@ |

All emails end in `@altanfeethi.demo`. Member login on the table link: سعود, customer@altanfeethi.demo.

## Stack
Vite + React 19 + TypeScript + Tailwind v4 (PWA) · Supabase (Postgres + RLS, Realtime, pg_cron, Edge Functions) · Vercel.

## Working as a team
- Branch from `main` (`feature/…`), open a pull request, and let a teammate review. Vercel builds a preview link for every PR.
- Database changes: add a new numbered file in `supabase/migrations/` — never edit an applied one.
- Never commit secrets. `.env*` files are git-ignored (except `.env.example`, which only holds public values).

## Next: real systems
See `docs/integration-wrapper-api.md` for how this connects to the real APIs through a wrapper API, environment by environment.

Fastest path, started on DEV: `docs/foodics-facade.md`. The ALTANFEETHI API's Foodics calls are answered here
by changing two base URLs, with no change to the app, the ALTANFEETHI API or CRM.
