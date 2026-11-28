import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { nanoid } from "nanoid";
import {
  acknowledgements,
  alerts,
  appSettings,
  doseReminders,
  patientMembers,
  pushSubscriptions,
  users,
  type SafetyReport,
  type TaperStep,
  chatMessages,
  doseLogs,
  medications,
  patients,
  scans,
  type InsertMedication,
  type Medication,
  type Patient,
} from "../drizzle/schema.js";
import { getDb } from "./db.js";
import {
  adherenceBreakdown,
  buildDoses,
  doseOn,
  isScheduledOn,
  normalizeTimes,
  scheduledInstant,
  stockInfo,
  todayIn,
} from "./lib/schedule.js";

export async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return d;
}

/* ------------------------------ Patients ------------------------------ */

/** Patients the user owns or helps care for. */
export async function listPatients(userId: number) {
  const d = await db();
  const memberOf = await d.select({ id: patientMembers.patientId }).from(patientMembers).where(eq(patientMembers.userId, userId));
  const ids = memberOf.map(m => m.id);
  return d
    .select()
    .from(patients)
    .where(ids.length ? or(eq(patients.ownerId, userId), inArray(patients.id, ids)) : eq(patients.ownerId, userId))
    .orderBy(asc(patients.createdAt));
}

/** A patient the user owns or is a caregiver for; `role` tells which. */
export async function getPatientFor(userId: number, patientId: number): Promise<Patient & { role: "owner" | "caregiver" }> {
  const d = await db();
  const rows = await d.select().from(patients).where(eq(patients.id, patientId)).limit(1);
  const p = rows[0];
  if (p && p.ownerId === userId) return { ...p, role: "owner" };
  if (p) {
    const m = await d
      .select({ id: patientMembers.id })
      .from(patientMembers)
      .where(and(eq(patientMembers.patientId, patientId), eq(patientMembers.userId, userId)))
      .limit(1);
    if (m[0]) return { ...p, role: "caregiver" };
  }
  throw new TRPCError({ code: "NOT_FOUND", message: "Patient not found" });
}

export async function getOwnedPatient(ownerId: number, patientId: number): Promise<Patient> {
  const d = await db();
  const rows = await d
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.ownerId, ownerId)))
    .limit(1);
  if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Patient not found" });
  return rows[0];
}

export type PatientInput = {
  name: string;
  age?: number | null;
  conditions?: string | null;
  allergies?: string | null;
  notes?: string | null;
  timezone: string;
  graceMinutes?: number;
  language?: string;
};

export async function createPatient(ownerId: number, input: PatientInput) {
  const d = await db();
  const [res] = await d.insert(patients).values({ ownerId, ...input, shareToken: nanoid(24) }).returning({ id: patients.id });
  return getOwnedPatient(ownerId, res.id);
}

export async function updatePatient(userId: number, patientId: number, input: Partial<PatientInput>) {
  await getPatientFor(userId, patientId);
  const d = await db();
  await d.update(patients).set(input).where(eq(patients.id, patientId));
  return getPatientFor(userId, patientId);
}

export async function deletePatient(ownerId: number, patientId: number) {
  await getOwnedPatient(ownerId, patientId);
  const d = await db();
  const medIds = (await d.select({ id: medications.id }).from(medications).where(eq(medications.patientId, patientId))).map(m => m.id);
  if (medIds.length) await d.delete(doseReminders).where(inArray(doseReminders.medicationId, medIds));
  await d.delete(acknowledgements).where(eq(acknowledgements.patientId, patientId));
  await d.delete(patientMembers).where(eq(patientMembers.patientId, patientId));
  await d.delete(doseLogs).where(eq(doseLogs.patientId, patientId));
  await d.delete(medications).where(eq(medications.patientId, patientId));
  await d.delete(chatMessages).where(eq(chatMessages.patientId, patientId));
  await d.delete(alerts).where(eq(alerts.patientId, patientId));
  await d.delete(scans).where(eq(scans.patientId, patientId));
  await d.delete(patients).where(eq(patients.id, patientId));
}

export async function setSharing(userId: number, patientId: number, mode: "enable" | "regenerate" | "disable") {
  await getPatientFor(userId, patientId);
  const d = await db();
  const token = mode === "disable" ? null : nanoid(24);
  await d.update(patients).set({ shareToken: token }).where(eq(patients.id, patientId));
  return getPatientFor(userId, patientId);
}

