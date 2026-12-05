# Automata Pro CRM — System Design Document (SDD)

**Version:** 1.0 (Phase 1)  
**Date:** 2026-12-05  
**Product:** Automata Pro — School, College & Madrasa Management ERP Sales & Follow-up CRM (Bangladesh)  
**Architecture Style:** Modular Monolith (Next.js App Router)

---

## 1. System Overview & Goals

Automata Pro CRM manages B2B outreach, follow-up pipelines, daily team action plans, voucher approvals, payment collection, and sale closure across educational institutions in Bangladesh.

### Primary Data Corpus (BANBEIS e-Survey 2024)
Analysis of the supplied Excel files in `data for your analyze/` established three zero-overlap datasets keyed by unique 6-digit string `EIIN_NO`:
1. `মাদ্রাসা পুরো বাংলাদেশ.xlsx` — **9,259** `MADRASHA` records (header on Row 1, 15 columns including `BANBEIS_SURVEY_YEAR`).
2. `স্কুল এন্ড কলেজ পুরো বাংলাদেশ.xlsx` — **4,876** `COLLEGE` and `SCHOOL & COLLEGE` records (banner on Row 1, header on Row 2, 14 columns).
3. `স্কুল পুরো বাংলাদেশ.xlsx` — **19,718** `SCHOOL` records (banner on Row 1, header on Row 2, 14 columns).

- Core target corpus (Madrasa + School & College): **14,135** institutions.
- Combined full corpus across all three files: **33,853** unique institutions across 8 divisions and 64 districts.
- None of the source files contain phone numbers or latitude/longitude coordinates; these remain `null` until entered by staff or imported from verified sources.

---

## 2. Technology Stack & Deployment Topology

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| Framework | Next.js App Router (TypeScript `strict: true`) | Unified SSR/RSC UI + Route Handlers + Server Actions |
| Database | Neon PostgreSQL (`@neondatabase/serverless` / `pg`) | Serverless Postgres with branching & PgBouncer pooling |
| ORM & Migrations | Drizzle ORM + `drizzle-kit` | Type-safe SQL, explicit versioned migrations, zero destructive push |
| Authentication & RBAC | Auth.js (Drizzle Adapter) | Server-verified sessions and role checks |
| Validation | Zod | Shared input/form/API/import schema validation |
| UI & Tables | Tailwind CSS, shadcn/ui, TanStack Table, React Hook Form | Server-paginated dense data tables & bilingual RTL/LTR-safe UI |
| Excel & Reports | ExcelJS + PDF generator | Streaming/buffered `.xlsx` parsing & Excel/PDF exports |
| File Storage | Vercel Blob | Archived Excel uploads, voucher attachments, exported reports |
| Background Jobs | Inngest | Large Excel batch processing, overdue detection, auto-sale checks |
| Hosting | Vercel | Edge/Node serverless deployment with preview branches |

### Connection Strategy (Neon PostgreSQL)
- **Pooled (`DATABASE_URL`, `-pooler`)**: Used by Next.js Server Components, Route Handlers, Server Actions, and Inngest workers.
- **Direct (`DATABASE_URL_UNPOOLED`)**: Used exclusively by `drizzle-kit migrate` and database administrative tooling.

---

## 3. Modular Monolith Architecture

All domain rules live in server-only modules under `src/modules/` and `src/lib/`. React Client Components and pages are strictly presentation + form dispatch layers with zero direct business logic or secrets.

```text
src/
├── app/                     # Next.js App Router pages & API route handlers
│   ├── (auth)/              # Sign-in routes
│   ├── (crm)/               # Bilingual CRM workspace (Dashboard, Institutions, Pipeline, Action Plans, Vouchers, Reports, Imports, Admin)
│   └── api/                 # REST endpoints (Auth.js, Inngest webhook, Blob upload, Export streams)
├── db/
│   ├── index.ts             # Drizzle DB client
│   └── schema/              # Modular PostgreSQL schema definitions
├── lib/
│   ├── import/              # Excel header detection, Zod row validation, normalization, checksums
│   ├── i18n/                # Bangla (bn) & English (en) dictionaries & formatting helpers
│   ├── auth/                # Auth.js config & server-side RBAC policy guards
│   └── money.ts             # BDT <-> Paisa integer arithmetic helpers (no floats)
└── modules/                 # Server-only domain services & transactions
    ├── institutions/        # Server-side search/filter, contacts, map links
    ├── imports/             # Preview, staging, transactional upsert, error reporting
    ├── pipeline/            # Stage transitions, contact attempts, priority management
    ├── action-plans/        # Daily/upcoming/overdue queries, team assignments
    ├── vouchers/            # Voucher approval, transactional payments, manual/auto sale completion
    ├── reports/             # Excel/PDF builders & analytics aggregations
    └── audit/               # Append-only audit logging helper
```

