import {
  boolean,
  date,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** A person being cared for. Owned by one app user. */
export const patients = mysqlTable(
  "patients",
  {
    id: int("id").autoincrement().primaryKey(),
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
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => [index("patients_owner_idx").on(t.ownerId)]
);

export type Patient = typeof patients.$inferSelect;
export type InsertPatient = typeof patients.$inferInsert;

export const medications = mysqlTable(
  "medications",
  {
    id: int("id").autoincrement().primaryKey(),
    patientId: int("patientId").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    strength: varchar("strength", { length: 80 }),
    form: varchar("form", { length: 40 }),
    /** Units per intake, e.g. 1 tablet, 0.5 tablet, 5 (ml). */
    dosePerIntake: decimal("dosePerIntake", { precision: 8, scale: 2 }).notNull().default("1"),
    doseUnit: varchar("doseUnit", { length: 30 }).notNull().default("tablet"),
    /** Local "HH:MM" times, sorted. */
    times: json("times").$type<string[]>().notNull(),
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
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => [index("meds_patient_idx").on(t.patientId)]
);

export type Medication = typeof medications.$inferSelect;
export type InsertMedication = typeof medications.$inferInsert;

/** A logged dose. Missed doses are derived (no row) unless explicitly recorded. */
export const doseLogs = mysqlTable(
  "dose_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    patientId: int("patientId").notNull(),
    medicationId: int("medicationId").notNull(),
    /** UTC instant of the scheduled dose. */
    scheduledFor: timestamp("scheduledFor").notNull(),
    status: mysqlEnum("status", ["taken", "skipped"]).notNull(),
    loggedAt: timestamp("loggedAt").defaultNow().notNull(),
    /** Stock units deducted when logged as taken (for reversal). */
    stockDeducted: decimal("stockDeducted", { precision: 8, scale: 2 }).notNull().default("0"),
    source: varchar("source", { length: 20 }).notNull().default("app"),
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
    id: int("id").autoincrement().primaryKey(),
    patientId: int("patientId").notNull(),
    kind: mysqlEnum("kind", ["prescription", "medicine"]).notNull(),
    fileKey: varchar("fileKey", { length: 255 }).notNull(),
    fileUrl: varchar("fileUrl", { length: 512 }).notNull(),
    mimeType: varchar("mimeType", { length: 80 }).notNull(),
    status: mysqlEnum("status", ["done", "failed"]).notNull(),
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
    id: int("id").autoincrement().primaryKey(),
    patientId: int("patientId").notNull(),
    role: mysqlEnum("role", ["user", "assistant"]).notNull(),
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
    id: int("id").autoincrement().primaryKey(),
    patientId: int("patientId").notNull(),
    kind: mysqlEnum("kind", ["missed_dose", "low_stock"]).notNull(),
    dedupeKey: varchar("dedupeKey", { length: 160 }).notNull().unique(),
    title: varchar("title", { length: 255 }).notNull(),
    message: text("message").notNull(),
    notified: boolean("notified").notNull().default(false),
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
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
