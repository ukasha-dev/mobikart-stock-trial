import Link from "next/link";
import { ShopHeader } from "@/app/components/ShopHeader";
import { getDb } from "@/server/db/client";
import { listShopProducts } from "@/server/queries";

export default async function ShopHome() {
  const products = await listShopProducts(getDb());
  return (
    <>
      <ShopHeader />
      <main className="page shop-page">
        <h1>Phones</h1>
        <p className="intro">Delivered anywhere in Pakistan. Pick a phone to see its variants and colours.</p>
        <ul className="product-list">
          {products.map((p) => {
            const options = p.skus.length;
            const inStock = p.skus.filter((s) => s.available > 0).length;
            return (
              <li key={p.productId}>
                <Link href={`/shop/${p.productId}`}>
                  <span className="name">{p.name}</span>
                  <span className={inStock ? "meta" : "meta sold-out"}>
                    {inStock ? `${inStock} of ${options} options in stock` : "Out of stock"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
