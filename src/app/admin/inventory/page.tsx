import Link from "next/link";
import { PHONE_STATUSES, type PhoneStatus } from "@/domain/transitions";
import { inspectAction } from "@/app/actions";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { StatusLabel } from "@/app/components/StatusLabel";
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

  return (
    <>
      <h1>Inventory</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />
      <form method="get">
        <select name="status" defaultValue={status ?? ""}>
          <option value="">Any status</option>
          {PHONE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, " ")}
            </option>
          ))}
        </select>{" "}
        <select name="warehouseId" defaultValue={warehouseId ?? ""}>
          <option value="">Any warehouse</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>{" "}
        <input name="imei" placeholder="Search IMEI" defaultValue={imei ?? ""} inputMode="numeric" /> <button type="submit">Filter</button>{" "}
        <Link href="/admin/inventory">Clear</Link>
      </form>
      <p>{rows.length} phones</p>
      <table>
        <thead>
          <tr>
            <th>IMEI 1</th>
            <th>IMEI 2</th>
            <th>Product</th>
            <th>Warehouse</th>
            <th>Cost (Rs)</th>
            <th>Status</th>
            <th>Order</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.phoneId}>
              <td>{r.imei1}</td>
              <td>{r.imei2 ?? ""}</td>
              <td>{r.label}</td>
              <td>{r.warehouse}</td>
              <td>{r.costPkr.toLocaleString("en-PK")}</td>
              <td>
                <StatusLabel status={r.status} />
              </td>
              <td>
                {r.orderId ? (
                  <Link href={`/admin/orders/${r.orderId}`}>
                    #{r.orderId} ({r.orderStatus})
                  </Link>
                ) : (
                  ""
                )}
              </td>
              <td>
                {r.status === "returned" && (
                  <>
                    <form action={inspectAction} className="inline">
                      <input type="hidden" name="phoneId" value={r.phoneId} />
                      <input type="hidden" name="back" value={back} />
                      <button name="outcome" value="restock">
                        Put back on sale
                      </button>{" "}
                      <button name="outcome" value="supplier">
                        Faulty: send to supplier
                      </button>
                    </form>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
