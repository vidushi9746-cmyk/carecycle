import { DateTime } from "luxon";
import type { DoseLog, Medication, Patient } from "../../drizzle/schema.js";

export type DoseStatus = "taken" | "skipped" | "missed" | "due" | "upcoming";

export type DoseAck = { name: string; note: string | null; at: string };

export type DoseInstance = {
  medicationId: number;
  medicationName: string;
  strength: string | null;
  dose: string;
  /** Units for this dose (taper-aware). */
  amount: number;
  instructions: string | null;
  time: string; // local HH:MM
  localDate: string; // yyyy-MM-dd in patient tz
  scheduledFor: string; // ISO UTC
  status: DoseStatus;
  loggedAt: string | null;
  loggedBy: string | null;
  /** As-needed dose (logged ad hoc, never missed). */
  prn: boolean;
  ack: DoseAck | null;
  snoozedUntil: string | null;
};

/** How early before the scheduled time a dose is considered "due". */
export const DUE_LEAD_MINUTES = 15;

export function isValidTimezone(tz: string) {
  return DateTime.now().setZone(tz).isValid;
}

export function todayIn(tz: string, now = new Date()) {
  return DateTime.fromJSDate(now).setZone(tz).toISODate()!;
}

function qty(n: number) {
  return String(Math.round(n * 100) / 100);
}

/** Dose amount in effect on a local date (taper steps override the base dose). */
export function doseOn(med: Pick<Medication, "dosePerIntake" | "taperSteps">, localDate: string) {
  let amount = Number(med.dosePerIntake);
  const steps = [...(med.taperSteps ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (const s of steps) if (s.startDate <= localDate) amount = Number(s.dosePerIntake);
  return amount;
}

export function formatDose(med: Pick<Medication, "dosePerIntake" | "doseUnit"> & Partial<Pick<Medication, "taperSteps">>, localDate?: string) {
  const n = localDate ? doseOn({ dosePerIntake: med.dosePerIntake, taperSteps: med.taperSteps ?? null }, localDate) : Number(med.dosePerIntake);
  return `${qty(n)} ${med.doseUnit}`;
}

export function normalizeTimes(times: string[]) {
  const valid = times.map(t => t.trim()).filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t));
  return Array.from(new Set(valid)).sort();
}

/** UTC instant for a local date + HH:MM in tz. */
export function scheduledInstant(localDate: string, time: string, tz: string) {
  return DateTime.fromISO(`${localDate}T${time}`, { zone: tz }).toUTC();
}

/** The local date an interval schedule counts from. */
function anchorDate(med: Medication, tz: string) {
  return med.startDate ?? DateTime.fromJSDate(med.createdAt).setZone(tz).toISODate()!;
}

/** Whether a medicine has scheduled (non-PRN) doses on a local date. */
export function isScheduledOn(med: Medication, localDate: string, tz: string) {
  if (med.startDate && localDate < med.startDate) return false;
  if (med.endDate && localDate > med.endDate) return false;
  switch (med.scheduleType) {
    case "as_needed":
      return false;
    case "interval": {
      const n = Math.max(1, med.intervalDays || 1);
      const diff = Math.round(DateTime.fromISO(localDate).diff(DateTime.fromISO(anchorDate(med, tz)), "days").days);
      return diff >= 0 && diff % n === 0;
    }
    case "weekly": {
      const days = med.weekdays ?? [];
      return days.includes(DateTime.fromISO(localDate).weekday);
    }
    default:
      return true;
  }
}

/** Average scheduled intakes per day (null for as-needed). */
export function intakesPerDay(med: Medication) {
  const n = med.times?.length ?? 0;
  switch (med.scheduleType) {
    case "as_needed":
      return null;
    case "interval":
      return n / Math.max(1, med.intervalDays || 1);
    case "weekly":
      return (n * (med.weekdays?.length ?? 0)) / 7;
    default:
      return n;
  }
}

const WEEKDAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Human description, e.g. "Every 2 days at 09:00" or "As needed, up to 3 a day". */
export function describeSchedule(med: Medication) {
  const at = med.times?.length ? ` at ${med.times.join(", ")}` : "";
  let base: string;
  switch (med.scheduleType) {
    case "as_needed":
      base = `As needed${med.maxPerDay ? `, up to ${med.maxPerDay} a day` : ""}`;
      break;
    case "interval":
      base = med.intervalDays > 1 ? `Every ${med.intervalDays} days${at}` : `Daily${at}`;
      break;
    case "weekly":
      base = `${(med.weekdays ?? []).slice().sort().map(d => WEEKDAY[d]).join(", ") || "No days chosen"}${at}`;
      break;
    default:
      base = `Daily${at}`;
  }
  const steps = med.taperSteps ?? [];
  if (steps.length) base += ` · tapering (${steps.length} step${steps.length > 1 ? "s" : ""})`;
  return base;
}

