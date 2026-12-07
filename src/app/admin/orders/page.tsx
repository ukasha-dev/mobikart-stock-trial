import Link from "next/link";
import { ORDER_STATUSES, type OrderStatus } from "@/domain/transitions";
import { Badge } from "@/app/components/Badge";
import { one, type SearchParams } from "@/app/components/Flash";
import { getDb } from "@/server/db/client";
import { listOrders } from "@/server/queries";

export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = one((await searchParams).status);
  const status = ORDER_STATUSES.find((s) => s === raw) as OrderStatus | undefined;
  const orders = await listOrders(getDb(), status);
  return (
    <>
      <h1>Orders</h1>
      <p className="intro">Newest first. Open an order to pack it or move it along.</p>
      <nav className="segmented" aria-label="Filter by status">
        <Link href="/admin/orders" aria-current={!status ? "true" : undefined}>
          All
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={`/admin/orders?status=${s}`} aria-current={status === s ? "true" : undefined}>
            {s[0]!.toUpperCase() + s.slice(1)}
          </Link>
        ))}
      </nav>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Placed</th>
              <th>Product</th>
              <th>Ships from</th>
              <th>Customer</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>
                  <Link href={`/admin/orders/${o.id}`}>#{o.id}</Link>
                </td>
                <td className="when">{new Date(o.createdAt).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" })}</td>
                <td>{o.label}</td>
                <td>{o.warehouse}</td>
                <td>
                  {o.customerName}, {o.city}
                </td>
                <td>
                  <Badge status={o.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {orders.length === 0 && <p className="empty">{status ? `No ${status} orders.` : "No orders yet. They appear here when customers order from the shop."}</p>}
      </div>
    </>
  );
}
