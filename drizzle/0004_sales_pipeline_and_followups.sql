ALTER TYPE "public"."notification_type" ADD VALUE 'FOLLOWUP_DUE_TODAY' BEFORE 'OVERDUE_FOLLOWUP';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'UPCOMING_VISIT' BEFORE 'TASK_ASSIGNED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'INSTITUTION_REASSIGNED' BEFORE 'TASK_ASSIGNED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'STAGE_ADVANCED' BEFORE 'TASK_ASSIGNED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'VOUCHER_SUBMITTED' BEFORE 'TASK_ASSIGNED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'SALE_LOST' BEFORE 'IMPORT_COMPLETED';--> statement-breakpoint
DROP INDEX IF EXISTS "action_plans_assignee_status_due_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "action_plans_overdue_scan_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "action_plans_inst_status_idx";--> statement-breakpoint
ALTER TABLE "action_plans" DROP CONSTRAINT IF EXISTS "action_plans_completed_ts_chk";--> statement-breakpoint
ALTER TABLE "action_plans" ALTER COLUMN "task_status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "action_plans" ALTER COLUMN "task_status" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."task_status";--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('PENDING', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
ALTER TABLE "action_plans" ALTER COLUMN "task_status" SET DATA TYPE "public"."task_status" USING "task_status"::"public"."task_status";--> statement-breakpoint
ALTER TABLE "action_plans" ALTER COLUMN "task_status" SET DEFAULT 'PENDING'::"public"."task_status";--> statement-breakpoint
CREATE INDEX "action_plans_assignee_status_due_idx" ON "action_plans" USING btree ("assigned_to_user_id","task_status","due_date") WHERE "action_plans"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "action_plans_overdue_scan_idx" ON "action_plans" USING btree ("due_date") WHERE "action_plans"."task_status" = 'PENDING' AND "action_plans"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "action_plans_inst_status_idx" ON "action_plans" USING btree ("institution_id","task_status") WHERE "action_plans"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "followup_activities" ALTER COLUMN "contact_method" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."contact_method";--> statement-breakpoint
CREATE TYPE "public"."contact_method" AS ENUM('IN_PERSON_VISIT', 'PHONE', 'WHATSAPP', 'SMS', 'EMAIL', 'ONLINE_MEETING', 'OTHER');--> statement-breakpoint
ALTER TABLE "followup_activities" ALTER COLUMN "contact_method" SET DATA TYPE "public"."contact_method" USING "contact_method"::"public"."contact_method";--> statement-breakpoint
DROP INDEX IF EXISTS "sales_records_stage_status_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "sales_records_assignee_idx";--> statement-breakpoint
ALTER TABLE "sales_records" DROP CONSTRAINT IF EXISTS "sales_records_won_consistency_chk";--> statement-breakpoint
ALTER TABLE "sales_records" ALTER COLUMN "sale_status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "sales_records" ALTER COLUMN "sale_status" SET DATA TYPE text;--> statement-breakpoint
UPDATE "sales_records" SET "sale_status" = 'NEW_LEAD' WHERE "sale_status" = 'OPEN';--> statement-breakpoint
DROP TYPE "public"."sale_status";--> statement-breakpoint
CREATE TYPE "public"."sale_status" AS ENUM('NEW_LEAD', 'IN_PROGRESS', 'AWAITING_DECISION', 'INTERESTED', 'NEGOTIATION', 'VOUCHER_SUBMITTED', 'PARTIALLY_PAID', 'WON', 'LOST', 'ON_HOLD');--> statement-breakpoint
ALTER TABLE "sales_records" ALTER COLUMN "sale_status" SET DATA TYPE "public"."sale_status" USING "sale_status"::"public"."sale_status";--> statement-breakpoint
ALTER TABLE "sales_records" ALTER COLUMN "sale_status" SET DEFAULT 'NEW_LEAD'::"public"."sale_status";--> statement-breakpoint
ALTER TABLE "sales_records" ADD CONSTRAINT "sales_records_won_consistency_chk" CHECK ("sales_records"."sale_status" <> 'WON'::"public"."sale_status" OR ("sales_records"."won_at" IS NOT NULL AND "sales_records"."completion_mode" IS NOT NULL));--> statement-breakpoint
CREATE INDEX "sales_records_stage_status_idx" ON "sales_records" USING btree ("current_stage","sale_status","next_follow_up_at") WHERE "sales_records"."is_active" = true AND "sales_records"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "sales_records_assignee_idx" ON "sales_records" USING btree ("assigned_to_user_id","sale_status","current_stage") WHERE "sales_records"."is_active" = true AND "sales_records"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE "action_plan_reschedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action_plan_id" uuid NOT NULL,
	"previous_due_date" timestamp with time zone NOT NULL,
	"new_due_date" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"rescheduled_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales_stage_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sales_record_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"from_stage" "public"."sales_stage",
	"to_stage" "public"."sales_stage" NOT NULL,
	"from_status" "public"."sale_status",
	"to_status" "public"."sale_status" NOT NULL,
	"changed_by_user_id" uuid NOT NULL,
	"reason" text,
	"followup_activity_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "due_today_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "upcoming_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "followup_activities" ADD COLUMN "created_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "followup_activities" ADD COLUMN "contact_person_name" text;--> statement-breakpoint
