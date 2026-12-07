import { sql } from "drizzle-orm";
import type { Db, Tx } from "./client";

/**
 * Runs `fn` in one transaction with the actor (and an optional note) set for the audit triggers.
 * set_config(..., true) is local to the transaction, so pooled connections never leak an actor.
 */
export async function withActor<T>(db: Db, actor: string, fn: (tx: Tx) => Promise<T>, note?: string): Promise<T> {
  if (!actor.trim()) throw new Error("An actor is required");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.actor', ${actor}, true), set_config('app.note', ${note ?? ""}, true)`);
    return fn(tx);
  });
}
