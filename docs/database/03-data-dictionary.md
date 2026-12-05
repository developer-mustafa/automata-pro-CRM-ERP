# Automata Pro CRM — PostgreSQL Data Dictionary

All tables reside in the `public` schema, use `uuid` primary keys (`defaultRandom()` / `gen_random_uuid()`), and use `timestamptz` (`timestamp with time zone`) for temporal fields. Monetary values use `bigint` paisa (`1 BDT = 100 paisa`).

---

## 1. Enumerations (`pgEnum`)

| Enum Name | Values | Notes |
| :--- | :--- | :--- |
| `locale_code` | `'en'`, `'bn'` | User UI language preference |
| `institute_type` | `'MADRASHA'`, `'SCHOOL'`, `'COLLEGE'`, `'SCHOOL_AND_COLLEGE'`, `'OTHER'` | Normalized from Excel `INSTITUTE_TYPE_NAME` |
| `mpo_status` | `'YES'`, `'NO'`, `'NOT_APPLICABLE'`, `'UNKNOWN'` | Normalized from Excel `IS_MPO` |
| `priority_level` | `'VERY_IMPORTANT'`, `'MEDIUM'`, `'LOW'` | Maroon `#800020`, Orange `#F28C28`, Yellow `#FACC15` |
| `sales_stage` | `'PROPOSAL_VISIT'`, `'FIRST_FOLLOW_UP'`, `'SECOND_FOLLOW_UP'`, `'THIRD_FOLLOW_UP'` | 4 ordered B2B sales stages |
| `sale_status` | `'OPEN'`, `'VOUCHER_SUBMITTED'`, `'PARTIALLY_PAID'`, `'WON'`, `'LOST'` | Deal lifecycle status |
| `sale_completion_mode` | `'MANUAL'`, `'AUTO'` | How a `WON` deal closed |
| `task_status` | `'PENDING'`, `'COMPLETED'` | Stored state; `OVERDUE` derived from `PENDING` + `due_date` |
| `contact_method` | `'PHONE'`, `'WHATSAPP'`, `'EMAIL'`, `'IN_PERSON_VISIT'`, `'OTHER'` | Outreach channel |
| `contact_outcome` | `'CONNECTED_INTERESTED'`, `'CONNECTED_CALLBACK_REQUESTED'`, `'CONNECTED_NOT_INTERESTED'`, `'PROPOSAL_PRESENTED'`, `'VOUCHER_DISCUSSED'`, `'NO_ANSWER'`, `'PHONE_OFF'`, `'WRONG_NUMBER'`, `'EMAIL_BOUNCED'`, `'MEETING_CANCELLED'` | Determines `is_contact_completed` eligibility |
| `location_source` | `'USER_VERIFIED'`, `'GOOGLE_MAPS_PIN'`, `'FIELD_VISIT_GPS'`, `'IMPORTED_DATASET'` | Provenance of coordinates (never synthetic) |
| `import_batch_status` | `'PREVIEWED'`, `'STAGED'`, `'PROCESSING'`, `'COMPLETED'`, `'COMPLETED_WITH_ERRORS'`, `'FAILED'` | Batch execution state |
| `import_row_status` | `'VALID'`, `'INVALID'`, `'DUPLICATE_IN_FILE'`, `'APPLIED'`, `'SKIPPED'` | Staging row status |
| `import_severity` | `'ERROR'`, `'WARNING'` | Distinguishes rejected rows vs dirty-but-accepted warnings |
| `voucher_approval_status` | `'DRAFT'`, `'PENDING_APPROVAL'`, `'APPROVED'`, `'REJECTED'`, `'VOID'` | Approval workflow |
| `voucher_payment_status` | `'UNPAID'`, `'PARTIALLY_PAID'`, `'FULLY_PAID'` | Strictly constrained against `paid_amount_paisa` |
| `payment_method` | `'CASH'`, `'BANK_TRANSFER'`, `'BKASH'`, `'NAGAD'`, `'CHEQUE'`, `'OTHER'` | Payment instrument |
| `notification_type` | `'OVERDUE_FOLLOWUP'`, `'TASK_ASSIGNED'`, `'VOUCHER_APPROVAL'`, `'PAYMENT_RECORDED'`, `'SALE_WON'`, `'IMPORT_COMPLETED'`, `'SYSTEM'` | Notification category |

