import { DateTime } from "luxon";
import type { DoseLog, Medication, Patient } from "../../drizzle/schema";

export type DoseStatus = "taken" | "skipped" | "missed" | "due" | "upcoming";

export type DoseInstance = {
  medicationId: number;
  medicationName: string;
  strength: string | null;
  dose: string;
  instructions: string | null;
  time: string; // local HH:MM
  localDate: string; // yyyy-MM-dd in patient tz
  scheduledFor: string; // ISO UTC
  status: DoseStatus;
  loggedAt: string | null;
};

/** How early before the scheduled time a dose is considered "due". */
export const DUE_LEAD_MINUTES = 15;

export function isValidTimezone(tz: string) {
  return DateTime.now().setZone(tz).isValid;
}

export function todayIn(tz: string, now = new Date()) {
  return DateTime.fromJSDate(now).setZone(tz).toISODate()!;
}

export function formatDose(med: Pick<Medication, "dosePerIntake" | "doseUnit">) {
  const n = Number(med.dosePerIntake);
  const qty = Number.isInteger(n) ? String(n) : String(n);
  return `${qty} ${med.doseUnit}`;
}

export function normalizeTimes(times: string[]) {
  const valid = times
    .map(t => t.trim())
    .filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t));
  return Array.from(new Set(valid)).sort();
}

/** UTC instant for a local date + HH:MM in tz. */
export function scheduledInstant(localDate: string, time: string, tz: string) {
  return DateTime.fromISO(`${localDate}T${time}`, { zone: tz }).toUTC();
}

function logKey(medicationId: number, instantMs: number) {
  return `${medicationId}@${Math.round(instantMs / 60000)}`;
}

/**
 * Expand active medication schedules into dose instances for each local day
 * in [fromDate, toDate] and derive each dose's status from logs and `now`.
 */
export function buildDoses(opts: {
  patient: Pick<Patient, "timezone" | "graceMinutes">;
  meds: Medication[];
  logs: DoseLog[];
  fromDate: string;
  toDate: string;
  now?: Date;
}): DoseInstance[] {
  const { patient, meds, logs } = opts;
  const tz = patient.timezone || "UTC";
  const now = DateTime.fromJSDate(opts.now ?? new Date());
  const grace = patient.graceMinutes ?? 60;

  const logMap = new Map<string, DoseLog>();
  for (const l of logs) logMap.set(logKey(l.medicationId, l.scheduledFor.getTime()), l);

  const out: DoseInstance[] = [];
  let day = DateTime.fromISO(opts.fromDate, { zone: tz }).startOf("day");
  const last = DateTime.fromISO(opts.toDate, { zone: tz }).startOf("day");

  while (day <= last) {
    const localDate = day.toISODate()!;
    for (const med of meds) {
      if (med.startDate && localDate < med.startDate) continue;
      if (med.endDate && localDate > med.endDate) continue;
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
        out.push({
          medicationId: med.id,
          medicationName: med.name,
          strength: med.strength,
          dose: formatDose(med),
          instructions: med.instructions,
          time,
          localDate,
          scheduledFor: at.toISO()!,
          status,
          loggedAt: log ? log.loggedAt.toISOString() : null,
        });
      }
    }
    day = day.plus({ days: 1 });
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
  thresholdDays: number;
  low: boolean;
  empty: boolean;
};

export function stockInfo(med: Medication, tz: string, now = new Date()): StockInfo {
  const stock = Number(med.stockQuantity);
  const dailyUnits = Number(med.dosePerIntake) * (med.times?.length ?? 0);
  const daysLeft = dailyUnits > 0 ? Math.floor(stock / dailyUnits) : null;
  const runOutDate =
    daysLeft === null
      ? null
      : DateTime.fromJSDate(now).setZone(tz).plus({ days: daysLeft }).toISODate();
  return {
    medicationId: med.id,
    name: med.name,
    stock,
    unit: med.doseUnit,
    dailyUnits,
    daysLeft,
    runOutDate,
    thresholdDays: med.refillThresholdDays,
    low: med.active && daysLeft !== null && daysLeft <= med.refillThresholdDays,
    empty: med.active && stock <= 0,
  };
}

export type AdherenceSummary = {
  taken: number;
  missed: number;
  skipped: number;
  pending: number;
  rate: number | null; // 0..100 of resolved doses
};

export function summarize(doses: DoseInstance[]): AdherenceSummary {
  let taken = 0,
    missed = 0,
    skipped = 0,
    pending = 0;
  for (const d of doses) {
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
    .filter(m => m.active || doses.some(d => d.medicationId === m.id))
    .map(m => ({
      medicationId: m.id,
      name: m.name,
      ...summarize(doses.filter(d => d.medicationId === m.id)),
    }));
  return { days: dayList, byDay, byMedication, overall: summarize(doses) };
}
