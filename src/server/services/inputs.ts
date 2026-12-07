import { z } from "zod";
import { isValidImei, normalizeImei } from "@/domain/imei";
import { DomainError } from "./errors";

const id = z.coerce.number().int().positive();

export const receiveInput = z.object({
  skuId: id,
  warehouseId: id,
  imei1: z.string(),
  imei2: z.string().nullish(),
  costPkr: z.coerce.number().int("Cost must be whole rupees").positive("Cost must be more than 0"),
});
export type ReceiveInput = z.input<typeof receiveInput>;

export const placeOrderInput = z.object({
  skuId: id,
  customerName: z.string().trim().min(1, "Name is required").max(100),
  customerPhone: z.string().trim().min(7, "Phone number is required").max(20),
  city: z.string().trim().min(1, "City is required").max(60),
});
export type PlaceOrderInput = z.input<typeof placeOrderInput>;

/** Validates with zod and turns failures into a DomainError the UI can show. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new DomainError("invalid_input", r.error.issues.map((i) => i.message).join("; "));
  return r.data;
}

/** Normalises and checks an IMEI typed by staff. */
export function parseImei(raw: string, label = "IMEI"): string {
  const imei = normalizeImei(raw);
  if (!/^\d{15}$/.test(imei)) throw new DomainError("invalid_imei", `${label} must be 15 digits`);
  if (!isValidImei(imei)) throw new DomainError("invalid_imei", `${label} ${imei} fails the check digit`);
  return imei;
}
