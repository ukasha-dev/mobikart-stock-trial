import { beforeEach, describe, expect, it } from "vitest";
import * as original from "./original";
import * as fixed from "./fixed";

type Impl = typeof fixed;

/**
 * The same scenarios run against both versions.
 * On the original they are marked `fails`: Vitest passes the run only if the test really fails there.
 */
function scenarios(impl: Impl, t: typeof it) {
  const newPhone = () => ({ imei: "490154203237518", status: "in_stock" as const, orderId: null, warehouse: "Karachi" });

  beforeEach(() => impl.resetForTests());

  t("problem 1: on-hand matches the shelf after a return is put back on sale", () => {
    // Shop story: 2 phones received, one sold, returned, put back on sale -> 2 on the shelf.
    const a = { ...newPhone() };
    const b = { ...newPhone(), imei: "356938035643809" };
    impl.receive(a);
    impl.receive(b);
    impl.reserve(a, "order-1");
    impl.deliver(a);
    impl.customerReturn(a);
    impl.backInStock(a);
    expect(impl.getOnHand("Karachi")).toBe(2); // original shows 3
  });

  t("problem 2: a returned phone put back on sale can be reserved for a new order", () => {
    const a = { ...newPhone() };
    impl.receive(a);
    impl.reserve(a, "order-1");
    impl.deliver(a);
    impl.customerReturn(a);
    impl.backInStock(a);
    expect(() => impl.reserve(a, "order-2")).not.toThrow(); // original: "That phone is tied to an order"
  });

  t("the website number (available) excludes phones held for orders", () => {
    const a = { ...newPhone() };
    impl.receive(a);
    impl.reserve(a, "order-1");
    expect(impl.getAvailable("Karachi")).toBe(0);
  });

  t("delivering the same phone twice does not drop the count twice", () => {
    const a = { ...newPhone() };
    const b = { ...newPhone(), imei: "356938035643809" };
    impl.receive(a);
    impl.receive(b);
    impl.reserve(a, "order-1");
    impl.deliver(a);
    try {
      impl.deliver(a);
    } catch {
      /* the fix refuses the second delivery */
    }
    expect(impl.getOnHand("Karachi")).toBe(1);
  });

  t("a phone that was never delivered cannot be 'returned' and counted again", () => {
    const a = { ...newPhone() };
    impl.receive(a);
    try {
      impl.customerReturn(a);
    } catch {
      /* the fix refuses it */
    }
    expect(impl.getOnHand("Karachi")).toBe(1);
  });
}

describe("original code (each scenario must fail)", () => {
  // getAvailable does not exist in the original; the website sells from onHand, so that is its "available".
  const impl = { ...original, getAvailable: original.getOnHand } as unknown as Impl;
  scenarios(impl, it.fails as unknown as typeof it);
});

describe("fixed code (each scenario must pass)", () => {
  scenarios(fixed, it);
});

describe("fixed code: behaviour added by the fix", () => {
  const phone = () => ({ imei: "490154203237518", status: "in_stock" as const, orderId: null as string | null, warehouse: "Karachi" });
  beforeEach(() => fixed.resetForTests());

  it("a returned phone is on hand but not for sale until it is put back in stock", () => {
    const a = phone();
    fixed.receive(a);
    fixed.reserve(a, "o1");
    fixed.deliver(a);
    fixed.customerReturn(a);
    expect(fixed.getOnHand("Karachi")).toBe(1);
    expect(fixed.getAvailable("Karachi")).toBe(0);
    fixed.backInStock(a);
    expect(fixed.getAvailable("Karachi")).toBe(1);
  });

  it("cancelling a reservation puts the phone back on sale and frees it for another order", () => {
    const a = phone();
    fixed.receive(a);
    fixed.reserve(a, "o1");
    fixed.release(a);
    expect(fixed.getAvailable("Karachi")).toBe(1);
    expect(() => fixed.reserve(a, "o2")).not.toThrow();
  });

  it("refuses an unknown warehouse instead of producing NaN", () => {
    expect(() => fixed.receive({ ...phone(), warehouse: "Quetta" })).toThrow("Unknown warehouse");
  });
});
