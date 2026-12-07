import Link from "next/link";
import { notFound } from "next/navigation";
import { placeOrderAction } from "@/app/actions";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { getDb } from "@/server/db/client";
import { listShopProducts } from "@/server/queries";

export default async function ProductPage({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: SearchParams }) {
  const { productId } = await params;
  const sp = await searchParams;
  const id = Number(productId);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [product] = await listShopProducts(getDb(), id);
  if (!product) notFound();
  const anyAvailable = product.skus.some((s) => s.available > 0);

  return (
    <main>
      <nav>
        <Link href="/">← All phones</Link>
      </nav>
      <h1>{product.name}</h1>
      <Flash error={one(sp.error)} />
      <form action={placeOrderAction}>
        <input type="hidden" name="productId" value={product.productId} />
        <fieldset>
          <legend>Choose variant and colour</legend>
          {product.skus.map((s) => (
            <label key={s.skuId}>
              <input type="radio" name="skuId" value={s.skuId} required disabled={s.available === 0} />{" "}
              {s.ramGb}GB/{s.storageGb}GB, {s.colour} — {s.available > 0 ? "in stock" : "out of stock"}
            </label>
          ))}
        </fieldset>
        <label>
          Your name <input name="customerName" required maxLength={100} />
        </label>
        <label>
          Phone number <input name="customerPhone" required minLength={7} maxLength={20} inputMode="tel" />
        </label>
        <label>
          City <input name="city" required maxLength={60} />
        </label>
        <button type="submit" disabled={!anyAvailable}>
          Order one phone
        </button>
      </form>
    </main>
  );
}
