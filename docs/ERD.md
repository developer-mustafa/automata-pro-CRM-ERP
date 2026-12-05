# Automata Pro CRM — Database Entity Relationship Diagram (ERD)

**Database Engine:** PostgreSQL 16+ (Neon Lakebase)  
**ORM:** Drizzle ORM (`src/db/schema/`)  
**Migration Strategy:** Versioned SQL migrations via `drizzle-kit generate` + `drizzle-kit migrate`

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ accounts : "authjs"
    users ||--o{ sessions : "authjs"
    users ||--o{ team_members : "belongs_to"
    teams ||--o{ team_members : "contains"
    users ||--o{ teams : "leads"

    teams ||--o{ institutions : "assigned_team"
    users ||--o{ institutions : "assigned_rep"
    institutions ||--o{ institution_source_records : "source_snapshots"
    import_batches ||--o{ institution_source_records : "created_in"
    import_batches ||--o{ import_staging_rows : "stages"
    users ||--o{ import_batches : "uploaded_by"

    institutions ||--o{ institution_contacts : "has_contacts"
    institutions ||--o{ contact_attempts : "has_attempts"
    institution_contacts ||--o{ contact_attempts : "targeted_contact"
    users ||--o{ contact_attempts : "performed_by"

    institutions ||--o{ stage_transitions : "stage_history"
    users ||--o{ stage_transitions : "changed_by"

    institutions ||--o{ action_plans : "has_plans"
    users ||--o{ action_plans : "assigned_to"
    action_plans ||--o{ contact_attempts : "linked_attempts"

    institutions ||--o{ vouchers : "billed_vouchers"
    users ||--o{ vouchers : "created_or_approved"
    vouchers ||--o{ payments : "receives_payments"
    institutions ||--o{ payments : "makes_payments"
    users ||--o{ payments : "recorded_by"

    institutions ||--o| sales : "won_sale"
    vouchers ||--o| sales : "settled_by_voucher"
    sale_completion_rules ||--o{ sales : "evaluated_rule"

    users ||--o{ audit_logs : "actor"
```

---

## 2. Core Tables & Constraints

### 2.1 Auth & Organization
- **`users`**: `id (PK)`, `name`, `email (UNIQUE)`, `email_verified`, `image`, `password_hash`, `role (user_role)`, `phone`, `preferred_locale (locale_code)`, `is_active`, `created_at`, `updated_at`.
- **`accounts`**, **`sessions`**, **`verification_tokens`**: Standard Auth.js adapter tables referencing `users.id` (`ON DELETE CASCADE`).
- **`teams`**: `id (PK)`, `name (UNIQUE)`, `description`, `lead_user_id (FK -> users.id)`, `assigned_divisions (jsonb)`, `assigned_districts (jsonb)`, `created_at`, `updated_at`.
- **`team_members`**: `id (PK)`, `team_id (FK -> teams.id)`, `user_id (FK -> users.id)`, `role_in_team`, `joined_at`. Unique `(team_id, user_id)`.

### 2.2 Institutions & Source Preservation
- **`institutions`**:
  - Identity & BANBEIS Directory Fields (updated only via verified directory edits or safe import upsert):
    - `id (PK uuid)`
    - `eiin (varchar(20) NOT NULL UNIQUE)` — strict string identifier
    - `name (text NOT NULL)`, `name_bn (text nullable)`
    - `institute_type (institute_type NOT NULL)`, `raw_institute_type (text NOT NULL)`
    - `education_level (text NOT NULL)`
    - `division (text NOT NULL)`, `district (text NOT NULL)`, `thana (text NOT NULL)`, `post_office (text nullable)`
    - `official_email (text nullable)`
    - `management_type (text nullable)`, `is_mpo (mpo_status NOT NULL)`, `co_ed_status (text nullable)`
    - `geographical_position (text nullable)`, `area_status (text nullable)`, `banbeis_survey_year (integer nullable)`
    - `latitude (double precision nullable)`, `longitude (double precision nullable)`, `map_url (text nullable)`
  - CRM-Owned Fields (**strictly protected from Excel import overwrites**):
    - `assigned_to_user_id (FK -> users.id nullable)`
    - `assigned_team_id (FK -> teams.id nullable)`
    - `current_stage (sales_stage NOT NULL DEFAULT 'PROPOSAL_VISIT')`
    - `priority (priority_level nullable)`
    - `is_in_pipeline (boolean NOT NULL DEFAULT false)`
    - `sale_status (sale_status NOT NULL DEFAULT 'OPEN')`
    - `won_at (timestamptz nullable)`, `won_mode (sale_completion_mode nullable)`
    - `last_contacted_at (timestamptz nullable)`, `next_follow_up_at (timestamptz nullable)`
    - `crm_notes (text nullable)`
    - `created_at`, `updated_at`
- **`institution_source_records`**:
  - `id (PK uuid)`, `institution_id (FK -> institutions.id)`, `eiin (varchar(20))`, `import_batch_id (FK -> import_batches.id)`
  - `source_file_name`, `source_sheet_name`, `source_banner`, `source_row_number`, `source_survey_year`
  - `raw_headers (jsonb)`, `raw_row_data (jsonb)`, `row_checksum (varchar(64))`, `imported_at`
  - Unique `(institution_id, import_batch_id)`
- **`institution_contacts`**:
  - `id (PK uuid)`, `institution_id (FK -> institutions.id)`
  - `full_name`, `designation`, `phone`, `whatsapp_number`, `email`, `is_primary`, `is_active`, `notes`, `created_by_user_id (FK -> users.id)`, `created_at`, `updated_at`

### 2.3 Import Pipeline
- **`import_batches`**:
  - `id (PK uuid)`, `file_name`, `file_size_bytes`, `file_checksum (varchar(64))`, `blob_url`, `source_banner`, `detected_header_row`
  - `status (import_batch_status)`, `total_rows`, `valid_rows`, `invalid_rows`, `inserted_count`, `updated_count`, `skipped_count`
  - `error_report_url`, `uploaded_by_user_id (FK -> users.id)`, `started_at`, `completed_at`, `created_at`
- **`import_staging_rows`**:
  - `id (PK uuid)`, `batch_id (FK -> import_batches.id)`, `row_number`, `eiin (varchar(20) nullable)`
  - `validation_status (import_row_status)`, `validation_errors (jsonb)`, `normalized_data (jsonb)`, `raw_data (jsonb)`, `created_at`

### 2.4 Pipeline, Outreach & Action Plans
- **`contact_attempts`**:
  - `id (PK uuid)`, `institution_id (FK)`, `contact_id (FK nullable)`, `performed_by_user_id (FK)`, `action_plan_id (FK nullable)`
  - `stage_at_attempt (sales_stage)`, `contact_method (contact_method)`, `outcome (contact_outcome)`, `is_successful_contact (boolean NOT NULL)`
  - `notes (text NOT NULL)`, `next_follow_up_at (timestamptz nullable)`, `attempted_at (timestamptz NOT NULL)`, `created_at`
- **`stage_transitions`**:
  - `id (PK uuid)`, `institution_id (FK)`, `from_stage (sales_stage nullable)`, `to_stage (sales_stage NOT NULL)`, `changed_by_user_id (FK)`, `reason`, `created_at`
- **`action_plans`**:
  - `id (PK uuid)`, `institution_id (FK)`, `assigned_to_user_id (FK)`, `assigned_by_user_id (FK nullable)`
  - `stage (sales_stage NOT NULL)`
  - `priority (priority_level NOT NULL)` — `CRITICAL` (`#800020`), `MEDIUM` (`#F28C28`), `LOW` (`#FACC15`)
  - `task_state (task_state NOT NULL DEFAULT 'PENDING')` — `PENDING` (`#D1D5DB`), `COMPLETED` (`#16A34A`)
  - `title`, `notes`, `due_date (timestamptz NOT NULL)`, `completed_at`, `completed_by_attempt_id (FK -> contact_attempts.id nullable)`, `created_at`, `updated_at`

### 2.5 Financial Ledger & Sales
- **`vouchers`**:
  - `id (PK uuid)`, `voucher_number (varchar(40) UNIQUE)`, `institution_id (FK)`, `created_by_user_id (FK)`, `approved_by_user_id (FK nullable)`
  - `approval_status (voucher_approval_status)`, `payment_status (voucher_payment_status)`
  - `total_amount_paisa (bigint NOT NULL)`, `paid_amount_paisa (bigint NOT NULL DEFAULT 0)`
  - `attachment_url`, `notes`, `submitted_at`, `approved_at`, `rejected_at`, `rejection_reason`, `created_at`, `updated_at`
  - **SQL CHECK Constraints**:
    - `vouchers_total_positive`: `total_amount_paisa > 0`
    - `vouchers_paid_bounds`: `paid_amount_paisa >= 0 AND paid_amount_paisa <= total_amount_paisa`
    - `vouchers_payment_status_consistency`: `(payment_status <> 'FULLY_PAID' OR paid_amount_paisa = total_amount_paisa) AND (payment_status <> 'UNPAID' OR paid_amount_paisa = 0) AND (payment_status <> 'PARTIALLY_PAID' OR (paid_amount_paisa > 0 AND paid_amount_paisa < total_amount_paisa))`
- **`payments`**:
  - `id (PK uuid)`, `voucher_id (FK -> vouchers.id)`, `institution_id (FK -> institutions.id)`
  - `amount_paisa (bigint NOT NULL CHECK > 0)`, `payment_method (payment_method)`, `transaction_reference`, `receipt_url`, `notes`
  - `recorded_by_user_id (FK)`, `paid_at (timestamptz NOT NULL)`, `created_at`
- **`sale_completion_rules`**:
  - `id (PK uuid)`, `rule_name`, `is_active`, `require_approved_voucher`, `require_full_payment`, `minimum_payment_percent`, `require_third_follow_up_stage`, `updated_by_user_id (FK)`, `created_at`, `updated_at`
- **`sales`**:
  - `id (PK uuid)`, `institution_id (FK UNIQUE)`, `voucher_id (FK UNIQUE)`, `completion_mode (sale_completion_mode)`, `rule_id (FK nullable)`, `closed_by_user_id (FK nullable)`, `total_sale_amount_paisa (bigint NOT NULL CHECK > 0)`, `notes`, `completed_at`, `created_at`

### 2.6 Audit Trail
- **`audit_logs`**:
  - `id (PK uuid)`, `actor_user_id (FK nullable)`, `action (varchar(80))`, `entity_type (varchar(60))`, `entity_id (varchar(64))`
  - `before_data (jsonb)`, `after_data (jsonb)`, `metadata (jsonb)`, `created_at (timestamptz NOT NULL)`

---

## 3. Critical Indexing Plan
- `institutions`: `UNIQUE (eiin)`, composite `(division, district, thana)`, `(institute_type)`, `(current_stage, sale_status)`, `(assigned_to_user_id, next_follow_up_at)`, `(priority)`.
- `institution_contacts`: `(institution_id, is_primary)`.
- `contact_attempts`: `(institution_id, attempted_at DESC)`, `(performed_by_user_id, attempted_at DESC)`.
- `action_plans`: `(assigned_to_user_id, task_state, due_date)`, `(institution_id, task_state)`.
- `vouchers`: `UNIQUE (voucher_number)`, `(institution_id, approval_status, payment_status)`.
- `payments`: `(voucher_id, paid_at DESC)`, `(institution_id)`.
- `audit_logs`: `(entity_type, entity_id, created_at DESC)`, `(actor_user_id, created_at DESC)`.
