import { and, eq, sql } from "drizzle-orm";
import { canTransition, type OrderStatus, type PhoneStatus } from "@/domain/transitions";
import type { Db, Tx } from "../db/client";
import { imeis, orders, phones } from "../db/schema";
import { withActor } from "../db/tx";
import { DomainError } from "./errors";
import { parse, parseImei, placeOrderInput, type PlaceOrderInput } from "./inputs";

/**
 * A customer orders one phone of a SKU. A specific phone is held at once, so "held" is exact.
 * Warehouse: the one with the most available units (assumption 1 in docs/design.md).
 *
 * Concurrency: FOR UPDATE SKIP LOCKED makes competing buyers take different phones; when none is
 * left unlocked and in stock, the buyer is refused. Two buyers can never hold the same phone.
 */
export async function placeOrder(
  db: Db,
  actor: string,
  raw: PlaceOrderInput,
): Promise<{ orderId: number; phoneId: number; warehouseId: number }> {
  const input = parse(placeOrderInput, raw);

  return withActor(db, actor, async (tx) => {
    const candidates = (await tx.execute(sql`
      select warehouse_id from stock_levels
      where sku_id = ${input.skuId} and available > 0
      order by available desc, warehouse_id`)) as unknown as { warehouse_id: number }[];

    for (const { warehouse_id: warehouseId } of candidates) {
      const [phone] = await tx
        .select({ id: phones.id })
        .from(phones)
        .where(and(eq(phones.skuId, input.skuId), eq(phones.warehouseId, warehouseId), eq(phones.status, "in_stock")))
        .orderBy(phones.id) // oldest stock first
        .limit(1)
        .for("update", { skipLocked: true });
      if (!phone) continue; // another buyer took the last one here meanwhile; try the next warehouse

      const [order] = await tx
        .insert(orders)
        .values({ ...input, warehouseId, phoneId: phone.id })
        .returning({ id: orders.id });
      await tagWithOrder(tx, order!.id);
      await setPhoneStatus(tx, phone.id, "in_stock", "reserved");
      return { orderId: order!.id, phoneId: phone.id, warehouseId };
    }
    throw new DomainError("out_of_stock", "Sorry, this phone is out of stock");
  });
}

/**
 * Staff pack an order by scanning the IMEI going in the box. It must be the held phone, or another
 * available phone of the same SKU in the same warehouse (then the two swap). Assumption 2.
 */
export async function packOrder(db: Db, actor: string, orderId: number, rawImei: string): Promise<{ phoneId: number }> {
  const imei = parseImei(rawImei);
  return withActor(db, actor, async (tx) => {
    // Lock order first, then phones: every path takes locks in this order, so they cannot deadlock.
    const order = await lockOrder(tx, orderId);
    assertMove(order.status, "packed");
    await tagWithOrder(tx, orderId);

    const [found] = await tx
      .select({ id: phones.id, skuId: phones.skuId, warehouseId: phones.warehouseId, status: phones.status })
      .from(imeis)
      .innerJoin(phones, eq(phones.id, imeis.phoneId))
      .where(eq(imeis.imei, imei))
      .for("update", { of: phones });
    if (!found) throw new DomainError("not_found", `No phone with IMEI ${imei}`);

    const isHeldPhone = found.id === order.phoneId;
    if (!isHeldPhone) {
      if (found.skuId !== order.skuId) throw new DomainError("wrong_phone", "That phone is a different model, variant or colour");
      if (found.warehouseId !== order.warehouseId) throw new DomainError("wrong_phone", "That phone is in a different warehouse");
      if (found.status !== "in_stock") throw new DomainError("wrong_phone", `That phone is not available (it is ${found.status.replace(/_/g, " ")})`);
    }
    await tx.update(orders).set({ status: "packed", phoneId: found.id }).where(eq(orders.id, orderId));
    if (isHeldPhone) {
      await setPhoneStatus(tx, found.id, "reserved", "packed");
    } else {
      await setPhoneStatus(tx, order.phoneId, "reserved", "in_stock"); // release the phone that was held
      await setPhoneStatus(tx, found.id, "in_stock", "packed");
    }
    return { phoneId: found.id };
  });
}

/** What happens to the order's phone for each order move (packing is packOrder). */
const PHONE_MOVE: Partial<Record<`${OrderStatus}>${OrderStatus}`, [PhoneStatus, PhoneStatus]>> = {
  "placed>cancelled": ["reserved", "in_stock"],
  "packed>cancelled": ["packed", "in_stock"],
  "packed>shipped": ["packed", "shipped"],
  "shipped>delivered": ["shipped", "sold"],
  "shipped>returned": ["shipped", "returned"],
  "delivered>returned": ["sold", "returned"],
};

export type OrderMove = "shipped" | "delivered" | "cancelled" | "returned";

export async function moveOrder(db: Db, actor: string, orderId: number, to: OrderMove): Promise<void> {
  await withActor(db, actor, async (tx) => {
    const order = await lockOrder(tx, orderId);
    assertMove(order.status, to);
    await tagWithOrder(tx, orderId);
    const phoneMove = PHONE_MOVE[`${order.status}>${to}`];
    if (!phoneMove) throw new DomainError("invalid_transition", `Use packing to move an order to ${to}`);
    // Order first, then the phone, so the history reads cause then effect.
    await tx.update(orders).set({ status: to }).where(eq(orders.id, orderId));
    await setPhoneStatus(tx, order.phoneId, ...phoneMove);
  });
}

/** Staff decide what happens to a returned phone after checking it. */
export async function inspectReturnedPhone(db: Db, actor: string, phoneId: number, outcome: "restock" | "supplier"): Promise<void> {
  await withActor(db, actor, async (tx) => {
    const updated = await tx
      .update(phones)
      .set({ status: outcome === "restock" ? "in_stock" : "returned_to_supplier" })
      .where(and(eq(phones.id, phoneId), eq(phones.status, "returned")))
      .returning({ id: phones.id });
    if (!updated.length) throw new DomainError("invalid_transition", "Only a returned phone waiting for inspection can be put back in stock or sent to the supplier");
  });
}

/** Tags the history rows written from here on in this transaction, so an order's page can show its phones' changes. */
async function tagWithOrder(tx: Tx, orderId: number) {
  await tx.execute(sql`select set_config('app.note', ${`order #${orderId}`}, true)`);
}

async function lockOrder(tx: Tx, orderId: number) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new DomainError("not_found", `Order ${orderId} not found`);
  return order;
}

function assertMove(from: OrderStatus, to: OrderStatus) {
  if (!canTransition(from, to)) throw new DomainError("invalid_transition", `An order that is ${from} cannot be marked ${to}`);
}

/** Compare-and-set: changes the phone only if it is still in the expected status. */
async function setPhoneStatus(tx: Tx, phoneId: number, from: PhoneStatus, to: PhoneStatus) {
  const updated = await tx
    .update(phones)
    .set({ status: to })
    .where(and(eq(phones.id, phoneId), eq(phones.status, from)))
    .returning({ id: phones.id });
  // Under the locks taken above this cannot happen; if it does, the data is inconsistent: stop.
  if (!updated.length) throw new Error(`Phone ${phoneId} was expected to be ${from}`);
}