export async function getPatientByShareToken(token: string) {
  const d = await db();
  const rows = await d.select().from(patients).where(eq(patients.shareToken, token)).limit(1);
  return rows[0] ?? null;
}

/* ----------------------------- Medications ---------------------------- */

export async function listMedications(patientId: number) {
  const d = await db();
  return d.select().from(medications).where(eq(medications.patientId, patientId)).orderBy(asc(medications.name));
}

export async function getMedication(patientId: number, medicationId: number) {
  const d = await db();
  const rows = await d
    .select()
    .from(medications)
    .where(and(eq(medications.id, medicationId), eq(medications.patientId, patientId)))
    .limit(1);
  if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Medicine not found" });
  return rows[0];
}

export type MedicationInput = {
  name: string;
  strength?: string | null;
  form?: string | null;
  dosePerIntake?: number;
  doseUnit?: string;
  times: string[];
  instructions?: string | null;
  purpose?: string | null;
  aiSummary?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  stockQuantity?: number;
  refillThresholdDays?: number;
  active?: boolean;
  sourceScanId?: number | null;
  scheduleType?: "daily" | "interval" | "weekly" | "as_needed";
  intervalDays?: number;
  weekdays?: number[] | null;
  taperSteps?: TaperStep[] | null;
  maxPerDay?: number | null;
  packSize?: number | null;
};

function toRow(input: Partial<MedicationInput>): Partial<InsertMedication> {
  const row: Partial<InsertMedication> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    if (k === "dosePerIntake" || k === "stockQuantity") (row as any)[k] = String(v);
    else if (k === "packSize") row.packSize = v === null ? null : String(v);
    else if (k === "weekdays") row.weekdays = v === null ? null : Array.from(new Set(v as number[])).filter(n => n >= 1 && n <= 7).sort();
    else if (k === "taperSteps")
      row.taperSteps = v === null ? null : [...(v as TaperStep[])].sort((a, b) => a.startDate.localeCompare(b.startDate));
    else if (k === "times") row.times = normalizeTimes(v as string[]);
    else if ((k === "startDate" || k === "endDate") && v === "") (row as any)[k] = null;
    else (row as any)[k] = v;
  }
  return row;
}

export async function createMedication(patientId: number, input: MedicationInput) {
  const d = await db();
  const row = toRow(input) as InsertMedication;
  const [res] = await d.insert(medications).values({ ...row, patientId, times: row.times ?? [] }).returning({ id: medications.id });
  return getMedication(patientId, res.id);
}

export async function updateMedication(patientId: number, medicationId: number, input: Partial<MedicationInput>) {
  await getMedication(patientId, medicationId);
  const d = await db();
  const row = toRow(input);
  if (Object.keys(row).length) await d.update(medications).set(row).where(eq(medications.id, medicationId));
  return getMedication(patientId, medicationId);
}

export async function deleteMedication(patientId: number, medicationId: number) {
  await getMedication(patientId, medicationId);
  const d = await db();
  await d.delete(doseLogs).where(eq(doseLogs.medicationId, medicationId));
  await d.delete(doseReminders).where(eq(doseReminders.medicationId, medicationId));
  await d.delete(acknowledgements).where(eq(acknowledgements.medicationId, medicationId));
  await d.delete(medications).where(eq(medications.id, medicationId));
}

/* ------------------------------- Doses -------------------------------- */

async function logsBetween(patientId: number, from: Date, to: Date) {
  const d = await db();
  return d
    .select()
    .from(doseLogs)
    .where(and(eq(doseLogs.patientId, patientId), gte(doseLogs.scheduledFor, from), lte(doseLogs.scheduledFor, to)));
}

/** Dose instances for local dates [fromDate, toDate]. */
export async function dosesForRange(patient: Patient, fromDate: string, toDate: string, meds?: Medication[]) {
  const tz = patient.timezone;
  const medList = meds ?? (await listMedications(patient.id));
  const from = DateTime.fromISO(fromDate, { zone: tz }).startOf("day").toJSDate();
  const to = DateTime.fromISO(toDate, { zone: tz }).endOf("day").toJSDate();
  const d = await db();
  const [logs, acks, snoozes] = await Promise.all([
    logsBetween(patient.id, from, to),
    d
      .select()
      .from(acknowledgements)
      .where(and(eq(acknowledgements.patientId, patient.id), gte(acknowledgements.scheduledFor, from), lte(acknowledgements.scheduledFor, to))),
    medList.length
      ? d
          .select()
          .from(doseReminders)
          .where(
            and(
              inArray(doseReminders.medicationId, medList.map(m => m.id)),
              gte(doseReminders.scheduledFor, from),
              lte(doseReminders.scheduledFor, to)
            )
          )
      : Promise.resolve([]),
  ]);
  return buildDoses({ patient, meds: medList, logs, fromDate, toDate, extras: { acks, snoozes } });
}

