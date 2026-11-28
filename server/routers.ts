import { nanoid } from "nanoid";
import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { DateTime } from "luxon";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { explainMedicine, medicineSummaryMarkdown, scanMedicine, scanPrescription, type MedicineResult } from "./ai";
import { runAssistant } from "./agent";
import { ALERTS_TASK_KEY, disableAlertSchedule, enableAlertSchedule } from "./alerts";
import * as care from "./care";
import { isValidTimezone, stockInfo, todayIn } from "./lib/schedule";
import { storageGetSignedUrl, storagePut } from "./storage";

const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const patientInput = z.object({
  name: z.string().trim().min(1).max(120),
  age: z.number().int().min(0).max(130).nullable().optional(),
  conditions: z.string().max(2000).nullable().optional(),
  allergies: z.string().max(2000).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  timezone: z.string().refine(isValidTimezone, "Unknown timezone"),
  graceMinutes: z.number().int().min(15).max(360).optional(),
});

const medInput = z.object({
  name: z.string().trim().min(1).max(160),
  strength: z.string().max(80).nullable().optional(),
  form: z.string().max(40).nullable().optional(),
  dosePerIntake: z.number().positive().max(1000).optional(),
  doseUnit: z.string().trim().min(1).max(30).optional(),
  times: z.array(timeStr).max(12),
  instructions: z.string().max(255).nullable().optional(),
  purpose: z.string().max(255).nullable().optional(),
  aiSummary: z.string().max(10000).nullable().optional(),
  startDate: dateStr.nullable().optional().or(z.literal("")),
  endDate: dateStr.nullable().optional().or(z.literal("")),
  stockQuantity: z.number().min(0).max(100000).optional(),
  refillThresholdDays: z.number().int().min(0).max(180).optional(),
  active: z.boolean().optional(),
  sourceScanId: z.number().int().nullable().optional(),
});

const pid = z.object({ patientId: z.number().int() });