---

## 4. Core Domain Rules & State Machines

### 4.1 Excel Import & CRM Isolation Invariant
- **Unique Key**: `institutions.eiin` is `varchar(20)` `NOT NULL UNIQUE` (never numeric/float; preserves leading zeros if any future EIINs have them).
- **Dynamic Header Detection**: Parser scans the first 5 rows for `EIIN_NO` to skip e-Survey title banner rows automatically.
- **Verbatim Preservation**: Every imported row writes an immutable snapshot (`raw_headers`, `raw_row_data`, `source_file_name`, `source_sheet_name`, `source_banner`, `source_survey_year`, `source_row_number`, `row_checksum`) to `institution_source_records`.
- **CRM Non-Overwrite Guarantee**: Upserting on `eiin` updates ONLY BANBEIS directory/source fields (`name`, `division`, `district`, `thana`, `post_office`, `official_email`, `management_type`, `is_mpo`, etc.). It **never** overwrites `assigned_to_user_id`, `assigned_team_id`, `current_stage`, `priority`, `is_in_pipeline`, `sale_status`, `won_at`, `last_contacted_at`, `next_follow_up_at`, `crm_notes`, contacts, attempts, or financial records.
- **Placeholder Normalization**: Literal `'None'` strings from BANBEIS are preserved inside `raw_row_data` while normalized to SQL `NULL` in clean query columns.
- **Zero Fabrication**: Missing phone numbers and coordinates remain `NULL`. Map links use verified `latitude`/`longitude` when present, or a clean Google Maps search URL (`name + thana + district + Bangladesh`) when coordinates are absent.

### 4.2 Sales Pipeline Stages
Ordered progression on `institutions.current_stage` (and audited in `stage_transitions`):
1. `PROPOSAL_VISIT` — Proposal Visit
2. `FIRST_FOLLOW_UP` — First Follow-up (Decision)
3. `SECOND_FOLLOW_UP` — Second Follow-up (Finalization)
4. `THIRD_FOLLOW_UP` — Third Follow-up (Voucher Submission & Sale)

Stage transitions require an authenticated actor with permission and record `from_stage`, `to_stage`, `reason`, and `changed_by_user_id` in both `stage_transitions` and `audit_logs`.

### 4.3 Independent Priority & Task State Dimensions
Priority and task state are stored as separate, orthogonal columns and never combined into a single status:
- **Priority (`priority_level`)**:
  - `CRITICAL` (`#800020`)
  - `MEDIUM` (`#F28C28`)
  - `LOW` (`#FACC15`)
- **Task State (`task_state`)**:
  - `PENDING` (`#D1D5DB`)
  - `COMPLETED` (`#16A34A`)

### 4.4 Contact Attempts & Failed-Attempt Guardrail
Every outreach attempt records `contact_method` (`PHONE`, `WHATSAPP`, `EMAIL`, `IN_PERSON_VISIT`, `OTHER`), `outcome`, `is_successful_contact`, `notes`, `stage_at_attempt`, and optional `next_follow_up_at`.
- Outcomes `NO_ANSWER`, `PHONE_OFF`, `WRONG_NUMBER`, `EMAIL_BOUNCED`, and `MEETING_CANCELLED` **always** set `is_successful_contact = false`.
- **Hard Guardrail**: A contact attempt with `is_successful_contact = false` can update `last_contacted_at` / schedule a retry `next_follow_up_at`, but **must never** transition an `action_plans` row to `COMPLETED` or advance a sales stage.

