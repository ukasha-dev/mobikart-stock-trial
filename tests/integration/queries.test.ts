import { beforeEach, describe, expect, it } from "vitest";
import { getOrderDetail, getStockLevels, listInventory, listShopProducts } from "@/server/queries";
import { moveOrder, packOrder, placeOrder, receivePhone } from "@/server/services";
import { CUSTOMER, STAFF, db, makeImei, resetDb, seedBasic, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  await resetDb();
  f = await seedBasic();
  await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(1), imei2: makeImei(201), costPkr: 1 });
  await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.lahore, imei1: makeImei(2), costPkr: 1 });
  await receivePhone(db, STAFF, { skuId: f.blue, warehouseId: f.lahore, imei1: makeImei(3), costPkr: 1 });
});

describe("inventory list", () => {
  it("shows every phone with its current order", async () => {
    const { orderId, phoneId } = await placeOrder(db, "customer:A", { skuId: f.blue, ...CUSTOMER });
    const rows = await listInventory(db, {});
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.phoneId === phoneId)).toMatchObject({ status: "reserved", orderId, orderStatus: "placed" });
    expect(rows.filter((r) => r.orderId === null)).toHaveLength(2);
  });

  it("filters by status and warehouse", async () => {
    await placeOrder(db, "customer:A", { skuId: f.blue, ...CUSTOMER });
    expect(await listInventory(db, { status: "in_stock" })).toHaveLength(2);
    expect(await listInventory(db, { warehouseId: f.lahore })).toHaveLength(2);
    expect(await listInventory(db, { status: "in_stock", warehouseId: f.lahore })).toHaveLength(1);
  });

  it("searches by full or partial IMEI, in either slot", async () => {
    expect((await listInventory(db, { imei: makeImei(201) }))[0]?.imei1).toBe(makeImei(1));
    expect(await listInventory(db, { imei: makeImei(2).slice(-5) })).toHaveLength(1);
    expect(await listInventory(db, { imei: "35693803" })).toHaveLength(3);
  });

  it("keeps showing the last order of a returned phone", async () => {
    const { orderId, phoneId } = await placeOrder(db, "customer:A", { skuId: f.blue, ...CUSTOMER });
    await packOrder(db, STAFF, orderId, makeImei(3));
    await moveOrder(db, STAFF, orderId, "shipped");
    await moveOrder(db, STAFF, orderId, "returned");
    const [row] = await listInventory(db, { status: "returned" });
    expect(row).toMatchObject({ phoneId, orderId, orderStatus: "returned" });
  });
});

describe("stock view", () => {
  it("lists every SKU x warehouse with labels", async () => {
    const rows = await getStockLevels(db);
    expect(rows).toHaveLength(6); // 3 SKUs x 2 warehouses
    expect(rows.find((r) => r.skuId === f.black && r.warehouseId === f.karachi)).toMatchObject({
      label: "Infinix Smart 20 4GB/64GB Shadow Black",
      warehouse: "Karachi",
      onHand: 1,
      available: 1,
    });
  });
});

describe("shop", () => {
  it("shows available totals across warehouses per SKU", async () => {
    const products = await listShopProducts(db);
    const skus = products[0]!.skus;
    expect(skus.find((s) => s.skuId === f.black)!.available).toBe(2);
    expect(skus.find((s) => s.skuId === f.otherVariant)!.available).toBe(0);
  });
});

describe("order detail", () => {
  it("includes the phone's IMEI and the order's history with actors", async () => {
    const { orderId } = await placeOrder(db, "customer:A", { skuId: f.blue, ...CUSTOMER });
    await moveOrder(db, STAFF, orderId, "cancelled");
    const d = await getOrderDetail(db, orderId);
    expect(d).toMatchObject({ status: "cancelled", imei1: makeImei(3), label: "Infinix Smart 20 4GB/64GB Ocean Blue" });
    expect(d!.history.map((h) => [h.entity, h.toStatus, h.actor])).toEqual([
      ["order", "placed", "customer:A"],
      ["phone", "reserved", "customer:A"],
      ["order", "cancelled", STAFF],
      ["phone", "in_stock", STAFF],
    ]);
  });

  it("after a swap at packing, shows both phones: the released one and the packed one", async () => {
    // Two black phones: Karachi (id 1) and Lahore (id 2). Add a second Karachi phone (id 4) to swap in.
    await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(4), costPkr: 1 });
    await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(5), costPkr: 1 });
    const { orderId, phoneId: held, warehouseId } = await placeOrder(db, "customer:A", { skuId: f.black, ...CUSTOMER });
    expect(warehouseId).toBe(f.karachi);
    const spare = held === 1 ? 4 : 1;
    await packOrder(db, STAFF, orderId, makeImei(spare));
    const d = await getOrderDetail(db, orderId);
    expect(d!.history.map((h) => [h.entity, h.entityId, h.toStatus])).toEqual([
      ["order", orderId, "placed"],
      ["phone", held, "reserved"],
      ["order", orderId, "packed"],
      ["phone", held, "in_stock"],
      ["phone", spare, "packed"],
    ]);
  });
});
