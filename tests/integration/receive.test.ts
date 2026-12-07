import { beforeEach, describe, expect, it } from "vitest";
import { receivePhone } from "@/server/services";
import { db, makeImei, resetDb, seedBasic, stock, STAFF, assertInvariants, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  await resetDb();
  f = await seedBasic();
});

const base = () => ({ skuId: f.black, warehouseId: f.karachi, imei1: makeImei(1), costPkr: 25000 });

describe("receive stock", () => {
  it("adds a phone to the warehouse and makes it available", async () => {
    await receivePhone(db, STAFF, base());
    expect(await stock(f.black, f.karachi)).toEqual({ onHand: 1, held: 0, available: 1, awaitingInspection: 0 });
    expect(await stock(f.black, f.lahore)).toEqual({ onHand: 0, held: 0, available: 0, awaitingInspection: 0 });
    await assertInvariants();
  });

  it("rejects an IMEI with a wrong check digit", async () => {
    const bad = makeImei(1).slice(0, 14) + ((Number(makeImei(1)[14]) + 1) % 10);
    await expect(receivePhone(db, STAFF, { ...base(), imei1: bad })).rejects.toMatchObject({ code: "invalid_imei" });
  });

  it("rejects an IMEI that is not 15 digits", async () => {
    await expect(receivePhone(db, STAFF, { ...base(), imei1: "12345" })).rejects.toMatchObject({ code: "invalid_imei" });
    await expect(receivePhone(db, STAFF, { ...base(), imei1: "35693803000001X" })).rejects.toMatchObject({ code: "invalid_imei" });
  });

  it("accepts an IMEI typed with spaces or dashes", async () => {
    const imei = makeImei(1);
    const spaced = `${imei.slice(0, 2)}-${imei.slice(2, 8)} ${imei.slice(8)}`;
    await receivePhone(db, STAFF, { ...base(), imei1: spaced });
    expect((await stock(f.black, f.karachi)).onHand).toBe(1);
  });

  it("rejects the same IMEI twice, even in another warehouse", async () => {
    await receivePhone(db, STAFF, base());
    await expect(receivePhone(db, STAFF, { ...base(), warehouseId: f.lahore })).rejects.toMatchObject({ code: "duplicate_imei" });
    expect((await stock(f.black, f.lahore)).onHand).toBe(0);
  });

  it("rejects IMEI 2 equal to IMEI 1", async () => {
    await expect(receivePhone(db, STAFF, { ...base(), imei2: makeImei(1) })).rejects.toMatchObject({ code: "invalid_imei" });
  });

  it("rejects an IMEI already used as another phone's IMEI 2 (and the reverse)", async () => {
    await receivePhone(db, STAFF, { ...base(), imei2: makeImei(2) });
    await expect(receivePhone(db, STAFF, { ...base(), imei1: makeImei(2) })).rejects.toMatchObject({ code: "duplicate_imei" });
    await expect(receivePhone(db, STAFF, { ...base(), imei1: makeImei(3), imei2: makeImei(1) })).rejects.toMatchObject({
      code: "duplicate_imei",
    });
    expect((await stock(f.black, f.karachi)).onHand).toBe(1); // the failed receipts left nothing behind
  });

  it("treats an empty IMEI 2 as none", async () => {
    await receivePhone(db, STAFF, { ...base(), imei2: "  " });
    expect((await stock(f.black, f.karachi)).onHand).toBe(1);
  });

  it("rejects a cost that is not a positive whole number of rupees", async () => {
    for (const costPkr of [0, -5, 199.5]) {
      await expect(receivePhone(db, STAFF, { ...base(), costPkr })).rejects.toMatchObject({ code: "invalid_input" });
    }
  });

  it("rejects an unknown SKU or warehouse", async () => {
    await expect(receivePhone(db, STAFF, { ...base(), skuId: 9999 })).rejects.toMatchObject({ code: "not_found" });
    await expect(receivePhone(db, STAFF, { ...base(), warehouseId: 9999 })).rejects.toMatchObject({ code: "not_found" });
  });

  it("records who received the phone", async () => {
    await receivePhone(db, STAFF, base());
    const events = await db.query.statusEvents.findMany();
    expect(events).toMatchObject([{ entity: "phone", fromStatus: null, toStatus: "in_stock", actor: STAFF }]);
  });
});
