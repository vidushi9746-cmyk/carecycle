import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { DateTime } from "luxon";
import webpush from "web-push";
import type { Patient } from "../drizzle/schema.js";
import { ENV } from "./_core/env.js";
import * as care from "./care.js";

/* ------------------------------ VAPID keys ------------------------------ */

let vapid: { publicKey: string; privateKey: string } | null = null;

/** VAPID keys are generated once and kept in app settings (shared by dev and published). */
export async function getVapid() {
  if (vapid) return vapid;
  const stored = await care.getSetting("push.vapid");
  if (stored) {
    vapid = JSON.parse(stored);
  } else {
    const keys = webpush.generateVAPIDKeys();
    await care.setSetting("push.vapid", JSON.stringify(keys));
    // Re-read in case another instance won the race.
    vapid = JSON.parse((await care.getSetting("push.vapid")) ?? JSON.stringify(keys));
  }
  webpush.setVapidDetails("mailto:alerts@carecycle.app", vapid!.publicKey, vapid!.privateKey);
  return vapid!;
}

/* ---------------------------- Action tokens ----------------------------- */

type ActionClaims = { u: number; p: number; m: number; s: string; e: number };

function sign(body: string) {
  return crypto.createHmac("sha256", ENV.cookieSecret || "dosewise-dev").update(body).digest("base64url");
}

export function actionToken(c: Omit<ActionClaims, "e">) {
  const body = Buffer.from(JSON.stringify({ ...c, e: Date.now() + 36 * 3600 * 1000 })).toString("base64url");
  return `${body}.${sign(body)}`;
}

function verifyActionToken(token: string): ActionClaims | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString()) as ActionClaims;
    return c.e > Date.now() ? c : null;
  } catch {
    return null;
  }
}

/* -------------------------------- Sending ------------------------------- */

export type PushPayload = {
  title: string;
  body: string;
  tag: string;
  url: string;
  actions?: { action: string; title: string }[];
  token?: string;
};

/** Send to every device of the given users. Expired subscriptions are removed. */
export async function sendPush(userIds: number[], build: (userId: number) => PushPayload) {
  const subs = await care.pushSubscriptionsFor(userIds);
  if (!subs.length) return 0;
  await getVapid();
  let sent = 0;
  await Promise.all(
    subs.map(async sub => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(build(sub.userId)),
          { TTL: 3600, urgency: "high" }
        );
        sent++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await care.deletePushSubscription(sub.endpoint);
        else console.warn("[push] send failed", e?.statusCode ?? e);
      }
    })
  );
  return sent;
}

/* ------------------------------- Sweeps --------------------------------- */

/** Push a reminder for each dose that has just come due (or whose snooze ended). */
export async function runReminderSweep(now = new Date()) {
  const all = await care.allPatients();
  let pushed = 0;
  for (const p of all) {
    const members = await care.memberUserIds(p);
    if (!(await care.pushSubscriptionsFor(members)).length) continue;
    const doses = await care.todaySchedule(p);
    for (const d of doses) {
      if (d.status !== "due" || d.prn || d.snoozedUntil) continue;
      const at = new Date(d.scheduledFor);
      if (now.getTime() < at.getTime() - 5 * 60000) continue; // Notify at (about) the dose time.
      if (!(await care.claimReminderPush(d.medicationId, at))) continue;
      const time = DateTime.fromJSDate(at).setZone(p.timezone).toFormat("h:mm a");
      pushed += await sendPush(members, userId => ({
        title: `Time for ${d.medicationName}${d.strength ? ` ${d.strength}` : ""}`,
        body: `${p.name} · ${d.dose}${d.instructions ? ` · ${d.instructions}` : ""} · ${time}`,
        tag: `dose-${d.medicationId}-${d.scheduledFor}`,
        url: `/p/${p.id}`,
        actions: [
          { action: "taken", title: "Taken" },
          { action: "snooze", title: "Snooze 15 min" },
        ],
        token: actionToken({ u: userId, p: p.id, m: d.medicationId, s: d.scheduledFor }),
      }));
    }
  }
  return { pushed };
}

/** Detect alerts for every patient and push new ones to all of each patient's caregivers. */
export async function runAlertPushSweep() {
  const all = await care.allPatients();
  let pushed = 0;
  const cutoff = Date.now() - 24 * 3600 * 1000;
  for (const p of all) {
    await care.syncAlerts(p).catch(() => []);
    const recent = (await care.listAlerts([p.id], 20)).filter(a => !a.pushed && a.createdAt.getTime() > cutoff);
    if (!recent.length) continue;
    const members = await care.memberUserIds(p);
    const hasDevices = (await care.pushSubscriptionsFor(members)).length > 0;
    for (const a of recent) {
      if (!(await care.claimAlertPush(a.id))) continue;
      if (!hasDevices) continue;
      pushed += await sendPush(members, () => ({
        title: a.title,
        body: a.message,
        tag: `alert-${a.id}`,
        url: a.kind === "low_stock" ? `/p/${p.id}/cabinet` : `/p/${p.id}`,
      }));
    }
  }
  return { pushed };
}

let started = false;
/** In-process loop: reminders every minute, alert pushes every 5 minutes. */
export function startPushLoop() {
  if (started || process.env.NODE_ENV === "test") return;
  started = true;
  let tick = 0;
  const run = async () => {
    tick++;
    try {
      await runReminderSweep();
      if (tick % 5 === 1) await runAlertPushSweep();
    } catch (e) {
      console.warn("[push] sweep failed", e instanceof Error ? e.message : e);
    }
  };
  setTimeout(run, 15_000);
  setInterval(run, 60_000).unref();
}

/* --------------------------- Notification actions ----------------------- */

async function patientForAction(c: ActionClaims): Promise<Patient & { role: string }> {
  return care.getPatientFor(c.u, c.p);
}

export function registerPushRoutes(app: Express) {
  app.post("/api/push/action", async (req: Request, res: Response) => {
    const { token, action } = (req.body ?? {}) as { token?: string; action?: string };
    const c = token ? verifyActionToken(token) : null;
    if (!c || (action !== "taken" && action !== "snooze")) return res.status(400).json({ error: "invalid" });
    try {
      const patient = await patientForAction(c);
      const med = await care.getMedication(patient.id, c.m);
      const at = new Date(c.s);
      if (action === "snooze") {
        await care.snoozeDose(med.id, at, 15);
        return res.json({ ok: true, snoozed: 15 });
      }
      const problem = care.slotProblem(patient, med, DateTime.fromJSDate(at));
      if (problem) return res.status(400).json({ error: problem });
      const user = await care.getUser(c.u);
      await care.logDose({ patient, medicationId: med.id, scheduledFor: at, status: "taken", source: "push", by: { userId: c.u, name: user?.name ?? null } });
      res.json({ ok: true, taken: true });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : "failed" });
    }
  });
}