async function ownedPatient(ctx: { user: { id: number } }, patientId: number) {
  return care.getOwnedPatient(ctx.user.id, patientId);
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  patients: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const list = await care.listPatients(ctx.user.id);
      return Promise.all(
        list.map(async p => {
          const o = await care.patientOverview(p, 7);
          const t = o.todayDoses;
          return {
            ...p,
            today: {
              total: t.length,
              taken: t.filter(d => d.status === "taken").length,
              missed: t.filter(d => d.status === "missed").length,
              due: t.filter(d => d.status === "due").length,
            },
            adherenceRate: o.adherence.overall.rate,
            refillCount: o.refillNudges.length,
            medCount: o.meds.filter(m => m.active).length,
          };
        })
      );
    }),
    get: protectedProcedure.input(pid).query(({ ctx, input }) => ownedPatient(ctx, input.patientId)),
    create: protectedProcedure.input(patientInput).mutation(({ ctx, input }) => care.createPatient(ctx.user.id, input)),
    update: protectedProcedure
      .input(pid.extend({ data: patientInput.partial() }))
      .mutation(({ ctx, input }) => care.updatePatient(ctx.user.id, input.patientId, input.data)),
    delete: protectedProcedure.input(pid).mutation(async ({ ctx, input }) => {
      await care.deletePatient(ctx.user.id, input.patientId);
      return { ok: true };
    }),
    share: protectedProcedure
      .input(pid.extend({ mode: z.enum(["enable", "regenerate", "disable"]) }))
      .mutation(({ ctx, input }) => care.setSharing(ctx.user.id, input.patientId, input.mode)),
    overview: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      await care.syncAlerts(patient).catch(e => console.warn("[alerts] sync failed", e));
      const o = await care.patientOverview(patient, 7);
      const alertRows = await care.listAlerts([patient.id], 10);
      return { patient, ...o, alerts: alertRows };
    }),
  }),

  meds: router({
    list: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      const meds = await care.listMedications(patient.id);
      return meds.map(m => ({ ...m, stockInfo: stockInfo(m, patient.timezone) }));
    }),
    create: protectedProcedure.input(pid.extend({ data: medInput })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      return care.createMedication(patient.id, input.data);
    }),
    bulkCreate: protectedProcedure
      .input(pid.extend({ items: z.array(medInput).min(1).max(30) }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const created = [];
        for (const item of input.items) created.push(await care.createMedication(patient.id, item));
        return created;
      }),
    update: protectedProcedure
      .input(pid.extend({ medicationId: z.number().int(), data: medInput.partial() }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        return care.updateMedication(patient.id, input.medicationId, input.data);
      }),
    delete: protectedProcedure.input(pid.extend({ medicationId: z.number().int() })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      await care.deleteMedication(patient.id, input.medicationId);
      return { ok: true };
    }),
    explain: protectedProcedure.input(pid.extend({ medicationId: z.number().int() })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      const med = await care.getMedication(patient.id, input.medicationId);
      try {
        const summary = await explainMedicine(med, patient);
        return care.updateMedication(patient.id, med.id, { aiSummary: summary });
      } catch (e) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: e instanceof Error ? e.message : "AI failed" });
      }
    }),
  }),

  doses: router({
    /** Doses due now across all of the user's patients (for browser reminders). */
    due: protectedProcedure.query(async ({ ctx }) => {
      const ps = await care.listPatients(ctx.user.id);
      const out = [];
      for (const p of ps) {
        const doses = await care.todaySchedule(p);
        for (const d of doses) if (d.status === "due") out.push({ ...d, patientId: p.id, patientName: p.name });
      }
      return out;
    }),
    range: protectedProcedure
      .input(pid.extend({ from: dateStr.optional(), to: dateStr.optional() }))
      .query(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const today = todayIn(patient.timezone);
        return care.dosesForRange(patient, input.from ?? today, input.to ?? today);
      }),
    log: protectedProcedure
      .input(
        pid.extend({
          medicationId: z.number().int(),
          scheduledFor: z.string().datetime({ offset: true }),
          status: z.enum(["taken", "skipped", "clear"]),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const med = await care.getMedication(patient.id, input.medicationId);
        const at = DateTime.fromISO(input.scheduledFor).setZone(patient.timezone);
        const problem = care.slotProblem(patient, med, at);
        if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
        return care.logDose({ patient, medicationId: med.id, scheduledFor: at.toJSDate(), status: input.status });
      }),
  }),

  scans: router({
    upload: protectedProcedure
      .input(
        pid.extend({
          kind: z.enum(["prescription", "medicine"]),
          fileName: z.string().max(200),
          mimeType: z.string(),
          dataBase64: z.string().min(10),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        if (!ALLOWED_MIME.includes(input.mimeType)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Upload a JPG, PNG, WEBP, HEIC image or a PDF" });
        }
        if (input.kind === "medicine" && input.mimeType === "application/pdf") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Medicine scans need a photo, not a PDF" });
        }
        const bytes = Buffer.from(input.dataBase64, "base64");
        if (bytes.length > MAX_UPLOAD_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "File is larger than 12 MB" });
        const ext = input.mimeType === "application/pdf" ? "pdf" : input.mimeType.split("/")[1].replace("jpeg", "jpg");
        const { key, url } = await storagePut(`scans/u${ctx.user.id}/p${patient.id}/${input.kind}-${nanoid(24)}.${ext}`, bytes, input.mimeType);

        let result: unknown = null;
        let error: string | null = null;
        try {
          const signed = await storageGetSignedUrl(key);
          result = input.kind === "prescription" ? await scanPrescription(signed, input.mimeType, patient) : await scanMedicine(signed, patient);
        } catch (e) {
          error = e instanceof Error ? e.message : "The AI could not read this file";
          console.error("[scan] failed", e);
        }
        return care.createScan({
          patientId: patient.id,
          kind: input.kind,
          fileKey: key,
          fileUrl: url,
          mimeType: input.mimeType,
          status: error ? "failed" : "done",
          result,
          error,
        });
      }),
    list: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      return care.listScans(patient.id);
    }),
    get: protectedProcedure.input(pid.extend({ scanId: z.number().int() })).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      const scan = await care.getScan(patient.id, input.scanId);
      const createdMeds = await care.medsFromScan(patient.id, scan.id);
      return { scan, createdMeds };
    }),
    addFromMedicineScan: protectedProcedure
      .input(
        pid.extend({
          scanId: z.number().int(),
          data: medInput.omit({ aiSummary: true, sourceScanId: true }),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const scan = await care.getScan(patient.id, input.scanId);
        if (scan.kind !== "medicine" || !scan.result) throw new TRPCError({ code: "BAD_REQUEST", message: "Not a medicine scan" });
        const r = scan.result as MedicineResult;
        return care.createMedication(patient.id, {
          ...input.data,
          purpose: input.data.purpose ?? (r.purpose?.slice(0, 255) || null),
          aiSummary: medicineSummaryMarkdown(r),
          sourceScanId: scan.id,
        });
      }),
  }),

  assistant: router({
    history: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      return care.chatHistory(patient.id, 60);
    }),
    send: protectedProcedure
      .input(pid.extend({ message: z.string().trim().min(1).max(4000) }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        try {
          return await runAssistant(patient, input.message);
        } catch (e) {
          console.error("[assistant]", e);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The assistant is unavailable right now. Please try again." });
        }
      }),
    clear: protectedProcedure.input(pid).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      await care.clearChat(patient.id);
      return { ok: true };
    }),
  }),

  alerts: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const ps = await care.listPatients(ctx.user.id);
      await Promise.all(ps.map(p => care.syncAlerts(p).catch(() => [])));
      const rows = await care.listAlerts(ps.map(p => p.id), 40);
      const names = new Map(ps.map(p => [p.id, p.name]));
      return rows.map(r => ({ ...r, patientName: names.get(r.patientId) ?? "" }));
    }),
    markRead: protectedProcedure.mutation(async ({ ctx }) => {
      const ps = await care.listPatients(ctx.user.id);
      await care.markAlertsRead(ps.map(p => p.id));
      return { ok: true };
    }),
    pushStatus: protectedProcedure.query(async ({ ctx }) => {
      const isAdmin = ctx.user.role === "admin";
      if (!isAdmin) return { isAdmin, enabled: false, lastRunAt: null as string | null };
      return {
        isAdmin,
        enabled: Boolean(await care.getSetting(ALERTS_TASK_KEY)),
        lastRunAt: await care.getSetting("alerts.lastRunAt"),
      };
    }),
    setPush: adminProcedure.input(z.object({ enabled: z.boolean() })).mutation(async ({ input }) => {
      if (input.enabled) await enableAlertSchedule();
      else await disableAlertSchedule();
      return { enabled: input.enabled };
    }),
  }),

  share: router({
    status: publicProcedure.input(z.object({ token: z.string().min(10).max(48) })).query(async ({ input }) => {
      const patient = await care.getPatientByShareToken(input.token);
      if (!patient) throw new TRPCError({ code: "NOT_FOUND", message: "This status link is invalid or has been turned off" });
      const o = await care.patientOverview(patient, 7);
      return {
        patient: { name: patient.name, timezone: patient.timezone, graceMinutes: patient.graceMinutes },
        today: o.today,
        localNow: DateTime.now().setZone(patient.timezone).toISO(),
        todayDoses: o.todayDoses,
        history: o.history,
        adherence: o.adherence,
        stock: o.stock,
        refillNudges: o.refillNudges,
      };
    }),
  }),
});

export type AppRouter = typeof appRouter;
