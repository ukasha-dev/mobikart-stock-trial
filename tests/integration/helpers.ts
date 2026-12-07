import "dotenv/config";
import { sql } from "drizzle-orm";
import { afterAll } from "vitest";
import { imeiCheckDigit } from "@/domain/imei";
import { createDb, type Db } from "@/server/db/client";
import { products, skus, variants, warehouses } from "@/server/db/schema";

const conn = createDb(process.env.TEST_DATABASE_URL!, 25);
export const db: Db = conn.db;
afterAll(async () => {
  await conn.sql.end();
});

export const STAFF = "staff:Test Staff";
export const CUSTOMER = { customerName: "Test Customer", customerPhone: "03001234567", city: "Karachi" };

/** A valid IMEI from a sequence number: 8-digit prefix + 6-digit serial + Luhn check digit. */
export function makeImei(n: number, prefix = "35693803"): string {
  const first14 = prefix + String(n).padStart(6, "0");
  return first14 + imeiCheckDigit(first14);
}

export async function resetDb() {
  // TRUNCATE does not fire row triggers, so the append-only history table can be cleared between tests.
  await db.execute(
    sql`truncate status_events, orders, imeis, phones, skus, variants, products, warehouses restart identity cascade`,
  );
}

export type Fixture = { karachi: number; lahore: number; black: number; blue: number; otherVariant: number };

/** One product, two variants, three SKUs, two warehouses. */
export async function seedBasic(): Promise<Fixture> {
  const [p] = await db.insert(products).values({ brand: "Infinix", name: "Smart 20" }).returning();
  const [v1, v2] = await db
    .insert(variants)
    .values([
      { productId: p!.id, ramGb: 4, storageGb: 64 },
      { productId: p!.id, ramGb: 8, storageGb: 128 },
    ])
    .returning();
  const [black, blue, otherVariant] = await db
    .insert(skus)
    .values([
      { variantId: v1!.id, colour: "Shadow Black" },
      { variantId: v1!.id, colour: "Ocean Blue" },
      { variantId: v2!.id, colour: "Shadow Black" },
    ])
    .returning();
  const [karachi, lahore] = await db.insert(warehouses).values([{ name: "Karachi" }, { name: "Lahore" }]).returning();
  return { karachi: karachi!.id, lahore: lahore!.id, black: black!.id, blue: blue!.id, otherVariant: otherVariant!.id };
}

type Row = Record<string, unknown>;
const rows = async (q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as Row[];

export async function stock(skuId: number, warehouseId: number) {
  const [r] = await rows(
    sql`select on_hand, held, available, awaiting_inspection from stock_levels where sku_id = ${skuId} and warehouse_id = ${warehouseId}`,
  );
  return {
    onHand: Number(r!.on_hand),
    held: Number(r!.held),
    available: Number(r!.available),
    awaitingInspection: Number(r!.awaiting_inspection),
  };
}

export async function phoneStatus(phoneId: number): Promise<string> {
  const [r] = await rows(sql`select status from phones where id = ${phoneId}`);
  return String(r!.status);
}

/**
 * Rules that must hold after every operation. Each check compares two independent sources,
 * so a bug in one shows up as a mismatch.
 */
export async function assertInvariants() {
  const problems: string[] = [];

  // 1. Each open order's phone is in the matching status, SKU and warehouse.
  const badOpen = await rows(sql`
    select o.id, o.status as order_status, p.status as phone_status
    from orders o join phones p on p.id = o.phone_id
    where o.status in ('placed', 'packed', 'shipped')
      and (p.sku_id <> o.sku_id or p.warehouse_id <> o.warehouse_id
           or (o.status = 'placed' and p.status <> 'reserved')
           or (o.status = 'packed' and p.status <> 'packed')
           or (o.status = 'shipped' and p.status <> 'shipped'))`);
  if (badOpen.length) problems.push(`open orders with mismatched phone: ${JSON.stringify(badOpen)}`);

  // 2. Every phone that is held or with the courier belongs to exactly one open order.
  const orphanHeld = await rows(sql`
    select p.id, p.status from phones p
    where p.status in ('reserved', 'packed', 'shipped')
      and (select count(*) from orders o where o.phone_id = p.id and o.status in ('placed', 'packed', 'shipped')) <> 1`);
  if (orphanHeld.length) problems.push(`held phones without exactly one open order: ${JSON.stringify(orphanHeld)}`);

  // 3. "Held" counted from phones equals open, unshipped orders counted from orders.
  const heldMismatch = await rows(sql`
    select s.sku_id, s.warehouse_id, s.held,
      (select count(*) from orders o where o.sku_id = s.sku_id and o.warehouse_id = s.warehouse_id
         and o.status in ('placed', 'packed'))::int as open_orders
    from stock_levels s`);
  for (const r of heldMismatch) if (Number(r.held) !== Number(r.open_orders)) problems.push(`held != open orders: ${JSON.stringify(r)}`);

  // 4. The history agrees with the current state: each phone's and order's latest event is its status.
  const historyMismatch = await rows(sql`
    select 'phone' as entity, p.id, p.status::text as status, e.to_status from phones p
      left join lateral (select to_status from status_events where entity = 'phone' and entity_id = p.id order by id desc limit 1) e on true
      where e.to_status is distinct from p.status::text
    union all
    select 'order', o.id, o.status::text, e.to_status from orders o
      left join lateral (select to_status from status_events where entity = 'order' and entity_id = o.id order by id desc limit 1) e on true
      where e.to_status is distinct from o.status::text`);
  if (historyMismatch.length) problems.push(`history does not match state: ${JSON.stringify(historyMismatch)}`);

  // 5. Every recorded change says who made it.
  const noActor = await rows(sql`select id from status_events where coalesce(actor, '') = ''`);
  if (noActor.length) problems.push(`events without actor: ${noActor.length}`);

  if (problems.length) throw new Error("Invariant broken:\n" + problems.join("\n"));
}

/** Drizzle wraps database errors ("Failed query: ..."); the Postgres message is in `cause`. */
export async function expectDbError(p: Promise<unknown>, pattern: RegExp) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!err) throw new Error(`Expected a database error matching ${pattern}, but the query succeeded`);
  const messages: string[] = [];
  for (let e: unknown = err; e; e = (e as { cause?: unknown }).cause) messages.push(String((e as Error).message));
  if (!messages.some((m) => pattern.test(m))) throw new Error(`Expected ${pattern}, got: ${messages.join(" <- ")}`);
}
