import { z } from "zod";

export const MEMORY_CATEGORIES = ["food_preference", "mobility", "clinician_instruction", "goal", "other"] as const;
export const MEMORY_SOURCES = ["caregiver", "patient", "clinician"] as const;
export const memoryInput = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  content: z.string().trim().min(3).max(600),
  source: z.enum(MEMORY_SOURCES).default("caregiver"),
});
export const checkInInput = z.object({
  note: z.string().trim().min(3).max(1000),
  feeling: z.enum(["good", "okay", "difficult"]).default("okay"),
  activityMinutes: z.number().int().min(0).max(600).nullable().optional(),
});
export type MemoryInput = z.infer<typeof memoryInput>;
export type CheckInInput = z.infer<typeof checkInInput>;
export type WellnessSuggestion = {
  id: string;
  category: "diet" | "activity" | "routine";
  title: string;
  body: string;
  why: string;
  caution: string;
  requiresReview: boolean;
  sourceIds: string[];
};
export type WellnessPlan = {
  summary: string;
  suggestions: WellnessSuggestion[];
  questions: string[];
};
export const WELLNESS_SOURCES = [
  { id: "nhs-diet", title: "NHS: Eating a balanced diet", url: "https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/eating-a-balanced-diet/" },
  { id: "nhs-activity", title: "NHS: Physical activity for older adults", url: "https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-older-adults/" },
  { id: "nhs-activity-adults", title: "NHS: Physical activity for adults", url: "https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/" },
  { id: "fda-interactions", title: "FDA: Drug, food and condition interactions", url: "https://www.fda.gov/drugs/resources-drugs/drug-interactions-what-you-should-know" },
  { id: "niddk-diabetes", title: "NIDDK: Healthy living with diabetes", url: "https://www.niddk.nih.gov/health-information/diabetes/overview/healthy-living-with-diabetes" },
] as const;
export const WELLNESS_DISCLAIMER = "General wellness suggestions, not a diagnosis or treatment plan. Follow the prescriber's instructions. Do not change medicines, start supplements or override dietary, fluid or activity restrictions based on these cards. Discuss new exercise or condition-specific diet changes with the care team. For chest pain, severe breathlessness, fainting or another emergency, seek urgent medical help.";
