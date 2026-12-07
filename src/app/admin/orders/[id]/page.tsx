import Link from "next/link";
import { notFound } from "next/navigation";
import { ORDER_TRANSITIONS } from "@/domain/transitions";
import { moveOrderAction, packAction } from "@/app/actions";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { getDb } from "@/server/db/client";
import { getOrderDetail } from "@/server/queries";

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const id = Number((await params).id);
  const sp = await searchParams;
  if (!Number.isInteger(id) || id <= 0) notFound();
  const order = await getOrderDetail(getDb(), id);
  if (!order) notFound();
  const next = ORDER_TRANSITIONS[order.status];

  return (
    <>
      <p>
        <Link href="/admin/orders">← Orders</Link>
      </p>
      <h1>
        Order #{order.id}: {order.status}
      </h1>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />
      <p>
        {order.label}, from {order.warehouse}
        <br />
        Customer: {order.customerName}, {order.customerPhone}, {order.city}
        <br />
        {order.status === "placed" ? "Held phone" : "Phone"}: IMEI {order.imei1}
        {order.imei2 ? ` / ${order.imei2}` : ""}
      </p>

      {next.includes("packed") && (
        <form action={packAction}>
          <input type="hidden" name="orderId" value={order.id} />
          <label>
            Scan the IMEI of the phone going in the box{" "}
            <input name="imei" required inputMode="numeric" autoComplete="off" autoFocus />
          </label>
          <button type="submit">Mark packed</button>
          <p>
            <small>Any available {order.label} in {order.warehouse} is accepted; the held phone is then released.</small>
          </p>
        </form>
      )}

      {next
        .filter((s) => s !== "packed")
        .map((to) => (
          <form key={to} action={moveOrderAction} className="inline">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="to" value={to} />
            <button type="submit">Mark {to}</button>{" "}
          </form>
        ))}
      {next.length === 0 && <p>This order is final.</p>}
      {order.status === "returned" && (
        <p>
          The phone is waiting for inspection: <Link href="/admin/inventory?status=returned">inspect returned phones</Link>.
        </p>
      )}

      <h2>History</h2>
      <table>
        <thead>
          <tr>
            <th>When</th>
            <th>What</th>
            <th>Change</th>
            <th>By</th>
          </tr>
        </thead>
        <tbody>
          {order.history.map((h) => (
            <tr key={h.id}>
              <td>{new Date(h.at).toLocaleString("en-PK")}</td>
              <td>
                {h.entity} #{h.entityId}
              </td>
              <td>
                {h.fromStatus ?? "new"} → {h.toStatus}
              </td>
              <td>{h.actor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
