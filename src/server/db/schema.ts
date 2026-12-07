import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  pgView,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { ORDER_STATUSES, PHONE_STATUSES } from "@/domain/transitions";

export const phoneStatus = pgEnum("phone_status", PHONE_STATUSES);
export const orderStatus = pgEnum("order_status", ORDER_STATUSES);

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    brand: text("brand").notNull(),
    name: text("name").notNull(),
  },
  (t) => [unique().on(t.brand, t.name)],
);

export const variants = pgTable(
  "variants",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").notNull().references(() => products.id),
    ramGb: integer("ram_gb").notNull(),
    storageGb: integer("storage_gb").notNull(),
  },
  (t) => [unique().on(t.productId, t.ramGb, t.storageGb), check("variant_sizes_positive", sql`${t.ramGb} > 0 and ${t.storageGb} > 0`)],
);

/** A sellable unit: one variant in one colour. */
export const skus = pgTable(
  "skus",
  {
    id: serial("id").primaryKey(),
    variantId: integer("variant_id").notNull().references(() => variants.id),
    colour: text("colour").notNull(),
  },
  (t) => [unique().on(t.variantId, t.colour)],
);

export const warehouses = pgTable("warehouses", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
});

/** One row per physical phone. The only source of truth for stock. */
export const phones = pgTable(
  "phones",
  {
    id: serial("id").primaryKey(),
    skuId: integer("sku_id").notNull().references(() => skus.id),
    warehouseId: integer("warehouse_id").notNull().references(() => warehouses.id),
    imei1: text("imei1").notNull(),
    imei2: text("imei2"),
    costPkr: integer("cost_pkr").notNull(),
    status: phoneStatus("status").notNull().default("in_stock"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("phones_cost_positive", sql`${t.costPkr} > 0`),
    check("phones_imei1_format", sql`${t.imei1} ~ '^[0-9]{15}$'`),
    check("phones_imei2_format", sql`${t.imei2} is null or ${t.imei2} ~ '^[0-9]{15}$'`),
    check("phones_imei2_differs", sql`${t.imei2} is null or ${t.imei2} <> ${t.imei1}`),
    index("phones_stock_idx").on(t.skuId, t.warehouseId, t.status),
  ],
);

/**
 * Every IMEI of every phone, in one column, so uniqueness covers both slots:
 * phone A's IMEI 1 can never equal phone B's IMEI 2.
 */
export const imeis = pgTable("imeis", {
  imei: text("imei").primaryKey(),
  phoneId: integer("phone_id").notNull().references(() => phones.id),
});

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    skuId: integer("sku_id").notNull().references(() => skus.id),
    warehouseId: integer("warehouse_id").notNull().references(() => warehouses.id),
    /** The phone this order holds or shipped. Kept after the order ends, as history. */
    phoneId: integer("phone_id").notNull().references(() => phones.id),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    city: text("city").notNull(),
    status: orderStatus("status").notNull().default("placed"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A phone can belong to at most one open order. The database refuses a second one.
    uniqueIndex("orders_one_open_order_per_phone")
      .on(t.phoneId)
      .where(sql`${t.status} in ('placed', 'packed', 'shipped')`),
    index("orders_status_idx").on(t.status),
  ],
);

/** Written only by database triggers (see the custom migration): every status change of a phone or order. */
export const statusEvents = pgTable(
  "status_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    entity: text("entity").notNull(), // 'phone' | 'order'
    entityId: integer("entity_id").notNull(),
    fromStatus: text("from_status"), // null when the row is created
    toStatus: text("to_status").notNull(),
    actor: text("actor").notNull(),
    note: text("note"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("status_events_entity_idx").on(t.entity, t.entityId)],
);

/** Stock per SKU and warehouse, counted from phone rows (defined in the custom migration). */
export const stockLevels = pgView("stock_levels", {
  skuId: integer("sku_id").notNull(),
  warehouseId: integer("warehouse_id").notNull(),
  onHand: integer("on_hand").notNull(),
  held: integer("held").notNull(),
  available: integer("available").notNull(),
  awaitingInspection: integer("awaiting_inspection").notNull(),
}).existing();
