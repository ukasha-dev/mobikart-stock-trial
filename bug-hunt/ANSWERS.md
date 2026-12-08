# Part 2: Bug hunt

- `original.ts`: the code from the brief, unchanged apart from a comment at the top and two small helpers for the tests
- `fixed.ts`: the fixed code, changes marked with `FIX`
- `bug-hunt.test.ts`: the same tests run against both files. They're marked as expected to fail on the original, so `npm test` passes only if they really fail there and pass on the fix.

## Problem 1: "Website shows 3 in Karachi, but only 2 are on the shelf"

A returned phone gets counted twice. `customerReturn` adds 1 to `onHand` when the phone comes back, and then `backInStock` adds 1 again when staff put it back on sale. The phone only came back once.

Example: receive 2 phones (count 2), deliver one (1), customer returns it (2), staff put it back on sale (3). The shelf has 2.

There's a second reason the website shows too many: it sells from `onHand`, and `reserve` doesn't change that number. So a phone already reserved for one customer is still shown as available to the next.

Fix: `backInStock` no longer touches `onHand`. I also track reserved phones and returned phones that haven't been checked yet, and the website should sell from `onHand - held - awaitingInspection`.

## Problem 2: "That phone is tied to an order"

`reserve` writes the order ID onto the phone, but nothing ever clears it. After the phone is returned and put back in stock, it still points to the old order, so `reserve` refuses it.

Fix: `customerReturn` clears `orderId`.

## Other things I changed

- `deliver` and `customerReturn` didn't check the phone's status, so calling `deliver` twice (a double click, say) would lower the count twice. Every function now checks the status it expects.
- There was no way to cancel a reservation, so I added `release()`.
- An unknown warehouse name made the count `NaN` without any error. It now throws.

What I'd change beyond that: don't keep a counter at all. Count the phones by status instead (that's what the main app does). Also, the counter is a variable in memory, so it's lost on restart and each server would have its own copy.

## Fixing the wrong counts in the live database

The phone records (one row per IMEI with its status) are more reliable than the counter, so I'd rebuild the counts from them:

1. Release the fix first, otherwise every new return keeps adding errors.
2. Take a full backup, and copy the current counts to a separate table so every change can be compared and undone.
3. Clean up the phone records. Find phones marked in stock that still have an order ID. Check each one against its order: if the order is finished, clear the order ID. If the order is still open, mark the phone as reserved.
4. Recalculate the true count for each product and warehouse from the phone records (phones that are physically in the warehouse).
5. Before changing anything, compare the old count with the new one per product. The old count should be too high by roughly the number of returns put back on sale. Investigate anything that doesn't fit that pattern separately rather than fixing it automatically.
6. Ask the warehouses to count a few of the products with the biggest differences. If those match the recalculated numbers, the method is trusted.
7. Apply the new counts in one transaction at a quiet time, and log each change (old value, new value, reason, who ran it).
8. Check open orders that may have been sold against phones that don't exist, and contact those customers.
9. Add a nightly job that compares the counter with the phone records and alerts on any difference.
