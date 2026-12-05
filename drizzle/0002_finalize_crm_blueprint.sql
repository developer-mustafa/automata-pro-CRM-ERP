CREATE TYPE "public"."import_severity" AS ENUM('ERROR', 'WARNING');
--> statement-breakpoint
CREATE TYPE "public"."location_source" AS ENUM('USER_VERIFIED', 'GOOGLE_MAPS_PIN', 'FIELD_VISIT_GPS', 'IMPORTED_DATASET');
--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('OVERDUE_FOLLOWUP', 'TASK_ASSIGNED', 'VOUCHER_APPROVAL', 'PAYMENT_RECORDED', 'SALE_WON', 'IMPORT_COMPLETED', 'SYSTEM');
--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('PENDING', 'COMPLETED');
--> statement-breakpoint
DROP TABLE IF EXISTS "sales" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "payments" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "contact_attempts" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "stage_transitions" CASCADE;
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(50) NOT NULL,
	"name_en" varchar(100) NOT NULL,
	"name_bn" varchar(100) NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(100) NOT NULL,
	"module" varchar(50) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permissions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"permission_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"assigned_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "institution_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"verified_map_url" text,
	"address_line" text,
	"source" "location_source" DEFAULT 'USER_VERIFIED' NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"verified_by_user_id" uuid,
	"verified_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inst_locations_lat_range_chk" CHECK ("institution_locations"."latitude" IS NULL OR ("institution_locations"."latitude" >= -90.0 AND "institution_locations"."latitude" <= 90.0)),
	CONSTRAINT "inst_locations_lng_range_chk" CHECK ("institution_locations"."longitude" IS NULL OR ("institution_locations"."longitude" >= -180.0 AND "institution_locations"."longitude" <= 180.0))
);
--> statement-breakpoint
CREATE TABLE "import_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"eiin" varchar(20),
	"severity" "import_severity" DEFAULT 'ERROR' NOT NULL,
	"error_code" varchar(60) NOT NULL,
	"message" text NOT NULL,
	"raw_row_data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"assigned_to_user_id" uuid,
	"assigned_team_id" uuid,
	"current_stage" "sales_stage" DEFAULT 'PROPOSAL_VISIT' NOT NULL,
	"sale_status" "sale_status" DEFAULT 'OPEN' NOT NULL,
	"completion_mode" "sale_completion_mode",
	"rule_id" uuid,
	"closed_by_user_id" uuid,
	"final_sale_amount_paisa" bigint,
	"lost_reason" text,
	"last_contacted_at" timestamp with time zone,
	"next_follow_up_at" timestamp with time zone,
	"won_at" timestamp with time zone,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_records_final_amt_positive_chk" CHECK ("sales_records"."final_sale_amount_paisa" IS NULL OR "sales_records"."final_sale_amount_paisa" > 0),
	CONSTRAINT "sales_records_won_consistency_chk" CHECK ("sales_records"."sale_status" <> 'WON' OR ("sales_records"."won_at" IS NOT NULL AND "sales_records"."completion_mode" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "followup_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"sales_record_id" uuid NOT NULL,
	"contact_id" uuid,
	"action_plan_id" uuid,
	"performed_by_user_id" uuid NOT NULL,
	"stage" "sales_stage" NOT NULL,
	"previous_stage" "sales_stage",
	"next_stage" "sales_stage",
	"contact_method" "contact_method" NOT NULL,
	"outcome" "contact_outcome" NOT NULL,
	"is_contact_attempted" boolean DEFAULT true NOT NULL,
	"is_contact_completed" boolean NOT NULL,
	"stage_completed" boolean DEFAULT false NOT NULL,
	"discussion_result" text,
	"notes" text NOT NULL,
	"next_follow_up_at" timestamp with time zone,
	"activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "followup_failed_contact_guardrail_chk" CHECK (NOT ("followup_activities"."stage_completed" = true AND "followup_activities"."is_contact_completed" = false))
);
--> statement-breakpoint
CREATE TABLE "voucher_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"idempotency_key" varchar(100) NOT NULL,
	"amount_paisa" bigint NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"payment_reference" text,
	"receipt_key" text,
	"notes" text,
	"recorded_by_user_id" uuid NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voucher_payments_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "voucher_payments_amount_positive_chk" CHECK ("voucher_payments"."amount_paisa" > 0)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"institution_id" uuid,
	"type" "notification_type" NOT NULL,
	"title_en" text NOT NULL,
	"title_bn" text NOT NULL,
	"body_en" text NOT NULL,
	"body_bn" text NOT NULL,
	"action_url" text,
	"is_read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_email_unique";
--> statement-breakpoint
DROP INDEX IF EXISTS "users_role_active_idx";
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "role";
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "teams" DROP CONSTRAINT IF EXISTS "teams_name_unique";
--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "team_members" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_geo_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_type_level_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_pipeline_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_assignee_followup_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_team_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_priority_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institutions_name_idx";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "latitude";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "longitude";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "map_url";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "current_stage";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "is_in_pipeline";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "sale_status";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "won_at";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "won_mode";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "last_contacted_at";
--> statement-breakpoint
ALTER TABLE "institutions" DROP COLUMN IF EXISTS "next_follow_up_at";
--> statement-breakpoint
ALTER TABLE "institutions" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_eiin_digits_chk" CHECK ("institutions"."eiin" ~ '^[0-9]{4,20}$');
--> statement-breakpoint
DROP INDEX IF EXISTS "institution_contacts_inst_primary_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "institution_contacts_phone_idx";
--> statement-breakpoint
ALTER TABLE "institution_contacts" DROP COLUMN IF EXISTS "phone";
--> statement-breakpoint
ALTER TABLE "institution_contacts" DROP COLUMN IF EXISTS "whatsapp_number";
--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD COLUMN "raw_phone" varchar(40);
--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD COLUMN "normalized_phone" varchar(20);
--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD COLUMN "raw_whatsapp" varchar(40);
--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD COLUMN "normalized_whatsapp" varchar(20);
--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "import_batches" RENAME COLUMN "blob_url" TO "storage_key";
--> statement-breakpoint
ALTER TABLE "import_batches" RENAME COLUMN "error_report_url" TO "error_report_key";
--> statement-breakpoint
ALTER TABLE "import_batches" ADD COLUMN "warning_rows" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "import_batches" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "action_plans_assignee_state_due_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "action_plans_inst_state_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "action_plans_due_state_idx";
--> statement-breakpoint
ALTER TABLE "action_plans" DROP COLUMN IF EXISTS "priority";
--> statement-breakpoint
ALTER TABLE "action_plans" DROP COLUMN IF EXISTS "task_state";
--> statement-breakpoint
ALTER TABLE "action_plans" DROP COLUMN IF EXISTS "completed_by_attempt_id";
--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "sales_record_id" uuid;
--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "task_status" "task_status" DEFAULT 'PENDING' NOT NULL;
--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "completed_by_activity_id" uuid;
--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "overdue_notified_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "action_plans" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_completed_ts_chk" CHECK (("action_plans"."task_status" = 'COMPLETED' AND "action_plans"."completed_at" IS NOT NULL) OR ("action_plans"."task_status" = 'PENDING' AND "action_plans"."completed_at" IS NULL));
--> statement-breakpoint
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_total_positive_chk";
--> statement-breakpoint
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_paid_bounds_chk";
--> statement-breakpoint
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_payment_status_consistency_chk";
--> statement-breakpoint
DROP INDEX IF EXISTS "vouchers_inst_status_idx";
--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN IF EXISTS "total_amount_paisa";
--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN IF EXISTS "attachment_url";
--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "sales_record_id" uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "gross_amount_paisa" bigint NOT NULL;
--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "discount_amount_paisa" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "net_amount_paisa" bigint NOT NULL;
--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "attachment_key" text;
--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_gross_positive_chk" CHECK ("vouchers"."gross_amount_paisa" > 0);
--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_discount_bounds_chk" CHECK ("vouchers"."discount_amount_paisa" >= 0 AND "vouchers"."discount_amount_paisa" < "vouchers"."gross_amount_paisa");
--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_net_math_chk" CHECK ("vouchers"."net_amount_paisa" = "vouchers"."gross_amount_paisa" - "vouchers"."discount_amount_paisa" AND "vouchers"."net_amount_paisa" > 0);
--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_paid_bounds_chk" CHECK ("vouchers"."paid_amount_paisa" >= 0 AND "vouchers"."paid_amount_paisa" <= "vouchers"."net_amount_paisa");
--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_payment_status_consistency_chk" CHECK (("vouchers"."payment_status" <> 'FULLY_PAID' OR "vouchers"."paid_amount_paisa" = "vouchers"."net_amount_paisa") AND ("vouchers"."payment_status" <> 'UNPAID' OR "vouchers"."paid_amount_paisa" = 0) AND ("vouchers"."payment_status" <> 'PARTIALLY_PAID' OR ("vouchers"."paid_amount_paisa" > 0 AND "vouchers"."paid_amount_paisa" < "vouchers"."net_amount_paisa")));
--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "institution_locations" ADD CONSTRAINT "institution_locations_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "institution_locations" ADD CONSTRAINT "institution_locations_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "import_errors" ADD CONSTRAINT "import_errors_batch_id_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sales_records" ADD CONSTRAINT "sales_records_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sales_records" ADD CONSTRAINT "sales_records_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sales_records" ADD CONSTRAINT "sales_records_assigned_team_id_teams_id_fk" FOREIGN KEY ("assigned_team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sales_records" ADD CONSTRAINT "sales_records_rule_id_sale_completion_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."sale_completion_rules"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sales_records" ADD CONSTRAINT "sales_records_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_sales_record_id_sales_records_id_fk" FOREIGN KEY ("sales_record_id") REFERENCES "public"."sales_records"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "followup_activities" ADD CONSTRAINT "followup_activities_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "followup_activities" ADD CONSTRAINT "followup_activities_sales_record_id_sales_records_id_fk" FOREIGN KEY ("sales_record_id") REFERENCES "public"."sales_records"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "followup_activities" ADD CONSTRAINT "followup_activities_contact_id_institution_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."institution_contacts"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "followup_activities" ADD CONSTRAINT "followup_activities_action_plan_id_action_plans_id_fk" FOREIGN KEY ("action_plan_id") REFERENCES "public"."action_plans"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "followup_activities" ADD CONSTRAINT "followup_activities_performed_by_user_id_users_id_fk" FOREIGN KEY ("performed_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_sales_record_id_sales_records_id_fk" FOREIGN KEY ("sales_record_id") REFERENCES "public"."sales_records"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "voucher_payments" ADD CONSTRAINT "voucher_payments_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "voucher_payments" ADD CONSTRAINT "voucher_payments_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "voucher_payments" ADD CONSTRAINT "voucher_payments_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_active_uidx" ON "users" USING btree ("email") WHERE "users"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "users_active_idx" ON "users" USING btree ("is_active","deleted_at");
--> statement-breakpoint
CREATE INDEX "permissions_module_idx" ON "permissions" USING btree ("module");
--> statement-breakpoint
CREATE UNIQUE INDEX "role_permissions_role_perm_uidx" ON "role_permissions" USING btree ("role_id","permission_id");
--> statement-breakpoint
CREATE INDEX "role_permissions_perm_idx" ON "role_permissions" USING btree ("permission_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "user_roles_user_role_uidx" ON "user_roles" USING btree ("user_id","role_id");
--> statement-breakpoint
CREATE INDEX "user_roles_role_idx" ON "user_roles" USING btree ("role_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "teams_name_active_uidx" ON "teams" USING btree ("name") WHERE "teams"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "institutions_eiin_trgm_idx" ON "institutions" USING gin ("eiin" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "institutions_name_trgm_idx" ON "institutions" USING gin ("name" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX "institutions_name_bn_trgm_idx" ON "institutions" USING gin ("name_bn" gin_trgm_ops) WHERE "institutions"."name_bn" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "institutions_geo_active_idx" ON "institutions" USING btree ("division","district","thana") WHERE "institutions"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "institutions_type_level_idx" ON "institutions" USING btree ("institute_type","education_level") WHERE "institutions"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "institutions_priority_idx" ON "institutions" USING btree ("priority") WHERE "institutions"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "institutions_assignee_idx" ON "institutions" USING btree ("assigned_to_user_id","assigned_team_id") WHERE "institutions"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "institution_contacts_primary_uidx" ON "institution_contacts" USING btree ("institution_id") WHERE "institution_contacts"."is_primary" = true AND "institution_contacts"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "institution_contacts_inst_idx" ON "institution_contacts" USING btree ("institution_id","is_active");
--> statement-breakpoint
CREATE INDEX "institution_contacts_norm_phone_idx" ON "institution_contacts" USING btree ("normalized_phone") WHERE "institution_contacts"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "inst_locations_primary_uidx" ON "institution_locations" USING btree ("institution_id") WHERE "institution_locations"."is_primary" = true AND "institution_locations"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "inst_locations_inst_idx" ON "institution_locations" USING btree ("institution_id");
--> statement-breakpoint
CREATE INDEX "import_errors_batch_severity_idx" ON "import_errors" USING btree ("batch_id","severity","row_number");
--> statement-breakpoint
CREATE INDEX "import_errors_eiin_idx" ON "import_errors" USING btree ("eiin");
--> statement-breakpoint
CREATE UNIQUE INDEX "sale_rules_one_active_uidx" ON "sale_completion_rules" USING btree ("is_active") WHERE "sale_completion_rules"."is_active" = true;
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_records_active_inst_uidx" ON "sales_records" USING btree ("institution_id") WHERE "sales_records"."is_active" = true AND "sales_records"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "sales_records_stage_status_idx" ON "sales_records" USING btree ("current_stage","sale_status","next_follow_up_at") WHERE "sales_records"."is_active" = true AND "sales_records"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "sales_records_assignee_idx" ON "sales_records" USING btree ("assigned_to_user_id","sale_status","current_stage") WHERE "sales_records"."is_active" = true AND "sales_records"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "action_plans_assignee_status_due_idx" ON "action_plans" USING btree ("assigned_to_user_id","task_status","due_date") WHERE "action_plans"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "action_plans_overdue_scan_idx" ON "action_plans" USING btree ("due_date") WHERE "action_plans"."task_status" = 'PENDING' AND "action_plans"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "action_plans_inst_status_idx" ON "action_plans" USING btree ("institution_id","task_status") WHERE "action_plans"."deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "followup_activities_inst_time_idx" ON "followup_activities" USING btree ("institution_id","activity_at");
--> statement-breakpoint
CREATE INDEX "followup_activities_sales_time_idx" ON "followup_activities" USING btree ("sales_record_id","activity_at");
--> statement-breakpoint
CREATE INDEX "followup_activities_user_time_idx" ON "followup_activities" USING btree ("performed_by_user_id","activity_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "vouchers_one_active_per_deal_uidx" ON "vouchers" USING btree ("sales_record_id") WHERE "vouchers"."approval_status" IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED');
--> statement-breakpoint
CREATE INDEX "vouchers_inst_status_idx" ON "vouchers" USING btree ("institution_id","approval_status","payment_status");
--> statement-breakpoint
CREATE INDEX "vouchers_status_created_idx" ON "vouchers" USING btree ("approval_status","payment_status","created_at");
--> statement-breakpoint
CREATE INDEX "voucher_payments_voucher_paid_idx" ON "voucher_payments" USING btree ("voucher_id","paid_at");
--> statement-breakpoint
CREATE INDEX "voucher_payments_inst_idx" ON "voucher_payments" USING btree ("institution_id");
--> statement-breakpoint
CREATE INDEX "notifications_user_unread_idx" ON "notifications" USING btree ("user_id","is_read","created_at") WHERE "notifications"."deleted_at" IS NULL;
--> statement-breakpoint
DROP TYPE IF EXISTS "public"."task_state";
--> statement-breakpoint
DROP TYPE IF EXISTS "public"."user_role";
