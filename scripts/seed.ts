import "dotenv/config";
import { sql } from "drizzle-orm";
import { imeiCheckDigit } from "../src/domain/imei";
import { createDb } from "../src/server/db/client";
import { products, skus, variants, warehouses } from "../src/server/db/schema";
import { moveOrder, packOrder, placeOrder, receivePhone } from "../src/server/services";

// Made-up sample data. Clears the database first. IMEIs are generated with valid check digits.
const CATALOG = [
  { brand: "Infinix", name: "Smart 20", variants: [[4, 64], [4, 128]], colours: ["Shadow Black", "Galaxy White"], cost: 21500 },
  { brand: "Tecno", name: "Spark 30", variants: [[8, 128], [8, 256]], colours: ["Stellar Black", "Astral Ice"], cost: 39000 },
  { brand: "Samsung", name: "Galaxy A16", variants: [[4, 128]], colours: ["Black", "Light Green"], cost: 47000 },
  { brand: "Xiaomi", name: "Redmi 14C", variants: [[6, 128]], colours: ["Midnight Black", "Sage Green"], cost: 33500 },
] as const;

let serial = 0;
const nextImei = () => {
  const first14 = "35" + "209900" + String(++serial).padStart(6, "0");
  return first14 + imeiCheckDigit(first14);
};

async function main() {
  const { db, sql: conn } = createDb(process.env.DATABASE_URL!, 1);
  await db.execute(sql`truncate status_events, orders, imeis, phones, skus, variants, products, warehouses restart identity cascade`);

  const [khi, lhr] = await db.insert(warehouses).values([{ name: "Karachi" }, { name: "Lahore" }]).returning();
  const skuIds: number[] = [];
  for (const item of CATALOG) {
    const [p] = await db.insert(products).values({ brand: item.brand, name: item.name }).returning();
    for (const [ramGb, storageGb] of item.variants) {
      const [v] = await db.insert(variants).values({ productId: p!.id, ramGb, storageGb }).returning();
      for (const colour of item.colours) {
        const [s] = await db.insert(skus).values({ variantId: v!.id, colour }).returning();
        skuIds.push(s!.id);
        // A varied spread: some SKUs only in one city, a few with none at all.
        const perWarehouse = [(s!.id * 3) % 4, (s!.id * 5) % 3];
        for (const [w, count] of [[khi!.id, perWarehouse[0]!], [lhr!.id, perWarehouse[1]!]] as const) {
          for (let i = 0; i < count; i++) {
            const dualSim = (serial + i) % 2 === 0;
            await receivePhone(db, "staff:Seed script", {
              skuId: s!.id,
              warehouseId: w,
              imei1: nextImei(),
              imei2: dualSim ? nextImei() : null,
              costPkr: item.cost + ((serial * 137) % 900),
            });
          }
        }
      }
    }
  }

  // A few orders in different states, so every screen has something to show.
  const customers = [
    { customerName: "Ahmed Raza", customerPhone: "03001112233", city: "Karachi" },
    { customerName: "Fatima Noor", customerPhone: "03214445566", city: "Lahore" },
    { customerName: "Usman Tariq", customerPhone: "03337778899", city: "Multan" },
    { customerName: "Hira Javed", customerPhone: "03451231234", city: "Hyderabad" },
    { customerName: "Kamran Ali", customerPhone: "03119876543", city: "Faisalabad" },
  ];
  const staff = "staff:Ayesha (Karachi)";
  const orderable = async () => {
    const rows = (await db.execute(sql`select sku_id from stock_levels where available > 0 group by sku_id order by sku_id`)) as unknown as { sku_id: number }[];
    return rows.map((r) => r.sku_id);
  };
  const imeiOf = async (phoneId: number) =>
    ((await db.execute(sql`select imei1 from phones where id = ${phoneId}`)) as unknown as { imei1: string }[])[0]!.imei1;

  const skusInStock = await orderable();
  const place = (i: number) => placeOrder(db, `customer:${customers[i]!.customerName}`, { skuId: skusInStock[i]!, ...customers[i]! });

  await place(0); // stays placed
  const packed = await place(1);
  await packOrder(db, staff, packed.orderId, await imeiOf(packed.phoneId));
  const shipped = await place(2);
  await packOrder(db, staff, shipped.orderId, await imeiOf(shipped.phoneId));
  await moveOrder(db, staff, shipped.orderId, "shipped");
  const delivered = await place(3);
  await packOrder(db, staff, delivered.orderId, await imeiOf(delivered.phoneId));
  await moveOrder(db, staff, delivered.orderId, "shipped");
  await moveOrder(db, staff, delivered.orderId, "delivered");
  const returned = await place(4);
  await packOrder(db, staff, returned.orderId, await imeiOf(returned.phoneId));
  await moveOrder(db, staff, returned.orderId, "shipped");
  await moveOrder(db, staff, returned.orderId, "delivered");
  await moveOrder(db, staff, returned.orderId, "returned"); // waiting for inspection

  const [counts] = (await db.execute(sql`select (select count(*) from phones) as phones, (select count(*) from orders) as orders`)) as unknown as { phones: string; orders: string }[];
  console.log(`Seeded ${skuIds.length} SKUs, ${counts!.phones} phones, ${counts!.orders} orders in 2 warehouses.`);
  await conn.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
