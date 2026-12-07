# Part 2: Bug hunt answers

Files: [`original.ts`](original.ts) (the brief's code, unchanged apart from two test helpers),
[`fixed.ts`](fixed.ts) (the fix, changes marked `FIX`), [`bug-hunt.test.ts`](bug-hunt.test.ts).

Run: `npx vitest run --project unit`. Each scenario runs against both files. On `original.ts` it is
marked `it.fails`, so the run only passes if the scenario really fails there. The git history also shows
the tests committed (failing) before the fix.

## Problem 1: "The website shows 3 in Karachi, but only 2 are on the shelf"

**Cause.** A returned phone is counted twice. `customerReturn` adds 1 to `onHand` when the phone comes
back. Then `backInStock` adds 1 *again* when staff put it back on sale. The phone came onto the shelf
once, but the counter went up twice. Every phone that goes through return → back in stock leaves the
count one too high, forever.

Example: receive 2 phones (2), deliver one (1), customer returns it (2), staff put it back on sale (3).
The shelf has 2.

There is a second cause of "shows more than we have": the website sells from `onHand`, and `reserve` does
not change it. A phone that is reserved for someone else's order is still shown for sale, so two
customers can buy the same phone.

**Fix.** `backInStock` no longer touches `onHand`; it only moves the phone from "awaiting inspection"
to "for sale". The module now keeps `held` (reserved) and `awaitingInspection` alongside `onHand`, and
the website should sell from `getAvailable() = onHand − held − awaitingInspection`.

## Problem 2: "When I try to reserve a returned phone: That phone is tied to an order"

**Cause.** `reserve` sets `phone.orderId`, and nothing ever clears it. After delivery, return and back in
stock, the phone's status is `in_stock` again, but `orderId` still points at the old, finished order.
`reserve` checks `orderId` and refuses.

**Fix.** `customerReturn` clears `orderId`: once the phone is back, the old order no longer owns it.
(The order itself should keep a record of which phone it shipped; that belongs on the order, not on the
phone. In the main app, `orders.phone_id` keeps the history and "tied to an order" means "an *open*
order points at it".)

## Other things I changed or would change

Changed in `fixed.ts`:

- **No status checks** on `deliver` and `customerReturn`. Calling `deliver` twice (a double click, a retry
  after a timeout) dropped the count twice; calling `customerReturn` on a phone never delivered added
  a phantom phone. Every move now checks the status it starts from.
- **No way to cancel.** Added `release()` for a reserved phone whose order is cancelled.
- **Unknown warehouse** made `onHand["Quetta"]` become `NaN` silently. It now throws.
- `receive` clears `orderId` too.

Would change beyond this snippet (done this way in the main app):

- **Do not store a counter at all.** The count is a copy of information that already exists in the phone
  records, and copies drift: that is exactly what happened here. Count the phones by status instead
  (`SELECT count(*) … GROUP BY warehouse, status`). At larger scale, keep a counter but update it only
  inside the same database transaction as the phone change, and run a regular reconciliation against
  the phone rows.
- **The counter is a module-level variable**: it lives in one server process's memory, is lost on restart,
  and two servers would each have their own. Two requests at the same time can also both read "1 left".
  It must live in the database, changed inside transactions with row locks.
- **The status list is too small.** There is no "packed" or "shipped": a phone on the courier's bike is
  counted as on the shelf until delivery. "returned" mixes "back and waiting to be checked" with
  "faulty, going back to the supplier".
- **No record of who changed what.** Each move should write a history row.

## Repairing the live database (no shelf recount)

The phone records (one row per IMEI, with status and warehouse) are far more trustworthy than the
counter: the counter is what the bug corrupted. The plan is to rebuild the counts from them, and to
check the phone records themselves against order history before trusting them.

1. **Stop the damage first.** Release the fixed code. Until it is live, every return adds more error, so
   any repair made earlier would drift again.
2. **Back up.** Take a full database snapshot and also copy the counter table to
   `stock_counts_before_repair` so every change can be compared and undone.
3. **Pick a quiet moment and freeze the counters.** Run the repair when orders are lowest, inside a
   transaction that locks the counter rows (`SELECT … FOR UPDATE`) so no order changes them half-way.
   If that is not possible, pause the shop's "add to cart" for a few minutes.
4. **Fix the phone records before trusting them.** Find phones with status `in_stock` whose `orderId`
   is still set (the problem 2 symptom). Check each against the order: if the order is delivered and the
   phone was later returned, clear `orderId`. If the order is still open, the phone really is reserved:
   set status `reserved`. Log every change with a reason ("repair: stale orderId after return").
5. **Recompute the true counts** per warehouse and product from the phone records: on hand = phones in
   statuses that are physically in the warehouse (in stock, reserved, returned awaiting check).
6. **Compare and report before changing anything.** Produce a table: warehouse, product, counter value,
   recomputed value, difference. Expect the differences to be positive (counter too high) and roughly
   equal to the number of returns put back on sale per product. A product whose difference is negative,
   or much bigger than its returns, points at a different problem: investigate it separately and leave
   it out of the automatic repair.
7. **Spot-check, not full recount.** Ask the warehouses to count just a handful of the products with the
   biggest differences (and two with no difference, as a control). If those match the recomputed
   numbers, the method is trusted.
8. **Apply the correction** in one transaction: set each counter to the recomputed value, and write an
   adjustment row per product to the history table (old value, new value, reason "reconciliation after
   double-count bug", who ran it). Commit.
9. **Check orders sold against phantom stock.** Orders placed when the counter was too high may have no
   phone to send. List open orders that have no phone reserved/packed against them, and have staff
   contact those customers.
10. **Keep watching.** Add a nightly job that recomputes counts from phone records and alerts on any
    difference. Then remove the stored counter altogether and count from phone records.
