import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { imeis, phones, skus, warehouses } from "../db/schema";
import { withActor } from "../db/tx";
import { DomainError, pgError } from "./errors";
import { parse, parseImei, receiveInput, type ReceiveInput } from "./inputs";

/** Staff add one phone to a warehouse. */
export async function receivePhone(db: Db, actor: string, raw: ReceiveInput): Promise<{ phoneId: number }> {
  const input = parse(receiveInput, raw);
  const imei1 = parseImei(input.imei1, "IMEI 1");
  const imei2 = input.imei2?.trim() ? parseImei(input.imei2, "IMEI 2") : null;
  if (imei2 === imei1) throw new DomainError("invalid_imei", "IMEI 2 must differ from IMEI 1");

  try {
    return await withActor(db, actor, async (tx) => {
      const [sku] = await tx.select({ id: skus.id }).from(skus).where(eq(skus.id, input.skuId));
      if (!sku) throw new DomainError("not_found", "Unknown product variant/colour");
      const [wh] = await tx.select({ id: warehouses.id }).from(warehouses).where(eq(warehouses.id, input.warehouseId));
      if (!wh) throw new DomainError("not_found", "Unknown warehouse");

      const [phone] = await tx
        .insert(phones)
        .values({ skuId: input.skuId, warehouseId: input.warehouseId, imei1, imei2, costPkr: input.costPkr })
        .returning({ id: phones.id });
      // The imeis primary key rejects any IMEI already used by any phone, in either slot.
      await tx.insert(imeis).values([imei1, imei2].filter((x): x is string => !!x).map((imei) => ({ imei, phoneId: phone!.id })));
      return { phoneId: phone!.id };
    });
  } catch (e) {
    const pg = pgError(e);
    if (pg?.code === "23505" && pg.constraint_name === "imeis_pkey") {
      const dup = pg.detail?.match(/\((\d{15})\)/)?.[1];
      throw new DomainError("duplicate_imei", `IMEI ${dup ?? ""} is already recorded for another phone`.replace("  ", " "));
    }
    throw e;
  }
}
