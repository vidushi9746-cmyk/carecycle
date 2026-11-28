import type { Patient } from "../drizzle/schema.js";
import { safetyCheck, type SafetyMed } from "./ai.js";
import * as care from "./care.js";
import { describeSchedule, formatDose } from "./lib/schedule.js";

async function currentMeds(patient: Patient): Promise<SafetyMed[]> {
  const meds = (await care.listMedications(patient.id)).filter(m => m.active);
  return meds.map(m => ({ name: m.name, strength: m.strength, dose: formatDose(m), schedule: describeSchedule(m) }));
}

/** Re-run the safety review of all active medicines and store it on the patient. */
export async function runSafety(patient: Patient) {
  const meds = await currentMeds(patient);
  const report = meds.length ? await safetyCheck(patient, meds) : { summary: "No active medicines to check.", findings: [], medicines: [] };
  await care.saveSafetyReport(patient.id, report);
  return report;
}

/** Fire-and-forget refresh after medicines change. */
export function refreshSafety(patient: Patient) {
  runSafety(patient).catch(e => console.warn("[safety] refresh failed", e instanceof Error ? e.message : e));
}

/** Check medicines about to be added against the current cabinet (not stored). */
export async function previewSafety(patient: Patient, candidates: SafetyMed[]) {
  return safetyCheck(patient, await currentMeds(patient), candidates);
}
