import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { nanoid } from "nanoid";
import {
  alerts,
  appSettings,
  chatMessages,
  doseLogs,
  medications,
  patients,
  scans,
  type InsertMedication,
  type Medication,
  type Patient,
} from "../drizzle/schema";
import { getDb } from "./db";
import {
  adherenceBreakdown,
  buildDoses,
  normalizeTimes,
  scheduledInstant,
  stockInfo,
  todayIn,
} from "./lib/schedule";

export async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return d;
}

/* ------------------------------ Patients ------------------------------ */

export async function listPatients(ownerId: number) {
  const d = await db();
  return d.select().from(patients).where(eq(patients.ownerId, ownerId)).orderBy(asc(patients.createdAt));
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
};

export async function createPatient(ownerId: number, input: PatientInput) {
  const d = await db();
  const [res] = await d.insert(patients).values({ ownerId, ...input, shareToken: nanoid(24) });
  return getOwnedPatient(ownerId, Number(res.insertId));
}

export async function updatePatient(ownerId: number, patientId: number, input: Partial<PatientInput>) {
  await getOwnedPatient(ownerId, patientId);
  const d = await db();
  await d.update(patients).set(input).where(eq(patients.id, patientId));
  return getOwnedPatient(ownerId, patientId);
}

export async function deletePatient(ownerId: number, patientId: number) {
  await getOwnedPatient(ownerId, patientId);
  const d = await db();
  await d.delete(doseLogs).where(eq(doseLogs.patientId, patientId));
  await d.delete(medications).where(eq(medications.patientId, patientId));
  await d.delete(chatMessages).where(eq(chatMessages.patientId, patientId));
  await d.delete(alerts).where(eq(alerts.patientId, patientId));
  await d.delete(scans).where(eq(scans.patientId, patientId));
  await d.delete(patients).where(eq(patients.id, patientId));
}

export async function setSharing(ownerId: number, patientId: number, mode: "enable" | "regenerate" | "disable") {
  await getOwnedPatient(ownerId, patientId);
  const d = await db();
  const token = mode === "disable" ? null : nanoid(24);
  await d.update(patients).set({ shareToken: token }).where(eq(patients.id, patientId));
  return getOwnedPatient(ownerId, patientId);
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
};

function toRow(input: Partial<MedicationInput>): Partial<InsertMedication> {
  const row: Partial<InsertMedication> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    if (k === "dosePerIntake" || k === "stockQuantity") (row as any)[k] = String(v);
    else if (k === "times") row.times = normalizeTimes(v as string[]);
    else if ((k === "startDate" || k === "endDate") && v === "") (row as any)[k] = null;
    else (row as any)[k] = v;
  }
  return row;
}

export async function createMedication(patientId: number, input: MedicationInput) {
  const d = await db();
  const row = toRow(input) as InsertMedication;
  const [res] = await d.insert(medications).values({ ...row, patientId, times: row.times ?? [] });
  return getMedication(patientId, Number(res.insertId));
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
  const logs = await logsBetween(patient.id, from, to);
  return buildDoses({ patient, meds: medList, logs, fromDate, toDate });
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
    deducted = Math.min(Number(med.dosePerIntake), Math.max(0, Number(fresh.stockQuantity)));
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
  const [res] = await d.insert(scans).values(row);
  return getScan(row.patientId, Number(res.insertId));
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
  if (fresh.length) await d.insert(alerts).values(fresh).onDuplicateKeyUpdate({ set: { dedupeKey: sql`dedupeKey` } });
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
  await d.insert(appSettings).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
}

/** Returns a reason when `at` is not a real, loggable dose slot for this medicine. */
export function slotProblem(patient: Patient, med: Medication, at: DateTime): string | null {
  if (!at.isValid) return "Invalid dose time";
  const local = at.setZone(patient.timezone);
  const time = local.toFormat("HH:mm");
  const date = local.toISODate()!;
  if (!med.times.includes(time)) return `${med.name} has no scheduled ${time} dose`;
  if (local.second !== 0 || local.millisecond !== 0) return "Dose time must be an exact scheduled slot";
  if (med.startDate && date < med.startDate) return `${med.name} starts on ${med.startDate}`;
  if (med.endDate && date > med.endDate) return `${med.name} ended on ${med.endDate}`;
  if (local < DateTime.fromJSDate(med.createdAt).minus({ days: 1 }).startOf("day")) return "That dose is from before this medicine was added";
  if (local > DateTime.now().plus({ hours: 12 })) return "You can only log doses up to 12 hours ahead";
  return null;
}