export async function todaySchedule(patient: Patient) {
  const today = todayIn(patient.timezone);
  return dosesForRange(patient, today, today);
}

/** Overview bundle used by dashboard, share page and the agent. */
export async function patientOverview(patient: Patient, days = 7) {
  const tz = patient.timezone;
  const meds = await listMedications(patient.id);
  const today = todayIn(tz);
  const from = DateTime.fromISO(today, { zone: tz }).minus({ days: days - 1 }).toISODate()!;
  const doses = await dosesForRange(patient, from, today, meds);
  const todayDoses = doses.filter(d => d.localDate === today);
  const stock = meds.filter(m => m.active).map(m => stockInfo(m, tz));
  return {
    today,
    meds,
    todayDoses,
    history: doses,
    adherence: adherenceBreakdown(doses, meds, tz, days),
    stock,
    refillNudges: stock.filter(s => s.low || s.empty),
  };
}

/**
 * Log a dose as taken/skipped (or undo with "clear"). Adjusts stock so that
 * taking a dose deducts `dosePerIntake` units and undo restores them.
 */
export async function logDose(opts: {
  patient: Patient;
  medicationId: number;
  scheduledFor: Date;
  status: "taken" | "skipped" | "clear";
  source?: string;
  by?: { userId: number | null; name: string | null };
}) {
  const { patient, medicationId, status } = opts;
  const med = await getMedication(patient.id, medicationId);
  const d = await db();
  const scheduledFor = new Date(Math.round(opts.scheduledFor.getTime() / 60000) * 60000);
  const existing = (
    await d
      .select()
      .from(doseLogs)
      .where(and(eq(doseLogs.medicationId, medicationId), eq(doseLogs.scheduledFor, scheduledFor)))
      .limit(1)
  )[0];

  // Reverse any previous deduction first.
  if (existing && Number(existing.stockDeducted) > 0) {
    await d
      .update(medications)
      .set({ stockQuantity: sql`${medications.stockQuantity} + ${existing.stockDeducted}` })
      .where(eq(medications.id, medicationId));
  }
  if (existing) await d.delete(doseLogs).where(eq(doseLogs.id, existing.id));
  if (status === "clear") return { status: "cleared" as const };

  let deducted = 0;
  if (status === "taken") {
    const fresh = await getMedication(patient.id, medicationId);
    const localDate = DateTime.fromJSDate(scheduledFor).setZone(patient.timezone).toISODate()!;
    deducted = Math.min(doseOn(med, localDate), Math.max(0, Number(fresh.stockQuantity)));
    if (deducted > 0) {
      await d
        .update(medications)
        .set({ stockQuantity: sql`${medications.stockQuantity} - ${String(deducted)}` })
        .where(eq(medications.id, medicationId));
    }
  }
  await d.insert(doseLogs).values({
    patientId: patient.id,
    medicationId,
    scheduledFor,
    status,
    stockDeducted: String(deducted),
    source: opts.source ?? "app",
    loggedByUserId: opts.by?.userId ?? null,
    loggedByName: opts.by?.name?.slice(0, 120) ?? null,
  });
  return { status };
}

/** Resolve a medicine's dose slot for a local date + time to its UTC instant. */
export function slotInstant(patient: Patient, localDate: string, time: string) {
  return scheduledInstant(localDate, time, patient.timezone).toJSDate();
}

/* -------------------------------- Scans ------------------------------- */

export async function createScan(row: typeof scans.$inferInsert) {
  const d = await db();
  const [res] = await d.insert(scans).values(row).returning({ id: scans.id });
  return getScan(row.patientId, res.id);
}

export async function getScan(patientId: number, scanId: number) {
  const d = await db();
  const rows = await d.select().from(scans).where(and(eq(scans.id, scanId), eq(scans.patientId, patientId))).limit(1);
  if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Scan not found" });
  return rows[0];
}

export async function listScans(patientId: number) {
  const d = await db();
  return d.select().from(scans).where(eq(scans.patientId, patientId)).orderBy(desc(scans.createdAt)).limit(100);
}

export async function medsFromScan(patientId: number, scanId: number) {
  const d = await db();
  return d
    .select()
    .from(medications)
    .where(and(eq(medications.patientId, patientId), eq(medications.sourceScanId, scanId)));
}

