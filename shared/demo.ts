export type DemoStep =
  | "extract"
  | "review"
  | "schedule"
  | "log"
  | "caregiver"
  | "wellness";
export type DemoExtractionStatus = "idle" | "extracting" | "complete";
export type DemoDoseStatus = "upcoming" | "taken" | "skipped" | "missed";
export type DemoFeedback = "helpful" | "not_suitable";

export type DemoMedicine = {
  id: string;
  name: string;
  strength: string;
  doseAmount: number;
  doseUnit: string;
  time: string;
  instructions: string;
  initialStock: number;
  stock: number;
  refillThresholdDays: number;
};

export type DemoDose = {
  id: string;
  medicineId: string;
  time: string;
  status: DemoDoseStatus;
};

export type DemoMemory = {
  id: string;
  category:
    | "food_preference"
    | "mobility"
    | "clinician_instruction"
    | "goal"
    | "other";
  content: string;
  source: "caregiver" | "patient" | "clinician";
  updatedAt: string;
};

export type DemoCheckIn = {
  id: string;
  note: string;
  feeling: "good" | "okay" | "difficult";
  activityMinutes: number | null;
  createdAt: string;
};

export type DemoState = {
  patientName: string;
  patientAge: number;
  extractionStatus: DemoExtractionStatus;
  step: DemoStep;
  reviewed: boolean;
  scheduled: boolean;
  medicines: DemoMedicine[];
  doses: DemoDose[];
  memories: DemoMemory[];
  checkIns: DemoCheckIn[];
  consent: boolean;
  feedback: Record<string, DemoFeedback>;
  assistantMessage: string | null;
};

export type DemoAction =
  | { type: "start_extraction" }
  | { type: "complete_extraction" }
  | { type: "set_step"; step: DemoStep }
  | {
      type: "update_medicine";
      medicineId: string;
      patch: Partial<
        Pick<DemoMedicine, "name" | "strength" | "time" | "instructions">
      >;
    }
  | { type: "review_medicines" }
  | { type: "schedule_medicines" }
  | { type: "set_dose_status"; doseId: string; status: DemoDoseStatus }
  | { type: "run_curated_assistant_action" }
  | { type: "add_memory"; memory: DemoMemory }
  | {
      type: "update_memory";
      memoryId: string;
      content: string;
      updatedAt: string;
    }
  | { type: "delete_memory"; memoryId: string }
  | { type: "add_check_in"; checkIn: DemoCheckIn }
  | { type: "delete_check_in"; checkInId: string }
  | { type: "set_consent"; consent: boolean }
  | { type: "set_feedback"; suggestionId: string; feedback: DemoFeedback }
  | { type: "reset" };

export const DEMO_PRESCRIPTION_TEXT = `Asha Mehta\nDOB: fictional sample\n\nMetformin 500 mg — 1 tablet with breakfast — daily\nAtorvastatin 10 mg — 1 tablet at bedtime — daily`;

export const DEMO_WELLNESS_SUGGESTIONS = [
  {
    id: "steady-meals",
    category: "routine" as const,
    title: "Keep meals steady around the existing routine",
    body: "A simple breakfast, lunch and dinner rhythm can make the medicine checklist easier to follow. Keep the prescriber's instructions as the source of truth.",
    why: "This is a practical routine idea for a caregiver, not a change to treatment.",
    caution:
      "Do not change meal timing or medicine instructions without checking with the prescriber or pharmacist.",
    sourceIds: ["nhs-diet", "fda-interactions"],
  },
  {
    id: "gentle-check-in",
    category: "activity" as const,
    title: "Ask what movement feels comfortable today",
    body: "A short, comfortable walk or seated movement can be a conversation starter when it fits the person's usual abilities and care plan.",
    why: "The demo has no mobility assessment, so it keeps the suggestion deliberately general.",
    caution:
      "Stop if it feels unwell or unsafe. Ask the care team before changing activity, especially with symptoms or restrictions.",
    sourceIds: ["nhs-activity"],
  },
  {
    id: "food-variety",
    category: "diet" as const,
    title: "Choose variety without prescribing a menu",
    body: "When suitable for the person, include a mix of vegetables, fruit, grains and protein foods such as beans or lentils.",
    why: "This follows broad healthy-eating guidance while avoiding a condition-specific meal plan.",
    caution:
      "Food restrictions, allergies and medicine interactions come first. Confirm changes with the care team.",
    sourceIds: ["nhs-diet", "niddk-diabetes"],
  },
] as const;

const makeInitialMedicines = (): DemoMedicine[] => [
  {
    id: "metformin",
    name: "Metformin",
    strength: "500 mg",
    doseAmount: 1,
    doseUnit: "tablet",
    time: "08:00",
    instructions: "With breakfast",
    initialStock: 4,
    stock: 4,
    refillThresholdDays: 5,
  },
  {
    id: "atorvastatin",
    name: "Atorvastatin",
    strength: "10 mg",
    doseAmount: 1,
    doseUnit: "tablet",
    time: "21:00",
    instructions: "At bedtime",
    initialStock: 14,
    stock: 14,
    refillThresholdDays: 5,
  },
];

const makeInitialDoses = (): DemoDose[] => [
  { id: "morning", medicineId: "metformin", time: "08:00", status: "upcoming" },
  {
    id: "bedtime",
    medicineId: "atorvastatin",
    time: "21:00",
    status: "upcoming",
  },
];

