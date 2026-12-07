import Link from "next/link";
import { notFound } from "next/navigation";
import { ORDER_TRANSITIONS, type OrderStatus } from "@/domain/transitions";
import { moveOrderAction, packAction } from "@/app/actions";
import { actorName } from "@/app/components/Actor";
import { Badge } from "@/app/components/Badge";
import { Flash, one, type SearchParams } from "@/app/components/Flash";
import { Imei } from "@/app/components/Imei";
import { getDb } from "@/server/db/client";
import { getOrderDetail } from "@/server/queries";

const MOVE_LABEL: Partial<Record<OrderStatus, string>> = {
  shipped: "Mark shipped",
  delivered: "Mark delivered",
  returned: "Mark returned",
  cancelled: "Cancel order",
};

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const id = Number((await params).id);
  const sp = await searchParams;
  if (!Number.isInteger(id) || id <= 0) notFound();
  const order = await getOrderDetail(getDb(), id);
  if (!order) notFound();
  const next = ORDER_TRANSITIONS[order.status];
  const moves = next.filter((s) => s !== "packed");

  return (
    <>
      <Link href="/admin/orders" className="back">
        All orders
      </Link>
      <div className="title-row">
        <h1>Order #{order.id}</h1>
        <Badge status={order.status} />
      </div>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />

      <dl className="facts">
        <dt>Product</dt>
        <dd>{order.label}</dd>
        <dt>Ships from</dt>
        <dd>{order.warehouse}</dd>
        <dt>Customer</dt>
        <dd>
          {order.customerName}, {order.customerPhone}, {order.city}
        </dd>
        <dt>{order.status === "placed" ? "Held phone" : "Phone"}</dt>
        <dd>
          <Imei value={order.imei1} />
          {order.imei2 && (
            <>
              {" "}
              and <Imei value={order.imei2} />
            </>
          )}
        </dd>
      </dl>

      {next.length > 0 && (
        <section className="next-step">
          {next.includes("packed") && (
            <form action={packAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <label htmlFor="imei">Scan the phone going in the box</label>
              <div className="scan-row">
                <input id="imei" name="imei" className="scan-input" required inputMode="numeric" autoComplete="off" autoFocus />
                <button type="submit" className="primary">
                  Mark packed
                </button>
              </div>
              <span className="hint">
                Any available {order.label} from {order.warehouse} works. If it isn&apos;t the held phone, the held one goes back on sale.
              </span>
            </form>
          )}
          {next.includes("packed") && moves.length > 0 && <hr className="divider" />}
          <div className="actions">
            {moves.map((to) => (
              <form key={to} action={moveOrderAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="to" value={to} />
                <button type="submit" className={to === "cancelled" ? "danger" : next.includes("packed") ? "" : "primary"}>
                  {MOVE_LABEL[to] ?? to}
                </button>
              </form>
            ))}
          </div>
        </section>
      )}
      {next.length === 0 && (
        <p className="intro">
          This order is closed.{" "}
          {order.status === "returned" && (
            <>
              The phone is back in {order.warehouse} waiting for inspection: <Link href="/admin/inventory?status=returned">check returned phones</Link>.
            </>
          )}
        </p>
      )}

      <h2>History</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Record</th>
              <th>Change</th>
              <th>By</th>
            </tr>
          </thead>
          <tbody>
            {order.history.map((h) => (
              <tr key={h.id}>
                <td className="when">{new Date(h.at).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "medium" })}</td>
                <td>{h.entity === "order" ? `Order #${h.entityId}` : `Phone #${h.entityId}`}</td>
                <td>
                  {h.fromStatus ? <Badge status={h.fromStatus} /> : "New"} → <Badge status={h.toStatus} />
                </td>
                <td>{actorName(h.actor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
