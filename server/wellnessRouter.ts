import { z } from "zod";
import { memoryInput, checkInInput } from "../shared/wellness.js";
import { getPatientFor } from "./care.js";
import { protectedProcedure, router } from "./_core/trpc.js";
import * as wellness from "./wellness.js";

const pid = z.object({ patientId: z.number().int().positive() });
const patientProcedure = protectedProcedure.input(pid).use(async ({ ctx, input, next }) => {
  await getPatientFor(ctx.user.id, input.patientId);
  return next({ ctx });
});

export const wellnessRouter = router({
  get: patientProcedure.query(({ input }) => wellness.getWellness(input.patientId)),
  setConsent: patientProcedure.input(z.object({ enabled: z.boolean() })).mutation(({ input }) => wellness.setWellnessConsent(input.patientId, input.enabled)),
  saveMemory: patientProcedure.input(z.object({ id: z.number().int().positive().optional(), data: memoryInput }))
    .mutation(({ ctx, input }) => wellness.saveMemory(input.patientId, ctx.user.id, input.data, input.id)),
  deleteMemory: patientProcedure.input(z.object({ id: z.number().int().positive() }))
    .mutation(({ input }) => wellness.deleteMemory(input.patientId, input.id)),
  addCheckIn: patientProcedure.input(z.object({ data: checkInInput }))
    .mutation(({ ctx, input }) => wellness.addCheckIn(input.patientId, ctx.user.id, input.data)),
  deleteCheckIn: patientProcedure.input(z.object({ id: z.number().int().positive() }))
    .mutation(({ input }) => wellness.deleteCheckIn(input.patientId, input.id)),
  generate: patientProcedure.mutation(({ input }) => wellness.generateWellness(input.patientId)),
  rate: patientProcedure.input(z.object({ planId: z.number().int().positive(), suggestionId: z.string().min(1).max(64), rating: z.enum(["helpful", "not_suitable"]), reason: z.string().trim().max(600).optional() }))
    .mutation(({ ctx, input }) => wellness.rateSuggestion(input.patientId, ctx.user.id, input)),
  clear: patientProcedure.mutation(({ input }) => wellness.clearWellness(input.patientId)),
});