/* -------------------------------- Chat -------------------------------- */

export async function chatHistory(patientId: number, limit = 40) {
  const d = await db();
  const rows = await d
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.patientId, patientId))
    .orderBy(desc(chatMessages.id))
    .limit(limit);
  return rows.reverse();
}

export async function addChatMessage(row: typeof chatMessages.$inferInsert) {
  const d = await db();
  await d.insert(chatMessages).values(row);
}

export async function clearChat(patientId: number) {
  const d = await db();
  await d.delete(chatMessages).where(eq(chatMessages.patientId, patientId));
}

/* ------------------------------- Alerts ------------------------------- */

/**
 * Detect missed doses (last 24h) and low stock, and record each as an alert
 * once (dedupeKey). Returns newly created alerts.
 */
export async function syncAlerts(patient: Patient) {
  const d = await db();
  const tz = patient.timezone;
  const today = todayIn(tz);
  const yesterday = DateTime.fromISO(today, { zone: tz }).minus({ days: 1 }).toISODate()!;
  const meds = await listMedications(patient.id);
  const doses = await dosesForRange(patient, yesterday, today, meds);
  const cutoff = Date.now() - 24 * 3600 * 1000;

  const candidates: (typeof alerts.$inferInsert)[] = [];
  for (const dose of doses) {
    if (dose.status !== "missed" || new Date(dose.scheduledFor).getTime() < cutoff) continue;
    const local = DateTime.fromISO(dose.scheduledFor).setZone(tz);
    candidates.push({
      patientId: patient.id,
      kind: "missed_dose",
      dedupeKey: `missed:${dose.medicationId}:${dose.scheduledFor}`,
      title: `${patient.name} missed ${dose.medicationName}`,
      message: `${dose.dose} of ${dose.medicationName}${dose.strength ? ` ${dose.strength}` : ""} scheduled ${local.toFormat("ccc d LLL, HH:mm")} was not logged.`,
    });
  }
  for (const med of meds) {
    const s = stockInfo(med, tz);
    if (!s.low && !s.empty) continue;
    // One low-stock alert per medicine per week of supply level.
    candidates.push({
      patientId: patient.id,
      kind: "low_stock",
      dedupeKey: `low:${med.id}:${DateTime.now().setZone(tz).toFormat("kkkk-'W'WW")}:${s.empty ? "empty" : "low"}`,
      title: s.empty ? `${med.name} is out of stock` : `Refill ${med.name} soon`,
      message: s.empty
        ? `${patient.name} has no ${med.name} left. Refill now to avoid missed doses.`
        : `About ${s.daysLeft} day(s) of ${med.name} left for ${patient.name} (${s.stock} ${s.unit} on hand). Estimated to run out ${s.runOutDate}.`,
    });
  }
  if (!candidates.length) return [];
  const keys = candidates.map(c => c.dedupeKey);
  const existing = await d.select({ k: alerts.dedupeKey }).from(alerts).where(inArray(alerts.dedupeKey, keys));
  const have = new Set(existing.map(e => e.k));
  const fresh = candidates.filter(c => !have.has(c.dedupeKey));
  if (fresh.length) await d.insert(alerts).values(fresh).onConflictDoNothing({ target: alerts.dedupeKey });
  return fresh;
}

export async function listAlerts(patientIds: number[], limit = 30) {
  if (!patientIds.length) return [];
  const d = await db();
  return d
    .select()
    .from(alerts)
    .where(inArray(alerts.patientId, patientIds))
    .orderBy(desc(alerts.createdAt))
    .limit(limit);
}

export async function markAlertsRead(patientIds: number[]) {
  if (!patientIds.length) return;
  const d = await db();
  await d
    .update(alerts)
    .set({ readAt: new Date() })
    .where(and(inArray(alerts.patientId, patientIds), sql`${alerts.readAt} IS NULL`));
}

export async function unnotifiedAlerts() {
  const d = await db();
  return d.select().from(alerts).where(eq(alerts.notified, false)).orderBy(asc(alerts.createdAt)).limit(200);
}

export async function markNotified(ids: number[]) {
  if (!ids.length) return;
  const d = await db();
  await d.update(alerts).set({ notified: true }).where(inArray(alerts.id, ids));
}

export async function allPatients() {
  const d = await db();
  return d.select().from(patients);
}

/* ------------------------------ Settings ------------------------------ */