### 4.5 Action Plans & Overdue Detection
Action plans track scheduled follow-up commitments (`due_date`, `assigned_to_user_id`, `priority`, `task_state`).
- **Daily**: `task_state = 'PENDING'` and `due_date` falls within the current Asia/Dhaka (`UTC+6`) calendar day.
- **Upcoming**: `task_state = 'PENDING'` and `due_date` is strictly after today (BDT).
- **Overdue**: `task_state = 'PENDING'` and `due_date` is strictly before the start of today (BDT) (plus an Inngest daily job flagging overdue items and notifying assignees/managers).

### 4.6 Vouchers, Payments & Sale Completion (Transactional)
All monetary columns use **64-bit integer paisa** (`bigint`, 1 BDT = 100 paisa) to eliminate floating-point precision errors.
- **Voucher Lifecycle**: `DRAFT` -> `PENDING_APPROVAL` -> `APPROVED` (or `REJECTED`). Only `FINANCE`, `MANAGER`, or `ADMIN` roles can approve/reject vouchers (enforced server-side).
- **Payments Transaction**: Recording a payment runs inside a single PostgreSQL transaction (`BEGIN ... SELECT ... FOR UPDATE ... INSERT payment ... UPDATE voucher ... CHECK sale completion ... INSERT audit_log ... COMMIT`):
  - `payment.amount_paisa > 0` and cumulative `paid_amount_paisa <= total_amount_paisa`.
  - Database `CHECK` constraints guarantee `payment_status = 'FULLY_PAID'` is impossible unless `paid_amount_paisa >= total_amount_paisa` (and `paid_amount_paisa > 0 && paid_amount_paisa < total_amount_paisa` sets `PARTIALLY_PAID`).
- **Sale Completion (Manual & Automatic)**:
  - Governed by active row in `sale_completion_rules` (defaults: `require_approved_voucher = true`, `require_full_payment = true`, `minimum_payment_percent = 100`, `require_third_follow_up_stage = true`).
  - **Automatic (`AUTO`)**: Evaluated inside the payment/approval transaction (and optionally re-verified by Inngest). A sale is marked `WON` automatically **if and only if** every active rule check passes.
  - **Manual (`MANUAL`)**: Authorized `ADMIN`/`MANAGER` can manually finalize a sale with a valid voucher and recorded reason, still validating configured preconditions or capturing explicit override audit trail if permitted by policy.

---

## 5. Role-Based Access Control (RBAC)

Server-side policy enforcement (`assertPermission(session, action, resource)`):

| Role | Directory & Contacts | Pipeline & Action Plans | Excel Import | Voucher Approval & Payments | Sale Completion | User/Team Admin & Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ADMIN` | Full | Full | Full | Full | Manual & Auto | Full |
| `MANAGER` | Full | Full (team scope or all) | Preview & Apply | Approve / View | Manual & Auto | Team Assignment |
| `SALES_REP` | Read + Update Assigned / Contacts | Assigned Institutions & Own Plans | Preview Only (or disallowed) | Submit Draft Voucher / Read | Auto via Rules | None |
| `FINANCE` | Read | Read | None | Approve/Reject & Record Payments | Auto via Rules | None |
| `VIEWER` | Read | Read | None | Read | None | None |

Every privileged operation writes an entry to `audit_logs` containing `actor_user_id`, `action`, `entity_type`, `entity_id`, `before_data`, `after_data`, and `metadata`.

---

## 6. Performance, Pagination & Bilingual Strategy

- **Server-Side Pagination & Indexing**: All institution tables (up to 33,853+ rows) use server-side cursor/offset pagination (`limit <= 100`), indexed filter columns (`division`, `district`, `thana`, `institute_type`, `current_stage`, `priority`, `sale_status`, `assigned_to_user_id`, `next_follow_up_at`), and trigram/ILIKE search on `eiin` and `name`.
- **No N+1 Queries**: List views fetch institution rows with joined primary contact / assignee summaries and aggregated counts in single SQL queries.
- **Bilingual UI (Bangla `bn` & English `en`)**: Static UI labels, stage names, priority badges, and report headers reside in typed dictionaries (`en` / `bn`), persisted per user (`users.preferred_locale`) and cookie/URL preference. Institution data retains official BANBEIS English strings alongside optional `name_bn`.