---

## 2. Authentication, RBAC & Teams

### `users`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `name` | `text` | No | — | Display name (supports Bangla & English UTF-8) |
| `email` | `varchar(255)` | No | — | Partial unique index where `deleted_at IS NULL` |
| `email_verified` | `timestamptz` | Yes | `NULL` | Auth.js verification timestamp |
| `image` | `text` | Yes | `NULL` | Avatar URL/key |
| `password_hash` | `text` | Yes | `NULL` | Bcrypt/Argon2 hash (server-only) |
| `phone` | `varchar(30)` | Yes | `NULL` | Staff contact phone |
| `preferred_locale` | `locale_code` | No | `'en'` | Bilingual preference |
| `is_active` | `boolean` | No | `true` | Account enabled flag |
| `deleted_at` | `timestamptz` | Yes | `NULL` | Soft delete marker |
| `created_at` | `timestamptz` | No | `now()` | Record creation time |
| `updated_at` | `timestamptz` | No | `now()` | Last update time |

### `roles`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `slug` | `varchar(50)` | No | — | UNIQUE (`admin`, `manager`, `sales_rep`, `finance`, `viewer`) |
| `name_en` | `varchar(100)` | No | — | English role title |
| `name_bn` | `varchar(100)` | No | — | Bangla role title |
| `description` | `text` | Yes | `NULL` | Role scope description |
| `is_system` | `boolean` | No | `true` | Prevents accidental deletion of built-in roles |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `permissions`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `code` | `varchar(100)` | No | — | UNIQUE capability code (e.g., `vouchers:approve`) |
| `module` | `varchar(50)` | No | — | Functional area (`institutions`, `imports`, `vouchers`, `sales`, `admin`) |
| `description` | `text` | Yes | `NULL` | Human-readable meaning |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `user_roles` & `role_permissions`
- **`user_roles`**: `id (PK)`, `user_id (FK -> users.id CASCADE)`, `role_id (FK -> roles.id RESTRICT)`, `assigned_by_user_id (FK -> users.id SET NULL)`, `created_at`, `updated_at`. Unique `(user_id, role_id)`.
- **`role_permissions`**: `id (PK)`, `role_id (FK -> roles.id CASCADE)`, `permission_id (FK -> permissions.id CASCADE)`, `created_at`. Unique `(role_id, permission_id)`.

### `teams`, `team_members`, and Auth.js (`accounts`, `sessions`, `verification_tokens`)
- **`teams`**: `id (PK)`, `name (UNIQUE)`, `description`, `lead_user_id (FK)`, `assigned_divisions (jsonb)`, `assigned_districts (jsonb)`, `is_active`, `deleted_at`, `created_at`, `updated_at`.
- **`team_members`**: `id (PK)`, `team_id (FK)`, `user_id (FK)`, `role_in_team`, `joined_at`, `updated_at`. Unique `(team_id, user_id)`.
- **`accounts`**, **`sessions`**, **`verification_tokens`**: Auth.js Drizzle Adapter standard schema.

---

## 3. Institutions, Contacts & Locations

