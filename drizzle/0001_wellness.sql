CREATE TABLE "wellness_check_ins" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"note" text NOT NULL,
	"feeling" varchar(16) NOT NULL,
	"activityMinutes" integer,
	"createdByUserId" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wellness_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"planId" integer NOT NULL,
	"suggestionId" varchar(64) NOT NULL,
	"userId" integer NOT NULL,
	"rating" varchar(20) NOT NULL,
	"reason" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wellness_memories" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"category" varchar(32) NOT NULL,
	"content" text NOT NULL,
	"source" varchar(20) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"createdByUserId" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wellness_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"inputHash" varchar(64) NOT NULL,
	"plan" jsonb NOT NULL,
	"mode" varchar(12) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wellness_profiles" (
	"patientId" integer PRIMARY KEY NOT NULL,
	"consent" boolean DEFAULT false NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wellness_check_ins" ADD CONSTRAINT "wellness_check_ins_patientId_patients_id_fk" FOREIGN KEY ("patientId") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_feedback" ADD CONSTRAINT "wellness_feedback_patientId_patients_id_fk" FOREIGN KEY ("patientId") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_feedback" ADD CONSTRAINT "wellness_feedback_planId_wellness_plans_id_fk" FOREIGN KEY ("planId") REFERENCES "public"."wellness_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_memories" ADD CONSTRAINT "wellness_memories_patientId_patients_id_fk" FOREIGN KEY ("patientId") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_plans" ADD CONSTRAINT "wellness_plans_patientId_patients_id_fk" FOREIGN KEY ("patientId") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_profiles" ADD CONSTRAINT "wellness_profiles_patientId_patients_id_fk" FOREIGN KEY ("patientId") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wellness_checkin_patient_idx" ON "wellness_check_ins" USING btree ("patientId","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "wellness_feedback_unique" ON "wellness_feedback" USING btree ("planId","suggestionId","userId");--> statement-breakpoint
CREATE INDEX "wellness_feedback_patient_idx" ON "wellness_feedback" USING btree ("patientId");--> statement-breakpoint
CREATE INDEX "wellness_memory_patient_idx" ON "wellness_memories" USING btree ("patientId");--> statement-breakpoint
CREATE INDEX "wellness_plan_patient_idx" ON "wellness_plans" USING btree ("patientId","createdAt");