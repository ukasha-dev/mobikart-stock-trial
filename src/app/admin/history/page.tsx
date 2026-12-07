import Link from "next/link";
import { getDb } from "@/server/db/client";
import { listHistory } from "@/server/queries";

export default async function HistoryPage() {
  const events = await listHistory(getDb());
  return (
    <>
      <h1>History</h1>
      <p>Every status change of every phone and order (latest 200). Written by the database, so nothing can skip it.</p>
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
          {events.map((e) => (
            <tr key={e.id}>
              <td>{new Date(e.at).toLocaleString("en-PK")}</td>
              <td>
                {e.entity === "order" ? <Link href={`/admin/orders/${e.entityId}`}>order #{e.entityId}</Link> : `phone #${e.entityId}`}
              </td>
              <td>
                {e.fromStatus ?? "new"} → {e.toStatus}
              </td>
              <td>{e.actor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
