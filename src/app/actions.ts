"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { setCurrentStaff, staffActor } from "@/server/actor";
import { DomainError, inspectReturnedPhone, moveOrder, packOrder, placeOrder, receivePhone, type OrderMove } from "@/server/services";

// Thin wrappers: read the form, call a service, send the user back with a message.
// Business errors become a message on the page; anything else is a bug and surfaces as an error page.

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

function withMessage(path: string, kind: "ok" | "error", message: string) {
  const [base, query] = path.split("?");
  const params = new URLSearchParams(query);
  params.delete("ok");
  params.delete("error");
  params.set(kind, message);
  return `${base}?${params}`;
}

async function attempt(back: string, fn: () => Promise<string>): Promise<never> {
  let target: string;
  try {
    target = withMessage(back, "ok", await fn());
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    target = withMessage(back, "error", e.message);
  }
  revalidatePath("/", "layout");
  redirect(target); // outside try: redirect() works by throwing
}

export async function actAs(formData: FormData) {
  await setCurrentStaff(str(formData, "staff"));
  revalidatePath("/", "layout");
  redirect(str(formData, "back") || "/admin");
}

export async function receiveAction(formData: FormData) {
  // Send the product and warehouse back so staff can scan the next phone without re-selecting them.
  const keep = new URLSearchParams({ skuId: str(formData, "skuId"), warehouseId: str(formData, "warehouseId") });
  await attempt(`/admin/receive?${keep}`, async () => {
    const input = {
      skuId: str(formData, "skuId"),
      warehouseId: str(formData, "warehouseId"),
      imei1: str(formData, "imei1"),
      imei2: str(formData, "imei2"),
      costPkr: str(formData, "costPkr"),
    };
    await receivePhone(getDb(), await staffActor(), input as never);
    return `Received phone ${input.imei1.trim()}`;
  });
}

export async function placeOrderAction(formData: FormData) {
  const productId = str(formData, "productId");
  const name = str(formData, "customerName").trim();
  let orderId: number;
  try {
    ({ orderId } = await placeOrder(getDb(), `customer:${name || "unknown"}`, {
      skuId: str(formData, "skuId") as never,
      customerName: name,
      customerPhone: str(formData, "customerPhone"),
      city: str(formData, "city"),
    }));
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    redirect(withMessage(`/shop/${productId}`, "error", e.message));
  }
  revalidatePath("/", "layout");
  redirect(`/shop/orders/${orderId}`);
}

export async function packAction(formData: FormData) {
  const id = Number(str(formData, "orderId"));
  await attempt(`/admin/orders/${id}`, async () => {
    await packOrder(getDb(), await staffActor(), id, str(formData, "imei"));
    return "Packed";
  });
}

export async function moveOrderAction(formData: FormData) {
  const id = Number(str(formData, "orderId"));
  const to = str(formData, "to") as OrderMove;
  await attempt(`/admin/orders/${id}`, async () => {
    await moveOrder(getDb(), await staffActor(), id, to);
    return `Order marked ${to}`;
  });
}

export async function inspectAction(formData: FormData) {
  const outcome = str(formData, "outcome") === "supplier" ? "supplier" : "restock";
  await attempt(str(formData, "back") || "/admin/inventory?status=returned", async () => {
    await inspectReturnedPhone(getDb(), await staffActor(), Number(str(formData, "phoneId")), outcome);
    return outcome === "restock" ? "Phone is back on sale" : "Phone marked as sent back to the supplier";
  });
}
