import { Count } from "@/app/components/Count";
import { getDb } from "@/server/db/client";
import { getStockLevels } from "@/server/queries";

export default async function StockPage() {
  const rows = await getStockLevels(getDb());
  return (
    <>
      <h1>Stock</h1>
      <p className="intro">
        Counted live from the phone records. Held means reserved or packed for an order; awaiting inspection means returned and not
        yet checked. Only available phones can be sold.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Warehouse</th>
              <th className="num">On hand</th>
              <th className="num">Held</th>
              <th className="num">Awaiting inspection</th>
              <th className="num">Available</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.skuId}-${r.warehouseId}`}>
                <td>{r.label}</td>
                <td>{r.warehouse}</td>
                <Count n={r.onHand} />
                <Count n={r.held} />
                <Count n={r.awaitingInspection} />
                <Count n={r.available} strong />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
