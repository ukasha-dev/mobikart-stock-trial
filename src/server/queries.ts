import { sql, type SQL } from "drizzle-orm";
import type { OrderStatus, PhoneStatus } from "@/domain/transitions";
import type { Db } from "./db/client";

// Read-only queries for the pages. Plain SQL: these are reports, and SQL is the clearest way to write them.

type Row = Record<string, unknown>;
const run = async <T>(db: Db, q: SQL) => (await db.execute(q)) as unknown as T[];

/** "Infinix Smart 20 4GB/64GB Shadow Black" */
const SKU_LABEL = sql`p.brand || ' ' || p.name || ' ' || v.ram_gb || 'GB/' || v.storage_gb || 'GB ' || s.colour`;
const SKU_JOINS = sql`join variants v on v.id = s.variant_id join products p on p.id = v.product_id`;

export type SkuOption = { skuId: number; label: string };
export async function listSkuOptions(db: Db): Promise<SkuOption[]> {
  return run(db, sql`select s.id as "skuId", ${SKU_LABEL} as label from skus s ${SKU_JOINS} order by p.brand, p.name, v.ram_gb, v.storage_gb, s.colour`);
}

export async function listWarehouses(db: Db): Promise<{ id: number; name: string }[]> {
  return run(db, sql`select id, name from warehouses order by id`);
}

export type StockRow = {
  skuId: number;
  warehouseId: number;
  label: string;
  warehouse: string;
  onHand: number;
  held: number;
  available: number;
  awaitingInspection: number;
};
export async function getStockLevels(db: Db): Promise<StockRow[]> {
  return run(
    db,
    sql`select sl.sku_id as "skuId", sl.warehouse_id as "warehouseId", ${SKU_LABEL} as label, w.name as warehouse,
          sl.on_hand as "onHand", sl.held, sl.available, sl.awaiting_inspection as "awaitingInspection"
        from stock_levels sl join skus s on s.id = sl.sku_id ${SKU_JOINS} join warehouses w on w.id = sl.warehouse_id
        order by p.brand, p.name, v.ram_gb, v.storage_gb, s.colour, w.id`,
  );
}

export type ShopProduct = {
  productId: number;
  name: string;
  skus: { skuId: number; ramGb: number; storageGb: number; colour: string; available: number }[];
};
export async function listShopProducts(db: Db, productId?: number): Promise<ShopProduct[]> {
  const rows = await run<Row>(
    db,
    sql`select p.id as "productId", p.brand || ' ' || p.name as name, s.id as "skuId", v.ram_gb as "ramGb",
          v.storage_gb as "storageGb", s.colour, coalesce(sum(sl.available), 0)::int as available
        from skus s ${SKU_JOINS} left join stock_levels sl on sl.sku_id = s.id
        ${productId ? sql`where p.id = ${productId}` : sql``}
        group by p.id, s.id, v.id order by name, v.ram_gb, v.storage_gb, s.colour`,
  );
  const byProduct = new Map<number, ShopProduct>();
  for (const r of rows) {
    const id = Number(r.productId);
    if (!byProduct.has(id)) byProduct.set(id, { productId: id, name: String(r.name), skus: [] });
    byProduct.get(id)!.skus.push({
      skuId: Number(r.skuId),
      ramGb: Number(r.ramGb),
      storageGb: Number(r.storageGb),
      colour: String(r.colour),
      available: Number(r.available),
    });
  }
  return [...byProduct.values()];
}

export type InventoryRow = {
  phoneId: number;
  imei1: string;
  imei2: string | null;
  label: string;
  warehouse: string;
  costPkr: number;
  status: PhoneStatus;
  orderId: number | null;
  orderStatus: OrderStatus | null;
};
export async function listInventory(
  db: Db,
  filter: { status?: PhoneStatus; warehouseId?: number; imei?: string },
): Promise<InventoryRow[]> {
  const where: SQL[] = [];
  if (filter.status) where.push(sql`ph.status = ${filter.status}`);
  if (filter.warehouseId) where.push(sql`ph.warehouse_id = ${filter.warehouseId}`);
  const imei = filter.imei?.replace(/\D/g, "");
  if (imei) where.push(sql`(ph.imei1 like ${"%" + imei + "%"} or ph.imei2 like ${"%" + imei + "%"})`);
  return run(
    db,
    sql`select ph.id as "phoneId", ph.imei1, ph.imei2, ${SKU_LABEL} as label, w.name as warehouse,
          ph.cost_pkr as "costPkr", ph.status, o.id as "orderId", o.status as "orderStatus"
        from phones ph join skus s on s.id = ph.sku_id ${SKU_JOINS} join warehouses w on w.id = ph.warehouse_id
        -- the phone's latest order: its open order if it has one, otherwise its history
        left join lateral (select id, status from orders where phone_id = ph.id order by id desc limit 1) o on true
        ${where.length ? sql`where ${sql.join(where, sql` and `)}` : sql``}
        order by ph.id`,
  );
}

export type OrderRow = {
  id: number;
  label: string;
  warehouse: string;
  customerName: string;
  city: string;
  status: OrderStatus;
  imei1: string;
  createdAt: Date;
};
const ORDER_SELECT = sql`select o.id, ${SKU_LABEL} as label, w.name as warehouse, o.customer_name as "customerName",
    o.customer_phone as "customerPhone", o.city, o.status, o.phone_id as "phoneId", ph.imei1, ph.imei2,
    o.created_at as "createdAt"
  from orders o join skus s on s.id = o.sku_id ${SKU_JOINS} join warehouses w on w.id = o.warehouse_id
  join phones ph on ph.id = o.phone_id`;

export async function listOrders(db: Db, status?: OrderStatus): Promise<OrderRow[]> {
  return run(db, sql`${ORDER_SELECT} ${status ? sql`where o.status = ${status}` : sql``} order by o.id desc`);
}

export type HistoryRow = { id: number; entity: string; entityId: number; fromStatus: string | null; toStatus: string; actor: string; note: string | null; at: Date };
const HISTORY_SELECT = sql`select id, entity, entity_id as "entityId", from_status as "fromStatus", to_status as "toStatus", actor, note, at from status_events`;

export async function getOrderDetail(db: Db, id: number) {
  const [order] = await run<OrderRow & { customerPhone: string; phoneId: number; imei2: string | null }>(db, sql`${ORDER_SELECT} where o.id = ${id}`);
  if (!order) return null;
  // The order's own events, plus every phone change made for this order (tagged "order #N" by the services),
  // including a phone released when packing swapped in another.
  const history = await run<HistoryRow>(
    db,
    sql`${HISTORY_SELECT}
        where (entity = 'order' and entity_id = ${id}) or (entity = 'phone' and note = ${`order #${id}`})
        order by id`,
  );
  return { ...order, history };
}

export async function listHistory(db: Db, filter: { entity?: "phone" | "order"; entityId?: number } = {}, limit = 200): Promise<HistoryRow[]> {
  const where: SQL[] = [];
  if (filter.entity) where.push(sql`entity = ${filter.entity}`);
  if (filter.entityId) where.push(sql`entity_id = ${filter.entityId}`);
  return run(db, sql`${HISTORY_SELECT} ${where.length ? sql`where ${sql.join(where, sql` and `)}` : sql``} order by id desc limit ${limit}`);
}