### `institutions`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `eiin` | `varchar(20)` | No | — | UNIQUE (`institutions_eiin_uidx`), strict digit string (`CHECK eiin ~ '^[0-9]{4,20}$'`) |
| `name` | `text` | No | — | Normalized institution name (English from BANBEIS) |
| `name_bn` | `text` | Yes | `NULL` | Optional Bangla Unicode institution name |
| `institute_type` | `institute_type` | No | — | Normalized classification |
| `raw_institute_type` | `text` | No | — | Exact source value (`MADRASHA`, `SCHOOL & COLLEGE`, `COLLEGE`, `SCHOOL`) |
| `education_level` | `text` | No | — | E.g., `Dakhil`, `Alim`, `Secondary`, `Higher Secondary`, `Degree (Pass)` |
| `division` | `text` | No | — | Bangladesh division (`Barishal`, `Chattogram`, `Dhaka`, etc.) |
| `district` | `text` | No | — | Bangladesh district |
| `thana` | `text` | No | — | Upazila / Thana |
| `post_office` | `text` | Yes | `NULL` | Normalized (`'None'` -> `NULL`) |
| `official_email` | `text` | Yes | `NULL` | Validated email (`NULL` if malformed in BANBEIS source) |
| `management_type` | `text` | Yes | `NULL` | Normalized (`'None'` -> `NULL`) |
| `is_mpo` | `mpo_status` | No | `'UNKNOWN'` | MPO status |
| `co_ed_status` | `text` | Yes | `NULL` | `INSTITUTE_FOR_WHOM` (`'None'` -> `NULL`) |
| `geographical_position` | `text` | Yes | `NULL` | `PLAIN LAND`, `CHAR`, `HAOR/...`, etc. |
| `area_status` | `text` | Yes | `NULL` | `RURAL`, `CITY CORPORATION`, etc. |
| `banbeis_survey_year` | `integer` | Yes | `NULL` | Survey year (`2024`) |
| `priority` | `priority_level` | Yes | `NULL` | Independent institution priority (`VERY_IMPORTANT` / `MEDIUM` / `LOW`) |
| `assigned_to_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (SET NULL), CRM-owned |
| `assigned_team_id` | `uuid` | Yes | `NULL` | FK -> `teams.id` (SET NULL), CRM-owned |
| `crm_notes` | `text` | Yes | `NULL` | General CRM notes (protected from Excel overwrite) |
| `deleted_at` | `timestamptz` | Yes | `NULL` | Soft delete marker |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `institution_contacts`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`CASCADE`) |
| `full_name` | `text` | No | — | Contact person name (Bangla/English) |
| `designation` | `text` | Yes | `NULL` | Principal, Super, Headmaster, Clerk, etc. |
| `raw_phone` | `varchar(40)` | Yes | `NULL` | Verbatim user/import phone string (never fabricated) |
| `normalized_phone` | `varchar(20)` | Yes | `NULL` | Canonical `+8801XXXXXXXXX` E.164 format for dialing/dedup |
| `raw_whatsapp` | `varchar(40)` | Yes | `NULL` | Verbatim WhatsApp number string |
| `normalized_whatsapp` | `varchar(20)` | Yes | `NULL` | Digits/E.164 for `https://wa.me/...` Click-to-Chat |
| `email` | `text` | Yes | `NULL` | Direct contact email |
| `is_primary` | `boolean` | No | `false` | Primary contact flag (partial unique index max 1 primary active contact per institution) |
| `is_active` | `boolean` | No | `true` | Active contact status |
| `notes` | `text` | Yes | `NULL` | Contact-specific notes |
| `created_by_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (`SET NULL`) |
| `deleted_at` | `timestamptz` | Yes | `NULL` | Soft delete marker |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `institution_locations`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`CASCADE`) |
| `latitude` | `double precision` | Yes | `NULL` | `CHECK (latitude IS NULL OR (latitude >= 20.0 AND latitude <= 27.0))` (Bangladesh bounding check or standard `-90..90`) |
| `longitude` | `double precision` | Yes | `NULL` | `CHECK (longitude IS NULL OR (longitude >= -180.0 AND longitude <= 180.0))` |
| `verified_map_url` | `text` | Yes | `NULL` | Verified Google Maps URL when confirmed |
| `address_line` | `text` | Yes | `NULL` | Street/bazar/para details in Bangla or English |
| `source` | `location_source` | No | `'USER_VERIFIED'` | Provenance of coordinates |
| `is_primary` | `boolean` | No | `true` | Partial unique index max 1 primary active location per institution |
| `verified_by_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (`SET NULL`) |
| `verified_at` | `timestamptz` | Yes | `NULL` | Verification timestamp |
| `deleted_at` | `timestamptz` | Yes | `NULL` | Soft delete marker |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

