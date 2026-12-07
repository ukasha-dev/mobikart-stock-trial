import "dotenv/config";
import { runMigrations } from "../src/server/db/migrate";

/** Brings the test database to the latest schema once per `npm test` run. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set (copy .env.example to .env)");
  await runMigrations(url);
}
