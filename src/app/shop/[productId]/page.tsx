import Link from "next/link";
import { notFound } from "next/navigation";
import { placeOrderAction } from "@/app/actions";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { ShopHeader } from "@/app/components/ShopHeader";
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
    <>
      <ShopHeader />
      <main className="page shop-page">
        <Link href="/" className="back">
          All phones
        </Link>
        <h1>{product.name}</h1>
        <p className="intro">{anyAvailable ? "Choose a variant and colour, then tell us where to deliver it." : "Every option is out of stock right now."}</p>
        <Flash error={one(sp.error)} />
        <form action={placeOrderAction}>
          <input type="hidden" name="productId" value={product.productId} />
          <fieldset>
            <legend>Variant and colour</legend>
            <div className="options">
              {product.skus.map((s) => (
                <label key={s.skuId} className="option">
                  <input type="radio" name="skuId" value={s.skuId} required disabled={s.available === 0} />
                  <span>
                    {s.ramGb}GB RAM, {s.storageGb}GB, {s.colour}
                  </span>
                  <span className="stock">{s.available > 0 ? "In stock" : "Out of stock"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Delivery details</legend>
            <div className="field">
              <label htmlFor="customerName">Full name</label>
              <input id="customerName" name="customerName" required maxLength={100} autoComplete="name" />
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="customerPhone">Mobile number</label>
                <input id="customerPhone" name="customerPhone" type="tel" required minLength={7} maxLength={20} placeholder="03xx xxxxxxx" autoComplete="tel" />
              </div>
              <div className="field">
                <label htmlFor="city">City</label>
                <input id="city" name="city" required maxLength={60} autoComplete="address-level2" />
              </div>
            </div>
          </fieldset>
          <button type="submit" className="primary" disabled={!anyAvailable}>
            Place order
          </button>
        </form>
      </main>
    </>
  );
}
