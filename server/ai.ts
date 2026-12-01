import { invokeLLM, type FileContent, type ImageContent, type InvokeResult, type Message } from "./_core/llm.js";
import type { Patient, SafetyReport } from "../drizzle/schema.js";
import { languageName } from "../shared/languages.js";

import { ENV as _ENV } from "./_core/env.js";
export const AI_MODEL = _ENV.aiModel;

function textOf(res: InvokeResult): string {
  const c = res.choices?.[0]?.message?.content;
  if (!c) return "";
  if (typeof c === "string") return c;
  return c.map(p => (p.type === "text" ? p.text : "")).join("");
}

export function parseJsonLoose<T>(text: string): T | null {
  if (!text) return null;
  let t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t) as T;
  } catch {
    const s = t.indexOf("{");
    const e = t.lastIndexOf("}");
    if (s >= 0 && e > s) {
      try {
        return JSON.parse(t.slice(s, e + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Structured call with the documented recovery: retry once without response_format. */
async function structured<T>(messages: Message[], name: string, schema: Record<string, unknown>): Promise<T> {
  const first = await invokeLLM({
    model: AI_MODEL,
    messages,
    responseFormat: { type: "json_schema", json_schema: { name, strict: true, schema } },
  });
  const parsed = parseJsonLoose<T>(textOf(first));
  if (parsed) return parsed;
  const retry = await invokeLLM({
    model: AI_MODEL,
    messages: [
      ...messages,
      { role: "user", content: `Reply ONLY with a JSON object matching this JSON schema:\n${JSON.stringify(schema)}` },
    ],
  });
  const parsed2 = parseJsonLoose<T>(textOf(retry));
  if (!parsed2) throw new Error("The AI could not read this image. Try a clearer, well-lit photo.");
  return parsed2;
}

function patientContext(p: Patient) {
  return [
    `Patient: ${p.name}${p.age ? `, age ${p.age}` : ""}`,
    `Known conditions: ${p.conditions || "none recorded"}`,
    `Allergies: ${p.allergies || "none recorded"}`,
  ].join("\n");
}

/** Instruction to write explanatory text in the patient's language. */
export function languageRule(p: Pick<Patient, "language">) {
  const lang = languageName(p.language);
  return lang === "English"
    ? ""
    : `\nWrite every explanatory text field in ${lang} (simple, everyday ${lang}). Keep medicine names, strengths and units as printed.`;
}

const str = { type: "string" } as const;
const num = { type: "number" } as const;

/* --------------------------- Prescription scan -------------------------- */

export type PrescriptionMedicine = {
  name: string;
  strength: string;
  form: string;
  dosePerIntake: number;
  doseUnit: string;
  frequencyText: string;
  suggestedTimes: string[];
  durationDays: number;
  instructions: string;
  purpose: string;
  scheduleType: "daily" | "interval" | "weekly" | "as_needed";
  intervalDays: number;
  weekdays: number[];
  maxPerDay: number;
};

export type PrescriptionResult = {
  readable: boolean;
  doctorName: string;
  prescriptionDate: string;
  patientNameOnRx: string;
  medicines: PrescriptionMedicine[];
  notes: string;
  warnings: string[];
};

export const prescriptionSchema = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "doctorName", "prescriptionDate", "patientNameOnRx", "medicines", "notes", "warnings"],
  properties: {
    readable: { type: "boolean" },
    doctorName: str,
    prescriptionDate: str,
    patientNameOnRx: str,
    notes: str,
    warnings: { type: "array", items: str },
    medicines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "strength",
          "form",
          "dosePerIntake",
          "doseUnit",
          "frequencyText",
          "suggestedTimes",
          "durationDays",
          "instructions",
          "purpose",
          "scheduleType",
          "intervalDays",
          "weekdays",
          "maxPerDay",
        ],
        properties: {
          name: str,
          strength: str,
          form: str,
          dosePerIntake: num,
          doseUnit: str,
          frequencyText: str,
          suggestedTimes: { type: "array", items: str },
          durationDays: num,
          instructions: str,
          purpose: str,
          scheduleType: { type: "string", enum: ["daily", "interval", "weekly", "as_needed"] },
          intervalDays: num,
          weekdays: { type: "array", items: num },
          maxPerDay: num,
        },
      },
    },
  },
};