function logKey(medicationId: number, instantMs: number) {
  return `${medicationId}@${Math.round(instantMs / 60000)}`;
}

export type DoseExtras = {
  acks?: { medicationId: number; scheduledFor: Date; name: string; note: string | null; createdAt: Date }[];
  snoozes?: { medicationId: number; scheduledFor: Date; snoozedUntil: Date | null }[];
};

/**
 * Expand medication schedules into dose instances for each local day in
 * [fromDate, toDate] and derive each dose's status from logs and `now`.
 * As-needed medicines contribute only their logged doses.
 */
export function buildDoses(opts: {
  patient: Pick<Patient, "timezone" | "graceMinutes">;
  meds: Medication[];
  logs: DoseLog[];
  fromDate: string;
  toDate: string;
  now?: Date;
  extras?: DoseExtras;
}): DoseInstance[] {
  const { patient, meds, logs } = opts;
  const tz = patient.timezone || "UTC";
  const now = DateTime.fromJSDate(opts.now ?? new Date());
  const grace = patient.graceMinutes ?? 60;

  const logMap = new Map<string, DoseLog>();
  for (const l of logs) logMap.set(logKey(l.medicationId, l.scheduledFor.getTime()), l);
  const ackMap = new Map<string, DoseAck>();
  for (const a of opts.extras?.acks ?? [])
    ackMap.set(logKey(a.medicationId, a.scheduledFor.getTime()), { name: a.name, note: a.note, at: a.createdAt.toISOString() });
  const snoozeMap = new Map<string, Date>();
  for (const s of opts.extras?.snoozes ?? [])
    if (s.snoozedUntil) snoozeMap.set(logKey(s.medicationId, s.scheduledFor.getTime()), s.snoozedUntil);

  const medById = new Map(meds.map(m => [m.id, m]));
  const out: DoseInstance[] = [];

  const base = (med: Medication, at: DateTime, localDate: string, time: string, log: DoseLog | undefined) => {
    const key = logKey(med.id, at.toMillis());
    const amount = log && Number(log.stockDeducted) > 0 ? Number(log.stockDeducted) : doseOn(med, localDate);
    const snooze = snoozeMap.get(key);
    return {
      medicationId: med.id,
      medicationName: med.name,
      strength: med.strength,
      dose: `${qty(amount)} ${med.doseUnit}`,
      amount,
      instructions: med.instructions,
      time,
      localDate,
      scheduledFor: at.toUTC().toISO()!,
      loggedAt: log ? log.loggedAt.toISOString() : null,
      loggedBy: log?.loggedByName ?? null,
      ack: ackMap.get(key) ?? null,
      snoozedUntil: snooze && snooze.getTime() > now.toMillis() ? snooze.toISOString() : null,
    };
  };

  let day = DateTime.fromISO(opts.fromDate, { zone: tz }).startOf("day");
  const last = DateTime.fromISO(opts.toDate, { zone: tz }).startOf("day");
  while (day <= last) {
    const localDate = day.toISODate()!;
    for (const med of meds) {
      if (!isScheduledOn(med, localDate, tz)) continue;
      const created = DateTime.fromJSDate(med.createdAt);
      for (const time of med.times ?? []) {
        const at = scheduledInstant(localDate, time, tz);
        if (!at.isValid) continue;
        const log = logMap.get(logKey(med.id, at.toMillis()));
        // Don't invent history for doses scheduled before the medicine existed.
        if (!log && at < created.minus({ minutes: 1 })) continue;
        // Paused medicines keep their logged history but generate no new doses.
        if (!log && !med.active) continue;
        let status: DoseStatus;
        if (log) status = log.status;
        else if (now > at.plus({ minutes: grace })) status = "missed";
        else if (now >= at.minus({ minutes: DUE_LEAD_MINUTES })) status = "due";
        else status = "upcoming";
        out.push({ ...base(med, at, localDate, time, log), status, prn: false });
      }
    }
    day = day.plus({ days: 1 });
  }

  // As-needed doses: one instance per log, at the time it was taken.
  const from = DateTime.fromISO(opts.fromDate, { zone: tz }).startOf("day");
  const to = DateTime.fromISO(opts.toDate, { zone: tz }).endOf("day");
  for (const l of logs) {
    const med = medById.get(l.medicationId);
    if (!med || med.scheduleType !== "as_needed") continue;
    const at = DateTime.fromJSDate(l.scheduledFor).setZone(tz);
    if (at < from || at > to) continue;
    out.push({ ...base(med, at, at.toISODate()!, at.toFormat("HH:mm"), l), status: l.status, prn: true });
  }

  out.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.medicationName.localeCompare(b.medicationName));
  return out;
}