export async function getSetting(key: string) {
  const d = await db();
  const rows = await d.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string | null) {
  const d = await db();
  await d.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
}

/** Returns a reason when `at` is not a real, loggable dose slot for this medicine. */
export function slotProblem(patient: Patient, med: Medication, at: DateTime): string | null {
  if (!at.isValid) return "Invalid dose time";
  const local = at.setZone(patient.timezone);
  const time = local.toFormat("HH:mm");
  const date = local.toISODate()!;
  if (med.scheduleType === "as_needed") return `${med.name} is taken as needed — log it with "Took a dose"`;
  if (!med.times.includes(time)) return `${med.name} has no scheduled ${time} dose`;
  if (!isScheduledOn(med, date, patient.timezone)) return `${med.name} isn't scheduled on ${date}`;
  if (local.second !== 0 || local.millisecond !== 0) return "Dose time must be an exact scheduled slot";
  if (med.startDate && date < med.startDate) return `${med.name} starts on ${med.startDate}`;
  if (med.endDate && date > med.endDate) return `${med.name} ended on ${med.endDate}`;
  if (local < DateTime.fromJSDate(med.createdAt).minus({ days: 1 }).startOf("day")) return "That dose is from before this medicine was added";
  if (local > DateTime.now().plus({ hours: 12 })) return "You can only log doses up to 12 hours ahead";
  return null;
}

/* ------------------------- As-needed, snooze, ack ------------------------- */

