import Link from "next/link";
import type { ReactNode } from "react";
import { actAs } from "@/app/actions";
import { AdminNav } from "@/app/components/AdminNav";
import { STAFF, currentStaff } from "@/server/actor";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await currentStaff();
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/admin" className="brand">
            MobiKart <span>stock</span>
          </Link>
          <AdminNav />
          <form action={actAs} className="acting-as">
            <label htmlFor="acting-as" style={{ margin: 0, fontWeight: 400 }}>
              Acting as
            </label>
            <select id="acting-as" name="staff" defaultValue={me}>
              {STAFF.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button type="submit" className="small-button">
              Switch
            </button>
          </form>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
