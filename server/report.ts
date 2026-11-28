import { DateTime } from "luxon";
import type { Patient } from "../drizzle/schema.js";
import * as care from "./care.js";
import { adherenceBreakdown, describeSchedule, formatDose, stockInfo, summarize, todayIn } from "./lib/schedule.js";

const BUCKETS = [
  { key: "morning", label: "Morning (5am–12pm)", from: 5, to: 12 },
  { key: "afternoon", label: "Afternoon (12–5pm)", from: 12, to: 17 },
  { key: "evening", label: "Evening (5–9pm)", from: 17, to: 21 },
  { key: "night", label: "Night (9pm–5am)", from: 21, to: 29 },
];

/** Data for the printable doctor-visit report over the last `days` days. */
export async function buildReport(patient: Patient, days = 30) {
  const tz = patient.timezone;
  const meds = await care.listMedications(patient.id);
  const today = todayIn(tz);
  const from = DateTime.fromISO(today, { zone: tz }).minus({ days: days - 1 }).toISODate()!;
  const doses = (await care.dosesForRange(patient, from, today, meds)).filter(d => d.status !== "upcoming");
  const scheduled = doses.filter(d => !d.prn);
  const adherence = adherenceBreakdown(doses, meds, tz, days);

  const byTimeOfDay = BUCKETS.map(b => {
    const inBucket = scheduled.filter(d => {
      const h = Number(d.time.slice(0, 2));
      const hh = h < 5 ? h + 24 : h;
      return hh >= b.from && hh < b.to;
    });
    return { key: b.key, label: b.label, ...summarize(inBucket) };
  }).filter(b => b.taken + b.missed + b.skipped > 0);

  const byWeekday = [1, 2, 3, 4, 5, 6, 7].map(wd => ({
    weekday: wd,
    label: DateTime.fromObject({ weekday: wd as 1 }).toFormat("cccc"),
    ...summarize(scheduled.filter(d => DateTime.fromISO(d.localDate).weekday === wd)),
  }));

  const missed = scheduled
    .filter(d => d.status === "missed")
    .slice(-40)
    .reverse()
    .map(d => ({ medicationName: d.medicationName, localDate: d.localDate, time: d.time, ack: d.ack }));

  return {
    generatedAt: DateTime.now().setZone(tz).toISO(),
    from,
    to: today,
    days,
    patient: {
      name: patient.name,
      age: patient.age,
      conditions: patient.conditions,
      allergies: patient.allergies,
      timezone: tz,
    },
    medicines: meds
      .filter(m => m.active || doses.some(d => d.medicationId === m.id))
      .map(m => ({
        id: m.id,
        name: m.name,
        strength: m.strength,
        form: m.form,
        dose: formatDose(m, today),
        schedule: describeSchedule(m),
        instructions: m.instructions,
        purpose: m.purpose,
        startDate: m.startDate,
        endDate: m.endDate,
        active: m.active,
        taperSteps: m.taperSteps ?? [],
        stock: stockInfo(m, tz),
      })),
    overall: adherence.overall,
    byMedication: adherence.byMedication,
    asNeeded: adherence.asNeeded,
    byDay: adherence.byDay,
    byTimeOfDay,
    byWeekday,
    missed,
    safety: patient.safetyReport ?? null,
    safetyCheckedAt: patient.safetyCheckedAt?.toISOString() ?? null,
  };
}
