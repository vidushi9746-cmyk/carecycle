import { invokeLLM, type InvokeResult, type Message } from "./_core/llm";
import type { Patient } from "../drizzle/schema";

export const AI_MODEL = "gemini-3.8-flash";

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

const prescriptionSchema = {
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
        },
      },
    },
  },
};

export async function scanPrescription(fileUrl: string, mimeType: string, patient: Patient) {
  const filePart =
    mimeType === "application/pdf"
      ? ({ type: "file_url", file_url: { url: fileUrl, mime_type: "application/pdf" } } as const)
      : ({ type: "image_url", image_url: { url: fileUrl, detail: "high" } } as const);
  const result = await structured<PrescriptionResult>(
    [
      {
        role: "system",
        content: `You are a careful pharmacy assistant reading a doctor's prescription (printed or handwritten, often Indian or international).
Extract every prescribed medicine. Rules:
- name: brand or generic exactly as written, corrected for obvious spelling.
- strength: e.g. "500 mg", "" if not written. form: tablet, capsule, syrup, drops, injection, inhaler, cream, etc.
- dosePerIntake: number of units per intake (e.g. 1, 0.5, 5 for 5 ml). doseUnit: "tablet", "capsule", "ml", "drop", "puff", "unit", etc.
- frequencyText: the frequency in plain words (decode shorthand like OD, BD, TDS, QID, HS, SOS, 1-0-1, 1-1-1, 0-0-1).
- suggestedTimes: 24h "HH:MM" local times matching the frequency (OD 09:00; BD 09:00,21:00; TDS 08:00,14:00,20:00; QID 08:00,12:00,16:00,20:00; HS 22:00; 1-0-1 = 09:00,21:00; 1-1-1 = 09:00,14:00,21:00). For SOS/as-needed return [].
- durationDays: number of days if written (e.g. "x 5 days" = 5, "1 month" = 30), else 0.
- instructions: food timing or other directions (e.g. "After food"), "" if none.
- purpose: a short plain-language reason this medicine is commonly prescribed.
- warnings: allergy conflicts with the patient's recorded allergies, duplicate therapy, or illegible items to double-check.
- readable=false only if this clearly is not a prescription or is illegible. Never invent medicines that are not on the page.`,
      },
      {
        role: "user",
        content: [
          { type: "text", text: `${patientContext(patient)}\n\nRead this prescription.` },
          filePart,
        ],
      },
    ],
    "prescription",
    prescriptionSchema
  );
  result.medicines = (result.medicines ?? []).map(m => ({
    ...m,
    dosePerIntake: m.dosePerIntake > 0 ? m.dosePerIntake : 1,
    doseUnit: m.doseUnit || "tablet",
    suggestedTimes: (m.suggestedTimes ?? []).filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)),
    durationDays: Math.max(0, Math.round(m.durationDays || 0)),
  }));
  return result;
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
Never guess wildly; say if uncertain.`,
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
          "You explain medicines to family caregivers in warm, plain language. Use short markdown sections with bold labels: What it's for, How to take it, Common side effects, Precautions, and For this patient (only if the patient's allergies/conditions matter). Keep it under 180 words. Remind that the prescriber's directions take priority only once, briefly.",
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

export { textOf };
