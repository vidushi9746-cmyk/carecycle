import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import { DateTime } from "luxon";
import { ENV } from "./_core/env.js";
import * as care from "./care.js";
import { runAlertPushSweep, runReminderSweep } from "./push.js";

export const CRON_PATH = "/api/cron/sweep";

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; external pingers can use `?key=`. */
function authorized(req: Request) {
  const secret = ENV.cronSecret;
  if (!secret) return false;
  const h = req.headers.authorization;
  if (typeof h === "string" && h.startsWith("Bearer ") && safeEqual(h.slice(7), secret)) return true;
  const k = req.query.key;
  return typeof k === "string" && safeEqual(k, secret);
}

/** Detect new missed-dose / low-stock alerts for every patient (deduplicated). */
export async function runAlertSweep() {
  const all = await care.allPatients();
  let created = 0;
  for (const p of all) created += (await care.syncAlerts(p)).length;
  // In-app alerts + device push are the delivery channels on Vercel.
  const pending = await care.unnotifiedAlerts();
  if (pending.length) await care.markNotified(pending.map(a => a.id));
  return { created };
}

export async function runFullSweep() {
  const alerts = await runAlertSweep();
  const reminders = await runReminderSweep().catch(e => ({ error: String(e) }));
  const devicePush = await runAlertPushSweep().catch(e => ({ error: String(e) }));
  await care.setSetting("alerts.lastRunAt", DateTime.now().toISO());
  return { ...alerts, reminders, devicePush };
}

export function registerCronRoutes(app: Express) {
  const handler = async (req: Request, res: Response) => {
    if (!authorized(req)) return res.status(401).json({ error: "unauthorized" });
    try {
      res.json({ ok: true, ...(await runFullSweep()) });
    } catch (e) {
      console.error("[cron] sweep failed", e);
      res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  app.get(CRON_PATH, handler);
  app.post(CRON_PATH, handler);
}
