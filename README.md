# التنفيذي — Altanfeethi Catering Platform (POC)

A working catering system: orders → live kitchen display → stock deduction → VAT invoices,
plus events/quotes, purchasing, stock counts, staff scheduling and time clock.
Arabic-first (RTL) with an English toggle, styled on the Altanfeethi brand.

## Stack
- **Frontend:** Vite + React 19 + TypeScript + Tailwind v4 (installable PWA for phones)
- **Backend:** Supabase project `altanfeethi-catering-poc` (`jqolksbjgobfbtstpxtd`, ap-south-1)
  - Postgres with Row Level Security on every table
  - Business logic in SQL functions (`place_order`, `set_order_status`, `receive_po`, `auto_reorder`,
    `apply_stock_count`, `event_requirements`, `accept_quote`, `record_payment`, `zatca_tlv`, …)
  - Realtime on `orders`, `order_items`, `notifications`, `inventory_items`

## Run locally
```bash
npm install
npm run dev
```
The Supabase URL and publishable key default to the POC project (see `src/lib/supabase.ts`);
override with `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.

## Deploy to Vercel
1. Push this folder to a GitHub repo, then **Vercel → Add New → Project → Import** it
   (framework: Vite, build `npm run build`, output `dist`). `vercel.json` handles SPA routes.
2. Or from this folder: `npx vercel --prod`.

## Demo accounts (password `Demo@2026`)
| Role | Email | Lands on |
|---|---|---|
| Admin | admin@altanfeethi.demo | Dashboard |
| Operations manager | manager@altanfeethi.demo | Dashboard |
| Chef | chef@altanfeethi.demo | Kitchen display `/kds` |
| Waiter | waiter@altanfeethi.demo | Waiter app `/app/waiter` |
| Storekeeper | store@altanfeethi.demo | Inventory |
| Staff | staff@altanfeethi.demo | Staff app `/app/staff` |
| Customer | customer@altanfeethi.demo | Customer app `/app/customer` |

The login page has one-tap buttons for each role.

## 5-minute demo script
1. **Customer** (phone): browse menu → add Lamb Kabsa → *Place order*. Request an event from a package.
2. **Chef** (`/kds` on a tablet): the customer order appears in the *awaiting acceptance* bar with a sound → Accept.
3. **Waiter** (phone): pick table T3 → add items with modifiers → *Send to kitchen*. Turn Wi-Fi off and send another: it queues and syncs when back online.
4. **KDS:** tap items or *Start* → *Bump*. Waiter and customer get live status and a notification.
5. Stock is deducted automatically from recipes when the order is ready (**Inventory → Movements**).
6. Waiter: *Mark served* → *Create invoice* → pay with mada → bilingual tax invoice with a ZATCA QR.
7. **Manager → Events:** open the customer's inquiry → *Create quote* → *Send* → *Accept* (issues invoice).
   *Ingredient requirements* shows shortages → *Create PO for shortages*.
8. **Purchasing:** *Auto-reorder* builds POs for everything under reorder level → Send → Receive with batch/expiry (weighted-average cost updates).
9. **Inventory → Stock counts:** start a count, enter counted quantities, apply → adjustments posted.
10. **Staff app:** clock in (GPS), claim an open shift, tick a checklist. **Team** shows timesheets to approve.

## Brand
Tokens are in `src/index.css` (`@theme`): charcoal `#1C252C`/`#293138`, copper `#CE7A5B`/`#A25436`,
blush `#F5EAE7`, logo gradient `#813A1F → #C48063`. The logo SVG is in `public/brand/`.
The brand font (URW Geometric Arabic) is commercial; Readex Pro is used as a free substitute.

## Not production-ready yet
- ZATCA QR is Phase-1 TLV only. Fatoora Phase-2 integration (XML, signing, clearance) is still needed.
- No online payment gateway. Payments are recorded manually.
- The mobile app is a PWA. An Expo/React Native build is the next step for the app stores.