ALTER TABLE "followup_activities" ADD COLUMN "stage_details" jsonb;--> statement-breakpoint
ALTER TABLE "sales_records" ADD COLUMN "previous_sale_status" "public"."sale_status";--> statement-breakpoint
ALTER TABLE "sales_records" ADD COLUMN "hold_reason" text;--> statement-breakpoint
ALTER TABLE "sales_records" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "action_plan_reschedules" ADD CONSTRAINT "action_plan_reschedules_action_plan_id_action_plans_id_fk" FOREIGN KEY ("action_plan_id") REFERENCES "public"."action_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "action_plan_reschedules" ADD CONSTRAINT "action_plan_reschedules_rescheduled_by_user_id_users_id_fk" FOREIGN KEY ("rescheduled_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_stage_history" ADD CONSTRAINT "sales_stage_history_sales_record_id_sales_records_id_fk" FOREIGN KEY ("sales_record_id") REFERENCES "public"."sales_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_stage_history" ADD CONSTRAINT "sales_stage_history_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_stage_history" ADD CONSTRAINT "sales_stage_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_stage_history" ADD CONSTRAINT "sales_stage_history_followup_activity_id_followup_activities_id_fk" FOREIGN KEY ("followup_activity_id") REFERENCES "public"."followup_activities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_plan_reschedules_plan_idx" ON "action_plan_reschedules" USING btree ("action_plan_id","created_at");--> statement-breakpoint
CREATE INDEX "sales_stage_history_deal_time_idx" ON "sales_stage_history" USING btree ("sales_record_id","created_at");--> statement-breakpoint
CREATE INDEX "sales_stage_history_inst_time_idx" ON "sales_stage_history" USING btree ("institution_id","created_at");--> statement-breakpoint
ALTER TABLE "followup_activities" ADD CONSTRAINT "followup_activities_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "action_plans_one_active_per_deal_uidx" ON "action_plans" USING btree ("sales_record_id") WHERE "action_plans"."task_status" = 'PENDING' AND "action_plans"."deleted_at" IS NULL AND "action_plans"."sales_record_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_completed_ts_chk" CHECK (("action_plans"."task_status" = 'COMPLETED' AND "action_plans"."completed_at" IS NOT NULL AND "action_plans"."cancelled_at" IS NULL) OR ("action_plans"."task_status" = 'CANCELLED' AND "action_plans"."cancelled_at" IS NOT NULL AND "action_plans"."completed_at" IS NULL) OR ("action_plans"."task_status" = 'PENDING' AND "action_plans"."completed_at" IS NULL AND "action_plans"."cancelled_at" IS NULL));
