import crypto from "node:crypto";
import type { Patient, Medication } from "../drizzle/schema.js";
import type { MemoryInput, CheckInInput, WellnessPlan, WellnessSuggestion } from "../shared/wellness.js";

export type WellnessContext = {
  asOfDate?: string;
  patient: Pick<Patient, "age" | "conditions" | "allergies" | "notes" | "language">;
  medicines: Pick<Medication, "id" | "name" | "strength" | "instructions" | "active" | "dosePerIntake" | "doseUnit" | "times" | "startDate" | "endDate" | "scheduleType">[];
  memories: (MemoryInput & { id: number; version: number })[];
  checkIns: (CheckInInput & { id: number; createdAt: Date })[];
};
export type FeedbackContext = { suggestionId: string; rating: "helpful" | "not_suitable"; reason: string | null };

export function contextHash(context: WellnessContext) {
  return crypto.createHash("sha256").update(JSON.stringify(context)).digest("hex");
}

/** No diagnosis is inferred from drugs. All recommendation content is vetted, not model-written. */
export function buildGuidedPlan(context: WellnessContext, feedback: FeedbackContext[] = []): WellnessPlan {
  const { patient, medicines, memories, checkIns } = context;
  const today = context.asOfDate ?? new Date().toISOString().slice(0, 10);
  const current = medicines.filter(m => m.active && (!m.startDate || m.startDate <= today) && (!m.endDate || m.endDate >= today));
  const food = memories.find(m => m.category === "food_preference");
  const mobility = memories.find(m => m.category === "mobility");
  const instructions = memories.filter(m => m.category === "clinician_instruction");
  const goals = memories.filter(m => m.category === "goal");
  const history = `${patient.conditions || ""} ${patient.notes || ""} ${memories.map(m => m.content).join(" ")} ${checkIns.map(c => c.note).join(" ")}`.toLowerCase();
  const restricted = instructions.length > 0 || !!patient.allergies?.trim() || /kidney|renal|heart failure|fluid restrict|swallow|dysphagia|coeliac|celiac|pregnan|dialysis|eating disorder/.test(history);
  const movementRisk = patient.age === null || patient.age < 19 || !!patient.conditions?.trim() || !!mobility || instructions.length > 0 || /pain|dizz|fall|faint|bed.?rest|surgery|breath|pregnan|fracture|wheelchair/.test(history);
  const glucoseMedicines = current.filter(m => /\binsulin\b|glimepiride|gliclazide|glipizide|glibenclamide|glyburide/i.test(m.name));
  const hasDiabetes = /\bdiabet/i.test(patient.conditions || "");
  const activitySource = patient.age !== null && patient.age >= 65 ? "nhs-activity" : "nhs-activity-adults";
  const suggestions: WellnessSuggestion[] = [];
  const add = (s: WellnessSuggestion) => suggestions.push(s);

  if (restricted || (patient.age !== null && patient.age < 2)) {
    add({ id: "diet-review", category: "diet", title: "Build meals around the care team's dietary plan", body: "Ask a registered dietitian or the prescriber which foods, portions and textures fit the existing care plan. Bring food preferences and all allergy or dietary restrictions; do not start a restrictive diet or use a generic meal plan in place of their instructions.", why: "Dietary restrictions, allergies, age or reported clinician instructions need an individual review before specific food suggestions.", caution: "A medicine list alone cannot establish a diagnosis or a safe therapeutic diet.", requiresReview: true, sourceIds: ["nhs-diet", "fda-interactions"] });
  } else {
    const vegetarian = food && /vegetarian|vegan|plant.?based/i.test(food.content);
    const protein = vegetarian ? "beans or lentils" : "a familiar protein food such as beans, eggs or fish";
    add({ id: "food-variety", category: "diet", title: "Make familiar meals a little more varied", body: `Discuss meals combining vegetables, a familiar starchy food and ${protein}. Pick options that fit the person's preferences and existing care plan, rather than skipping meals or starting a strict diet.`, why: food ? `Food preference recorded by ${food.source}: “${food.content}”. Examples are general options, not a prescribed meal plan.` : "No food preference is recorded yet. These are general balanced-meal ideas to adapt with the caregiver and care team.", caution: "Confirm food allergies and clinician restrictions first. Ask a dietitian for condition-specific portions or nutrient targets.", requiresReview: true, sourceIds: ["nhs-diet"] });
  }

  if (current.length) {
    add({ id: "food-drug-check", category: "diet", title: "Check food and medicine instructions together", body: "Follow the current label or prescription for food timing. Ask a pharmacist about foods, alcohol, over-the-counter medicines and supplements that may interact with this exact medicine list; do not add herbal products or supplements on the basis of an AI suggestion.", why: `${current.length} active medicine${current.length === 1 ? " is" : "s are"} recorded. Product-specific advice is needed; brand names or scans may still need confirmation.`, caution: "Do not change doses or move medicine times to fit a diet suggestion.", requiresReview: true, sourceIds: ["fda-interactions"] });
  }

  if (glucoseMedicines.length || hasDiabetes) {
    add({ id: "meal-activity-glucose", category: "activity", title: "Coordinate meals and activity with the care team", body: "Ask the diabetes care team about the timing of meals, activity and glucose checks, and follow their existing low-glucose action plan. Some glucose-lowering medicines make missed meals and exercise more risky. Do not adjust insulin or other doses yourself.", why: glucoseMedicines.length ? `Recorded medicine names include ${glucoseMedicines.map(m => m.name).join(", ")}, which warrant a glucose-safety discussion. This is not a diagnosis.` : "Diabetes is recorded in the patient profile; activity and meal timing should follow the individual care plan.", caution: "New symptoms or suspected low glucose need the established action plan and appropriate medical help, not just a wellness check-in.", requiresReview: true, sourceIds: ["niddk-diabetes"] });
  }

  if (movementRisk) {
    add({ id: "activity-review", category: "activity", title: "Choose movement that fits current ability", body: "Before starting or increasing exercise, ask the clinician or physiotherapist which activities are suitable. Discuss supported walking or seated movement only if allowed by the care plan; do not push through pain, dizziness or breathing difficulty.", why: mobility ? `Reported mobility context: “${mobility.content}”. This takes priority over generic exercise goals.` : "Age, recorded conditions, check-ins or clinician instructions need review before choosing an exercise routine.", caution: "This app does not assess exercise clearance or prescribe rehabilitation. Stop an activity if symptoms develop and seek appropriate help.", requiresReview: true, sourceIds: [activitySource] });
  } else {
    add({ id: "gentle-movement", category: "activity", title: "Consider a comfortable, easy-paced walk", body: "If the existing care plan allows it and walking feels safe, consider easy-paced walking or light movement around the home. Start within current ability, without a fixed target, and ask the care team before starting a new exercise routine.", why: "No activity limitation is recorded. That does not mean exercise has been medically cleared.", caution: "Confirm mobility limits first. Stop if pain, dizziness or unusual breathlessness occurs; do not use these cards for strenuous exercise.", requiresReview: true, sourceIds: [activitySource] });
  }

  add({ id: "care-plan-notes", category: "routine", title: "Keep preferences and restrictions up to date", body: "Record the person's food preferences, mobility limits and clinician instructions in memory. When prescriptions change, confirm the new list and ask whether any food or activity guidance also changes.", why: goals.length ? `Saved goal: “${goals[0].content}”. Dated facts help keep suggestions practical without assuming a medical outcome.` : "A dated, caregiver-confirmed history is more useful than guessing from a prescription.", caution: "Memory is reported context, not a verified medical record. These suggestions are not clinically validated.", requiresReview: false, sourceIds: ["fda-interactions", "nhs-diet"] });

  const recent = checkIns[0];
  add({ id: "small-check-in", category: "routine", title: "Notice what is comfortable and feasible", body: "Use a brief check-in to note which meal ideas or permitted activities felt practical. Mark unsuitable suggestions and tell the care team about concerns. Feedback changes what is shown, not a diagnosis or treatment.", why: recent ? `Most recent check-in was marked “${recent.feeling}”. Reported experience is used for personalization, not to judge clinical improvement.` : "No check-in is recorded yet. A simple note helps the caregiver avoid repeatedly suggesting something impractical.", caution: "This is not symptom monitoring. Urgent symptoms should not wait for a check-in or AI reply.", requiresReview: false, sourceIds: ["nhs-diet", activitySource] });

  const votes = new Map<string, number>();
  for (const f of feedback) votes.set(f.suggestionId, (votes.get(f.suggestionId) || 0) + (f.rating === "helpful" ? 1 : -2));
  // Safety review cards are never suppressed by preference feedback.
  const mandatory = new Set(["food-drug-check", "meal-activity-glucose", "diet-review", "activity-review"]);
  const kept = suggestions.filter(s => mandatory.has(s.id) || (votes.get(s.id) || 0) >= 0);
  kept.sort((a, b) => Number(mandatory.has(b.id)) - Number(mandatory.has(a.id)) || (votes.get(b.id) || 0) - (votes.get(a.id) || 0));
  const questions = [
    ...(!food ? ["What foods does this person prefer or avoid?"] : []),
    ...(!mobility ? ["Are there mobility limits, recent falls or clinician-given exercise restrictions?"] : []),
    ...(!patient.conditions?.trim() ? ["Which conditions have been confirmed by a clinician? Do not infer them from medicines."] : []),
    ...(!patient.allergies?.trim() ? ["Have food and medicine allergies been checked? An empty field means unknown, not none."] : []),
    ...(!current.length ? ["Confirm current prescriptions and any over-the-counter medicines before medication-aware advice."] : []),
  ];
  return {
    summary: "Small, source-based wellness ideas using the current recorded context. No diagnosis is inferred and no treatment changes are proposed.",
    suggestions: kept.slice(0, 6),
    questions,
  };
}

/** The model can reorder vetted IDs only. It cannot create recommendation text, links or treatment advice. */
export function applyRanking(plan: WellnessPlan, raw: unknown): WellnessPlan | null {
  if (!raw || typeof raw !== "object" || !("ids" in raw) || !Array.isArray(raw.ids)) return null;
  const ids = raw.ids;
  if (!ids.every(id => typeof id === "string") || ids.length !== plan.suggestions.length) return null;
  const available = new Map(plan.suggestions.map(s => [s.id, s]));
  if (new Set(ids).size !== ids.length || ids.some(id => !available.has(id))) return null;
  return { ...plan, suggestions: ids.map(id => available.get(id)!) };
}
