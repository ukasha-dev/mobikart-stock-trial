# MobiKart stock & order system (developer trial)

A small phone stock and order system: every phone tracked by IMEI, stock in two warehouses, orders moving
through packing, courier, delivery and returns. Plus the Part 2 bug hunt.

**Stack:** TypeScript, Next.js 16 (App Router, Server Actions), PostgreSQL 17 (Docker), Drizzle ORM, Zod, Vitest.

**Time spent:** _fill in_ hours.

---

## 1. Install, run, seed, test

Needs Node 22+ and Docker.

```bash
npm install
cp .env.example .env          # local connection strings (Postgres on port 5433)
npm run db:up                 # start Postgres in Docker (creates mobikart and mobikart_test)
npm run db:migrate            # create tables, view and triggers
npm run db:seed               # sample data: 4 phone models, 12 SKUs, ~30 phones, 5 orders (clears the database first)
npm run dev                   # http://localhost:3000  (shop)  and  /admin  (staff)
```

**Tests: one command**

```bash
npm test
```

This starts Postgres if it isn't running, migrates the separate `mobikart_test` database, and runs all
unit and integration tests (about 75, including the Part 2 tests). `npm run typecheck` checks types.
CI runs the same in [.github/workflows/test.yml](.github/workflows/test.yml).

### Pages

| Shop | Staff (`/admin`) |
|---|---|
| `/` phones, `/shop/:id` pick variant + colour and order one phone | **Receive** add a phone by IMEI · **Stock** on hand / held / available per SKU and warehouse · **Orders** list and per-order screen (pack by IMEI, move status, history) · **Inventory** every phone, filter by status/warehouse, search IMEI, inspect returns · **History** every status change |

No login (out of scope): staff choose who they are with **Acting as** in the header; it is recorded on
every change they make. Shop orders are recorded as `customer:<name>`.

---

## 2. Design

### The one idea

**Phone rows are the only source of truth; stock counts are never stored.** On hand, held and available are
counted from phone statuses by a database view ([`stock_levels`](drizzle/0001_stock_view_and_audit.sql)).
A stored counter is a copy, and copies drift: that is exactly the Part 2 bug. Because the counts are derived,
"the stock count matches the phones physically in the warehouse" holds by construction.

The rules that must always hold are enforced **in the database**, so no code path (or hand-written SQL)
can skip them. Application code checks them too, to give friendly messages.

### Data model

```
products ─< variants (RAM/storage) ─< skus (colour) ─< phones >─ warehouses
                                         │              │  └── imeis (every IMEI of every phone, one column)
                                         └──< orders >──┘ (orders.phone_id: the phone held or shipped)
status_events: every status change of a phone or order (written by triggers)
stock_levels (view): per SKU x warehouse: on_hand, held, available, awaiting_inspection
```

