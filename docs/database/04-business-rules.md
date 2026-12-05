# Automata Pro CRM — Database & Domain Business Rules

Every rule below is enforced at **both** the server domain service layer (Zod + TypeScript transactional services) and the PostgreSQL schema/constraint layer where expressible in SQL.

---

## 1. Excel Import & CRM Non-Overwrite Rules

1. **EIIN String Identity**:
   - `institutions.eiin` is stored as `varchar(20)` matching `^[0-9]{4,20}$` (never cast to float/int in SQL columns), preserving leading zeros and preventing duplicates via a unique constraint/index.
2. **Header Auto-Detection & Metadata Preservation**:
   - Excel parser scans up to 10 top rows for `EIIN_NO`, storing any preceding banner text (`"School & College; College data\nBased on Esurvey: 2024"`) on `import_batches.source_banner` and `institution_source_records.source_banner`.
   - Every imported row appends an immutable snapshot to `institution_source_records` containing `raw_headers`, `raw_row_data`, `source_file_name`, `source_row_number`, and SHA-256 `row_checksum`.
3. **CRM Isolation Guarantee (Idempotent Upsert)**:
   - Re-importing an Excel file updates **only** BANBEIS directory fields (`name`, `institute_type`, `raw_institute_type`, `education_level`, `division`, `district`, `thana`, `post_office`, `official_email`, `management_type`, `is_mpo`, `co_ed_status`, `geographical_position`, `area_status`, `banbeis_survey_year`, `updated_at`).
   - An Excel import **must never** update `institutions.priority`, `institutions.assigned_to_user_id`, `institutions.assigned_team_id`, `institutions.crm_notes`, `institutions.deleted_at`, `sales_records`, `institution_contacts`, `institution_locations`, `followup_activities`, `action_plans`, `vouchers`, or `voucher_payments`.
4. **Zero Synthetic Data**:
   - Never fabricate institution phone numbers, WhatsApp numbers, or GPS coordinates. Missing fields stay `NULL`.
   - Literal BANBEIS `'None'` placeholders normalize to SQL `NULL` on clean query columns while staying verbatim in `institution_source_records.raw_row_data`.
   - Malformed source `EMAIL` strings (observed on 6 rows in the real datasets) degrade to `official_email = NULL` and emit a `WARNING` row in `import_errors` rather than silently discarding valid institutions.

---

## 2. Sales Pipeline & Follow-up Guardrails

1. **Ordered Four-Stage Workflow**:
   - `1. PROPOSAL_VISIT` (Proposal Visit)
   - `2. FIRST_FOLLOW_UP` (First Follow-up — Decision)
   - `3. SECOND_FOLLOW_UP` (Second Follow-up — Finalization)
   - `4. THIRD_FOLLOW_UP` (Third Follow-up — Voucher Submission & Sale)
2. **Active Deal Uniqueness**:
   - Only one active (`is_active = true AND deleted_at IS NULL`) `sales_records` row may exist per institution at a time.
3. **Failed Contact Attempt Guardrail**:
   - Contact outcomes `NO_ANSWER`, `PHONE_OFF`, `WRONG_NUMBER`, `EMAIL_BOUNCED`, and `MEETING_CANCELLED` force `is_contact_completed = false`.
   - SQL `CHECK` constraint (`NOT (stage_completed = true AND is_contact_completed = false)`) guarantees a failed contact attempt can **never** complete a follow-up stage or transition an `action_plans` task to `COMPLETED`.
   - Failed attempts still log to `followup_activities`, update `sales_records.last_contacted_at`, and optionally schedule a retry `next_follow_up_at`.
4. **Stage Transition Transaction**:
   - Advancing or changing `sales_records.current_stage` executes inside a single PostgreSQL transaction that locks the `sales_records` row, updates `current_stage`, inserts a `followup_activities` record (`previous_stage`, `next_stage`, `stage_completed`), and appends an `audit_logs` entry.

---

## 3. Priority vs Task Status Independence

1. **Institution Priority (`institutions.priority`)**:
   - Dimensions: `VERY_IMPORTANT` (`#800020` Maroon), `MEDIUM` (`#F28C28` Orange), `LOW` (`#FACC15` Yellow), or `NULL` (untriaged cold directory record).
   - Stored exclusively on `institutions` (not mixed into `action_plans.task_status`).
2. **Task Status (`action_plans.task_status`)**:
   - Stored values: `PENDING` (Light Gray `#D1D5DB`) or `COMPLETED` (Green `#16A34A`).
   - **`OVERDUE` is strictly derived** (`task_status = 'PENDING' AND due_date < current_threshold`) via SQL view/query projection — never stored as a separate mutable enum that could drift out of sync with wall-clock time.
   - A `PENDING` task can belong to a `VERY_IMPORTANT`, `MEDIUM`, or `LOW` institution without modifying either dimension.

---

## 4. Vouchers, Payments & Sale Completion

1. **Voucher Financial Invariants (Enforced by DB `CHECK` Constraints)**:
   - `gross_amount_paisa > 0`
   - `0 <= discount_amount_paisa < gross_amount_paisa`
   - `net_amount_paisa = gross_amount_paisa - discount_amount_paisa`
   - `0 <= paid_amount_paisa <= net_amount_paisa` (prevents overpayment)
   - `payment_status = 'UNPAID'` iff `paid_amount_paisa = 0`
   - `payment_status = 'PARTIALLY_PAID'` iff `0 < paid_amount_paisa < net_amount_paisa`
   - `payment_status = 'FULLY_PAID'` iff `paid_amount_paisa = net_amount_paisa`
   - **Rule:** A partially paid voucher can **never** be marked `FULLY_PAID`.
2. **Transactional, Idempotent Payment Recording**:
   - Payment submission requires a client/server `idempotency_key` (`UNIQUE` on `voucher_payments`).
   - Transaction flow:
     1. `BEGIN`
     2. Check `idempotency_key` (if already present, safely return the prior payment without double-crediting).
     3. `SELECT ... FROM vouchers WHERE id = $1 FOR UPDATE` (verify voucher `approval_status = 'APPROVED'`, or fail if rejected/void/unapproved per configured rule).
     4. Verify `paid_amount_paisa + amount_paisa <= net_amount_paisa`.
     5. `INSERT INTO voucher_payments (...)`.
     6. `UPDATE vouchers SET paid_amount_paisa = ..., payment_status = ...`.
     7. Update `sales_records.sale_status` (`PARTIALLY_PAID` / evaluate `sale_completion_rules` for `AUTO` `WON`).
     8. `INSERT INTO audit_logs (...)`.
     9. `COMMIT`.
3. **Automatic vs Manual Sale Completion**:
   - **Automatic (`AUTO`)**: Triggered only inside the payment/approval transaction when **all** conditions on the active `sale_completion_rules` row hold (defaults: `approval_status = 'APPROVED'`, `paid_amount_paisa = net_amount_paisa` / meets `minimum_payment_percent`, and `sales_records.current_stage = 'THIRD_FOLLOW_UP'`).
   - **Manual (`MANUAL`)**: Allowed only for actors possessing the `sales:complete_manual` permission (verified server-side via `roles`/`permissions`), sets `completion_mode = 'MANUAL'`, records `closed_by_user_id` and `won_at`, and creates a mandatory `audit_logs` record (`SALE_COMPLETED_MANUAL`) with justification metadata.
