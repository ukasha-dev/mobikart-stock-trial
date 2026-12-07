import { beforeEach, describe, expect, it } from "vitest";
import { moveOrder, packOrder, placeOrder, receivePhone } from "@/server/services";
import { CUSTOMER, STAFF, assertInvariants, db, makeImei, resetDb, seedBasic, stock, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  await resetDb();
  f = await seedBasic();
});

const receive = (n: number, warehouseId: number) =>
  receivePhone(db, STAFF, { skuId: f.black, warehouseId, imei1: makeImei(n), costPkr: 20000 });

/** Fire `n` calls at the same moment over separate pooled connections and sort the results. */
async function race<T>(n: number, fn: (i: number) => Promise<T>) {
  const results = await Promise.allSettled(Array.from({ length: n }, (_, i) => fn(i)));
  const ok = results.filter((r) => r.status === "fulfilled");
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  return { ok, failed, codes: failed.map((r) => (r.reason as { code?: string }).code) };
}

describe("racing for stock", () => {
  it("20 customers, 1 phone: exactly one order succeeds", async () => {
    await receive(1, f.karachi);
    const { ok, codes } = await race(20, (i) => placeOrder(db, `customer:${i}`, { skuId: f.black, ...CUSTOMER }));
    expect(ok).toHaveLength(1);
    expect(codes).toEqual(Array(19).fill("out_of_stock"));
    expect(await stock(f.black, f.karachi)).toMatchObject({ onHand: 1, held: 1, available: 0 });
    await assertInvariants();
  });

  it("20 customers, 5 phones across 2 warehouses: exactly five orders succeed", async () => {
    for (let n = 1; n <= 3; n++) await receive(n, f.karachi);
    for (let n = 4; n <= 5; n++) await receive(n, f.lahore);
    const { ok, codes } = await race(20, (i) => placeOrder(db, `customer:${i}`, { skuId: f.black, ...CUSTOMER }));
    expect(ok).toHaveLength(5);
    expect(new Set(codes)).toEqual(new Set(["out_of_stock"]));
    expect((await stock(f.black, f.karachi)).available + (await stock(f.black, f.lahore)).available).toBe(0);
    await assertInvariants();
  });

  it("two orders packing the same spare phone at once: exactly one gets it", async () => {
    for (let n = 1; n <= 3; n++) await receive(n, f.karachi);
    const a = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    const b = await placeOrder(db, "customer:B", { skuId: f.black, ...CUSTOMER });
    const spare = [1, 2, 3].find((id) => id !== a.phoneId && id !== b.phoneId)!; // phone ids follow the IMEI numbers

    const { ok, codes } = await race(2, (i) => packOrder(db, STAFF, i === 0 ? a.orderId : b.orderId, makeImei(spare)));
    expect(ok).toHaveLength(1);
    expect(codes).toEqual(["wrong_phone"]);
    await assertInvariants();
  });

  it("cancel and ship at the same moment: exactly one wins", async () => {
    await receive(1, f.karachi);
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await packOrder(db, STAFF, orderId, makeImei(1));
    const { ok, codes } = await race(2, (i) => moveOrder(db, STAFF, orderId, i === 0 ? "cancelled" : "shipped"));
    expect(ok).toHaveLength(1);
    expect(codes).toEqual(["invalid_transition"]);
    await assertInvariants();
  });

  it("the same move sent twice (double click): applied once", async () => {
    await receive(1, f.karachi);
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    const { ok } = await race(2, () => moveOrder(db, STAFF, orderId, "cancelled"));
    expect(ok).toHaveLength(1);
    expect(await stock(f.black, f.karachi)).toMatchObject({ onHand: 1, held: 0, available: 1 });
    await assertInvariants();
  });
});