export const createInitialDemoState = (): DemoState => ({
  patientName: "Asha Mehta",
  patientAge: 76,
  extractionStatus: "idle",
  step: "extract",
  reviewed: false,
  scheduled: false,
  medicines: makeInitialMedicines(),
  doses: makeInitialDoses(),
  memories: [],
  checkIns: [],
  consent: false,
  feedback: {},
  assistantMessage: null,
});

const updateDoseStatus = (
  state: DemoState,
  doseId: string,
  status: DemoDoseStatus
): DemoState => {
  const dose = state.doses.find(item => item.id === doseId);
  if (!dose || dose.status === status) return state;

  const previousStatus = dose.status;
  const medicines = state.medicines.map(medicine => {
    if (medicine.id !== dose.medicineId) return medicine;
    let stock = medicine.stock;
    if (previousStatus !== "taken" && status === "taken") {
      stock = Math.max(0, stock - medicine.doseAmount);
    } else if (previousStatus === "taken" && status !== "taken") {
      stock += medicine.doseAmount;
    }
    return { ...medicine, stock };
  });

  return {
    ...state,
    medicines,
    doses: state.doses.map(item =>
      item.id === doseId ? { ...item, status } : item
    ),
  };
};

export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case "start_extraction":
      return {
        ...state,
        step: "extract",
        extractionStatus: "extracting",
        reviewed: false,
        scheduled: false,
        medicines: makeInitialMedicines(),
        doses: makeInitialDoses(),
        assistantMessage: null,
      };
    case "complete_extraction":
      if (state.extractionStatus !== "extracting") return state;
      return { ...state, extractionStatus: "complete", step: "review" };
    case "set_step": {
      if (action.step === "review" && state.extractionStatus !== "complete")
        return state;
      if (action.step === "schedule" && !state.reviewed) return state;
      if (
        ["log", "caregiver", "wellness"].includes(action.step) &&
        !state.scheduled
      )
        return state;
      return { ...state, step: action.step };
    }
    case "update_medicine":
      return {
        ...state,
        reviewed: false,
        scheduled: false,
        medicines: state.medicines.map(medicine =>
          medicine.id === action.medicineId
            ? { ...medicine, ...action.patch, stock: medicine.initialStock }
            : { ...medicine, stock: medicine.initialStock }
        ),
        doses: state.doses.map(dose => ({ ...dose, status: "upcoming" })),
      };
    case "review_medicines":
      if (
        state.extractionStatus !== "complete" ||
        !state.medicines.every(
          m => m.name.trim() && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)
        )
      )
        return state;
      return { ...state, reviewed: true, step: "schedule" };
    case "schedule_medicines":
      if (!state.reviewed || state.extractionStatus !== "complete")
        return state;
      return {
        ...state,
        scheduled: true,
        step: "log",
        doses: state.doses.map(dose => {
          const medicine = state.medicines.find(
            item => item.id === dose.medicineId
          );
          return medicine ? { ...dose, time: medicine.time } : dose;
        }),
      };
    case "set_dose_status":
      if (!state.scheduled) return state;
      return updateDoseStatus(state, action.doseId, action.status);
    case "run_curated_assistant_action": {
      if (!state.scheduled) return state;
      const firstUpcoming = state.doses.find(
        dose => dose.status === "upcoming"
      );
      if (!firstUpcoming) {
        return {
          ...state,
          assistantMessage: "The sample doses are already logged.",
        };
      }
      return {
        ...updateDoseStatus(state, firstUpcoming.id, "taken"),
        assistantMessage: `Simulation only: the curated action marked ${state.medicines.find(m => m.id === firstUpcoming.medicineId)?.name ?? "the sample medicine"} at ${firstUpcoming.time} as taken.`,
      };
    }
    case "add_memory":
      return { ...state, memories: [action.memory, ...state.memories] };
    case "update_memory":
      return {
        ...state,
        memories: state.memories.map(memory =>
          memory.id === action.memoryId
            ? {
                ...memory,
                content: action.content,
                updatedAt: action.updatedAt,
              }
            : memory
        ),
      };
    case "delete_memory":
      return {
        ...state,
        memories: state.memories.filter(
          memory => memory.id !== action.memoryId
        ),
      };
    case "add_check_in":
      return { ...state, checkIns: [action.checkIn, ...state.checkIns] };
    case "delete_check_in":
      return {
        ...state,
        checkIns: state.checkIns.filter(
          checkIn => checkIn.id !== action.checkInId
        ),
      };
    case "set_consent":
      return { ...state, consent: action.consent };
    case "set_feedback":
      return {
        ...state,
        feedback: { ...state.feedback, [action.suggestionId]: action.feedback },
      };
    case "reset":
      return createInitialDemoState();
    default:
      return state;
  }
}

export const getMedicine = (state: DemoState, medicineId: string) =>
  state.medicines.find(medicine => medicine.id === medicineId);

export const getDoseMedicine = (state: DemoState, dose: DemoDose) =>
  getMedicine(state, dose.medicineId);

export const getDaysOfSupply = (
  state: DemoState,
  medicineId: string
): number => {
  const medicine = getMedicine(state, medicineId);
  if (!medicine) return 0;
  const dosesPerDay =
    state.doses.filter(dose => dose.medicineId === medicineId).length || 1;
  return Math.floor(medicine.stock / (medicine.doseAmount * dosesPerDay));
};

export const isRefillPreview = (
  state: DemoState,
  medicineId: string
): boolean => {
  const medicine = getMedicine(state, medicineId);
  return Boolean(
    medicine &&
      getDaysOfSupply(state, medicineId) <= medicine.refillThresholdDays
  );
};
