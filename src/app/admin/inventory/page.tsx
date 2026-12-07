import Link from "next/link";
import { PHONE_STATUSES, type PhoneStatus } from "@/domain/transitions";
import { inspectAction } from "@/app/actions";
import { Badge } from "@/app/components/Badge";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { Imei } from "@/app/components/Imei";
import { getDb } from "@/server/db/client";
import { listInventory, listWarehouses } from "@/server/queries";

export default async function InventoryPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const status = PHONE_STATUSES.find((s) => s === one(sp.status)) as PhoneStatus | undefined;
  const warehouseId = Number(one(sp.warehouseId)) || undefined;
  const imei = one(sp.imei)?.trim() || undefined;
  const db = getDb();
  const [rows, warehouses] = await Promise.all([listInventory(db, { status, warehouseId, imei }), listWarehouses(db)]);
  const back = `/admin/inventory?${new URLSearchParams({ ...(status && { status }), ...(warehouseId && { warehouseId: String(warehouseId) }), ...(imei && { imei }) })}`;
  const filtered = Boolean(status || warehouseId || imei);

  return (
    <>
      <h1>Inventory</h1>
      <p className="intro">Every phone we have received. Returned phones need a decision: back on sale, or back to the supplier.</p>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />
      <form method="get" className="filters" role="search">
        <select name="status" defaultValue={status ?? ""} aria-label="Status">
          <option value="">Any status</option>
          {PHONE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "returned" ? "returned (awaiting inspection)" : s.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        <select name="warehouseId" defaultValue={warehouseId ?? ""} aria-label="Warehouse">
          <option value="">Any warehouse</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <input type="search" name="imei" placeholder="IMEI, full or last digits" defaultValue={imei ?? ""} inputMode="numeric" aria-label="IMEI" />
        <button type="submit">Filter</button>
        {filtered && <Link href="/admin/inventory">Clear</Link>}
      </form>
      <p className="count">
        {rows.length} {rows.length === 1 ? "phone" : "phones"}
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>IMEI</th>
              <th>Product</th>
              <th>Warehouse</th>
              <th className="num">Cost (Rs)</th>
              <th>Status</th>
              <th>Order</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.phoneId}>
                <td>
                  <Imei value={r.imei1} />
                  {r.imei2 && (
                    <>
                      <br />
                      <Imei value={r.imei2} />
                    </>
                  )}
                </td>
                <td>{r.label}</td>
                <td>{r.warehouse}</td>
                <td className="num">{r.costPkr.toLocaleString("en-PK")}</td>
                <td>
                  <Badge status={r.status} />
                </td>
                <td>{r.orderId && <Link href={`/admin/orders/${r.orderId}`}>#{r.orderId}</Link>}</td>
                <td>
                  {r.status === "returned" && (
                    <form action={inspectAction} className="actions">
                      <input type="hidden" name="phoneId" value={r.phoneId} />
                      <input type="hidden" name="back" value={back} />
                      <button name="outcome" value="restock" className="small-button">
                        Back on sale
                      </button>
                      <button name="outcome" value="supplier" className="small-button danger">
                        Faulty, to supplier
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="empty">No phones match these filters.</p>}
      </div>
    </>
  );
}
