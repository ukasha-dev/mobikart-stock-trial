import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/server/db/client";
import { getOrderDetail } from "@/server/queries";

export default async function OrderConfirmation({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const order = await getOrderDetail(getDb(), id);
  if (!order) notFound();
  return (
    <main>
      <h1>Thank you, {order.customerName}</h1>
      <p>
        Order #{order.id}: {order.label}. Status: {order.status}.
      </p>
      <p>
        <Link href="/">Back to the shop</Link>
      </p>
    </main>
  );
}
