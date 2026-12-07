import { getDb } from "@/server/db/client";
import { getStockLevels } from "@/server/queries";

export default async function StockPage() {
  const rows = await getStockLevels(getDb());
  return (
    <>
      <h1>Stock</h1>
      <p>
        Counted live from the phone records. <b>On hand</b> = physically in the warehouse. <b>Held</b> = reserved or packed for an
        order. <b>Available</b> = can be sold now. <b>Awaiting inspection</b> = returned, not yet checked.
      </p>
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Warehouse</th>
            <th>On hand</th>
            <th>Held</th>
            <th>Available</th>
            <th>Awaiting inspection</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.skuId}-${r.warehouseId}`}>
              <td>{r.label}</td>
              <td>{r.warehouse}</td>
              <td>{r.onHand}</td>
              <td>{r.held}</td>
              <td>{r.available}</td>
              <td>{r.awaitingInspection}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
