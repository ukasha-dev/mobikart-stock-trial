# MobiKart stock & order system — implementation plan

**Goal:** Next.js + Postgres app for IMEI-tracked phone stock and orders, plus the Part 2 bug fix, proven by tests.
**Architecture:** Framework-free service layer (`src/server/services/*`) does every write inside a Postgres
transaction with the actor set; Server Actions are thin wrappers; counts come from a SQL view.
**Tech stack:** Next.js 16, TypeScript, Drizzle ORM + postgres.js, PostgreSQL 17 (Docker), Zod, Vitest.
**Spec:** `docs/design.md`

## Global constraints
- IMEI: 15 digits, Luhn check digit. IMEI 2 optional, ≠ IMEI 1, unique across both slots.
- Cost in whole rupees (integer > 0).
- Order transitions exactly as the brief's table.
- Every phone/order status change recorded with actor and time.
- One command runs all tests: `npm test`.

## Review focus
1. Two buyers for the last phone → exactly one order (race test, 20 parallel).
2. Packing an IMEI held by another order, of another SKU, or in another warehouse → rejected.
3. Same order moved twice concurrently (e.g. cancel vs pack) → one wins, the other gets a conflict.
4. IMEI input with spaces/dashes → normalised then checked; letters → rejected.
5. Returned phone restocked → can be ordered again (bug 2 analogue).

## Tasks
1. **Scaffold:** package.json, tsconfig, next config, docker-compose (dev + test DBs), drizzle config, vitest config, `.env.example`, `.gitignore`. Verify `npm run build` and `docker compose up`.
2. **Domain (pure):** `src/domain/imei.ts` (`normalizeImei`, `isValidImei`), `src/domain/transitions.ts` (`ORDER_TRANSITIONS`, `canTransition`). Unit tests first.
3. **Schema + migrations:** `src/server/db/schema.ts`, generated migration + custom migration for `stock_levels` view and audit triggers. Test DB global setup runs migrations.
4. **Services + integration tests (TDD):** `receivePhone`, `placeOrder`, `packOrder`, `shipOrder`, `deliverOrder`, `cancelOrder`, `returnOrder`, `restockPhone`, `returnToSupplier`, `getStockLevels`, `listInventory`, `listOrders`. Invariant checker helper; path-enumeration test; race tests.
5. **Seed script:** `npm run db:seed` with fake products, 2 warehouses, valid generated IMEIs.
6. **Pages:** shop (`/`, `/shop/[productId]`, order confirmation), admin (`/admin/receive`, `/admin/stock`, `/admin/orders`, `/admin/orders/[id]`, `/admin/inventory`, `/admin/history`), acting-as picker.
7. **Part 2:** `bug-hunt/original.ts`, `bug-hunt/fixed.ts`, `bug-hunt/bug-hunt.test.ts` (tests `it.fails` on original, pass on fixed), `bug-hunt/ANSWERS.md`.
8. **CI + README:** `.github/workflows/test.yml`; README per Part 3.

Commit after each task (smaller where natural).
