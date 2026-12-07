import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { ORDER_STATUSES, canTransition } from "@/domain/transitions";
import { receivePhone } from "@/server/services";
import { db, expectDbError, makeImei, resetDb, seedBasic, STAFF, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  await resetDb();
  f = await seedBasic();
});

/** The database is the last line of defence: these hold even for hand-written SQL. */
describe("database guards", () => {
  it("the database's order table agrees with the app's for every pair of statuses", async () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        const [r] = (await db.execute(
          sql`select order_move_allowed(${from}::order_status, ${to}::order_status) as ok`,
        )) as unknown as { ok: boolean }[];
        expect(r!.ok, `${from} -> ${to}`).toBe(canTransition(from, to));
      }
    }
  });

  it("refuses a status change with no actor", async () => {
    const { phoneId } = await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(1), costPkr: 1 });
    await expectDbError(db.execute(sql`update phones set status = 'reserved' where id = ${phoneId}`), /No actor/);
  });

  it("refuses an illegal phone move even from raw SQL", async () => {
    const { phoneId } = await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(1), costPkr: 1 });
    await expectDbError(
      db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.actor', 'sql', true)`);
        await tx.execute(sql`update phones set status = 'sold' where id = ${phoneId}`);
      }),
      /cannot move from in_stock to sold/,
    );
  });

  it("refuses moving a phone to another warehouse without a record", async () => {
    const { phoneId } = await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(1), costPkr: 1 });
    await expectDbError(
      db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.actor', 'sql', true)`);
        await tx.execute(sql`update phones set warehouse_id = ${f.lahore} where id = ${phoneId}`);
      }),
      /cannot change/,
    );
  });

  it("keeps the history append-only", async () => {
    await receivePhone(db, STAFF, { skuId: f.black, warehouseId: f.karachi, imei1: makeImei(1), costPkr: 1 });
    await expectDbError(db.execute(sql`update status_events set actor = 'someone else'`), /append-only/);
    await expectDbError(db.execute(sql`delete from status_events`), /append-only/);
  });
});
