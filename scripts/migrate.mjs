// Applies drizzle/ migrations during the Vercel build. Skips (without failing) when no database is connected yet.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.warn("[migrate] No DATABASE_URL/POSTGRES_URL set - skipping migrations. Connect Neon in Vercel Storage and redeploy.");
  process.exit(0);
}
const client = postgres(url, { max: 1, prepare: false, onnotice: () => {}, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
try {
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  console.log("[migrate] Database is up to date.");
} finally {
  await client.end();
}
