import { nanoid } from "nanoid";
import { COOKIE_NAME } from "../shared/const.js";
import { TRPCError } from "@trpc/server";
import { DateTime } from "luxon";
import { z } from "zod";
import { LANGUAGE_CODES } from "../shared/languages.js";
import { getSessionCookieOptions } from "./_core/cookies.js";
import { hashPassword, SESSION_MAX_AGE_MS, signSession, verifyPassword } from "./_core/auth.js";
import type { TrpcContext } from "./_core/context.js";
import { createUser, getUserByEmail, touchSignIn } from "./db.js";
import type { User } from "../drizzle/schema.js";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc.js";
import { explainMedicine, medicineSummaryMarkdown, scanMedicine, scanPrescription, type MedicineResult } from "./ai.js";
import { runAssistant } from "./agent.js";
import * as care from "./care.js";
import { describeSchedule, isValidTimezone, stockInfo, todayIn } from "./lib/schedule.js";
import { getVapid, sendPush } from "./push.js";
import { buildReport } from "./report.js";
import { previewSafety, refreshSafety, runSafety } from "./safety.js";
import { storageGetSignedUrl, storagePut } from "./storage.js";
import { transcribe } from "./voice.js";
import { wellnessRouter } from "./wellnessRouter.js";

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
  language: z.enum(LANGUAGE_CODES).optional(),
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
  scheduleType: z.enum(["daily", "interval", "weekly", "as_needed"]).optional(),
  intervalDays: z.number().int().min(1).max(90).optional(),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7).nullable().optional(),
  taperSteps: z
    .array(z.object({ startDate: dateStr, dosePerIntake: z.number().min(0).max(1000) }))
    .max(20)
    .nullable()
    .optional(),
  maxPerDay: z.number().int().min(1).max(24).nullable().optional(),
  packSize: z.number().positive().max(100000).nullable().optional(),
});

type MedData = z.infer<typeof medInput>;

/** Reject schedule shapes that would never produce a dose. */
function checkSchedule(m: Partial<MedData>) {
  if (m.scheduleType === "weekly" && m.weekdays !== undefined && !(m.weekdays ?? []).length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Choose at least one weekday" });
  }
  if (m.scheduleType && m.scheduleType !== "as_needed" && m.times !== undefined && !m.times.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Add at least one dose time" });
  }
}

const pid = z.object({ patientId: z.number().int() });
type Ctx = { user: { id: number; name: string | null } };

/** Patient the caller owns or helps care for. */
async function ownedPatient(ctx: Ctx, patientId: number) {
  return care.getPatientFor(ctx.user.id, patientId);
}
async function ownerOnly(ctx: Ctx, patientId: number) {
  const p = await ownedPatient(ctx, patientId);
  if (p.role !== "owner") throw new TRPCError({ code: "FORBIDDEN", message: "Only the person who created this profile can do that" });
  return p;
}
const by = (ctx: Ctx) => ({ userId: ctx.user.id, name: ctx.user.name ?? null });

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];

/** First name only for public pages. */
const firstName = (n: string | null) => (n ? n.trim().split(/\s+/)[0] : null);

function publicUser(u: User | null) {
  if (!u) return null;
  const { passwordHash: _ph, ...rest } = u;
  return rest;
}
async function setSessionCookie(ctx: TrpcContext, userId: number) {
  const token = await signSession(userId);
  ctx.res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(ctx.req), maxAge: SESSION_MAX_AGE_MS });
}