export type PrescriptionAttachment = ImageContent | FileContent;

export function prescriptionSystemPrompt(patient: Pick<Patient, "language">) {
  return `You are a careful pharmacy assistant reading a doctor's prescription (printed or handwritten, often Indian or international).
Extract every prescribed medicine. Rules:
- name: brand or generic exactly as written, corrected for obvious spelling.
- strength: e.g. "500 mg", "" if not written. form: tablet, capsule, syrup, drops, injection, inhaler, cream, etc.
- dosePerIntake: number of units per intake (e.g. 1, 0.5, 5 for 5 ml). doseUnit: "tablet", "capsule", "ml", "drop", "puff", "unit", etc.
- frequencyText: the frequency in plain words (decode shorthand like OD, BD, TDS, QID, HS, SOS, 1-0-1, 1-1-1, 0-0-1).
- suggestedTimes: 24h "HH:MM" local times matching the frequency (OD 09:00; BD 09:00,21:00; TDS 08:00,14:00,20:00; QID 08:00,12:00,16:00,20:00; HS 22:00; 1-0-1 = 09:00,21:00; 1-1-1 = 09:00,14:00,21:00). For SOS/as-needed return [].
- durationDays: number of days if written (e.g. "x 5 days" = 5, "1 month" = 30), else 0.
- instructions: food timing or other directions (e.g. "After food"), "" if none.
- purpose: a short plain-language reason this medicine is commonly prescribed.
- scheduleType: "daily" (default), "interval" for every N days (e.g. alternate days → intervalDays 2), "weekly" for specific weekdays (e.g. "once a week on Sunday" → weekdays [7]; ISO 1=Mon..7=Sun), "as_needed" for SOS/PRN.
- intervalDays: N for interval schedules, else 1. weekdays: [] unless weekly. maxPerDay: max doses per day for as_needed if stated, else 0.
- warnings: allergy conflicts with the patient's recorded allergies, duplicate therapy, or illegible items to double-check.
- readable=false only if this clearly is not a prescription or is illegible. Never invent medicines that are not on the page.${languageRule(patient)}`;
}

export function buildPrescriptionMessages(patient: Patient, attachment: PrescriptionAttachment): Message[] {
  return [
    { role: "system", content: prescriptionSystemPrompt(patient) },
    {
      role: "user",
      content: [
        { type: "text", text: `${patientContext(patient)}\n\nRead this prescription.` },
        attachment,
      ],
    },
  ];
}

/** Text-only harness for labeled evaluation; it does not claim OCR capability. */
export function buildPrescriptionTextMessages(patient: Patient, transcription: string): Message[] {
  return [
    { role: "system", content: prescriptionSystemPrompt(patient) },
    {
      role: "user",
      content: `${patientContext(patient)}\n\nRead this text transcription of a prescription (text-only evaluation; do not infer visual/OCR details):\n${transcription}`,
    },
  ];
}

export function normalizePrescriptionResult(result: PrescriptionResult): PrescriptionResult {
  return {
    ...result,
    medicines: (result.medicines ?? []).map(m => ({
      ...m,
      dosePerIntake: m.dosePerIntake > 0 ? m.dosePerIntake : 1,
      doseUnit: m.doseUnit || "tablet",
      suggestedTimes: (m.suggestedTimes ?? []).filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)),
      durationDays: Math.max(0, Math.round(m.durationDays || 0)),
      scheduleType: ["daily", "interval", "weekly", "as_needed"].includes(m.scheduleType) ? m.scheduleType : "daily",
      intervalDays: Math.max(1, Math.round(m.intervalDays || 1)),
      weekdays: (m.weekdays ?? []).map(Number).filter(n => n >= 1 && n <= 7),
      maxPerDay: Math.max(0, Math.round(m.maxPerDay || 0)),
    })),
  };
}

