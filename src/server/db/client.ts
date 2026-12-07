import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function createDb(url: string, max = 10): { db: Db; sql: postgres.Sql } {
  const sql = postgres(url, { max, onnotice: () => {} });
  return { db: drizzle(sql, { schema }), sql };
}

// One pool per server process. Kept on globalThis so Next's dev hot-reload does not open a new pool each time.
const g = globalThis as unknown as { __mobikartDb?: ReturnType<typeof createDb> };

export function getDb(): Db {
  if (!g.__mobikartDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set (copy .env.example to .env)");
    g.__mobikartDb = createDb(url);
  }
  return g.__mobikartDb.db;
}
