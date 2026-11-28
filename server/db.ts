import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { users, type User } from "../drizzle/schema.js";
import { ENV } from "./_core/env.js";
function createDb(uri: string) {
  // Serverless-friendly: small pool, short idle timeout, no prepared statements (works with poolers).
  const client = postgres(uri, { max: 3, idle_timeout: 20, connect_timeout: 15, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(uri) ? false : "require" });
  return drizzle(client);
}
let _db: ReturnType<typeof createDb> | null = null;
export async function getDb() {
  if (!_db && ENV.databaseUrl) _db = createDb(ENV.databaseUrl);
  return _db;
}
async function need() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db;
}
export async function getUserByEmail(email: string): Promise<User | undefined> {
  const db = await need();
  return (await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1))[0];
}
export async function getUserById(id: number): Promise<User | undefined> {
  const db = await need();
  return (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
}
/** The first account becomes admin. */
export async function createUser(email: string, name: string, passwordHash: string): Promise<User> {
  const db = await need();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users);
  const [row] = await db
    .insert(users)
    .values({ email: email.toLowerCase(), name, passwordHash, role: n === 0 ? "admin" : "user" })
    .returning();
  return row;
}
export async function touchSignIn(id: number) {
  const db = await need();
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, id));
}