| Table | Key rules (database constraints) |
|---|---|
| `phones` | IMEI 1 and 2 are 15 digits; IMEI 2 ≠ IMEI 1; cost > 0, whole rupees; status is an enum. SKU, warehouse and IMEIs can never change after receipt (trigger). |
| `imeis` | Primary key on `imei`: an IMEI is unique across **both** slots of **all** phones (phone A's IMEI 1 can't be phone B's IMEI 2). |
| `orders` | Partial unique index on `phone_id` where status is placed / packed / shipped: **a phone can be in at most one open order**. |
| `status_events` | Append-only (trigger). Each row: entity, id, from → to, actor, time. |

A **SKU** is one variant in one colour (e.g. Infinix Smart 20, 4GB/64GB, Shadow Black): the thing a customer
orders and the unit stock is counted in.

### Life of a phone

| Status | In the warehouse? | Counted as |
|---|---|---|
| `in_stock` | yes | **available** |
| `reserved` | yes | held (an order is waiting for it) |
| `packed` | yes | held (in a box, not yet collected) |
| `shipped` | no | with the courier |
| `sold` | no | delivered |
| `returned` | yes | on hand, **awaiting inspection**, not for sale |
| `returned_to_supplier` | no | final |

```mermaid
stateDiagram-v2
  [*] --> in_stock: received
  in_stock --> reserved: order placed
  reserved --> in_stock: order cancelled / swapped out at packing
  reserved --> packed: order packed (this IMEI)
  in_stock --> packed: order packed with a different available phone
  packed --> in_stock: order cancelled
  packed --> shipped: order shipped
  shipped --> sold: order delivered
  shipped --> returned: courier return
  sold --> returned: customer return
  returned --> in_stock: inspected OK, back on sale
  returned --> returned_to_supplier: faulty
  returned_to_supplier --> [*]
```

`on_hand = in_stock + reserved + packed + returned`, `held = reserved + packed`, `available = in_stock`.

### Order statuses and what each does to the phone

| Order move | Phone move |
|---|---|
| (new) → placed | a specific `in_stock` phone → `reserved` |
| placed → packed | staff scan an IMEI: held phone → `packed`, **or** a different available phone (same SKU, same warehouse) → `packed` and the held one → `in_stock` |
| placed → cancelled | `reserved` → `in_stock` |
| packed → cancelled | `packed` → `in_stock` |
| packed → shipped | `packed` → `shipped` |
| shipped → delivered | `shipped` → `sold` |
| shipped → returned, delivered → returned | → `returned` (then staff inspect: back on sale or to supplier) |
| cancelled, returned | final |

The order table is written once in [`src/domain/transitions.ts`](src/domain/transitions.ts); the database
enforces the same table in a trigger, and a test checks every pair so the two can't disagree.

### "Exactly one customer gets the last phone"

Placing an order runs in one transaction:

1. Find warehouses with this SKU available.
2. `SELECT … FROM phones WHERE sku = ? AND warehouse = ? AND status = 'in_stock' LIMIT 1 FOR UPDATE SKIP LOCKED`.
   Row locks mean two buyers can never take the same phone; `SKIP LOCKED` makes the second buyer move on
   to another phone (or find none) instead of queuing.
3. Insert the order and set the phone `reserved` (compare-and-set: `… WHERE status = 'in_stock'`).

Every other status change locks the order row first (`FOR UPDATE`), then the phone, so two staff clicking
"cancel" and "ship" at once can't both succeed, and locks are always taken in the same order (no deadlocks).

Underneath that, the partial unique index refuses a second open order for the same phone. I checked this
layering by deleting the row lock: the race test failed, and 10 of 20 buyers hit the unique index instead
of a clean "out of stock". The index alone prevents double-selling; the lock is what makes it a clean answer.

### Every change recorded: what, when, by whom

Triggers on `phones` and `orders` write a `status_events` row on insert and on every status change. Each
transaction sets the actor with `set_config('app.actor', …, true)` (local to the transaction, so a pooled
connection never leaks it); **the trigger refuses a change with no actor**. Because it's in the database,
no code path can forget it.

### Code layout

```
src/domain/          pure logic: IMEI check digit, status tables (unit-tested)
src/server/db/       Drizzle schema, client, transaction helper that sets the actor
src/server/services/ every write: receive, place, pack, move, inspect (framework-free)
src/server/queries.ts read queries for the pages
src/app/             pages (server components) + actions.ts (thin Server Actions → services)
drizzle/             SQL migrations (generated schema + hand-written view and triggers)
tests/unit, tests/integration (real Postgres)
bug-hunt/            Part 2
```

### Why these tools

| Choice | Instead of | Why |
|---|---|---|
| Next.js + Server Actions | FastAPI + React | The brief's stack; one language, one codebase. Business logic lives in a framework-free service layer, so tests call it directly. |
| PostgreSQL in Docker | Supabase | Works offline, one command, separate test database. |
| Drizzle | Prisma | Row locks (`FOR UPDATE SKIP LOCKED`), partial indexes and CHECKs are first-class; the SQL is visible, which matters when correctness lives in SQL. Migrations are plain SQL files. |
| Triggers for audit and transition rules | App code only | "Must always hold": the database is the one place no path can bypass. |
| Vitest + real Postgres | Mocks / PGlite | The rules are about locks, constraints and concurrency; only a real Postgres with a connection pool can test them. PGlite has a single connection, so it can't run a race. |
| One plain CSS file, light styling | Tailwind / component library | Styling is out of scope, so no extra dependencies: just enough to make the screens easy to read (status badges, aligned numbers, IMEIs grouped as model code / serial / check digit). |

### Tests

- **Unit**: IMEI check digit (valid, wrong digit, length, letters, swapped neighbours, spaces/dashes), the order table for every pair.
- **Every order path**: generated from the order table (8 paths), each run against real Postgres. After every step: the phone's status and the warehouse's on hand / held / available / awaiting are compared with an independent expected table, and **invariants** are checked: open orders match their phone; every held phone has exactly one open order; held (from phones) equals open orders (from orders); the history's latest event equals each phone's and order's current status; every event has an actor.
- **Races**: 20 buyers / 1 phone → exactly 1 order; 20 buyers / 5 phones in 2 warehouses → exactly 5; two orders packing the same spare phone → 1; cancel vs ship at once → 1; double-click → applied once.
- **Rules**: receive validation (check digit, duplicates across slots and warehouses, IMEI 2 = IMEI 1, cost), packing (wrong colour/variant/warehouse, phone held by another order, unknown IMEI, swap, IMEI 2), returns (not sellable until inspected, sellable again after restock, supplier return leaves stock), illegal moves.
- **Database guards**: change without actor refused, illegal moves refused even from raw SQL, phone can't silently change warehouse, history append-only.

---

## 3. Assumptions (where the brief was unclear)

1. **Which warehouse ships a shop order?** The customer doesn't choose. The system holds a phone in the warehouse with the most available units of that SKU (tie → lower id). Simple and spreads stock; a real system would use the customer's city.
2. **A phone is held at order time.** "Phones held for orders" needs a per-warehouse count, so placing an order holds a specific phone. At packing, staff may scan a **different** available phone of the same SKU **in the same warehouse** (the one in front of them); the held phone is released in the same transaction. A phone from another warehouse is refused.
3. **Returned (from shipped or delivered)** means the phone is back in its warehouse, counted on hand but **not for sale** until staff inspect it: back on sale (`in_stock`) or faulty (`returned_to_supplier`). Shipped → Returned = the courier brought it back (refused / undeliverable).
4. **Cancelling a packed order** puts the phone straight back on sale (it never left the building).
5. **IMEIs are unique forever**, across IMEI 1 and IMEI 2 of all phones, including phones sent to the supplier. A repaired phone coming back would need a separate "re-receive" flow.
6. **One phone per order.** Customer details are name, phone number and city (made up in the seed).
7. **Cost** is stored per phone in whole rupees and isn't shown to customers.
8. **"By whom"** without login: a staff picker stored in a cookie; customers by the name they type.
9. **Stock transfers between warehouses** are out of scope; the database refuses changing a phone's warehouse, so stock can't move without a record.

---

## 4. What's missing / what I'd do next

- **Real authentication and roles** (staff vs customer); today anyone can open `/admin`, and the order confirmation page is reachable by id.
- **Holds never expire.** A real shop would release unpaid holds after a time limit (a scheduled job moving old `placed` orders to `cancelled`).
- **Warehouse choice by customer city**, and transfers between warehouses (a recorded move: out of one, in to another).
- **Bulk receive** (paste or scan many IMEIs at once) with per-line errors.
- **Performance at scale**: the view counts phone rows; with millions of phones I'd keep a counter table updated in the *same transaction* as the phone change, plus a nightly reconciliation against the rows.
- **Browser tests** (Playwright) for the main flows; I clicked through them manually (shop order, pack with wrong then right IMEI, return inspection, duplicate receive).
- Purchase-cost reporting, pagination on long lists, nicer UI.

---

## 5. How I used AI

_Draft. Review and edit so it is in your own words; add your chat export._

- **Tool:** Claude Code (Claude Opus) in VS Code, for research and planning, writing code and tests, and debugging. I reviewed every file and can explain each line.
- **Planning:** I asked it to compare stack options against the brief and industry practice (Next.js vs FastAPI, Drizzle vs Prisma, Docker vs Supabase, counted vs stored stock, row locks vs serializable transactions) before writing code; the decisions are in [docs/design.md](docs/design.md).
- **Where the AI got it wrong, and how I noticed:**
  - It wrote on the receive page that the form "keeps your product and warehouse choice between scans". It didn't: the page reloads after each receive and the dropdowns reset. I found it by clicking through the page; fixed by sending the choices back in the URL.
  - Its first database-guard tests failed although the guards worked: Drizzle wraps Postgres errors as "Failed query…" with the real message in `cause`. Reading the test output showed the guards were fine and the assertions were wrong.
  - It first used a Postgres health check that passed while Postgres was still initialising (the first-boot server listens only on a socket), so tools connected to a server that was about to restart. Fixed by checking over TCP.
- **Checking the tests themselves:** I deliberately removed the row lock to make sure the race test fails without it (it did), rather than trusting a green run.

---

## Part 2: Bug hunt

Answers, fix and tests: [bug-hunt/ANSWERS.md](bug-hunt/ANSWERS.md).
