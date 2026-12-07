import Link from "next/link";
import { notFound } from "next/navigation";
import { ShopHeader } from "@/app/components/ShopHeader";
import { getDb } from "@/server/db/client";
import { getOrderDetail } from "@/server/queries";

export default async function OrderConfirmation({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const order = await getOrderDetail(getDb(), id);
  if (!order) notFound();
  return (
    <>
      <ShopHeader />
      <main className="page shop-page">
        <h1>Order placed</h1>
        <div className="confirmation">
          <p>
            Thanks, {order.customerName}. Your order number is <strong>#{order.id}</strong>.
          </p>
          <p style={{ margin: 0 }}>
            {order.label}, delivering to {order.city}. We will call {order.customerPhone} before the courier arrives.
          </p>
        </div>
        <Link href="/">Continue shopping</Link>
      </main>
    </>
  );
}
