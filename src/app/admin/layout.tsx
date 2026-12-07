import Link from "next/link";
import type { ReactNode } from "react";
import { actAs } from "@/app/actions";
import { STAFF, currentStaff } from "@/server/actor";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await currentStaff();
  return (
    <>
      <nav>
        <strong>MobiKart staff</strong> <Link href="/admin/receive">Receive</Link> <Link href="/admin/stock">Stock</Link>{" "}
        <Link href="/admin/orders">Orders</Link> <Link href="/admin/inventory">Inventory</Link>{" "}
        <Link href="/admin/history">History</Link> <Link href="/">Shop</Link>
        <form action={actAs} className="inline" style={{ float: "right" }}>
          <label style={{ display: "inline" }}>
            Acting as{" "}
            <select name="staff" defaultValue={me}>
              {STAFF.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>{" "}
          <button type="submit">Switch</button>
        </form>
      </nav>
      <main>{children}</main>
    </>
  );
}