export type StockInfo = {
  medicationId: number;
  name: string;
  stock: number;
  unit: string;
  dailyUnits: number;
  daysLeft: number | null;
  runOutDate: string | null;
  /** Date to order a refill by (run-out minus the reminder lead days). */
  refillBy: string | null;
  thresholdDays: number;
  packSize: number | null;
  asNeeded: boolean;
  low: boolean;
  empty: boolean;
};

export function stockInfo(med: Medication, tz: string, now = new Date()): StockInfo {
  const stock = Number(med.stockQuantity);
  const today = DateTime.fromJSDate(now).setZone(tz);
  const perDay = intakesPerDay(med);
  const dailyUnits = perDay === null ? 0 : doseOn(med, today.toISODate()!) * perDay;
  const daysLeft = dailyUnits > 0 ? Math.floor(stock / dailyUnits) : null;
  const runOutDate = daysLeft === null ? null : today.plus({ days: daysLeft }).toISODate();
  const refillBy = daysLeft === null ? null : today.plus({ days: Math.max(0, daysLeft - med.refillThresholdDays) }).toISODate();
  const asNeeded = med.scheduleType === "as_needed";
  // As-needed: nudge when less than one day's maximum remains.
  const prnLow = asNeeded && stock < doseOn(med, today.toISODate()!) * Math.max(1, med.maxPerDay ?? 1);
  const ended = !!med.endDate && med.endDate < today.toISODate()!;
  return {
    medicationId: med.id,
    name: med.name,
    stock,
    unit: med.doseUnit,
    dailyUnits: Math.round(dailyUnits * 100) / 100,
    daysLeft,
    runOutDate,
    refillBy,
    thresholdDays: med.refillThresholdDays,
    packSize: med.packSize === null || med.packSize === undefined ? null : Number(med.packSize),
    asNeeded,
    low: med.active && !ended && ((daysLeft !== null && daysLeft <= med.refillThresholdDays) || prnLow),
    empty: med.active && !ended && stock <= 0,
  };
}

export type AdherenceSummary = {
  taken: number;
  missed: number;
  skipped: number;
  pending: number;
  rate: number | null; // 0..100 of resolved doses
};

/** Adherence counts for scheduled doses (as-needed doses are excluded). */
export function summarize(doses: DoseInstance[]): AdherenceSummary {
  let taken = 0,
    missed = 0,
    skipped = 0,
    pending = 0;
  for (const d of doses) {
    if (d.prn) continue;
    if (d.status === "taken") taken++;
    else if (d.status === "missed") missed++;
    else if (d.status === "skipped") skipped++;
    else pending++;
  }
  const resolved = taken + missed + skipped;
  return { taken, missed, skipped, pending, rate: resolved ? Math.round((taken / resolved) * 100) : null };
}

/** Per-day and per-medicine adherence for the last `days` days (inclusive of today). */
export function adherenceBreakdown(doses: DoseInstance[], meds: Medication[], tz: string, days = 7, now = new Date()) {
  const today = DateTime.fromJSDate(now).setZone(tz).startOf("day");
  const dayList: string[] = [];
  for (let i = days - 1; i >= 0; i--) dayList.push(today.minus({ days: i }).toISODate()!);
  const byDay = dayList.map(date => ({
    date,
    label: DateTime.fromISO(date).toFormat("ccc"),
    ...summarize(doses.filter(d => d.localDate === date)),
  }));
  const byMedication = meds
    .filter(m => m.scheduleType !== "as_needed" && (m.active || doses.some(d => d.medicationId === m.id)))
    .map(m => ({
      medicationId: m.id,
      name: m.name,
      ...summarize(doses.filter(d => d.medicationId === m.id)),
    }));
  const asNeeded = meds
    .filter(m => m.scheduleType === "as_needed")
    .map(m => ({ medicationId: m.id, name: m.name, uses: doses.filter(d => d.prn && d.medicationId === m.id && d.status === "taken").length }))
    .filter(m => m.uses > 0 || meds.find(x => x.id === m.medicationId)?.active);
  return { days: dayList, byDay, byMedication, asNeeded, overall: summarize(doses) };
}
