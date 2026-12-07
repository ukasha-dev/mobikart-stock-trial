import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./client";

export async function runMigrations(url: string) {
  const { db, sql } = createDb(url, 1);
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
  } finally {
    await sql.end();
  }
}