---

## 4. Sales Pipeline, Follow-up Activities & Action Plans

### `sales_records`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`RESTRICT`). Partial unique index for active deal (`WHERE is_active = true AND deleted_at IS NULL`) |
| `assigned_to_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (`SET NULL`) |
| `assigned_team_id` | `uuid` | Yes | `NULL` | FK -> `teams.id` (`SET NULL`) |
| `current_stage` | `sales_stage` | No | `'PROPOSAL_VISIT'` | Current pipeline stage |
| `sale_status` | `sale_status` | No | `'OPEN'` | `OPEN`, `VOUCHER_SUBMITTED`, `PARTIALLY_PAID`, `WON`, `LOST` |
| `completion_mode` | `sale_completion_mode` | Yes | `NULL` | `MANUAL` or `AUTO` when `WON` |
| `rule_id` | `uuid` | Yes | `NULL` | FK -> `sale_completion_rules.id` (`SET NULL`) |
| `closed_by_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (`SET NULL`) |
| `final_sale_amount_paisa` | `bigint` | Yes | `NULL` | `CHECK (final_sale_amount_paisa IS NULL OR final_sale_amount_paisa > 0)` |
| `lost_reason` | `text` | Yes | `NULL` | Required when `sale_status = 'LOST'` |
| `last_contacted_at` | `timestamptz` | Yes | `NULL` | Latest outreach timestamp |
| `next_follow_up_at` | `timestamptz` | Yes | `NULL` | Next scheduled follow-up |
| `won_at` | `timestamptz` | Yes | `NULL` | Closure timestamp |
| `notes` | `text` | Yes | `NULL` | Deal summary notes |
| `is_active` | `boolean` | No | `true` | Supports future renewal/repeat deal cycles cleanly |
| `deleted_at` | `timestamptz` | Yes | `NULL` | Soft delete marker |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `followup_activities` (Append-Only Activity & Transition Log)
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`RESTRICT`) |
| `sales_record_id` | `uuid` | No | — | FK -> `sales_records.id` (`RESTRICT`) |
| `contact_id` | `uuid` | Yes | `NULL` | FK -> `institution_contacts.id` (`SET NULL`) |
| `action_plan_id` | `uuid` | Yes | `NULL` | FK -> `action_plans.id` (`SET NULL`) |
| `performed_by_user_id` | `uuid` | No | — | FK -> `users.id` (`RESTRICT`) |
| `stage` | `sales_stage` | No | — | Stage during activity |
| `previous_stage` | `sales_stage` | Yes | `NULL` | Populated if activity transitioned stage |
| `next_stage` | `sales_stage` | Yes | `NULL` | New stage if transitioned |
| `contact_method` | `contact_method` | No | — | Channel used |
| `outcome` | `contact_outcome` | No | — | Attempt result |
| `is_contact_attempted` | `boolean` | No | `true` | Attempt logged flag |
| `is_contact_completed` | `boolean` | No | — | `false` for failed attempts (`NO_ANSWER`, `PHONE_OFF`, `WRONG_NUMBER`, `EMAIL_BOUNCED`, `MEETING_CANCELLED`) |
| `stage_completed` | `boolean` | No | `false` | `CHECK (NOT (stage_completed = true AND is_contact_completed = false))` — DB-level guardrail! |
| `discussion_result` | `text` | Yes | `NULL` | Summary of discussion decision |
| `notes` | `text` | No | — | Detailed Bangla/English notes |
| `next_follow_up_at` | `timestamptz` | Yes | `NULL` | Follow-up scheduled date |
| `activity_at` | `timestamptz` | No | `now()` | When contact occurred |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `action_plans`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`CASCADE`) |
| `sales_record_id` | `uuid` | Yes | `NULL` | FK -> `sales_records.id` (`SET NULL`) |
| `assigned_to_user_id` | `uuid` | No | — | FK -> `users.id` (`RESTRICT`) |
| `assigned_by_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (`SET NULL`) |
| `stage` | `sales_stage` | No | — | Associated pipeline stage |
| `task_status` | `task_status` | No | `'PENDING'` | `PENDING` or `COMPLETED` (`OVERDUE` derived from `task_status = 'PENDING' AND due_date < ...`) |
| `title` | `text` | No | — | Action plan summary |
| `notes` | `text` | Yes | `NULL` | Instructions / details |
| `due_date` | `timestamptz` | No | — | Scheduled due date/time |
| `completed_at` | `timestamptz` | Yes | `NULL` | `CHECK ((task_status = 'COMPLETED' AND completed_at IS NOT NULL) OR (task_status = 'PENDING' AND completed_at IS NULL))` |
| `completed_by_activity_id` | `uuid` | Yes | `NULL` | Optional successful `followup_activities.id` |
| `overdue_notified_at` | `timestamptz` | Yes | `NULL` | Prevents duplicate overdue alerts |
| `deleted_at` | `timestamptz` | Yes | `NULL` | Soft delete marker |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

---

## 5. Vouchers, Payments & Sale Completion

### `vouchers`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `voucher_number` | `varchar(40)` | No | — | UNIQUE human-readable voucher code (`APC-2026-00001`) |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`RESTRICT`) |
| `sales_record_id` | `uuid` | No | — | FK -> `sales_records.id` (`RESTRICT`) |
| `created_by_user_id` | `uuid` | No | — | FK -> `users.id` (`RESTRICT`) |
| `approved_by_user_id` | `uuid` | Yes | `NULL` | FK -> `users.id` (`SET NULL`) |
| `approval_status` | `voucher_approval_status` | No | `'DRAFT'` | `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `VOID` |
| `payment_status` | `voucher_payment_status` | No | `'UNPAID'` | `UNPAID`, `PARTIALLY_PAID`, `FULLY_PAID` |
| `gross_amount_paisa` | `bigint` | No | — | `CHECK (gross_amount_paisa > 0)` |
| `discount_amount_paisa` | `bigint` | No | `0` | `CHECK (discount_amount_paisa >= 0 AND discount_amount_paisa < gross_amount_paisa)` |
| `net_amount_paisa` | `bigint` | No | — | `CHECK (net_amount_paisa = gross_amount_paisa - discount_amount_paisa AND net_amount_paisa > 0)` |
| `paid_amount_paisa` | `bigint` | No | `0` | `CHECK (paid_amount_paisa >= 0 AND paid_amount_paisa <= net_amount_paisa)` |
| `attachment_key` | `text` | Yes | `NULL` | Neon Object Storage key for voucher scan/PDF |
| `notes` | `text` | Yes | `NULL` | Billing / discount justification |
| `submitted_at` | `timestamptz` | Yes | `NULL` | Submission time |
| `approved_at` | `timestamptz` | Yes | `NULL` | Approval time |
| `rejected_at` | `timestamptz` | Yes | `NULL` | Rejection time |
| `rejection_reason` | `text` | Yes | `NULL` | Rejection notes |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

