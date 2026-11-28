CREATE TYPE "public"."alert_kind" AS ENUM('missed_dose', 'low_stock');--> statement-breakpoint
CREATE TYPE "public"."chat_role" AS ENUM('user', 'assistant');--> statement-breakpoint
CREATE TYPE "public"."dose_status" AS ENUM('taken', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "public"."scan_kind" AS ENUM('prescription', 'medicine');--> statement-breakpoint
CREATE TYPE "public"."scan_status" AS ENUM('done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."schedule_type" AS ENUM('daily', 'interval', 'weekly', 'as_needed');--> statement-breakpoint
CREATE TABLE "acknowledgements" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"medicationId" integer NOT NULL,
	"scheduledFor" timestamp with time zone NOT NULL,
	"name" varchar(60) NOT NULL,
	"note" varchar(280),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"kind" "alert_kind" NOT NULL,
	"dedupeKey" varchar(160) NOT NULL,
	"title" varchar(255) NOT NULL,
	"message" text NOT NULL,
	"notified" boolean DEFAULT false NOT NULL,
	"pushed" boolean DEFAULT false NOT NULL,
	"readAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alerts_dedupeKey_unique" UNIQUE("dedupeKey")
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"value" text,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"role" "chat_role" NOT NULL,
	"content" text NOT NULL,
	"actions" jsonb,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dose_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"medicationId" integer NOT NULL,
	"scheduledFor" timestamp with time zone NOT NULL,
	"status" "dose_status" NOT NULL,
	"loggedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"stockDeducted" numeric(8, 2) DEFAULT '0' NOT NULL,
	"source" varchar(20) DEFAULT 'app' NOT NULL,
	"loggedByUserId" integer,
	"loggedByName" varchar(120)
);
--> statement-breakpoint
CREATE TABLE "dose_reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"medicationId" integer NOT NULL,
	"scheduledFor" timestamp with time zone NOT NULL,
	"snoozedUntil" timestamp with time zone,
	"lastPushedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "files" (
	"key" varchar(255) PRIMARY KEY NOT NULL,
	"mimeType" varchar(80) NOT NULL,
	"data" text NOT NULL,
	"size" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medications" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"name" varchar(160) NOT NULL,
	"strength" varchar(80),
	"form" varchar(40),
	"dosePerIntake" numeric(8, 2) DEFAULT '1' NOT NULL,
	"doseUnit" varchar(30) DEFAULT 'tablet' NOT NULL,
	"times" jsonb NOT NULL,
	"scheduleType" "schedule_type" DEFAULT 'daily' NOT NULL,
	"intervalDays" integer DEFAULT 1 NOT NULL,
	"weekdays" jsonb,
	"taperSteps" jsonb,
	"maxPerDay" integer,
	"packSize" numeric(10, 2),
	"instructions" varchar(255),
	"purpose" varchar(255),
	"aiSummary" text,
	"startDate" date,
	"endDate" date,
	"stockQuantity" numeric(10, 2) DEFAULT '0' NOT NULL,
	"refillThresholdDays" integer DEFAULT 5 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sourceScanId" integer,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"userId" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerId" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"age" integer,
	"conditions" text,
	"allergies" text,
	"notes" text,
	"timezone" varchar(64) DEFAULT 'UTC' NOT NULL,
	"shareToken" varchar(48),
	"graceMinutes" integer DEFAULT 60 NOT NULL,
	"language" varchar(10) DEFAULT 'en' NOT NULL,
	"inviteToken" varchar(48),
	"safetyReport" jsonb,
	"safetyCheckedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patients_shareToken_unique" UNIQUE("shareToken"),
	CONSTRAINT "patients_inviteToken_unique" UNIQUE("inviteToken")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"endpoint" varchar(700) NOT NULL,
	"p256dh" varchar(200) NOT NULL,
	"auth" varchar(100) NOT NULL,
	"userAgent" varchar(255),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"kind" "scan_kind" NOT NULL,
	"fileKey" varchar(255) NOT NULL,
	"fileUrl" varchar(512) NOT NULL,
	"mimeType" varchar(80) NOT NULL,
	"status" "scan_status" NOT NULL,
	"result" jsonb,
	"error" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" varchar(320) NOT NULL,
	"name" text,
	"passwordHash" varchar(255) NOT NULL,
	"role" "role" DEFAULT 'user' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ack_unique" ON "acknowledgements" USING btree ("medicationId","scheduledFor");--> statement-breakpoint
CREATE INDEX "ack_patient_idx" ON "acknowledgements" USING btree ("patientId");--> statement-breakpoint
CREATE INDEX "alerts_patient_idx" ON "alerts" USING btree ("patientId","createdAt");--> statement-breakpoint
CREATE INDEX "chat_patient_idx" ON "chat_messages" USING btree ("patientId");--> statement-breakpoint
CREATE UNIQUE INDEX "dose_unique" ON "dose_logs" USING btree ("medicationId","scheduledFor");--> statement-breakpoint
CREATE INDEX "dose_patient_idx" ON "dose_logs" USING btree ("patientId","scheduledFor");--> statement-breakpoint
CREATE UNIQUE INDEX "reminder_unique" ON "dose_reminders" USING btree ("medicationId","scheduledFor");--> statement-breakpoint
CREATE INDEX "meds_patient_idx" ON "medications" USING btree ("patientId");--> statement-breakpoint
CREATE UNIQUE INDEX "member_unique" ON "patient_members" USING btree ("patientId","userId");--> statement-breakpoint
CREATE INDEX "member_user_idx" ON "patient_members" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "patients_owner_idx" ON "patients" USING btree ("ownerId");--> statement-breakpoint
CREATE UNIQUE INDEX "push_endpoint_unique" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_user_idx" ON "push_subscriptions" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "scans_patient_idx" ON "scans" USING btree ("patientId");