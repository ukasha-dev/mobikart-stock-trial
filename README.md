# MobiKart stock and order system

Trial task: a small stock and order system for phones tracked by IMEI across two warehouses, plus the Part 2 bug hunt.

Stack: TypeScript, Next.js 16 (App Router), PostgreSQL 17 in Docker, Drizzle ORM, Vitest.

Time spent: about 2 hours 20 minutes with AI help. Roughly 1 hour planning and building, 1 hour testing (automated tests, plus testing the pages in a browser with Playwright and by hand), and 20 minutes on documentation.

## Running it

You need Node 22+ and Docker.

```bash
npm install
cp .env.example .env
npm run db:up        # starts Postgres
npm run db:migrate   # creates the tables
npm run db:seed      # loads sample data (wipes existing data)
npm run dev          # http://localhost:3000
```

The shop is at `/` and the staff side is at `/admin`. There's no login, so staff pick their name from the "Acting as" menu at the top. That name is saved against every change they make.

Tests:

```bash
npm test
```

This starts Postgres if it isn't running, sets up a separate test database and runs all the tests.

## Data model

- `products`, `variants` (RAM/storage) and `skus` (a variant in one colour, e.g. Infinix Smart 20 4GB/64GB Shadow Black)
- `warehouses` (Karachi, Lahore)
- `phones`: one row per physical phone, with IMEI 1, optional IMEI 2, SKU, warehouse, cost in rupees and status
- `imeis`: every IMEI of every phone in one column, so the same number can't be used twice, even across IMEI 1 and IMEI 2
- `orders`: one phone per order, with the customer's name, number and city
- `status_events`: history of every status change (what, when, who)

I don't store stock counts anywhere. The stock page counts phone rows by SKU, warehouse and status (a view called `stock_levels`). A stored counter is a copy of the phone data, and copies drift, which is exactly the Part 2 bug.

## Life of a phone

| Status | In the warehouse? | Sellable? |
|---|---|---|
| in_stock | yes | yes |
| reserved | yes | no (held for an order) |
| packed | yes | no (held for an order) |
| shipped | no | no |
| sold | no | no |
| returned | yes | no (waiting to be checked) |
| returned_to_supplier | no | no |

What moves it:

- received by staff → `in_stock`
- order placed → `reserved`
- order packed → `packed`
- order cancelled → back to `in_stock`
- order shipped → `shipped`, then delivered → `sold`
- order returned (from shipped or delivered) → `returned`
- staff check a returned phone → `in_stock` again, or `returned_to_supplier` if faulty

On the stock page, on hand is in_stock + reserved + packed + returned, held is reserved + packed, and available is in_stock.

Order statuses follow the table in the brief exactly.

## How the main rules are kept

- **Last phone, two buyers:** placing an order locks one in-stock phone inside a transaction (`SELECT ... FOR UPDATE SKIP LOCKED`). A second buyer skips the locked phone and gets "out of stock". There's also a database rule that a phone can only be in one open order. A test sends 20 buyers at 1 phone and checks that exactly 1 order succeeds.
- **Counts match the shelf:** counts are calculated from the phone rows, so there's nothing to get out of sync.
- **Every change recorded:** database triggers write a history row for every phone and order status change. A change with no actor is refused.

## Assumptions

1. The customer doesn't choose a warehouse. The order goes to the warehouse with the most available units of that phone.
2. A specific phone is held as soon as the order is placed. When packing, staff can scan a different phone if it's the same variant and colour, in the same warehouse, and available. The held phone then goes back on sale.
3. Shipped → Returned means the courier brought it back. In both return cases the phone goes back to its warehouse as "returned" and isn't sold again until staff check it.
4. Cancelling a packed order puts the phone straight back on sale, since it never left the warehouse.
5. An IMEI can only ever be used once, including phones sent back to the supplier.
6. One phone per order.

## What's missing

- Login and roles. Anyone can open `/admin`.
- Held phones never expire. A real shop would cancel unpaid orders after some time.
- No stock transfers between warehouses.
- The pages were tested in a browser, with Playwright and by hand (placing an order, packing with a wrong and a right IMEI, restocking a return, receiving a duplicate IMEI), but those checks aren't saved as a test suite in the repo yet.
- At very large scale, counting rows on every page load would get slow. I'd then keep a counter updated in the same transaction as the phone change, with a nightly check against the phone rows.

## Use of AI

I used Claude Code (in VS Code) to compare tech choices against the brief, write code and tests, and debug. I went through every file and can explain it.

One example where it got something wrong: it wrote on the receive page that the form keeps your product and warehouse selection between scans. It didn't, because the page reloads after each submit and the dropdowns reset. I noticed while testing the page in the browser, and fixed it by passing the selections back in the URL.


## Part 2

See [bug-hunt/ANSWERS.md](bug-hunt/ANSWERS.md). The fixed code is in `bug-hunt/fixed.ts` and the tests are in `bug-hunt/bug-hunt.test.ts`.