> **Payment Status Consistency CHECK**: `(payment_status <> 'FULLY_PAID' OR paid_amount_paisa = net_amount_paisa) AND (payment_status <> 'UNPAID' OR paid_amount_paisa = 0) AND (payment_status <> 'PARTIALLY_PAID' OR (paid_amount_paisa > 0 AND paid_amount_paisa < net_amount_paisa))`. Outstanding balance is `net_amount_paisa - paid_amount_paisa`.

### `voucher_payments`
| Column | Type | Nullable | Default | Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | No | `gen_random_uuid()` | PK |
| `voucher_id` | `uuid` | No | — | FK -> `vouchers.id` (`RESTRICT`) |
| `institution_id` | `uuid` | No | — | FK -> `institutions.id` (`RESTRICT`) |
| `idempotency_key` | `varchar(100)` | No | — | UNIQUE (`voucher_payments_idempotency_uidx`) preventing duplicate submission |
| `amount_paisa` | `bigint` | No | — | `CHECK (amount_paisa > 0)` |
| `payment_method` | `payment_method` | No | — | Payment method |
| `payment_reference` | `text` | Yes | `NULL` | Bank slip, bKash/Nagad TrxID, cheque no. |
| `receipt_key` | `text` | Yes | `NULL` | Neon Object Storage key for payment receipt |
| `notes` | `text` | Yes | `NULL` | Payment notes |
| `recorded_by_user_id` | `uuid` | No | — | FK -> `users.id` (`RESTRICT`) |
| `paid_at` | `timestamptz` | No | — | Payment collection timestamp |
| `created_at` | `timestamptz` | No | `now()` | Created timestamp |
| `updated_at` | `timestamptz` | No | `now()` | Updated timestamp |

