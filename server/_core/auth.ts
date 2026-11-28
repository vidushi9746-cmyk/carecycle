import crypto from "node:crypto";
import { promisify } from "node:util";
import { jwtVerify, SignJWT } from "jose";
import type { Request } from "express";
import { COOKIE_NAME } from "../../shared/const.js";
import { ENV } from "./env.js";
import { getUserById } from "../db.js";
import type { User } from "../../drizzle/schema.js";
const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const hash = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(hashHex, "hex");
  return expected.length === hash.length && crypto.timingSafeEqual(expected, hash);
}
const key = () => {
  if (!ENV.cookieSecret) throw new Error("JWT_SECRET is not configured");
  return new TextEncoder().encode(ENV.cookieSecret);
};
export const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 90;
export async function signSession(userId: number) {
  return new SignJWT({ uid: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("90d").sign(key());
}
function parseCookies(header: string | undefined) {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export async function authenticateRequest(req: Request): Promise<User | null> {
  let token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  const h = req.headers.authorization;
  if (!token && typeof h === "string" && h.startsWith("Bearer ")) token = h.slice(7);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (typeof payload.uid !== "number") return null;
    return (await getUserById(payload.uid)) ?? null;
  } catch {
    return null;
  }
}