export async function scanPrescription(fileUrl: string, mimeType: string, patient: Patient) {
  const filePart =
    mimeType === "application/pdf"
      ? ({ type: "file_url", file_url: { url: fileUrl, mime_type: "application/pdf" } } as const)
      : ({ type: "image_url", image_url: { url: fileUrl, detail: "high" } } as const);
  const result = await structured<PrescriptionResult>(
    buildPrescriptionMessages(patient, filePart),
    "prescription",
    prescriptionSchema
  );
  return normalizePrescriptionResult(result);
}

/* ----------------------------- Medicine scan ---------------------------- */

export type MedicineResult = {
  identified: boolean;
  name: string;
  genericName: string;
  strength: string;
  form: string;
  manufacturer: string;
  purpose: string;
  howToTake: string;
  commonSideEffects: string[];
  precautions: string[];
  patientSpecificNotes: string;
  expiryDate: string;
  unitsVisible: number;
  suggestedDoseUnit: string;
};

const medicineSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "identified",
    "name",
    "genericName",
    "strength",
    "form",
    "manufacturer",
    "purpose",
    "howToTake",
    "commonSideEffects",
    "precautions",
    "patientSpecificNotes",
    "expiryDate",
    "unitsVisible",
    "suggestedDoseUnit",
  ],
  properties: {
    identified: { type: "boolean" },
    name: str,
    genericName: str,
    strength: str,
    form: str,
    manufacturer: str,
    purpose: str,
    howToTake: str,
    commonSideEffects: { type: "array", items: str },
    precautions: { type: "array", items: str },
    patientSpecificNotes: str,
    expiryDate: str,
    unitsVisible: num,
    suggestedDoseUnit: str,
  },
};

export async function scanMedicine(fileUrl: string, patient: Patient) {
  return structured<MedicineResult>(
    [
      {
        role: "system",
        content: `You identify medicines from photos of pill strips, blister packs, bottles or boxes, then explain them in warm, plain language a family caregiver understands (no jargon, short sentences).
- name: brand name on the pack; genericName: active ingredient(s); strength e.g. "650 mg".
- purpose: what it is commonly used for. howToTake: usual directions (with/without food, swallow whole, etc.) — note that the prescriber's directions take priority.
- commonSideEffects: 3-6 common ones. precautions: 3-6 key cautions (alcohol, driving, kidney/liver, pregnancy, interactions).
- patientSpecificNotes: check against this patient's allergies and conditions; flag any concern clearly, or "" if none.
- expiryDate: if printed, else "". unitsVisible: count of tablets/capsules still visible in the strip, else 0.
- suggestedDoseUnit: tablet, capsule, ml, drop, puff, etc.
- If you cannot identify the medicine, set identified=false and explain in purpose what is needed (e.g. a clearer photo of the label).
Never guess wildly; say if uncertain.${languageRule(patient)}`,
      },
      {
        role: "user",
        content: [
          { type: "text", text: `${patientContext(patient)}\n\nIdentify this medicine and explain it.` },
          { type: "image_url", image_url: { url: fileUrl, detail: "high" } },
        ],
      },
    ],
    "medicine",
    medicineSchema
  );
}

/** Build the markdown explanation stored on a medication record. */
export function medicineSummaryMarkdown(r: MedicineResult) {
  const parts = [
    r.purpose && `**What it's for:** ${r.purpose}`,
    r.howToTake && `**How to take it:** ${r.howToTake}`,
    r.commonSideEffects?.length && `**Common side effects:** ${r.commonSideEffects.join(", ")}`,
    r.precautions?.length && `**Precautions:**\n${r.precautions.map(p => `- ${p}`).join("\n")}`,
    r.patientSpecificNotes && `**For this patient:** ${r.patientSpecificNotes}`,
  ].filter(Boolean);
  return parts.join("\n\n");
}

