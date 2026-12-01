import { describe, expect, it } from "vitest";
import {
  createInitialDemoState,
  demoReducer,
  getDaysOfSupply,
  isRefillPreview,
} from "../shared/demo.js";

const scheduleSample = () => {
  let state = createInitialDemoState();
  state = demoReducer(state, { type: "start_extraction" });
  state = demoReducer(state, { type: "complete_extraction" });
  state = demoReducer(state, { type: "review_medicines" });
  return demoReducer(state, { type: "schedule_medicines" });
};

describe("public demo reducer", () => {
  it("starts with fictional data and no reviewed or scheduled doses", () => {
    const state = createInitialDemoState();
    expect(state.patientName).toBe("Asha Mehta");
    expect(state.extractionStatus).toBe("idle");
    expect(state.reviewed).toBe(false);
    expect(state.scheduled).toBe(false);
    expect(state.memories).toEqual([]);
  });

  it("requires extraction and explicit review before scheduling or logging", () => {
    const state = createInitialDemoState();
    for (const step of [
      "review",
      "schedule",
      "log",
      "caregiver",
      "wellness",
    ] as const) {
      expect(demoReducer(state, { type: "set_step", step })).toBe(state);
    }
    expect(demoReducer(state, { type: "schedule_medicines" })).toBe(state);
    expect(demoReducer(state, { type: "review_medicines" })).toBe(state);
    expect(
      demoReducer(state, {
        type: "set_dose_status",
        doseId: "morning",
        status: "taken",
      })
    ).toBe(state);
    expect(demoReducer(state, { type: "run_curated_assistant_action" })).toBe(
      state
    );
    const extracted = demoReducer(
      demoReducer(state, { type: "start_extraction" }),
      { type: "complete_extraction" }
    );
    expect(extracted.step).toBe("review");
    expect(demoReducer(extracted, { type: "schedule_medicines" })).toBe(
      extracted
    );
    expect(scheduleSample().step).toBe("log");
  });

  it("invalidates review and sample logs when medicine details change", () => {
    const taken = demoReducer(scheduleSample(), {
      type: "set_dose_status",
      doseId: "morning",
      status: "taken",
    });
    const edited = demoReducer(taken, {
      type: "update_medicine",
      medicineId: "metformin",
      patch: { time: "09:30" },
    });
    expect(edited.reviewed).toBe(false);
    expect(edited.scheduled).toBe(false);
    expect(edited.doses.every(dose => dose.status === "upcoming")).toBe(true);
    expect(edited.medicines[0].stock).toBe(4);
    const scheduled = demoReducer(
      demoReducer(edited, { type: "review_medicines" }),
      { type: "schedule_medicines" }
    );
    expect(scheduled.doses[0].time).toBe("09:30");
  });

  it("rejects empty names or times before review", () => {
    let state = scheduleSample();
    state = demoReducer(state, {
      type: "update_medicine",
      medicineId: "metformin",
      patch: { name: "", time: "" },
    });
    expect(demoReducer(state, { type: "review_medicines" })).toBe(state);
  });

  it("decrements once for taken and restores stock for skipped, missed or undo", () => {
    const scheduled = scheduleSample();
    const taken = demoReducer(scheduled, {
      type: "set_dose_status",
      doseId: "morning",
      status: "taken",
    });
    expect(taken.medicines[0].stock).toBe(3);
    expect(getDaysOfSupply(taken, "metformin")).toBe(3);
    expect(isRefillPreview(taken, "metformin")).toBe(true);
    expect(
      demoReducer(taken, {
        type: "set_dose_status",
        doseId: "morning",
        status: "taken",
      })
    ).toBe(taken);
    for (const status of ["skipped", "missed", "upcoming"] as const) {
      const undone = demoReducer(taken, {
        type: "set_dose_status",
        doseId: "morning",
        status,
      });
      expect(undone.medicines[0].stock).toBe(4);
      expect(undone.doses[0].status).toBe(status);
    }
  });

  it("labels the actual curated assistant action without arbitrary tools", () => {
    const first = demoReducer(scheduleSample(), {
      type: "run_curated_assistant_action",
    });
    expect(first.doses[0].status).toBe("taken");
    expect(first.assistantMessage).toContain("Simulation only");
    expect(first.assistantMessage).toContain("Metformin at 08:00");
    const second = demoReducer(first, { type: "run_curated_assistant_action" });
    expect(second.assistantMessage).toContain("Atorvastatin at 21:00");
  });

  it("keeps editable memory, check-ins, consent and feedback in local state", () => {
    const timestamp = "2026-12-01T00:00:00.000Z";
    let state = demoReducer(scheduleSample(), {
      type: "add_memory",
      memory: {
        id: "memory-1",
        category: "food_preference",
        content: "Vegetarian",
        source: "patient",
        updatedAt: timestamp,
      },
    });
    state = demoReducer(state, {
      type: "update_memory",
      memoryId: "memory-1",
      content: "Vegetarian meals",
      updatedAt: timestamp,
    });
    state = demoReducer(state, {
      type: "add_check_in",
      checkIn: {
        id: "check-1",
        note: "A calm morning",
        feeling: "good",
        activityMinutes: 10,
        createdAt: timestamp,
      },
    });
    state = demoReducer(state, { type: "set_consent", consent: true });
    state = demoReducer(state, {
      type: "set_feedback",
      suggestionId: "steady-meals",
      feedback: "helpful",
    });
    expect(state.memories[0].content).toBe("Vegetarian meals");
    expect(state.checkIns[0].note).toBe("A calm morning");
    expect(state.consent).toBe(true);
    expect(state.feedback["steady-meals"]).toBe("helpful");
    state = demoReducer(state, { type: "delete_memory", memoryId: "memory-1" });
    state = demoReducer(state, {
      type: "delete_check_in",
      checkInId: "check-1",
    });
    expect(state.memories).toEqual([]);
    expect(state.checkIns).toEqual([]);
  });

  it("reset discards state and ignores stale extraction completion", () => {
    const reset = demoReducer(
      demoReducer(scheduleSample(), { type: "set_consent", consent: true }),
      { type: "reset" }
    );
    expect(reset).toEqual(createInitialDemoState());
    expect(demoReducer(reset, { type: "complete_extraction" })).toBe(reset);
  });
  it("rerunning extraction retires approval, stock changes and assistant action", () => {
    const logged = demoReducer(scheduleSample(), {
      type: "run_curated_assistant_action",
    });
    const rerun = demoReducer(logged, { type: "start_extraction" });
    expect(rerun.reviewed).toBe(false);
    expect(rerun.scheduled).toBe(false);
    expect(rerun.doses.every(dose => dose.status === "upcoming")).toBe(true);
    expect(rerun.medicines[0].stock).toBe(rerun.medicines[0].initialStock);
    expect(rerun.assistantMessage).toBe(null);
    const extracted = demoReducer(rerun, { type: "complete_extraction" });
    expect(demoReducer(extracted, { type: "schedule_medicines" })).toBe(
      extracted
    );
    expect(demoReducer(extracted, { type: "set_step", step: "log" })).toBe(
      extracted
    );
    expect(
      demoReducer(demoReducer(extracted, { type: "review_medicines" }), {
        type: "schedule_medicines",
      }).scheduled
    ).toBe(true);
  });
});
