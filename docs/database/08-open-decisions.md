# Automata Pro CRM — Open Decisions & Assumptions Requiring Approval

Per Section 1 and Section 12 of the database engineering specification, ambiguous rules and conflicting requirements are surfaced explicitly below rather than silently assumed.

---

## 1. Critical Decisions Requiring Explicit Confirmation

### Decision 1 — Excel Dataset Scope for Initial Seeding (`14,135` vs `33,853`)
- **Context**: Section 3 specifies importing *School & College* (`4,876` rows) and *Madrasa* (`9,259` rows) = **14,135** institutions. However, `data for your analyze/` also contains a third file added on 2026-12-05: `স্কুল পুরো বাংলাদেশ.xlsx` (**19,718** `SCHOOL` records), bringing the zero-overlap total to **33,853** institutions.
- **Proposed Default**: Support all 3 formats identically in the schema & import pipeline, and import **all 33,853** (or restrict initial seed to **14,135** if you want only Madrasa + School & College initially). **Please confirm your preferred initial import scope.**

### Decision 2 — Priority Label Normalization (`CRITICAL` vs `VERY_IMPORTANT`)
- **Context**: Prior Phase 1 schema/SDD (`0000_same_dragon_lord.sql`) used enum value `CRITICAL` (`#800020`), whereas Section 5 specifies **`Very Important — Maroon`**, `Medium — Orange`, `Low — Yellow`. Note that `#800020` is Maroon.
- **Proposed Resolution**: Rename the `priority_level` enum value to `'VERY_IMPORTANT' | 'MEDIUM' | 'LOW'` (representing Maroon `#800020`, Orange `#F28C28`, Yellow `#FACC15`), with bilingual display labels `Very Important / অত্যন্ত জরুরি`. **Please confirm.**

### Decision 3 — Overdue Cutoff Rule (`Asia/Dhaka` End-of-Day vs Exact Timestamp)
- **Context**: Section 5 states `Overdue — Derived from due date and incomplete status`.
- **Assumption / Options**:
  - **Option A (Recommended)**: A `PENDING` action plan is `OVERDUE` once `due_date < date_trunc('day', now() AT TIME ZONE 'Asia/Dhaka') AT TIME ZONE 'Asia/Dhaka'` (i.e., due before today in Bangladesh time — matching "Daily / Upcoming / Overdue" calendar day semantics), OR
  - **Option B**: Exact timestamp comparison `due_date < now()`.
- **Please confirm Option A or Option B.**

### Decision 4 — Voucher Payment Pre-Approval Policy
- **Context**: Section 6 supports voucher generation, approval status, and partial payments.
- **Assumption / Options**:
  - **Option A (Recommended)**: Only `APPROVED` vouchers may accept `voucher_payments` (prevents recording cash/bKash against unverified/draft vouchers).
  - **Option B**: Allow advance payments against `PENDING_APPROVAL` vouchers and block `AUTO` sale completion until `APPROVED`.
- **Please confirm Option A or Option B.**

### Decision 5 — Automatic Sale Completion Criteria
- **Context**: Section 6 states *"Automatic sale completion should occur only when the configured business conditions are satisfied."*
- **Proposed Default (`sale_completion_rules` seed)**:
  1. Voucher `approval_status = 'APPROVED'`
  2. `payment_status = 'FULLY_PAID'` (`paid_amount_paisa = net_amount_paisa`, 100%)
  3. `sales_records.current_stage = 'THIRD_FOLLOW_UP'`
- **Open Question**: Should partial payments (e.g. >= 50% down payment) ever trigger automatic `WON`, or strictly 100% full payment unless a Manager/Admin performs audited Manual completion? (Default proposed: strictly 100% full payment for `AUTO`!)

### Decision 6 — Removing/Consolidating Superseded Empty Tables from `0000_same_dragon_lord.sql`
- **Context**: The earlier `0000_same_dragon_lord.sql` created `sales`, `payments`, `contact_attempts`, and `stage_transitions` (all currently **0 rows** in live `neondb`). The new blueprint replaces them with the explicit tables requested in Section 2: `sales_records`, `voucher_payments`, `followup_activities`, plus `roles`, `permissions`, `role_permissions`, `user_roles`, `institution_locations`, `import_errors`, and `notifications`.
- **Proposed Migration Plan**:
  - Since all 4 older tables are empty (`0` rows), we can either:
    - **Option A (Clean Schema — Recommended)**: Create the finalized 23-table schema in incremental migration `0001_finalize_crm_blueprint.sql`, migrating/retiring the 4 empty prototype tables (`sales`, `payments`, `contact_attempts`, `stage_transitions`) cleanly and altering existing tables (`users`, `institutions`, `institution_contacts`, `action_plans`, `vouchers`, `import_batches`) in place, preserving all 3 existing rows in `audit_logs`.
    - **Option B**: Keep legacy tables unused alongside new ones.
- **Note**: Under Section 11 & 12, **no migration (`0001_...`) will be generated or applied to Neon until you explicitly approve this plan**.

### Decision 7 — Multiple Active Vouchers per Sale Record vs One Voucher per Deal
- **Proposed Default**: Allow `sales_records` to have `1..N` vouchers (`vouchers.sales_record_id` non-unique, e.g., if a previous voucher was `REJECTED` or `VOID` and a replacement voucher is issued), while enforcing via partial unique index at most **one non-void/non-rejected active voucher** (`WHERE approval_status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED')`) per `sales_record_id` unless split invoicing is desired. **Please confirm.**

### Decision 8 — Soft Delete Retention & EIIN Reactivation
- **Proposed Default**: `institutions.eiin` enforces uniqueness across active records (`UNIQUE (eiin) WHERE deleted_at IS NULL`) OR globally unique across all rows (`UNIQUE (eiin)`) so soft-deleted institutions can be cleanly restored or re-activated by Excel import without duplicate EIIN creation. **Recommended**: Keep `institutions.eiin` globally `UNIQUE` and restore `deleted_at = NULL` only via explicit Admin restore (Excel re-import logs a warning if matching a soft-deleted EIIN rather than silently resurrecting a deleted record).
