// Scan files are stored in Postgres so no separate storage service is needed.
import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { files } from "../drizzle/schema.js";
import { db } from "./care.js";
const MAX_BYTES = 6 * 1024 * 1024;
export async function storagePut(relKey: string, data: Buffer | Uint8Array | string, contentType = "application/octet-stream") {
  const buf = typeof data === "string" ? Buffer.from(data) : Buffer.from(data);
  if (buf.length > MAX_BYTES) throw new Error("File is too large (max 6 MB)");
  const key = relKey.replace(/^\/+/, "");
  const d = await db();
  await d.insert(files).values({ key, mimeType: contentType, data: buf.toString("base64"), size: buf.length }).onConflictDoNothing();
  return { key, url: `/api/files/${key}` };
}
/** A data: URL the AI can read directly. */
export async function storageGetSignedUrl(key: string) {
  const d = await db();
  const [row] = await d.select().from(files).where(eq(files.key, key)).limit(1);
  if (!row) throw new Error("File not found");
  return `data:${row.mimeType};base64,${row.data}`;
}
export async function storageDelete(keys: string[]) {
  const d = await db();
  for (const k of keys) await d.delete(files).where(eq(files.key, k));
}
export function registerFileRoutes(app: Express) {
  app.get(/^\/api\/files\/(.+)$/, async (req: Request, res: Response) => {
    try {
      const key = decodeURIComponent((req.params as Record<string, string>)[0] ?? "");
      const d = await db();
      const [row] = await d.select().from(files).where(eq(files.key, key)).limit(1);
      if (!row) return res.status(404).send("Not found");
      res.set("Content-Type", row.mimeType);
      res.set("Cache-Control", "private, max-age=86400");
      res.send(Buffer.from(row.data, "base64"));
    } catch (e) {
      console.error("[files]", e);
      res.status(500).send("Error");
    }
  });
}
