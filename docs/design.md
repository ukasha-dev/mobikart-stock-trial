# MobiKart stock & order system — design

## Intent

A small version of MobiKart's hardest problem: stock counts that stay right while phones are received,
held, packed, shipped, delivered, returned and re-sold, and while customers race for the last unit.
Correctness and proof (tests) come before breadth.

## Core principle

**Phone rows are the only source of truth. Counts are derived, never stored.** The database enforces
the rules that must always hold; application code cannot forget them.

## Stack and why

| Area | Choice | Rejected |
|---|---|---|
| App | Next.js 16 App Router, TypeScript, Server Actions | FastAPI + React: two languages, brief asks to ask first, no gain |
| DB | PostgreSQL 17 in Docker Compose | Supabase: needs account/network, awkward test DB |
| Data access | Drizzle ORM + postgres.js; SQL migrations committed | Prisma: row locks need raw SQL, hides SQL; Kysely: no migration tool |
| Validation | Zod | — |
| Tests | Vitest against a real Postgres test database | Mocks / PGlite: cannot test locks or real concurrency |
| CI | GitHub Actions with a Postgres service | — |
| UI | Plain HTML + one CSS file (light styling) | Styling not needed; no UI library to explain |

## Data model

- `products(id, brand, name)`
- `variants(id, product_id, ram_gb, storage_gb)` unique per product
- `skus(id, variant_id, colour)` unique per variant — the sellable unit (variant + colour)
- `warehouses(id, name)`
- `phones(id, sku_id, warehouse_id, imei1, imei2?, cost_pkr int > 0, status, created_at, updated_at)`
- `imeis(imei pk, phone_id)` — makes an IMEI unique across both IMEI slots of all phones
- `orders(id, sku_id, warehouse_id, phone_id, customer_name, customer_phone, city, status, ...)`
  - partial unique index on `phone_id` where status in (placed, packed, shipped): a phone is in at most one open order
- `status_events(id, entity, entity_id, from_status, to_status, actor, at)` — written by triggers
- view `stock_levels`: per sku × warehouse: on_hand, held, available, awaiting_inspection

## Phone lifecycle

| Status | Physically in warehouse | Counts as |
|---|---|---|
| in_stock | yes | available |
| reserved | yes | held |
| packed | yes | held |
| shipped | no | — |
| sold | no | — |
| returned | yes | on hand, awaiting inspection, not sellable |
| returned_to_supplier | no (final) | — |

on_hand = in_stock + reserved + packed + returned.

Transitions: receive → in_stock; order placed in_stock→reserved; packed reserved→packed (or swap: held
phone back to in_stock, scanned phone in_stock→packed); cancelled reserved|packed→in_stock; shipped
packed→shipped; delivered shipped→sold; returned shipped|sold→returned; inspection
returned→in_stock | returned_to_supplier.

## Order lifecycle

Placed→Packed|Cancelled; Packed→Shipped|Cancelled; Shipped→Delivered|Returned; Delivered→Returned;
Cancelled, Returned final. The table lives in one pure module used by services and tests.

## Concurrency

- Placing an order: in a transaction, `SELECT … FOR UPDATE SKIP LOCKED LIMIT 1` an in_stock phone of
  the SKU in the chosen warehouse, then reserve it. Two buyers of the last phone: one gets it, the
  other finds none and is refused.
- Status changes are compare-and-set (`UPDATE … WHERE status = expected`); 0 rows → conflict error.
- Constraints are the backstop: unique IMEIs, partial unique index on open orders, CHECKs.

## Audit

Triggers on `phones` and `orders` insert into `status_events` on insert and on status change.
The actor comes from `set_config('app.actor', …, true)` set at the start of each transaction; the
trigger refuses a change with no actor. No login: staff choose "acting as" (cookie); shop orders
use `customer:<name>`.

## Assumptions (brief unclear)

1. Warehouse for a shop order: the one with most available units of the SKU (tie → lowest id).
2. Packing a different IMEI than the held one: allowed if same SKU, same warehouse, in_stock; holds swap atomically.
3. Returned order → phone `returned` (awaiting inspection); staff restock or send to supplier.
   Shipped→Returned = courier could not deliver / refused.
4. IMEIs are unique forever across both slots; a phone sent to the supplier cannot be re-received.
5. Cancel after Packed → phone back to in_stock.
6. One phone per order; customer details are fake name, phone, city.

## Non-goals

Login, payments, email, styling, deployment, multi-item orders, stock transfers between warehouses.
