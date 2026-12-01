import {
  boolean,
  date,
  numeric as decimal,
  index,
  integer as int,
  jsonb as json,
  pgEnum,
  pgTable as mysqlTable,
  serial,
  text,
  timestamp as pgTimestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

const timestamp = (name: string) => pgTimestamp(name, { withTimezone: true, mode: "date" });
export const roleEnum = pgEnum("role", ["user", "admin"]);
export const scheduleTypeEnum = pgEnum("schedule_type", ["daily", "interval", "weekly", "as_needed"]);
export const doseStatusEnum = pgEnum("dose_status", ["taken", "skipped"]);
export const scanKindEnum = pgEnum("scan_kind", ["prescription", "medicine"]);
export const scanStatusEnum = pgEnum("scan_status", ["done", "failed"]);
export const chatRoleEnum = pgEnum("chat_role", ["user", "assistant"]);
export const alertKindEnum = pgEnum("alert_kind", ["missed_dose", "low_stock"]);

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: serial("id").primaryKey(),
  /** Sign-in email (stored lower-case). */
  email: varchar("email", { length: 320 }).notNull().unique(),
  name: text("name"),
  /** scrypt hash: salt:hash (hex). */
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  role: roleEnum("role").default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export type SafetyFinding = {
  severity: "high" | "moderate" | "low";
  kind: "allergy" | "interaction" | "duplicate" | "condition" | "dose" | "other";
  title: string;
  detail: string;
  medicines: string[];
};
export type SafetyReport = { summary: string; findings: SafetyFinding[]; medicines: string[] };
export type TaperStep = { startDate: string; dosePerIntake: number };

/** A person being cared for. Owned by one app user. */
export const patients = mysqlTable(
  "patients",
  {
    id: serial("id").primaryKey(),
    ownerId: int("ownerId").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    age: int("age"),
    conditions: text("conditions"),
    allergies: text("allergies"),
    notes: text("notes"),
    /** IANA timezone, e.g. "Asia/Kolkata". Dose times are local to this zone. */
    timezone: varchar("timezone", { length: 64 }).notNull().default("UTC"),
    /** Public caregiver status link token. Null = sharing disabled. */
    shareToken: varchar("shareToken", { length: 48 }).unique(),
    /** Minutes after a scheduled time before an unlogged dose counts as missed. */
    graceMinutes: int("graceMinutes").notNull().default(60),
    /** Language code for AI explanations, assistant replies and the status link. */
    language: varchar("language", { length: 10 }).notNull().default("en"),
    /** Invite token for adding caregivers. Null = invites off. */
    inviteToken: varchar("inviteToken", { length: 48 }).unique(),
    /** Latest AI safety review of the active medicines. */
    safetyReport: json("safetyReport").$type<SafetyReport>(),
    safetyCheckedAt: timestamp("safetyCheckedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  t => [index("patients_owner_idx").on(t.ownerId)]
);

export type Patient = typeof patients.$inferSelect;
export type InsertPatient = typeof patients.$inferInsert;

export const medications = mysqlTable(
  "medications",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    strength: varchar("strength", { length: 80 }),
    form: varchar("form", { length: 40 }),
    /** Units per intake, e.g. 1 tablet, 0.5 tablet, 5 (ml). */
    dosePerIntake: decimal("dosePerIntake", { precision: 8, scale: 2 }).notNull().default("1"),
    doseUnit: varchar("doseUnit", { length: 30 }).notNull().default("tablet"),
    /** Local "HH:MM" times, sorted. */
    times: json("times").$type<string[]>().notNull(),
    /** daily | every N days | chosen weekdays | as needed (PRN). */
    scheduleType: scheduleTypeEnum("scheduleType").notNull().default("daily"),
    /** For interval schedules: repeat every N days counted from startDate (or creation). */
    intervalDays: int("intervalDays").notNull().default(1),
    /** For weekly schedules: ISO weekdays 1=Mon..7=Sun. */
    weekdays: json("weekdays").$type<number[]>(),
    /** Tapering: dose amount changes from each step's startDate. */
    taperSteps: json("taperSteps").$type<TaperStep[]>(),
    /** For as-needed medicines: maximum doses per day. */
    maxPerDay: int("maxPerDay"),
    /** Units added by one-tap "Refilled". */
    packSize: decimal("packSize", { precision: 10, scale: 2 }),
    instructions: varchar("instructions", { length: 255 }),
    purpose: varchar("purpose", { length: 255 }),
    /** AI plain-language explanation (markdown). */
    aiSummary: text("aiSummary"),
    startDate: date("startDate", { mode: "string" }),
    endDate: date("endDate", { mode: "string" }),
    /** Units on hand. */
    stockQuantity: decimal("stockQuantity", { precision: 10, scale: 2 }).notNull().default("0"),
    /** Nudge when days of supply left <= this value. */
    refillThresholdDays: int("refillThresholdDays").notNull().default(5),
    active: boolean("active").notNull().default(true),
    sourceScanId: int("sourceScanId"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  t => [index("meds_patient_idx").on(t.patientId)]
);

export type Medication = typeof medications.$inferSelect;
export type InsertMedication = typeof medications.$inferInsert;

/** A logged dose. Missed doses are derived (no row) unless explicitly recorded. */
export const doseLogs = mysqlTable(
  "dose_logs",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    medicationId: int("medicationId").notNull(),
    /** UTC instant of the scheduled dose. */
    scheduledFor: timestamp("scheduledFor").notNull(),
    status: doseStatusEnum("status").notNull(),
    loggedAt: timestamp("loggedAt").defaultNow().notNull(),
    /** Stock units deducted when logged as taken (for reversal). */
    stockDeducted: decimal("stockDeducted", { precision: 8, scale: 2 }).notNull().default("0"),
    source: varchar("source", { length: 20 }).notNull().default("app"),
    loggedByUserId: int("loggedByUserId"),
    loggedByName: varchar("loggedByName", { length: 120 }),
  },
  t => [
    uniqueIndex("dose_unique").on(t.medicationId, t.scheduledFor),
    index("dose_patient_idx").on(t.patientId, t.scheduledFor),
  ]
);

export type DoseLog = typeof doseLogs.$inferSelect;

export const scans = mysqlTable(
  "scans",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    kind: scanKindEnum("kind").notNull(),
    fileKey: varchar("fileKey", { length: 255 }).notNull(),
    fileUrl: varchar("fileUrl", { length: 512 }).notNull(),
    mimeType: varchar("mimeType", { length: 80 }).notNull(),
    status: scanStatusEnum("status").notNull(),
    result: json("result"),
    error: text("error"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("scans_patient_idx").on(t.patientId)]
);

export type Scan = typeof scans.$inferSelect;

export const chatMessages = mysqlTable(
  "chat_messages",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    role: chatRoleEnum("role").notNull(),
    content: text("content").notNull(),
    /** Actions the agent performed for this reply. */
    actions: json("actions").$type<{ tool: string; summary: string }[]>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("chat_patient_idx").on(t.patientId)]
);

export type ChatMessage = typeof chatMessages.$inferSelect;

/** Caregiver alerts (missed dose / low stock). dedupeKey prevents repeats. */
export const alerts = mysqlTable(
  "alerts",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    kind: alertKindEnum("kind").notNull(),
    dedupeKey: varchar("dedupeKey", { length: 160 }).notNull().unique(),
    title: varchar("title", { length: 255 }).notNull(),
    message: text("message").notNull(),
    notified: boolean("notified").notNull().default(false),
    /** Sent as web push to caregivers' devices. */
    pushed: boolean("pushed").notNull().default(false),
    readAt: timestamp("readAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("alerts_patient_idx").on(t.patientId, t.createdAt)]
);

export type Alert = typeof alerts.$inferSelect;

/** Small key/value table for app-level settings (e.g. heartbeat task id). */
export const appSettings = mysqlTable("app_settings", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: text("value"),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
});

/** Additional caregivers who share a patient (the owner is patients.ownerId). */
export const patientMembers = mysqlTable(
  "patient_members",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    userId: int("userId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [uniqueIndex("member_unique").on(t.patientId, t.userId), index("member_user_idx").on(t.userId)]
);

/** Browser push subscriptions per user device. */
export const pushSubscriptions = mysqlTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: int("userId").notNull(),
    endpoint: varchar("endpoint", { length: 700 }).notNull(),
    p256dh: varchar("p256dh", { length: 200 }).notNull(),
    auth: varchar("auth", { length: 100 }).notNull(),
    userAgent: varchar("userAgent", { length: 255 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [uniqueIndex("push_endpoint_unique").on(t.endpoint), index("push_user_idx").on(t.userId)]
);

/** Per-dose reminder state: push dedupe and snooze. */
export const doseReminders = mysqlTable(
  "dose_reminders",
  {
    id: serial("id").primaryKey(),
    medicationId: int("medicationId").notNull(),
    scheduledFor: timestamp("scheduledFor").notNull(),
    snoozedUntil: timestamp("snoozedUntil"),
    lastPushedAt: timestamp("lastPushedAt"),
  },
  t => [uniqueIndex("reminder_unique").on(t.medicationId, t.scheduledFor)]
);

/** A caregiver's acknowledgement of a missed dose, left from the status link. */
export const acknowledgements = mysqlTable(
  "acknowledgements",
  {
    id: serial("id").primaryKey(),
    patientId: int("patientId").notNull(),
    medicationId: int("medicationId").notNull(),
    scheduledFor: timestamp("scheduledFor").notNull(),
    name: varchar("name", { length: 60 }).notNull(),
    note: varchar("note", { length: 280 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [uniqueIndex("ack_unique").on(t.medicationId, t.scheduledFor), index("ack_patient_idx").on(t.patientId)]
);

/** Uploaded scan files (stored in the database as base64; keys are unguessable). */
export const files = mysqlTable("files", {
  key: varchar("key", { length: 255 }).primaryKey(),
  mimeType: varchar("mimeType", { length: 80 }).notNull(),
  data: text("data").notNull(),
  size: int("size").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Wellness context is opt-in and private to the patient's authenticated caregivers. */
export const wellnessProfiles = mysqlTable("wellness_profiles", {
  patientId: int("patientId").primaryKey().references(() => patients.id, { onDelete: "cascade" }),
  consent: boolean("consent").notNull().default(false),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
});
export const wellnessMemories = mysqlTable("wellness_memories", {
  id: serial("id").primaryKey(),
  patientId: int("patientId").notNull().references(() => patients.id, { onDelete: "cascade" }),
  category: varchar("category", { length: 32 }).$type<import("../shared/wellness.js").MemoryInput["category"]>().notNull(),
  content: text("content").notNull(),
  source: varchar("source", { length: 20 }).$type<import("../shared/wellness.js").MemoryInput["source"]>().notNull(),
  version: int("version").notNull().default(1),
  createdByUserId: int("createdByUserId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
}, t => [index("wellness_memory_patient_idx").on(t.patientId)]);
export const wellnessCheckIns = mysqlTable("wellness_check_ins", {
  id: serial("id").primaryKey(),
  patientId: int("patientId").notNull().references(() => patients.id, { onDelete: "cascade" }),
  note: text("note").notNull(),
  feeling: varchar("feeling", { length: 16 }).$type<import("../shared/wellness.js").CheckInInput["feeling"]>().notNull(),
  activityMinutes: int("activityMinutes"),
  createdByUserId: int("createdByUserId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [index("wellness_checkin_patient_idx").on(t.patientId, t.createdAt)]);
export const wellnessPlans = mysqlTable("wellness_plans", {
  id: serial("id").primaryKey(),
  patientId: int("patientId").notNull().references(() => patients.id, { onDelete: "cascade" }),
  inputHash: varchar("inputHash", { length: 64 }).notNull(),
  plan: json("plan").$type<import("../shared/wellness.js").WellnessPlan>().notNull(),
  mode: varchar("mode", { length: 12 }).$type<"ai" | "guided">().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [index("wellness_plan_patient_idx").on(t.patientId, t.createdAt)]);
export const wellnessFeedback = mysqlTable("wellness_feedback", {
  id: serial("id").primaryKey(),
  patientId: int("patientId").notNull().references(() => patients.id, { onDelete: "cascade" }),
  planId: int("planId").notNull().references(() => wellnessPlans.id, { onDelete: "cascade" }),
  suggestionId: varchar("suggestionId", { length: 64 }).notNull(),
  userId: int("userId").notNull(),
  rating: varchar("rating", { length: 20 }).$type<"helpful" | "not_suitable">().notNull(),
  reason: text("reason"),
  createdAt: timestamp("createdAt").defaultNow().$onUpdate(() => new Date()).notNull(),
}, t => [uniqueIndex("wellness_feedback_unique").on(t.planId, t.suggestionId, t.userId), index("wellness_feedback_patient_idx").on(t.patientId)]);
