import Link from "next/link";
import { getDb } from "@/server/db/client";
import { listShopProducts } from "@/server/queries";

export default async function ShopHome() {
  const products = await listShopProducts(getDb());
  return (
    <main>
      <nav>
        <strong>MobiKart.pk</strong> <Link href="/admin">Staff area →</Link>
      </nav>
      <h1>Phones</h1>
      <ul>
        {products.map((p) => {
          const inStock = p.skus.some((s) => s.available > 0);
          return (
            <li key={p.productId}>
              <Link href={`/shop/${p.productId}`}>{p.name}</Link> {inStock ? "" : <em>(out of stock)</em>}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
