import { describe, expect, it } from "vitest";
import { applyRanking, buildGuidedPlan, contextHash, type WellnessContext } from "./wellnessCatalog.js";
import { WELLNESS_SOURCES, memoryInput, checkInInput } from "../shared/wellness.js";

const base = (): WellnessContext => ({
  patient: { age: 70, conditions: null, allergies: null, notes: null, language: "en" },
  medicines: [], memories: [], checkIns: [],
});
const drug = (name: string): WellnessContext["medicines"][number] => ({ id: 1, name, strength: "", instructions: "with food", active: true, dosePerIntake: "1", doseUnit: "tablet", times: ["08:00"], startDate: null, endDate: null, scheduleType: "daily" });

describe("vetted wellness suggestions", () => {
  it("uses valid source IDs and explicit review cautions", () => {
    const plan = buildGuidedPlan(base());
    const sources = new Set(WELLNESS_SOURCES.map(s => s.id));
    expect(plan.suggestions.some(s => s.category === "diet")).toBe(true);
    expect(plan.suggestions.some(s => s.category === "activity")).toBe(true);
    for (const s of plan.suggestions) {
      expect(s.caution.length).toBeGreaterThan(10);
      expect(s.sourceIds.every(id => sources.has(id as typeof WELLNESS_SOURCES[number]["id"]))).toBe(true);
    }
  });
  it("uses vegetarian preferences but defers specific meals for restrictions", () => {
    const c = base();
    c.memories.push({ id: 1, version: 1, category: "food_preference", content: "Vegetarian", source: "patient" });
    expect(buildGuidedPlan(c).suggestions.find(s => s.id === "food-variety")?.body).toContain("beans or lentils");
    c.memories.push({ id: 2, version: 1, category: "clinician_instruction", content: "Fluid restriction", source: "clinician" });
    const ids = buildGuidedPlan(c).suggestions.map(s => s.id);
    expect(ids).toContain("diet-review");
    expect(ids).not.toContain("food-variety");
    expect(ids).not.toContain("gentle-movement");
  });
  it("does not prescribe exercises for unknown age, mobility concerns or conditions", () => {
    const c = base();
    c.patient.age = null;
    expect(buildGuidedPlan(c).suggestions.some(s => s.id === "activity-review")).toBe(true);
    c.patient.age = 40;
    c.memories.push({ id: 1, version: 1, category: "mobility", content: "Knee pain on walks", source: "patient" });
    expect(buildGuidedPlan(c).suggestions.map(s => s.id)).not.toContain("gentle-movement");
  });
  it("flags insulin precautions without diagnosing from medicine names", () => {
    const c = base(); c.medicines.push(drug("Insulin glargine"));
    const s = buildGuidedPlan(c).suggestions.find(s => s.id === "meal-activity-glucose");
    expect(s).toBeDefined();
    expect(s?.why).toContain("not a diagnosis");
    expect(s?.body).toContain("Do not adjust insulin");
  });
  it("ignores discontinued glucose drugs for current precautions", () => {
    const c = base(); c.medicines.push({ ...drug("Insulin"), active: false });
    expect(buildGuidedPlan(c).suggestions.map(s => s.id)).not.toContain("meal-activity-glucose");
  });
  it("recognizes uppercase confirmed diabetes without a medicine match", () => {
    const c = base(); c.patient.conditions = "DIABETES";
    expect(buildGuidedPlan(c).suggestions.map(s => s.id)).toContain("meal-activity-glucose");
  });
  it("excludes future and expired medicines using the patient's local date", () => {
    const c = base(); c.asOfDate = "2026-12-01";
    c.medicines.push({ ...drug("Insulin"), startDate: "2026-12-02" }, { ...drug("Gliclazide"), id: 2, endDate: "2026-11-30" });
    expect(buildGuidedPlan(c).suggestions.map(s => s.id)).not.toContain("meal-activity-glucose");
    c.medicines[0].startDate = "2026-12-01";
    expect(buildGuidedPlan(c).suggestions.map(s => s.id)).toContain("meal-activity-glucose");
  });
  it("does not let feedback hide safety cards", () => {
    const c = base(); c.medicines.push(drug("Insulin"));
    const plan = buildGuidedPlan(c, [{ suggestionId: "food-drug-check", rating: "not_suitable", reason: null }, { suggestionId: "small-check-in", rating: "not_suitable", reason: null }]);
    expect(plan.suggestions.map(s => s.id)).toContain("food-drug-check");
    expect(plan.suggestions.map(s => s.id)).not.toContain("small-check-in");
  });
  it("accepts only a complete permutation of safe IDs from AI", () => {
    const p = buildGuidedPlan(base());
    expect(applyRanking(p, { ids: ["start-supplements"] })).toBeNull();
    expect(applyRanking(p, { ids: p.suggestions.map(() => p.suggestions[0].id) })).toBeNull();
    expect(applyRanking(p, { ids: p.suggestions.map(s => s.id).reverse() })?.suggestions[0].id).toBe(p.suggestions.at(-1)?.id);
    expect(applyRanking(p, { ids: [null] })).toBeNull();
  });
  it("changes the context fingerprint when medicine or memory data changes", () => {
    const c = base(); const original = contextHash(c);
    c.medicines.push(drug("Metformin"));
    expect(contextHash(c)).not.toBe(original);
    const h = contextHash(c);
    c.memories.push({ id: 1, version: 1, category: "food_preference", content: "Vegetarian", source: "patient" });
    expect(contextHash(c)).not.toBe(h);
  });
  it("validates patient-entered context and activity bounds", () => {
    expect(memoryInput.safeParse({ category: "food_preference", content: "x", source: "patient" }).success).toBe(false);
    expect(checkInInput.safeParse({ note: "Feeling okay", activityMinutes: -1 }).success).toBe(false);
    expect(checkInInput.safeParse({ note: "Feeling okay", activityMinutes: 10 }).success).toBe(true);
  });
});
