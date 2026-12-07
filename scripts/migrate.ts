import "dotenv/config";
import { runMigrations } from "../src/server/db/migrate";

runMigrations(process.env.DATABASE_URL!).then(
  () => console.log("Migrations applied"),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
