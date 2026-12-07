import Link from "next/link";
import { actorName } from "@/app/components/Actor";
import { Badge } from "@/app/components/Badge";
import { getDb } from "@/server/db/client";
import { listHistory } from "@/server/queries";

export default async function HistoryPage() {
  const events = await listHistory(getDb());
  return (
    <>
      <h1>History</h1>
      <p className="intro">Every status change of every phone and order, newest first (last 200). The database writes these, so no change can skip it.</p>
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
            {events.map((e) => (
              <tr key={e.id}>
                <td className="when">{new Date(e.at).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "medium" })}</td>
                <td>{e.entity === "order" ? <Link href={`/admin/orders/${e.entityId}`}>Order #{e.entityId}</Link> : `Phone #${e.entityId}`}</td>
                <td>
                  {e.fromStatus ? <Badge status={e.fromStatus} /> : "New"} → <Badge status={e.toStatus} />
                </td>
                <td>{actorName(e.actor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
