// Part 2 fix. Kept close to the original so the diff is easy to read.
// Changes are marked FIX. See bug-hunt/ANSWERS.md for the explanation.

type PhoneStatus = "in_stock" | "reserved" | "sold" | "returned";
type Phone = {
  imei: string;
  status: PhoneStatus;
  orderId: string | null;
  warehouse: string;
};

type Counts = {
  onHand: number; // phones physically on the shelf
  held: number; // FIX: of those, reserved for an order
  awaitingInspection: number; // FIX: of those, returned and not yet checked
};

const counts: Record<string, Counts> = {
  Karachi: { onHand: 0, held: 0, awaitingInspection: 0 },
  Lahore: { onHand: 0, held: 0, awaitingInspection: 0 },
};

// FIX: an unknown warehouse used to make the count NaN silently.
function countsFor(warehouse: string): Counts {
  const c = counts[warehouse];
  if (!c) throw new Error(`Unknown warehouse: ${warehouse}`);
  return c;
}

// FIX: every move checks the status it starts from, so calling it twice cannot change counts twice.
function expectStatus(phone: Phone, expected: PhoneStatus, message: string) {
  if (phone.status !== expected) throw new Error(message);
}

export function receive(phone: Phone) {
  const c = countsFor(phone.warehouse);
  phone.status = "in_stock";
  phone.orderId = null;
  c.onHand += 1;
}

export function reserve(phone: Phone, orderId: string) {
  if (phone.status !== "in_stock") throw new Error("That phone is not in stock");
  if (phone.orderId) throw new Error("That phone is tied to an order");
  phone.status = "reserved";
  phone.orderId = orderId;
  countsFor(phone.warehouse).held += 1; // FIX: a reserved phone is no longer for sale
}

// FIX: new. An order is cancelled before delivery: the phone goes back on sale.
export function release(phone: Phone) {
  expectStatus(phone, "reserved", "Only a reserved phone can be released");
  phone.status = "in_stock";
  phone.orderId = null;
  countsFor(phone.warehouse).held -= 1;
}

export function deliver(phone: Phone) {
  expectStatus(phone, "reserved", "Only a reserved phone can be delivered"); // FIX
  const c = countsFor(phone.warehouse);
  phone.status = "sold";
  c.onHand -= 1;
  c.held -= 1; // FIX: it was held; it has now left
}

// The customer sent the phone back after delivery.
export function customerReturn(phone: Phone) {
  expectStatus(phone, "sold", "Only a delivered phone can be returned"); // FIX
  const c = countsFor(phone.warehouse);
  phone.status = "returned";
  phone.orderId = null; // FIX (problem 2): the old order is finished; the phone is no longer tied to it
  c.onHand += 1; // it is physically back on the shelf...
  c.awaitingInspection += 1; // ...but not for sale until staff check it
}

// Staff checked a returned phone and put it back on sale.
export function backInStock(phone: Phone) {
  if (phone.status !== "returned") throw new Error("Only a returned phone can go back in stock");
  phone.status = "in_stock";
  // FIX (problem 1): do NOT add to onHand again; customerReturn already counted this phone.
  countsFor(phone.warehouse).awaitingInspection -= 1;
}

export function getOnHand(warehouse: string): number {
  return countsFor(warehouse).onHand;
}

// FIX: the website must sell from this, not from onHand.
export function getAvailable(warehouse: string): number {
  const c = countsFor(warehouse);
  return c.onHand - c.held - c.awaitingInspection;
}

export function resetForTests() {
  for (const c of Object.values(counts)) {
    c.onHand = 0;
    c.held = 0;
    c.awaitingInspection = 0;
  }
}
