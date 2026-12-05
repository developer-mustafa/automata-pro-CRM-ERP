CREATE TYPE "public"."contact_method" AS ENUM('PHONE', 'WHATSAPP', 'EMAIL', 'IN_PERSON_VISIT', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."contact_outcome" AS ENUM('CONNECTED_INTERESTED', 'CONNECTED_CALLBACK_REQUESTED', 'CONNECTED_NOT_INTERESTED', 'PROPOSAL_PRESENTED', 'VOUCHER_DISCUSSED', 'NO_ANSWER', 'PHONE_OFF', 'WRONG_NUMBER', 'EMAIL_BOUNCED', 'MEETING_CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."import_batch_status" AS ENUM('PREVIEWED', 'STAGED', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."import_row_status" AS ENUM('VALID', 'INVALID', 'DUPLICATE_IN_FILE', 'APPLIED', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "public"."institute_type" AS ENUM('MADRASHA', 'SCHOOL', 'COLLEGE', 'SCHOOL_AND_COLLEGE', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."locale_code" AS ENUM('en', 'bn');--> statement-breakpoint
CREATE TYPE "public"."mpo_status" AS ENUM('YES', 'NO', 'NOT_APPLICABLE', 'UNKNOWN');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('CASH', 'BANK_TRANSFER', 'BKASH', 'NAGAD', 'CHEQUE', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."priority_level" AS ENUM('CRITICAL', 'MEDIUM', 'LOW');--> statement-breakpoint
CREATE TYPE "public"."sale_completion_mode" AS ENUM('MANUAL', 'AUTO');--> statement-breakpoint
CREATE TYPE "public"."sale_status" AS ENUM('OPEN', 'VOUCHER_SUBMITTED', 'PARTIALLY_PAID', 'WON', 'LOST');--> statement-breakpoint
CREATE TYPE "public"."sales_stage" AS ENUM('PROPOSAL_VISIT', 'FIRST_FOLLOW_UP', 'SECOND_FOLLOW_UP', 'THIRD_FOLLOW_UP');--> statement-breakpoint
CREATE TYPE "public"."task_state" AS ENUM('PENDING', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('ADMIN', 'MANAGER', 'SALES_REP', 'FINANCE', 'VIEWER');--> statement-breakpoint
CREATE TYPE "public"."voucher_approval_status" AS ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."voucher_payment_status" AS ENUM('UNPAID', 'PARTIALLY_PAID', 'FULLY_PAID');--> statement-breakpoint
CREATE TABLE "accounts" (
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "accounts_provider_provider_account_id_pk" PRIMARY KEY("provider","provider_account_id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"session_token" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role_in_team" varchar(60) DEFAULT 'MEMBER' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"lead_user_id" uuid,
	"assigned_divisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"assigned_districts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" varchar(255) NOT NULL,
	"email_verified" timestamp with time zone,
	"image" text,
	"password_hash" text,
	"role" "user_role" DEFAULT 'SALES_REP' NOT NULL,
	"phone" varchar(30),
	"preferred_locale" "locale_code" DEFAULT 'en' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification_tokens" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "verification_tokens_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
CREATE TABLE "institution_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"designation" text,
	"phone" varchar(30),
	"whatsapp_number" varchar(30),
	"email" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "institutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"eiin" varchar(20) NOT NULL,
	"name" text NOT NULL,
	"name_bn" text,
	"institute_type" "institute_type" NOT NULL,
	"raw_institute_type" text NOT NULL,
	"education_level" text NOT NULL,
	"division" text NOT NULL,
	"district" text NOT NULL,
	"thana" text NOT NULL,
	"post_office" text,
	"official_email" text,
	"management_type" text,
	"is_mpo" "mpo_status" DEFAULT 'UNKNOWN' NOT NULL,
	"co_ed_status" text,
	"geographical_position" text,
	"area_status" text,
	"banbeis_survey_year" integer,
	"latitude" double precision,
	"longitude" double precision,
	"map_url" text,
	"assigned_to_user_id" uuid,
	"assigned_team_id" uuid,
	"current_stage" "sales_stage" DEFAULT 'PROPOSAL_VISIT' NOT NULL,
	"priority" "priority_level",
	"is_in_pipeline" boolean DEFAULT false NOT NULL,
	"sale_status" "sale_status" DEFAULT 'OPEN' NOT NULL,
	"won_at" timestamp with time zone,
	"won_mode" "sale_completion_mode",
	"last_contacted_at" timestamp with time zone,
	"next_follow_up_at" timestamp with time zone,
	"crm_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "institutions_eiin_unique" UNIQUE("eiin")
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_name" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"file_checksum" varchar(64) NOT NULL,
	"blob_url" text,
	"source_sheet_name" text NOT NULL,
	"source_banner" text,
	"detected_header_row" integer NOT NULL,
	"status" "import_batch_status" DEFAULT 'PREVIEWED' NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"valid_rows" integer DEFAULT 0 NOT NULL,
	"invalid_rows" integer DEFAULT 0 NOT NULL,
	"duplicate_in_file_rows" integer DEFAULT 0 NOT NULL,
	"inserted_count" integer DEFAULT 0 NOT NULL,
	"updated_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"error_report_url" text,
	"uploaded_by_user_id" uuid,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_staging_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"eiin" varchar(20),
	"validation_status" "import_row_status" NOT NULL,
	"validation_errors" jsonb,
	"normalized_data" jsonb,
	"raw_data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "institution_source_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"eiin" varchar(20) NOT NULL,
	"import_batch_id" uuid NOT NULL,
	"source_file_name" text NOT NULL,
	"source_sheet_name" text NOT NULL,
	"source_banner" text,
	"source_row_number" integer NOT NULL,
	"source_survey_year" integer,
	"raw_headers" jsonb NOT NULL,
	"raw_row_data" jsonb NOT NULL,
	"row_checksum" varchar(64) NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "action_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"assigned_to_user_id" uuid NOT NULL,
	"assigned_by_user_id" uuid,
	"stage" "sales_stage" NOT NULL,
	"priority" "priority_level" DEFAULT 'MEDIUM' NOT NULL,
	"task_state" "task_state" DEFAULT 'PENDING' NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"due_date" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by_attempt_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"contact_id" uuid,
	"performed_by_user_id" uuid NOT NULL,
	"action_plan_id" uuid,
	"stage_at_attempt" "sales_stage" NOT NULL,
	"contact_method" "contact_method" NOT NULL,
	"outcome" "contact_outcome" NOT NULL,
	"is_successful_contact" boolean NOT NULL,
	"notes" text NOT NULL,
	"next_follow_up_at" timestamp with time zone,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stage_transitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"from_stage" "sales_stage",
	"to_stage" "sales_stage" NOT NULL,
	"changed_by_user_id" uuid NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"amount_paisa" bigint NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"transaction_reference" text,
	"receipt_url" text,
	"notes" text,
	"recorded_by_user_id" uuid NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_amount_positive_chk" CHECK ("payments"."amount_paisa" > 0)
);
--> statement-breakpoint
CREATE TABLE "sale_completion_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_name" varchar(120) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"require_approved_voucher" boolean DEFAULT true NOT NULL,
	"require_full_payment" boolean DEFAULT true NOT NULL,
	"minimum_payment_percent" integer DEFAULT 100 NOT NULL,
	"require_third_follow_up_stage" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_rules_min_pct_chk" CHECK ("sale_completion_rules"."minimum_payment_percent" >= 1 AND "sale_completion_rules"."minimum_payment_percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"voucher_id" uuid NOT NULL,
	"completion_mode" "sale_completion_mode" NOT NULL,
	"rule_id" uuid,
	"closed_by_user_id" uuid,
	"total_sale_amount_paisa" bigint NOT NULL,
	"notes" text,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_institution_id_unique" UNIQUE("institution_id"),
	CONSTRAINT "sales_voucher_id_unique" UNIQUE("voucher_id"),
	CONSTRAINT "sales_total_positive_chk" CHECK ("sales"."total_sale_amount_paisa" > 0)
);
--> statement-breakpoint
CREATE TABLE "vouchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_number" varchar(40) NOT NULL,
	"institution_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"approved_by_user_id" uuid,
	"approval_status" "voucher_approval_status" DEFAULT 'DRAFT' NOT NULL,
	"payment_status" "voucher_payment_status" DEFAULT 'UNPAID' NOT NULL,
	"total_amount_paisa" bigint NOT NULL,
	"paid_amount_paisa" bigint DEFAULT 0 NOT NULL,
	"attachment_url" text,
	"notes" text,
	"submitted_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vouchers_voucher_number_unique" UNIQUE("voucher_number"),
	CONSTRAINT "vouchers_total_positive_chk" CHECK ("vouchers"."total_amount_paisa" > 0),
	CONSTRAINT "vouchers_paid_bounds_chk" CHECK ("vouchers"."paid_amount_paisa" >= 0 AND "vouchers"."paid_amount_paisa" <= "vouchers"."total_amount_paisa"),
	CONSTRAINT "vouchers_payment_status_consistency_chk" CHECK (("vouchers"."payment_status" <> 'FULLY_PAID' OR "vouchers"."paid_amount_paisa" = "vouchers"."total_amount_paisa") AND ("vouchers"."payment_status" <> 'UNPAID' OR "vouchers"."paid_amount_paisa" = 0) AND ("vouchers"."payment_status" <> 'PARTIALLY_PAID' OR ("vouchers"."paid_amount_paisa" > 0 AND "vouchers"."paid_amount_paisa" < "vouchers"."total_amount_paisa")))
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" varchar(80) NOT NULL,
	"entity_type" varchar(60) NOT NULL,
	"entity_id" varchar(64) NOT NULL,
	"before_data" jsonb,
	"after_data" jsonb,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_lead_user_id_users_id_fk" FOREIGN KEY ("lead_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD CONSTRAINT "institution_contacts_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_contacts" ADD CONSTRAINT "institution_contacts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institutions" ADD CONSTRAINT "institutions_assigned_team_id_teams_id_fk" FOREIGN KEY ("assigned_team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_staging_rows" ADD CONSTRAINT "import_staging_rows_batch_id_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_source_records" ADD CONSTRAINT "institution_source_records_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_source_records" ADD CONSTRAINT "institution_source_records_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_attempts" ADD CONSTRAINT "contact_attempts_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_attempts" ADD CONSTRAINT "contact_attempts_contact_id_institution_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."institution_contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_attempts" ADD CONSTRAINT "contact_attempts_performed_by_user_id_users_id_fk" FOREIGN KEY ("performed_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_attempts" ADD CONSTRAINT "contact_attempts_action_plan_id_action_plans_id_fk" FOREIGN KEY ("action_plan_id") REFERENCES "public"."action_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_transitions" ADD CONSTRAINT "stage_transitions_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_transitions" ADD CONSTRAINT "stage_transitions_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_completion_rules" ADD CONSTRAINT "sale_completion_rules_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_rule_id_sale_completion_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."sale_completion_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_team_user_uidx" ON "team_members" USING btree ("team_id","user_id");--> statement-breakpoint
CREATE INDEX "team_members_user_id_idx" ON "team_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "teams_lead_user_id_idx" ON "teams" USING btree ("lead_user_id");--> statement-breakpoint
CREATE INDEX "users_role_active_idx" ON "users" USING btree ("role","is_active");--> statement-breakpoint
CREATE INDEX "institution_contacts_inst_primary_idx" ON "institution_contacts" USING btree ("institution_id","is_primary");--> statement-breakpoint
CREATE INDEX "institution_contacts_phone_idx" ON "institution_contacts" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "institutions_geo_idx" ON "institutions" USING btree ("division","district","thana");--> statement-breakpoint
CREATE INDEX "institutions_type_level_idx" ON "institutions" USING btree ("institute_type","education_level");--> statement-breakpoint
CREATE INDEX "institutions_pipeline_idx" ON "institutions" USING btree ("is_in_pipeline","current_stage","sale_status");--> statement-breakpoint
CREATE INDEX "institutions_assignee_followup_idx" ON "institutions" USING btree ("assigned_to_user_id","next_follow_up_at");--> statement-breakpoint
CREATE INDEX "institutions_team_idx" ON "institutions" USING btree ("assigned_team_id");--> statement-breakpoint
CREATE INDEX "institutions_priority_idx" ON "institutions" USING btree ("priority");--> statement-breakpoint
CREATE INDEX "institutions_name_idx" ON "institutions" USING btree ("name");--> statement-breakpoint
CREATE INDEX "import_batches_status_created_idx" ON "import_batches" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "import_batches_checksum_idx" ON "import_batches" USING btree ("file_checksum");--> statement-breakpoint
CREATE INDEX "import_staging_rows_batch_status_idx" ON "import_staging_rows" USING btree ("batch_id","validation_status");--> statement-breakpoint
CREATE INDEX "import_staging_rows_batch_row_idx" ON "import_staging_rows" USING btree ("batch_id","row_number");--> statement-breakpoint
CREATE UNIQUE INDEX "inst_source_inst_batch_uidx" ON "institution_source_records" USING btree ("institution_id","import_batch_id");--> statement-breakpoint
CREATE INDEX "inst_source_eiin_idx" ON "institution_source_records" USING btree ("eiin");--> statement-breakpoint
CREATE INDEX "inst_source_batch_idx" ON "institution_source_records" USING btree ("import_batch_id");--> statement-breakpoint
CREATE INDEX "action_plans_assignee_state_due_idx" ON "action_plans" USING btree ("assigned_to_user_id","task_state","due_date");--> statement-breakpoint
CREATE INDEX "action_plans_inst_state_idx" ON "action_plans" USING btree ("institution_id","task_state");--> statement-breakpoint
CREATE INDEX "action_plans_due_state_idx" ON "action_plans" USING btree ("task_state","due_date");--> statement-breakpoint
CREATE INDEX "contact_attempts_inst_time_idx" ON "contact_attempts" USING btree ("institution_id","attempted_at");--> statement-breakpoint
CREATE INDEX "contact_attempts_user_time_idx" ON "contact_attempts" USING btree ("performed_by_user_id","attempted_at");--> statement-breakpoint
CREATE INDEX "stage_transitions_inst_created_idx" ON "stage_transitions" USING btree ("institution_id","created_at");--> statement-breakpoint
CREATE INDEX "payments_voucher_paid_idx" ON "payments" USING btree ("voucher_id","paid_at");--> statement-breakpoint
CREATE INDEX "payments_inst_idx" ON "payments" USING btree ("institution_id");--> statement-breakpoint
CREATE INDEX "vouchers_inst_status_idx" ON "vouchers" USING btree ("institution_id","approval_status","payment_status");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_created_idx" ON "audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_action_idx" ON "audit_logs" USING btree ("action");