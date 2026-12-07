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
      <p className="intro">Add phones one at a time. Product and warehouse stay selected, so you can scan a whole carton in a row.</p>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />
      <form action={receiveAction} className="form-panel">
        <div className="field">
          <label htmlFor="skuId">Product</label>
          <select id="skuId" name="skuId" required defaultValue={one(sp.skuId)}>
            {skus.map((s) => (
              <option key={s.skuId} value={s.skuId}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="warehouseId">Warehouse</label>
          <select id="warehouseId" name="warehouseId" required defaultValue={one(sp.warehouseId)}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
        <hr className="divider" />
        <div className="field">
          <label htmlFor="imei1">IMEI 1</label>
          <input id="imei1" name="imei1" className="scan-input" required inputMode="numeric" autoComplete="off" autoFocus />
        </div>
        <div className="field">
          <label htmlFor="imei2">
            IMEI 2 <span className="hint">Dual-SIM phones only</span>
          </label>
          <input id="imei2" name="imei2" className="scan-input" inputMode="numeric" autoComplete="off" />
        </div>
        <div className="field" style={{ maxWidth: "14rem" }}>
          <label htmlFor="costPkr">Purchase cost (Rs)</label>
          <input id="costPkr" name="costPkr" type="number" min={1} step={1} required />
        </div>
        <button type="submit" className="primary">
          Receive phone
        </button>
      </form>
    </>
  );
}
