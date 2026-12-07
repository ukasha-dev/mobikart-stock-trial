// @ts-nocheck: kept exactly as the brief gave it. Under strict TypeScript, `onHand[phone.warehouse] += 1`
// is flagged "possibly undefined": the same unknown-warehouse NaN bug noted in ANSWERS.md.
// The code exactly as given in the brief (Part 2). Do not fix it here: the tests prove the bugs against it.
type PhoneStatus = "in_stock" | "reserved" | "sold" | "returned";
type Phone = {
  imei: string;
  status: PhoneStatus;
  orderId: string | null;
  warehouse: string;
};

// Phones on hand per warehouse. The website sells from this number.
const onHand: Record<string, number> = { Karachi: 0, Lahore: 0 };

export function receive(phone: Phone) {
  phone.status = "in_stock";
  onHand[phone.warehouse] += 1;
}

export function reserve(phone: Phone, orderId: string) {
  if (phone.status !== "in_stock") throw new Error("That phone is not in stock");
  if (phone.orderId) throw new Error("That phone is tied to an order");
  phone.status = "reserved";
  phone.orderId = orderId;
}

export function deliver(phone: Phone) {
  phone.status = "sold";
  onHand[phone.warehouse] -= 1;
}

// The customer sent the phone back after delivery.
export function customerReturn(phone: Phone) {
  phone.status = "returned";
  onHand[phone.warehouse] += 1;
}

// Staff checked a returned phone and put it back on sale.
export function backInStock(phone: Phone) {
  if (phone.status !== "returned") throw new Error("Only a returned phone can go back in stock");
  phone.status = "in_stock";
  onHand[phone.warehouse] += 1;
}

// Added for tests only: read and reset the module's counter.
export function getOnHand(warehouse: string): number {
  return onHand[warehouse] ?? 0;
}
export function resetForTests() {
  for (const k of Object.keys(onHand)) onHand[k] = 0;
}
