import Link from "next/link";
import { ORDER_STATUSES, type OrderStatus } from "@/domain/transitions";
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
      <p>
        Filter: <Link href="/admin/orders">all</Link>
        {ORDER_STATUSES.map((s) => (
          <span key={s}>
            {" · "}
            <Link href={`/admin/orders?status=${s}`}>{s}</Link>
          </span>
        ))}
      </p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Placed</th>
            <th>Product</th>
            <th>Warehouse</th>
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
              <td>{new Date(o.createdAt).toLocaleString("en-PK")}</td>
              <td>{o.label}</td>
              <td>{o.warehouse}</td>
              <td>
                {o.customerName}, {o.city}
              </td>
              <td>{o.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {orders.length === 0 && <p>No orders.</p>}
    </>
  );
}
