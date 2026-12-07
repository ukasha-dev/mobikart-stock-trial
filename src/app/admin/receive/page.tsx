import { receiveAction } from "@/app/actions";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { getDb } from "@/server/db/client";
import { listSkuOptions, listWarehouses } from "@/server/queries";

export default async function ReceivePage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const db = getDb();
  const [skus, warehouses] = await Promise.all([listSkuOptions(db), listWarehouses(db)]);
  return (
    <>
      <h1>Receive stock</h1>
      <p>Add one phone at a time by IMEI. The form keeps your product and warehouse choice between scans.</p>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />
      <form action={receiveAction}>
        <label>
          Product, variant, colour{" "}
          <select name="skuId" required defaultValue={one(sp.skuId)}>
            {skus.map((s) => (
              <option key={s.skuId} value={s.skuId}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Warehouse{" "}
          <select name="warehouseId" required defaultValue={one(sp.warehouseId)}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          IMEI 1 <input name="imei1" required inputMode="numeric" autoComplete="off" autoFocus />
        </label>
        <label>
          IMEI 2 (optional) <input name="imei2" inputMode="numeric" autoComplete="off" />
        </label>
        <label>
          Purchase cost (whole rupees) <input name="costPkr" type="number" min={1} step={1} required />
        </label>
        <button type="submit">Receive</button>
      </form>
    </>
  );
}
