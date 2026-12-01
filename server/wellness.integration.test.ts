import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import type { User } from "../drizzle/schema.js";
import { eq, inArray } from "drizzle-orm";

const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("./_core/llm.js", () => ({ invokeLLM: mock.invoke }));

const testUrl = process.env.WELLNESS_TEST_DATABASE_URL;
describe.skipIf(!testUrl)("Wellness local Postgres integration", () => {
  let api: typeof import("./routers.js");
  let care: typeof import("./care.js");
  let wellness: typeof import("./wellness.js");
  let schema: typeof import("../drizzle/schema.js");
  let userA: User; let userB: User; let pidA: number; let pidB: number; let memoryA: number; let memoryB: number;
  const originalKey = process.env.AI_API_KEY;
  const caller = (user: User | null) => api.appRouter.createCaller({ user, req: {} as Request, res: {} as Response });

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/carecycle_wellness_test") throw new Error("Integration tests require the isolated local carecycle_wellness_test database.");
    process.env.DATABASE_URL = testUrl;
    delete process.env.AI_API_KEY;
    api = await import("./routers.js"); care = await import("./care.js"); wellness = await import("./wellness.js"); schema = await import("../drizzle/schema.js");
    const d = await care.db();
    [userA, userB] = await d.insert(schema.users).values([
      { email: `wellness-a-${Date.now()}@example.com`, name: "Test A", passwordHash: "local-test-only" },
      { email: `wellness-b-${Date.now()}@example.com`, name: "Test B", passwordHash: "local-test-only" },
    ]).returning();
    pidA = (await care.createPatient(userA.id, { name: "Wellness fixture A", age: 70, timezone: "Asia/Kolkata", conditions: "Type 2 diabetes" })).id;
    pidB = (await care.createPatient(userB.id, { name: "Wellness fixture B", age: 35, timezone: "UTC" })).id;
    await care.createMedication(pidA, { name: "Insulin glargine", times: ["08:00"], dosePerIntake: 1, stockQuantity: 30 });
  });
  afterAll(async () => {
    process.env.AI_API_KEY = originalKey;
    if (originalKey === undefined) delete process.env.AI_API_KEY;
    if (care && userA && userB) {
      const d = await care.db();
      await d.delete(schema.patients).where(inArray(schema.patients.id, [pidA, pidB]));
      await d.delete(schema.medications).where(inArray(schema.medications.patientId, [pidA, pidB]));
      await d.delete(schema.users).where(inArray(schema.users.id, [userA.id, userB.id]));
    }
  });

  it("requires authentication and isolates patients and memory row IDs", async () => {
    await expect(caller(null).wellness.get({ patientId: pidA })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(userB).wellness.get({ patientId: pidA })).rejects.toMatchObject({ code: "NOT_FOUND" });
    memoryA = (await caller(userA).wellness.saveMemory({ patientId: pidA, data: { category: "food_preference", content: "Vegetarian meals", source: "patient" } })).id;
    memoryB = (await caller(userB).wellness.saveMemory({ patientId: pidB, data: { category: "goal", content: "Enjoy gardening", source: "patient" } })).id;
    await expect(caller(userA).wellness.saveMemory({ patientId: pidA, id: memoryB, data: { category: "other", content: "wrong patient", source: "caregiver" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller(userA).wellness.deleteMemory({ patientId: pidA, id: memoryB })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const b = await caller(userB).wellness.get({ patientId: pidB });
    expect(b.memories[0].content).toBe("Enjoy gardening");
  });

  it("gates AI and assistant memory on explicit consent; guided mode works without a key", async () => {
    expect((await caller(userA).wellness.get({ patientId: pidA })).consent).toBe(false);
    await expect(caller(userA).wellness.generate({ patientId: pidA })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    const p = await care.getOwnedPatient(userA.id, pidA);
    expect(await wellness.assistantWellnessContext(p)).toBe("");
    await caller(userA).wellness.setConsent({ patientId: pidA, enabled: true });
    expect(await wellness.assistantWellnessContext(p)).toContain("Vegetarian meals");
    const plan = await caller(userA).wellness.generate({ patientId: pidA });
    expect(plan.mode).toBe("guided");
    expect(plan.plan.suggestions.map(s => s.id)).toContain("meal-activity-glucose");
    expect(mock.invoke).not.toHaveBeenCalled();
    const state = await caller(userA).wellness.get({ patientId: pidA });
    expect(state.stale).toBe(false);
    const publicStatus = await caller(null).share.status({ token: p.shareToken! });
    expect(JSON.stringify(publicStatus)).not.toContain("Vegetarian meals");
    expect(JSON.stringify(publicStatus)).not.toContain("wellness");
  });

  it("persists per-user feedback and excludes unsuitable optional suggestions on refresh", async () => {
    const state = await caller(userA).wellness.get({ patientId: pidA });
    const plan = state.currentPlan!;
    await caller(userA).wellness.rate({ patientId: pidA, planId: plan.id, suggestionId: "small-check-in", rating: "not_suitable", reason: "We prefer weekly notes" });
    await expect(caller(userB).wellness.rate({ patientId: pidB, planId: plan.id, suggestionId: "small-check-in", rating: "helpful" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const next = await caller(userA).wellness.generate({ patientId: pidA });
    expect(next.plan.suggestions.map(s => s.id)).not.toContain("small-check-in");
    expect((await caller(userA).wellness.get({ patientId: pidA })).feedback[0].reason).toBe("We prefer weekly notes");
    const retired = await (await care.db()).select().from(schema.wellnessPlans).where(eq(schema.wellnessPlans.id, plan.id));
    expect(retired[0].plan.suggestions).toHaveLength(0);
    expect(JSON.stringify(retired[0].plan)).not.toContain("Vegetarian meals");
  });

  it("flags context changes and removes derived plans after editing or deleting memories", async () => {
    const check = await caller(userA).wellness.addCheckIn({ patientId: pidA, data: { note: "Walking caused knee discomfort", feeling: "difficult", activityMinutes: 5 } });
    expect((await caller(userA).wellness.get({ patientId: pidA })).stale).toBe(true);
    await caller(userA).wellness.generate({ patientId: pidA });
    const row = await caller(userA).wellness.saveMemory({ patientId: pidA, id: memoryA, data: { category: "food_preference", content: "Prefers simple vegetarian meals", source: "caregiver" } });
    expect(row.version).toBe(2);
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).toBeNull();
    await caller(userA).wellness.generate({ patientId: pidA });
    await caller(userA).wellness.deleteMemory({ patientId: pidA, id: memoryA });
    const state = await caller(userA).wellness.get({ patientId: pidA });
    expect(state.memories).toHaveLength(0); expect(state.currentPlan).toBeNull(); expect(state.feedback).toHaveLength(0);
    await caller(userA).wellness.deleteCheckIn({ patientId: pidA, id: check.id });
    expect((await caller(userA).wellness.get({ patientId: pidA })).checkIns).toHaveLength(0);
  });

  it("accepts only vetted AI ranking and safely falls back on invalid AI output", async () => {
    process.env.AI_API_KEY = "local-mocked-provider-key";
    mock.invoke.mockImplementation(async (params: { messages: { content: string }[] }) => {
      const input = JSON.parse(params.messages[1].content);
      return { choices: [{ message: { content: JSON.stringify({ ids: input.candidates.map((c: { id: string }) => c.id).reverse() }) } }] };
    });
    expect((await caller(userA).wellness.generate({ patientId: pidA })).mode).toBe("ai");
    mock.invoke.mockResolvedValueOnce({ choices: [{ message: { content: '{"ids":["change-insulin-dose"]}' } }] });
    const fallback = await caller(userA).wellness.generate({ patientId: pidA });
    expect(fallback.mode).toBe("guided");
    expect(fallback.plan.suggestions.map(s => s.id)).not.toContain("change-insulin-dose");
    delete process.env.AI_API_KEY;
  });

  it("deduplicates concurrent generation and invalidates plans atomically on profile/medicine edits", async () => {
    await care.updatePatient(userA.id, pidA, { notes: "Concurrent generation fixture" });
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).toBeNull();
    const plans = await Promise.all([caller(userA).wellness.generate({ patientId: pidA }), caller(userA).wellness.generate({ patientId: pidA })]);
    expect(plans[0].id).toBe(plans[1].id);
    await care.updatePatient(userA.id, pidA, { notes: "A changed care plan" });
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).toBeNull();
    await caller(userA).wellness.generate({ patientId: pidA });
    const medicine = (await care.listMedications(pidA))[0];
    await care.updateMedication(pidA, medicine.id, { instructions: "Follow the new prescription" });
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).toBeNull();
    await caller(userA).wellness.generate({ patientId: pidA });
    await care.updateMedication(pidA, medicine.id, { stockQuantity: 25 });
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).not.toBeNull();
  });

  it("does not save AI-ranked suggestions when medicines change while the provider is running", async () => {
    process.env.AI_API_KEY = "local-mocked-provider-key";
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const running = new Promise<void>(resolve => { started = resolve; });
    mock.invoke.mockImplementationOnce(async (params: { messages: { content: string }[] }) => {
      started();
      await gate;
      const input = JSON.parse(params.messages[1].content);
      return { choices: [{ message: { content: JSON.stringify({ ids: input.candidates.map((c: { id: string }) => c.id) }) } }] };
    });
    const generating = caller(userA).wellness.generate({ patientId: pidA });
    const rejected = expect(generating).rejects.toMatchObject({ code: "CONFLICT" });
    await running;
    const medicine = (await care.listMedications(pidA))[0];
    await care.updateMedication(pidA, medicine.id, { strength: "Changed confirmed strength" });
    release();
    await rejected;
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).toBeNull();
    delete process.env.AI_API_KEY;
  });

  it("clears wellness consent/history without deleting medicines or another patient's memory", async () => {
    await caller(userA).wellness.setConsent({ patientId: pidA, enabled: false });
    expect((await caller(userA).wellness.get({ patientId: pidA })).currentPlan).toBeNull();
    expect(await wellness.assistantWellnessContext(await care.getOwnedPatient(userA.id, pidA))).toBe("");
    await caller(userA).wellness.clear({ patientId: pidA });
    const a = await caller(userA).wellness.get({ patientId: pidA });
    expect(a.consent).toBe(false); expect(a.checkIns).toHaveLength(0); expect(a.feedback).toHaveLength(0);
    expect((await care.listMedications(pidA))).toHaveLength(1);
    expect((await caller(userB).wellness.get({ patientId: pidB })).memories).toHaveLength(1);
    await care.deletePatient(userB.id, pidB);
    const d = await care.db();
    expect(await d.select().from(schema.wellnessMemories).where(eq(schema.wellnessMemories.patientId, pidB))).toHaveLength(0);
  });
});