/* ---------------------------- Explain a medicine ------------------------ */

export async function explainMedicine(
  med: { name: string; strength?: string | null; instructions?: string | null },
  patient: Patient
) {
  const res = await invokeLLM({
    model: AI_MODEL,
    messages: [
      {
        role: "system",
        content:
          "You explain medicines to family caregivers in warm, plain language. Use short markdown sections with bold labels: What it's for, How to take it, Common side effects, Precautions, and For this patient (only if the patient's allergies/conditions matter). Keep it under 180 words. Remind that the prescriber's directions take priority only once, briefly." + languageRule(patient),
      },
      {
        role: "user",
        content: `${patientContext(patient)}\n\nExplain: ${med.name}${med.strength ? ` ${med.strength}` : ""}${med.instructions ? ` (directions: ${med.instructions})` : ""}`,
      },
    ],
  });
  const text = textOf(res).trim();
  if (!text) throw new Error("No explanation was returned. Please try again.");
  return text;
}

/* ------------------------------ Safety check ---------------------------- */

const safetySchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "findings"],
  properties: {
    summary: str,
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["severity", "kind", "title", "detail", "medicines"],
        properties: {
          severity: { type: "string", enum: ["high", "moderate", "low"] },
          kind: { type: "string", enum: ["allergy", "interaction", "duplicate", "condition", "dose", "other"] },
          title: str,
          detail: str,
          medicines: { type: "array", items: str },
        },
      },
    },
  },
};

export type SafetyMed = { name: string; strength?: string | null; dose?: string | null; schedule?: string | null };

/**
 * Review medicines against the patient's allergies, conditions and each other.
 * `candidates` are medicines about to be added (checked together with `current`).
 */
export async function safetyCheck(patient: Patient, current: SafetyMed[], candidates: SafetyMed[] = []): Promise<SafetyReport> {
  const line = (m: SafetyMed) => `- ${m.name}${m.strength ? ` ${m.strength}` : ""}${m.dose ? ` · ${m.dose}` : ""}${m.schedule ? ` · ${m.schedule}` : ""}`;
  const r = await structured<{ summary: string; findings: SafetyReport["findings"] }>(
    [
      {
        role: "system",
        content: `You are a cautious clinical pharmacist doing a medication safety screen for a family caregiver.
Check for: allergy conflicts (including drug-class cross-reactivity, e.g. penicillin allergy vs amoxicillin), clinically meaningful drug-drug interactions, duplicate therapy (same ingredient or same class twice, e.g. two paracetamol-containing products), conflicts with the patient's conditions (e.g. NSAIDs with kidney disease), and unusual doses for an adult/age given.
Only report real, well-established concerns; do not pad with trivial ones. If nothing notable, return an empty findings list.
severity: high = avoid / contact prescriber promptly; moderate = monitor or ask pharmacist; low = minor/awareness.
title: short (under 10 words). detail: 1-2 plain sentences on why it matters and what to do (ask doctor/pharmacist; never tell them to stop a medicine on their own).
medicines: names involved. summary: one plain sentence overall.${languageRule(patient)}`,
      },
      {
        role: "user",
        content: `${patientContext(patient)}

Current medicines:
${current.length ? current.map(line).join("\n") : "(none)"}
${candidates.length ? `\nAbout to be added:\n${candidates.map(line).join("\n")}` : ""}`,
      },
    ],
    "safety",
    safetySchema
  );
  const order = { high: 0, moderate: 1, low: 2 } as const;
  return {
    summary: r.summary ?? "",
    findings: (r.findings ?? []).sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 12),
    medicines: [...current, ...candidates].map(m => m.name),
  };
}

export { textOf };