export const appRouter = router({
  wellness: wellnessRouter,
  auth: router({
    me: publicProcedure.query(({ ctx }) => publicUser(ctx.user)),
    signup: publicProcedure
      .input(z.object({ email: z.string().email().max(320), password: z.string().min(8).max(200), name: z.string().trim().min(1).max(120) }))
      .mutation(async ({ ctx, input }) => {
        const email = input.email.trim().toLowerCase();
        if (await getUserByEmail(email)) throw new TRPCError({ code: "CONFLICT", message: "An account with this email already exists. Please sign in." });
        const user = await createUser(email, input.name, await hashPassword(input.password));
        await setSessionCookie(ctx, user.id);
        return publicUser(user);
      }),
    login: publicProcedure
      .input(z.object({ email: z.string().email(), password: z.string().min(1).max(200) }))
      .mutation(async ({ ctx, input }) => {
        const user = await getUserByEmail(input.email.trim().toLowerCase());
        if (!user || !user.passwordHash || !(await verifyPassword(input.password, user.passwordHash))) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Wrong email or password." });
        }
        await touchSignIn(user.id);
        await setSessionCookie(ctx, user.id);
        return publicUser(user);
      }),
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
          const t = o.todayDoses.filter(d => !d.prn);
          return {
            ...p,
            role: p.ownerId === ctx.user.id ? ("owner" as const) : ("caregiver" as const),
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
    update: protectedProcedure.input(pid.extend({ data: patientInput.partial() })).mutation(async ({ ctx, input }) => {
      const before = await ownedPatient(ctx, input.patientId);
      const updated = await care.updatePatient(ctx.user.id, input.patientId, input.data);
      const d = input.data;
      if ((d.allergies !== undefined && d.allergies !== before.allergies) || (d.conditions !== undefined && d.conditions !== before.conditions) || (d.language && d.language !== before.language)) {
        refreshSafety(updated);
      }
      return updated;
    }),
    delete: protectedProcedure.input(pid).mutation(async ({ ctx, input }) => {
      await ownerOnly(ctx, input.patientId);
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
    report: protectedProcedure
      .input(pid.extend({ days: z.number().int().min(7).max(90).optional() }))
      .query(async ({ ctx, input }) => buildReport(await ownedPatient(ctx, input.patientId), input.days ?? 30)),
  }),

  members: router({
    list: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      return {
        role: patient.role,
        inviteToken: patient.role === "owner" ? patient.inviteToken : null,
        members: await care.listMembers(patient),
      };
    }),
    invite: protectedProcedure
      .input(pid.extend({ mode: z.enum(["enable", "regenerate", "disable"]) }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownerOnly(ctx, input.patientId);
        return { inviteToken: await care.setInvite(patient.id, input.mode) };
      }),
    invitePreview: publicProcedure.input(z.object({ token: z.string().min(10).max(48) })).query(async ({ input }) => {
      const patient = await care.getPatientByInvite(input.token);
      if (!patient) throw new TRPCError({ code: "NOT_FOUND", message: "This invite link is invalid or has been turned off" });
      const owner = await care.getUser(patient.ownerId);
      return { patientName: patient.name, invitedBy: firstName(owner?.name ?? null) };
    }),
    join: protectedProcedure.input(z.object({ token: z.string().min(10).max(48) })).mutation(async ({ ctx, input }) => {
      const patient = await care.getPatientByInvite(input.token);
      if (!patient) throw new TRPCError({ code: "NOT_FOUND", message: "This invite link is invalid or has been turned off" });
      await care.addMember(patient, ctx.user.id);
      return { patientId: patient.id };
    }),
    remove: protectedProcedure.input(pid.extend({ userId: z.number().int() })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      const self = input.userId === ctx.user.id;
      if (!self && patient.role !== "owner") throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner can remove caregivers" });
      if (input.userId === patient.ownerId) throw new TRPCError({ code: "BAD_REQUEST", message: "The owner can't be removed" });
      await care.removeMember(patient.id, input.userId);
      return { ok: true, left: self };
    }),
  }),

  meds: router({
    list: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      const meds = await care.listMedications(patient.id);
      return meds.map(m => ({ ...m, stockInfo: stockInfo(m, patient.timezone), scheduleText: describeSchedule(m) }));
    }),
    create: protectedProcedure.input(pid.extend({ data: medInput })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      checkSchedule(input.data);
      const med = await care.createMedication(patient.id, input.data);
      refreshSafety(patient);
      return med;
    }),
    bulkCreate: protectedProcedure
      .input(pid.extend({ items: z.array(medInput).min(1).max(30) }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        input.items.forEach(checkSchedule);
        const created = [];
        for (const item of input.items) created.push(await care.createMedication(patient.id, item));
        refreshSafety(patient);
        return created;
      }),
    update: protectedProcedure
      .input(pid.extend({ medicationId: z.number().int(), data: medInput.partial() }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        checkSchedule(input.data);
        const med = await care.updateMedication(patient.id, input.medicationId, input.data);
        const d = input.data;
        if (d.name !== undefined || d.strength !== undefined || d.active !== undefined || d.dosePerIntake !== undefined || d.taperSteps !== undefined) {
          refreshSafety(patient);
        }
        return med;
      }),
    delete: protectedProcedure.input(pid.extend({ medicationId: z.number().int() })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      await care.deleteMedication(patient.id, input.medicationId);
      refreshSafety(patient);
      return { ok: true };
    }),
    /** One-tap refill: adds `quantity`, or the medicine's pack size. */
    refill: protectedProcedure
      .input(pid.extend({ medicationId: z.number().int(), quantity: z.number().positive().max(100000).optional() }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const med = await care.getMedication(patient.id, input.medicationId);
        const qty = input.quantity ?? (med.packSize ? Number(med.packSize) : 0);
        if (!qty) throw new TRPCError({ code: "BAD_REQUEST", message: "Set a pack size or enter how many you added" });
        const updated = await care.refillMedication(patient.id, med.id, qty);
        return { added: qty, medication: updated, stockInfo: stockInfo(updated, patient.timezone) };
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

  safety: router({
    get: protectedProcedure.input(pid).query(async ({ ctx, input }) => {
      const p = await ownedPatient(ctx, input.patientId);
      return { report: p.safetyReport ?? null, checkedAt: p.safetyCheckedAt?.toISOString() ?? null };
    }),
    check: protectedProcedure.input(pid).mutation(async ({ ctx, input }) => {
      const p = await ownedPatient(ctx, input.patientId);
      try {
        return { report: await runSafety(p), checkedAt: new Date().toISOString() };
      } catch (e) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The safety check is unavailable right now. Please try again." });
      }
    }),
    /** Check medicines before they're added (e.g. from a scanned prescription). */
    preview: protectedProcedure
      .input(
        pid.extend({
          candidates: z
            .array(z.object({ name: z.string().max(160), strength: z.string().max(80).nullable().optional(), dose: z.string().max(80).nullable().optional(), schedule: z.string().max(160).nullable().optional() }))
            .min(1)
            .max(30),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const p = await ownedPatient(ctx, input.patientId);
        try {
          return await previewSafety(p, input.candidates);
        } catch {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The safety check is unavailable right now." });
        }
      }),
  }),

  doses: router({
    /** Doses due now across all of the user's patients (for in-app reminders). Snoozed doses are left out. */
    due: protectedProcedure.query(async ({ ctx }) => {
      const ps = await care.listPatients(ctx.user.id);
      const out = [];
      for (const p of ps) {
        const doses = await care.todaySchedule(p);
        for (const d of doses) if (d.status === "due" && !d.prn && !d.snoozedUntil) out.push({ ...d, patientId: p.id, patientName: p.name });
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
        if (med.scheduleType === "as_needed" && input.status === "clear") return care.clearAsNeeded(patient, med, at.toJSDate());
        const problem = care.slotProblem(patient, med, at);
        if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
        return care.logDose({ patient, medicationId: med.id, scheduledFor: at.toJSDate(), status: input.status, by: by(ctx) });
      }),
    /** Record an as-needed dose taken now. */
    logAsNeeded: protectedProcedure.input(pid.extend({ medicationId: z.number().int() })).mutation(async ({ ctx, input }) => {
      const patient = await ownedPatient(ctx, input.patientId);
      const med = await care.getMedication(patient.id, input.medicationId);
      return care.logAsNeeded(patient, med, by(ctx));
    }),
    snooze: protectedProcedure
      .input(pid.extend({ medicationId: z.number().int(), scheduledFor: z.string().datetime({ offset: true }), minutes: z.number().int().min(5).max(120).default(15) }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const med = await care.getMedication(patient.id, input.medicationId);
        const until = await care.snoozeDose(med.id, new Date(input.scheduledFor), input.minutes);
        return { snoozedUntil: until.toISOString() };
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
        checkSchedule(input.data);
        const r = scan.result as MedicineResult;
        const med = await care.createMedication(patient.id, {
          ...input.data,
          purpose: input.data.purpose ?? (r.purpose?.slice(0, 255) || null),
          aiSummary: medicineSummaryMarkdown(r),
          sourceScanId: scan.id,
        });
        refreshSafety(patient);
        return med;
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
          return await runAssistant(patient, input.message, by(ctx));
        } catch (e) {
          console.error("[assistant]", e);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The assistant is unavailable right now. Please try again." });
        }
      }),
    /** Transcribe a voice message (base64 audio, up to ~1 minute). */
    transcribe: protectedProcedure
      .input(pid.extend({ audioBase64: z.string().min(10), mimeType: z.string().max(80) }))
      .mutation(async ({ ctx, input }) => {
        const patient = await ownedPatient(ctx, input.patientId);
        const audio = Buffer.from(input.audioBase64, "base64");
        if (audio.length > 3.2 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "Recording is too long. Keep it under 1 minute." });
        if (!/^audio\/|^video\/webm|^video\/mp4/.test(input.mimeType)) throw new TRPCError({ code: "BAD_REQUEST", message: "Unsupported audio format" });
        try {
          const r = await transcribe(audio, input.mimeType, patient.language === "en" ? undefined : patient.language);
          if (!r.text) throw new Error("I didn't catch anything. Please try again a little closer to the mic.");
          return r;
        } catch (e) {
          throw new TRPCError({ code: "BAD_REQUEST", message: e instanceof Error ? e.message : "Transcription failed" });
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
        enabled: true,
        lastRunAt: await care.getSetting("alerts.lastRunAt"),
      };
    }),
    // Background checks run from the /api/cron/sweep route on Vercel; kept for client compatibility.
    setPush: adminProcedure.input(z.object({ enabled: z.boolean() })).mutation(async () => ({ enabled: true })),
  }),

  push: router({
    publicKey: publicProcedure.query(async () => ({ publicKey: (await getVapid()).publicKey })),
    subscribe: protectedProcedure
      .input(
        z.object({
          endpoint: z.string().url().max(700),
          keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
          userAgent: z.string().max(255).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await care.savePushSubscription(ctx.user.id, { endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent });
        return { ok: true };
      }),
    unsubscribe: protectedProcedure.input(z.object({ endpoint: z.string().max(700) })).mutation(async ({ ctx, input }) => {
      await care.deletePushSubscription(input.endpoint, ctx.user.id);
      return { ok: true };
    }),
    devices: protectedProcedure.query(async ({ ctx }) => {
      const subs = await care.pushSubscriptionsFor([ctx.user.id]);
      return subs.map(s => ({ endpoint: s.endpoint, userAgent: s.userAgent, createdAt: s.createdAt }));
    }),
    test: protectedProcedure.mutation(async ({ ctx }) => {
      const sent = await sendPush([ctx.user.id], () => ({
        title: "CareCycle reminders are on",
        body: "Dose reminders will arrive here even when CareCycle is closed.",
        tag: "carecycle-test",
        url: "/settings",
      }));
      return { sent };
    }),
  }),

  share: router({
    status: publicProcedure.input(z.object({ token: z.string().min(10).max(48) })).query(async ({ input }) => {
      const patient = await care.getPatientByShareToken(input.token);
      if (!patient) throw new TRPCError({ code: "NOT_FOUND", message: "This status link is invalid or has been turned off" });
      const o = await care.patientOverview(patient, 7);
      const pub = <T extends { loggedBy: string | null }>(d: T) => ({ ...d, loggedBy: firstName(d.loggedBy) });
      return {
        patient: { name: patient.name, timezone: patient.timezone, graceMinutes: patient.graceMinutes, language: patient.language },
        today: o.today,
        localNow: DateTime.now().setZone(patient.timezone).toISO(),
        todayDoses: o.todayDoses.map(pub),
        history: o.history.map(pub),
        adherence: o.adherence,
        stock: o.stock,
        refillNudges: o.refillNudges,
      };
    }),
    /** A caregiver says they're handling a missed dose. */
    acknowledge: publicProcedure
      .input(
        z.object({
          token: z.string().min(10).max(48),
          medicationId: z.number().int(),
          scheduledFor: z.string().datetime({ offset: true }),
          name: z.string().trim().min(1).max(60),
          note: z.string().trim().max(280).optional(),
        })
      )
      .mutation(async ({ input }) => {
        const patient = await care.getPatientByShareToken(input.token);
        if (!patient) throw new TRPCError({ code: "NOT_FOUND", message: "This status link is invalid or has been turned off" });
        const tz = patient.timezone;
        const today = todayIn(tz);
        const from = DateTime.fromISO(today, { zone: tz }).minus({ days: 6 }).toISODate()!;
        const at = new Date(input.scheduledFor).getTime();
        const dose = (await care.dosesForRange(patient, from, today)).find(
          d => d.medicationId === input.medicationId && Math.abs(new Date(d.scheduledFor).getTime() - at) < 30000
        );
        if (!dose || dose.status !== "missed") throw new TRPCError({ code: "BAD_REQUEST", message: "Only missed doses can be acknowledged" });
        await care.acknowledgeDose(patient, dose.medicationId, new Date(dose.scheduledFor), input.name, input.note || null);
        const members = await care.memberUserIds(patient);
        sendPush(members, () => ({
          title: `${input.name} is handling ${patient.name}'s missed ${dose.medicationName}`,
          body: input.note || `Dose scheduled ${DateTime.fromISO(dose.scheduledFor).setZone(tz).toFormat("ccc h:mm a")}`,
          tag: `ack-${dose.medicationId}-${dose.scheduledFor}`,
          url: `/p/${patient.id}`,
        })).catch(() => 0);
        return { ok: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