### `sale_completion_rules`
- `id (PK)`, `rule_name`, `is_active`, `require_approved_voucher (default true)`, `require_full_payment (default true)`, `minimum_payment_percent (default 100)`, `require_third_follow_up_stage (default true)`, `updated_by_user_id (FK)`, `created_at`, `updated_at`.

---

## 6. Imports, Notifications & Audit

### `import_batches`
- `id (PK)`, `file_name`, `file_size_bytes`, `file_checksum`, `storage_key` (Neon Object Storage key), `source_sheet_name`, `source_banner`, `detected_header_row`, `status`, `total_rows`, `valid_rows`, `invalid_rows`, `duplicate_in_file_rows`, `warning_rows`, `inserted_count`, `updated_count`, `skipped_count`, `uploaded_by_user_id (FK)`, `started_at`, `completed_at`, `created_at`, `updated_at`.

### `import_errors`
- `id (PK)`, `batch_id (FK -> import_batches.id CASCADE)`, `row_number`, `eiin`, `severity (ERROR | WARNING)`, `error_code (varchar(60))`, `message (text)`, `raw_row_data (jsonb)`, `created_at`.

### `import_staging_rows` & `institution_source_records`
- **`import_staging_rows`**: `id (PK)`, `batch_id (FK CASCADE)`, `row_number`, `eiin`, `validation_status`, `validation_errors (jsonb)`, `normalized_data (jsonb)`, `raw_data (jsonb)`, `created_at`.
- **`institution_source_records`**: `id (PK)`, `institution_id (FK CASCADE)`, `eiin`, `import_batch_id (FK CASCADE)`, `source_file_name`, `source_sheet_name`, `source_banner`, `source_row_number`, `source_survey_year`, `raw_headers (jsonb)`, `raw_row_data (jsonb)`, `row_checksum`, `imported_at`. Unique `(institution_id, import_batch_id)`.

### `notifications`
- `id (PK)`, `user_id (FK -> users.id CASCADE)`, `institution_id (FK -> institutions.id SET NULL)`, `type (notification_type)`, `title_en`, `title_bn`, `body_en`, `body_bn`, `action_url`, `is_read (default false)`, `read_at`, `deleted_at`, `created_at`, `updated_at`.

### `audit_logs`
- `id (PK)`, `actor_user_id (FK -> users.id SET NULL)`, `action (varchar(80))`, `entity_type (varchar(60))`, `entity_id (varchar(64))`, `before_data (jsonb)`, `after_data (jsonb)`, `metadata (jsonb)`, `created_at`. (Append-only; never updated or deleted.)
