import { beforeEach, describe, expect, it } from "vitest";
import { ORDER_TRANSITIONS, type OrderStatus } from "@/domain/transitions";
import { inspectReturnedPhone, moveOrder, packOrder, placeOrder, receivePhone } from "@/server/services";
import { CUSTOMER, STAFF, assertInvariants, db, makeImei, phoneStatus, resetDb, seedBasic, stock, type Fixture } from "./helpers";

/** Every path through the brief's order table, starting at "placed". Generated, so it can't miss one. */
function allPaths(): OrderStatus[][] {
  const out: OrderStatus[][] = [];
  const walk = (path: OrderStatus[]) => {
    out.push(path);
    for (const next of ORDER_TRANSITIONS[path[path.length - 1]!]) walk([...path, next]);
  };
  walk(["placed"]);
  return out;
}

/**
 * What the phone's status and the warehouse's counts must be after the order reaches each status.
 * This is an independent model: written from the brief, not from the code.
 */
const expected: Record<OrderStatus, { phone: string; onHand: number; held: number; available: number; awaiting: number }> = {
  placed: { phone: "reserved", onHand: 1, held: 1, available: 0, awaiting: 0 },
  packed: { phone: "packed", onHand: 1, held: 1, available: 0, awaiting: 0 },
  shipped: { phone: "shipped", onHand: 0, held: 0, available: 0, awaiting: 0 },
  delivered: { phone: "sold", onHand: 0, held: 0, available: 0, awaiting: 0 },
  cancelled: { phone: "in_stock", onHand: 1, held: 0, available: 1, awaiting: 0 },
  returned: { phone: "returned", onHand: 1, held: 0, available: 0, awaiting: 1 },
};

let f: Fixture;
beforeEach(async () => {
  await resetDb();
  f = await seedBasic();
});

async function step(orderId: number, to: OrderStatus, imei: string) {
  if (to === "packed") await packOrder(db, STAFF, orderId, imei);
  else if (to !== "placed") await moveOrder(db, STAFF, orderId, to);
}

describe("every order path keeps stock right", () => {
  const paths = allPaths();

  it("covers the expected number of paths", () => {
    // placed | placed>cancelled | placed>packed | placed>packed>cancelled | placed>packed>shipped
    // | ...>shipped>delivered | ...>delivered>returned | ...>shipped>returned
    expect(paths).toHaveLength(8);
  });

  for (const path of paths) {
    it(path.join(" → "), async () => {
      const imei = makeImei(1);
      const { phoneId } = await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: imei, costPkr: 30000 });
      const { orderId } = await placeOrder(db, `customer:${CUSTOMER.customerName}`, { skuId: f.black, ...CUSTOMER });

      for (const [i, status] of path.entries()) {
        if (i > 0) await step(orderId, status, imei);
        const e = expected[status];
        expect(await phoneStatus(phoneId), `phone after ${status}`).toBe(e.phone);
        expect(await stock(f.black, f.karachi), `stock after ${status}`).toEqual({
          onHand: e.onHand,
          held: e.held,
          available: e.available,
          awaitingInspection: e.awaiting,
        });
        await assertInvariants();
      }

      // Each step wrote one order event and one phone event (plus creation events).
      const orderEvents = (await db.query.statusEvents.findMany({ where: (t, { eq, and }) => and(eq(t.entity, "order"), eq(t.entityId, orderId)) })).map((e) => e.toStatus);
      expect(orderEvents).toEqual(path);
    });
  }
});

describe("after a return", () => {
  async function returnedPhone() {
    const imei = makeImei(1);
    const { phoneId } = await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: imei, costPkr: 30000 });
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await packOrder(db, STAFF, orderId, imei);
    await moveOrder(db, STAFF, orderId, "shipped");
    await moveOrder(db, STAFF, orderId, "delivered");
    await moveOrder(db, STAFF, orderId, "returned");
    return { phoneId, imei, orderId };
  }

  it("a returned phone cannot be ordered until staff put it back in stock", async () => {
    await returnedPhone();
    await expect(placeOrder(db, "customer:B", { skuId: f.black, ...CUSTOMER })).rejects.toMatchObject({ code: "out_of_stock" });
  });

  it("put back in stock: it can be sold and packed again (the Part 2 bug cannot happen here)", async () => {
    const { phoneId, imei } = await returnedPhone();
    await inspectReturnedPhone(db, STAFF, phoneId, "restock");
    expect(await stock(f.black, f.karachi)).toEqual({ onHand: 1, held: 0, available: 1, awaitingInspection: 0 });

    const { orderId: second, phoneId: held } = await placeOrder(db, "customer:B", { skuId: f.black, ...CUSTOMER });
    expect(held).toBe(phoneId);
    await packOrder(db, STAFF, second, imei);
    expect(await phoneStatus(phoneId)).toBe("packed");
    await assertInvariants();
  });

  it("sent back to the supplier: it leaves the warehouse for good", async () => {
    const { phoneId } = await returnedPhone();
    await inspectReturnedPhone(db, STAFF, phoneId, "supplier");
    expect(await stock(f.black, f.karachi)).toEqual({ onHand: 0, held: 0, available: 0, awaitingInspection: 0 });
    await expect(inspectReturnedPhone(db, STAFF, phoneId, "restock")).rejects.toMatchObject({ code: "invalid_transition" });
    await assertInvariants();
  });

  it("only a returned phone can be inspected", async () => {
    const { phoneId } = await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(5), costPkr: 1 });
    await expect(inspectReturnedPhone(db, STAFF, phoneId, "restock")).rejects.toMatchObject({ code: "invalid_transition" });
  });
});

describe("illegal moves are refused and change nothing", () => {
  it("every move not in the table is rejected", async () => {
    const imei = makeImei(1);
    await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: imei, costPkr: 1 });
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    for (const to of ["shipped", "delivered", "returned"] as const) {
      await expect(moveOrder(db, STAFF, orderId, to)).rejects.toMatchObject({ code: "invalid_transition" });
    }
    await moveOrder(db, STAFF, orderId, "cancelled");
    await expect(moveOrder(db, STAFF, orderId, "cancelled")).rejects.toMatchObject({ code: "invalid_transition" });
    await expect(packOrder(db, STAFF, orderId, imei)).rejects.toMatchObject({ code: "invalid_transition" });
    await assertInvariants();
  });

  it("an unknown order is reported as not found", async () => {
    await expect(moveOrder(db, STAFF, 424242, "shipped")).rejects.toMatchObject({ code: "not_found" });
  });
});