/** Log an as-needed dose taken now, enforcing the daily maximum. */
export async function logAsNeeded(patient: Patient, med: Medication, by: { userId: number | null; name: string | null }, source = "app") {
  if (med.scheduleType !== "as_needed") throw new TRPCError({ code: "BAD_REQUEST", message: `${med.name} has a fixed schedule` });
  const tz = patient.timezone;
  const today = todayIn(tz);
  const todays = (await dosesForRange(patient, today, today, [med])).filter(d => d.prn && d.status === "taken");
  if (med.maxPerDay && todays.length >= med.maxPerDay) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Daily limit reached: ${med.name} is up to ${med.maxPerDay} a day` });
  }
  let at = new Date(Math.floor(Date.now() / 60000) * 60000);
  const taken = new Set(todays.map(d => new Date(d.scheduledFor).getTime()));
  while (taken.has(at.getTime())) at = new Date(at.getTime() + 60000);
  await logDose({ patient, medicationId: med.id, scheduledFor: at, status: "taken", source, by });
  return { scheduledFor: at.toISOString(), usedToday: todays.length + 1 };
}

/** Undo an as-needed log by its instant. */
export async function clearAsNeeded(patient: Patient, med: Medication, scheduledFor: Date) {
  return logDose({ patient, medicationId: med.id, scheduledFor, status: "clear" });
}

export async function snoozeDose(medicationId: number, scheduledFor: Date, minutes: number) {
  const d = await db();
  const at = new Date(Math.round(scheduledFor.getTime() / 60000) * 60000);
  const until = new Date(Date.now() + minutes * 60000);
  await d
    .insert(doseReminders)
    .values({ medicationId, scheduledFor: at, snoozedUntil: until })
    .onConflictDoUpdate({ target: [doseReminders.medicationId, doseReminders.scheduledFor], set: { snoozedUntil: until } });
  return until;
}

/** Atomically claim the right to push a reminder for this dose now. */
export async function claimReminderPush(medicationId: number, scheduledFor: Date) {
  const d = await db();
  const at = new Date(Math.round(scheduledFor.getTime() / 60000) * 60000);
  const now = new Date();
  const ins = await d
    .insert(doseReminders)
    .values({ medicationId, scheduledFor: at, lastPushedAt: now })
    .onConflictDoNothing({ target: [doseReminders.medicationId, doseReminders.scheduledFor] })
    .returning({ id: doseReminders.id });
  if (ins.length === 1) return true;
  // Re-push once after a snooze ends.
  const upd = await d
    .update(doseReminders)
    .set({ lastPushedAt: now })
    .where(
      and(
        eq(doseReminders.medicationId, medicationId),
        eq(doseReminders.scheduledFor, at),
        sql`${doseReminders.snoozedUntil} IS NOT NULL AND ${doseReminders.snoozedUntil} <= ${now} AND (${doseReminders.lastPushedAt} IS NULL OR ${doseReminders.lastPushedAt} < ${doseReminders.snoozedUntil})`
      )
    )
    .returning({ id: doseReminders.id });
  return upd.length === 1;
}

export async function acknowledgeDose(patient: Patient, medicationId: number, scheduledFor: Date, name: string, note: string | null) {
  const d = await db();
  const at = new Date(Math.round(scheduledFor.getTime() / 60000) * 60000);
  await d
    .insert(acknowledgements)
    .values({ patientId: patient.id, medicationId, scheduledFor: at, name, note })
    .onConflictDoUpdate({ target: [acknowledgements.medicationId, acknowledgements.scheduledFor], set: { name, note, createdAt: new Date() } });
}

/* ------------------------------ Refills ------------------------------- */

export async function refillMedication(patientId: number, medicationId: number, quantity: number) {
  const med = await getMedication(patientId, medicationId);
  return updateMedication(patientId, medicationId, { stockQuantity: Math.max(0, Number(med.stockQuantity) + quantity) });
}

/* ------------------------------- Safety ------------------------------- */

export async function saveSafetyReport(patientId: number, report: SafetyReport) {
  const d = await db();
  await d.update(patients).set({ safetyReport: report, safetyCheckedAt: new Date() }).where(eq(patients.id, patientId));
}

/* ------------------------------ Members ------------------------------- */

export async function memberUserIds(patient: Patient) {
  const d = await db();
  const rows = await d.select({ userId: patientMembers.userId }).from(patientMembers).where(eq(patientMembers.patientId, patient.id));
  return Array.from(new Set([patient.ownerId, ...rows.map(r => r.userId)]));
}

export async function listMembers(patient: Patient) {
  const d = await db();
  const rows = await d
    .select({ userId: patientMembers.userId, joinedAt: patientMembers.createdAt, name: users.name, email: users.email })
    .from(patientMembers)
    .leftJoin(users, eq(users.id, patientMembers.userId))
    .where(eq(patientMembers.patientId, patient.id));
  const owner = (await d.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, patient.ownerId)).limit(1))[0];
  return [
    { userId: patient.ownerId, role: "owner" as const, name: owner?.name ?? null, email: owner?.email ?? null, joinedAt: patient.createdAt },
    ...rows.map(r => ({ ...r, role: "caregiver" as const })),
  ];
}

export async function setInvite(patientId: number, mode: "enable" | "regenerate" | "disable") {
  const d = await db();
  const current = (await d.select({ t: patients.inviteToken }).from(patients).where(eq(patients.id, patientId)).limit(1))[0]?.t;
  const token = mode === "disable" ? null : mode === "enable" && current ? current : nanoid(24);
  await d.update(patients).set({ inviteToken: token }).where(eq(patients.id, patientId));
  return token;
}

export async function getPatientByInvite(token: string) {
  const d = await db();
  const rows = await d.select().from(patients).where(eq(patients.inviteToken, token)).limit(1);
  return rows[0] ?? null;
}

export async function addMember(patient: Patient, userId: number) {
  if (patient.ownerId === userId) return;
  const d = await db();
  await d.insert(patientMembers).values({ patientId: patient.id, userId }).onConflictDoNothing({ target: [patientMembers.patientId, patientMembers.userId] });
}

export async function removeMember(patientId: number, userId: number) {
  const d = await db();
  await d.delete(patientMembers).where(and(eq(patientMembers.patientId, patientId), eq(patientMembers.userId, userId)));
}

/* ---------------------------- Push storage ---------------------------- */

export async function savePushSubscription(userId: number, sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string | null }) {
  const d = await db();
  await d
    .insert(pushSubscriptions)
    .values({ userId, ...sub, userAgent: sub.userAgent?.slice(0, 255) ?? null })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: sub.p256dh, auth: sub.auth } });
}

export async function deletePushSubscription(endpoint: string, userId?: number) {
  const d = await db();
  await d
    .delete(pushSubscriptions)
    .where(userId === undefined ? eq(pushSubscriptions.endpoint, endpoint) : and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
}

export async function pushSubscriptionsFor(userIds: number[]) {
  if (!userIds.length) return [];
  const d = await db();
  return d.select().from(pushSubscriptions).where(inArray(pushSubscriptions.userId, userIds));
}

export async function claimAlertPush(alertId: number) {
  const d = await db();
  const res = await d.update(alerts).set({ pushed: true }).where(and(eq(alerts.id, alertId), eq(alerts.pushed, false))).returning({ id: alerts.id });
  return res.length === 1;
}

export async function getUser(userId: number) {
  const d = await db();
  return (await d.select().from(users).where(eq(users.id, userId)).limit(1))[0] ?? null;
}
