import { beforeEach, describe, expect, it } from "vitest";
import { moveOrder, packOrder, placeOrder, receivePhone } from "@/server/services";
import { CUSTOMER, STAFF, assertInvariants, db, makeImei, phoneStatus, resetDb, seedBasic, stock, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  await resetDb();
  f = await seedBasic();
});

const receive = (n: number, skuId: number, warehouseId: number, imei2?: string) =>
  receivePhone(db, STAFF, { skuId, warehouseId, imei1: makeImei(n), imei2, costPkr: 20000 });

describe("placing an order", () => {
  it("is refused when nothing is available", async () => {
    await expect(placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER })).rejects.toMatchObject({ code: "out_of_stock" });
    expect(await db.query.orders.findMany()).toHaveLength(0);
  });

  it("only counts the ordered colour and variant", async () => {
    await receive(1, f.blue, f.karachi);
    await receive(2, f.otherVariant, f.karachi);
    await expect(placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER })).rejects.toMatchObject({ code: "out_of_stock" });
  });

  it("holds a phone from the warehouse with the most available", async () => {
    await receive(1, f.black, f.karachi);
    await receive(2, f.black, f.lahore);
    await receive(3, f.black, f.lahore);
    const { warehouseId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    expect(warehouseId).toBe(f.lahore);
    expect(await stock(f.black, f.lahore)).toMatchObject({ onHand: 2, held: 1, available: 1 });
    await assertInvariants();
  });

  it("rejects missing customer details", async () => {
    await receive(1, f.black, f.karachi);
    await expect(placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER, customerName: " " })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect((await stock(f.black, f.karachi)).available).toBe(1);
  });
});

describe("packing", () => {
  it("accepts the held phone by IMEI 1 or IMEI 2", async () => {
    await receive(1, f.black, f.karachi, makeImei(101));
    const { orderId, phoneId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await packOrder(db, STAFF, orderId, makeImei(101));
    expect(await phoneStatus(phoneId)).toBe("packed");
  });

  it("accepts another available phone of the same SKU in the same warehouse, and frees the held one", async () => {
    const { phoneId: a } = await receive(1, f.black, f.karachi);
    const { phoneId: b } = await receive(2, f.black, f.karachi);
    const { orderId, phoneId: held } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    const other = held === a ? b : a;
    const otherImei = makeImei(other === a ? 1 : 2);

    await packOrder(db, STAFF, orderId, otherImei);

    expect(await phoneStatus(other)).toBe("packed");
    expect(await phoneStatus(held)).toBe("in_stock");
    expect(await stock(f.black, f.karachi)).toMatchObject({ onHand: 2, held: 1, available: 1 });
    expect((await db.query.orders.findFirst())!.phoneId).toBe(other);
    await assertInvariants();
  });

  it("rejects a phone of another colour or variant", async () => {
    await receive(1, f.black, f.karachi);
    await receive(2, f.blue, f.karachi);
    await receive(3, f.otherVariant, f.karachi);
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await expect(packOrder(db, STAFF, orderId, makeImei(2))).rejects.toMatchObject({ code: "wrong_phone" });
    await expect(packOrder(db, STAFF, orderId, makeImei(3))).rejects.toMatchObject({ code: "wrong_phone" });
  });

  it("rejects a phone in another warehouse", async () => {
    await receive(1, f.black, f.karachi);
    await receive(2, f.black, f.lahore);
    await receive(3, f.black, f.lahore);
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER }); // held in Lahore
    await expect(packOrder(db, STAFF, orderId, makeImei(1))).rejects.toMatchObject({ code: "wrong_phone" });
  });

  it("rejects a phone held for another order", async () => {
    await receive(1, f.black, f.karachi);
    await receive(2, f.black, f.karachi);
    const first = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    const second = await placeOrder(db, "customer:B", { skuId: f.black, ...CUSTOMER });
    const firstImei = makeImei(first.phoneId); // ids 1 and 2 match the IMEI sequence numbers here
    await expect(packOrder(db, STAFF, second.orderId, firstImei)).rejects.toMatchObject({ code: "wrong_phone" });
    await assertInvariants();
  });

  it("rejects an IMEI that is not in stock at all, or malformed", async () => {
    await receive(1, f.black, f.karachi);
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await expect(packOrder(db, STAFF, orderId, makeImei(77))).rejects.toMatchObject({ code: "not_found" });
    await expect(packOrder(db, STAFF, orderId, "123")).rejects.toMatchObject({ code: "invalid_imei" });
  });
});

describe("cancelling", () => {
  it("after packing, the phone goes straight back on sale", async () => {
    await receive(1, f.black, f.karachi);
    const { orderId, phoneId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await packOrder(db, STAFF, orderId, makeImei(1));
    await moveOrder(db, STAFF, orderId, "cancelled");
    expect(await phoneStatus(phoneId)).toBe("in_stock");
    expect(await stock(f.black, f.karachi)).toMatchObject({ onHand: 1, held: 0, available: 1 });
    await assertInvariants();
  });

  it("the freed phone can be ordered by someone else", async () => {
    await receive(1, f.black, f.karachi);
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    await moveOrder(db, STAFF, orderId, "cancelled");
    await expect(placeOrder(db, "customer:B", { skuId: f.black, ...CUSTOMER })).resolves.toBeTruthy();
    await assertInvariants();
  });
});
