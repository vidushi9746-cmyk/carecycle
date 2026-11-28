import type { Express, Request, Response } from "express";
import { parse as parseCookie } from "cookie";
import { jwtVerify } from "jose";
import { inArray } from "drizzle-orm";
import { DateTime } from "luxon";
import { patients, users } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { createHeartbeatJob, deleteHeartbeatJob } from "./_core/heartbeat";
import { notifyOwner } from "./_core/notification";
import * as care from "./care";
import { runAlertPushSweep, runReminderSweep } from "./push";

export const ALERTS_PATH = "/api/scheduled/caregiver-alerts";
export const ALERTS_TASK_KEY = "alerts.heartbeatTaskUid";
/** Every 5 minutes (UTC, 6-field cron) — the platform minimum. */
export const ALERTS_CRON = "0 */5 * * * *";

async function verifyCronCaller(req: Request): Promise<string | null> {
  const token = parseCookie(req.headers.cookie ?? "")["app_session_id"];
  if (!token || !ENV.cookieSecret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(ENV.cookieSecret), { algorithms: ["HS256"] });
    if (payload.appId !== ENV.appId) return null;
    if (typeof payload.openId !== "string" || !payload.openId.startsWith("cron_")) return null;
  } catch {
    return null;
  }
  const res = await fetch(`${ENV.oAuthServerUrl.replace(/\/$/, "")}/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jwtToken: token, projectId: ENV.appId }),
  });
  if (!res.ok) return null;
  const info = (await res.json()) as { taskUid?: string };
  return info.taskUid ?? null;
}

/**
 * Detect new missed-dose / low-stock alerts for every patient, then push one
 * compact owner notification for alerts belonging to admin users' patients.
 * Idempotent: alerts are deduplicated and marked notified once sent.
 */
export async function runAlertSweep() {
  const all = await care.allPatients();
  let created = 0;
  for (const p of all) created += (await care.syncAlerts(p)).length;

  const pending = await care.unnotifiedAlerts();
  if (!pending.length) return { created, notified: 0 };

  const d = await care.db();
  const patientRows = await d
    .select()
    .from(patients)
    .where(inArray(patients.id, Array.from(new Set(pending.map(a => a.patientId)))));
  const ownerIds = Array.from(new Set(patientRows.map(p => p.ownerId)));
  const ownerRows = ownerIds.length ? await d.select().from(users).where(inArray(users.id, ownerIds)) : [];
  const adminOwners = new Set(ownerRows.filter(u => u.role === "admin").map(u => u.id));
  const pushPatients = new Set(patientRows.filter(p => adminOwners.has(p.ownerId)).map(p => p.id));

  const toPush = pending.filter(a => pushPatients.has(a.patientId));
  let notified = 0;
  if (toPush.length) {
    const missed = toPush.filter(a => a.kind === "missed_dose");
    const low = toPush.filter(a => a.kind === "low_stock");
    const title =
      [missed.length && `${missed.length} missed dose${missed.length > 1 ? "s" : ""}`, low.length && `${low.length} refill nudge${low.length > 1 ? "s" : ""}`]
        .filter(Boolean)
        .join(" · ") || "Caregiver alert";
    const lines = toPush.slice(0, 40).map(a => `• ${a.title} — ${a.message}`);
    if (toPush.length > 40) lines.push(`…and ${toPush.length - 40} more in CareCycle.`);
    const ok = await notifyOwner({ title: `CareCycle: ${title}`, content: lines.join("\n").slice(0, 19000) }).catch(() => false);
    if (ok) notified = toPush.length;
    else {
      // Leave them pending so the next run retries delivery.
      const inAppOnly = pending.filter(a => !pushPatients.has(a.patientId)).map(a => a.id);
      await care.markNotified(inAppOnly);
      return { created, notified: 0, deliveryFailed: true };
    }
  }
  await care.markNotified(pending.map(a => a.id));
  return { created, notified };
}

export function registerScheduledRoutes(app: Express) {
  app.post(ALERTS_PATH, async (req: Request, res: Response) => {
    try {
      const taskUid = await verifyCronCaller(req);
      if (!taskUid) return res.status(401).json({ error: "unauthorized" });
      const expected = await care.getSetting(ALERTS_TASK_KEY);
      if (!expected || expected !== taskUid) return res.status(200).json({ skipped: "unknown task" });
      const reminders = await runReminderSweep().catch(e => ({ error: String(e) }));
      const devicePush = await runAlertPushSweep().catch(e => ({ error: String(e) }));
      const result = { ...(await runAlertSweep()), reminders, devicePush };
      await care.setSetting("alerts.lastRunAt", DateTime.now().toISO());
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error("[alerts] sweep failed", e);
      res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
    }
  });
}

export async function enableAlertSchedule() {
  const existing = await care.getSetting(ALERTS_TASK_KEY);
  if (existing) return existing;
  const { taskUid } = await createHeartbeatJob(
    {
      name: "dosewise-caregiver-alerts",
      cron: ALERTS_CRON,
      path: ALERTS_PATH,
      description: "Checks for missed doses and low stock and notifies the caregiver",
    },
    ""
  );
  await care.setSetting(ALERTS_TASK_KEY, taskUid);
  return taskUid;
}

export async function disableAlertSchedule() {
  const existing = await care.getSetting(ALERTS_TASK_KEY);
  if (existing) {
    try {
      await deleteHeartbeatJob(existing, "");
    } catch (e) {
      console.warn("[alerts] delete heartbeat failed", e);
    }
  }
  await care.setSetting(ALERTS_TASK_KEY, null);
}
