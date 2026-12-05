# Automata Pro CRM — Database Architecture Blueprint

**Status:** Proposed Final Blueprint (Pending Section 12 Approval Gate)  
**Target Engine:** Neon Serverless PostgreSQL 16+ (Lakebase Postgres)  
**ORM & Migration Tooling:** Drizzle ORM + `drizzle-kit` (versioned SQL migrations)  
**Application Runtime:** Next.js App Router (TypeScript strict mode, modular monolith)

---

## 1. Review of Existing Documentation, Live DB State & Datasets (Phase A Findings)

### 1.1 Existing Artifacts Inspected
- Prior Phase 1 SDD ([SDD.md](file:///e:/sell-management-ERP-Education/docs/SDD.md)) and ERD ([ERD.md](file:///e:/sell-management-ERP-Education/docs/ERD.md)).
- Existing Drizzle schema in `src/db/schema/` and applied initial migration [0000_same_dragon_lord.sql](file:///e:/sell-management-ERP-Education/drizzle/0000_same_dragon_lord.sql) (19 tables currently deployed on Neon `neondb`; all business tables have **0 rows** except 3 verification entries in `audit_logs`).
- Existing import validation module in `src/lib/import/`.

### 1.2 Confirmed Requirements
1. UUID primary keys across entities, strict foreign keys, unique constraints, CHECK constraints, `created_at` and `updated_at` timestamps.
2. String `EIIN` (`varchar(20)`) as the unique institutional key; original Excel data and source row metadata preserved across re-imports without overwriting CRM data.
3. Multiple contacts per institution (`institution_contacts`), normalized + raw phone preservation, and separate location metadata (`institution_locations`) without synthetic phone numbers or coordinates.
4. Four-stage sales workflow (`PROPOSAL_VISIT`, `FIRST_FOLLOW_UP`, `SECOND_FOLLOW_UP`, `THIRD_FOLLOW_UP`) with `followup_activities` & `sales_records`, plus hard guardrail prohibiting failed contact attempts from completing follow-up stages.
5. Independent Institution Priority (`Very Important` Maroon `#800020`, `Medium` Orange `#F28C28`, `Low` Yellow `#FACC15`) and Task Status (`Completed` Green `#16A34A`, `Pending` Light Gray `#D1D5DB`, derived `Overdue`).
6. Vouchers with gross amount, discount, net payable, partial payments, outstanding balance, approval workflow, idempotent payment ledger (`voucher_payments`), and configurable automatic vs permissioned manual sale completion.
7. Server-side RBAC (`users`, `roles`, `permissions`, `user_roles`, `role_permissions`), `notifications`, and immutable `audit_logs`.
8. Bilingual (Bangla + English) support including UTF-8 Bangla Unicode preservation.

### 1.3 Gaps & Conflicts Identified Against Prior Phase 1 Schema
| Area | Prior `0000_same_dragon_lord.sql` State | Target Blueprint Requirement | Resolution Proposed |
| :--- | :--- | :--- | :--- |
| **RBAC Model** | Single `user_role` enum on `users` | Normalized `users`, `roles`, `permissions`, `user_roles` (+ `role_permissions`) | Add RBAC tables and seed roles/permissions; treat RBAC tables as authoritative |
| **Sales & Follow-ups** | Separate `sales`, `contact_attempts`, `stage_transitions` | Explicit `sales_records` and `followup_activities` | Introduce `sales_records` (lifecycle/revenue record) and `followup_activities` (unified outreach + stage audit) |
| **Locations** | `latitude`, `longitude`, `map_url` on `institutions` | Separate `institution_locations` table | Extract coordinates, map links, and geocoding provenance to `institution_locations` |
| **Vouchers & Payments** | `vouchers` lacked `discount`; `payments` lacked `idempotency_key` | `vouchers` with amount + discount + balance; `voucher_payments` with idempotent recording | Add `gross_amount_paisa`, `discount_amount_paisa`, `net_amount_paisa`, `paid_amount_paisa`; upgrade/rename to `voucher_payments` with `idempotency_key` |
| **Import Errors** | JSON errors inside `import_staging_rows` | Explicit `import_errors` table | Add normalized `import_errors` table linked to `import_batches` (+ optional `import_staging_rows`) |
| **Notifications** | Not present | `notifications` table | Add `notifications` for overdue follow-ups, assignments, approvals, and Neon Realtime delivery |
| **Priority Label** | `CRITICAL` (`#800020`) | `Very Important` (Maroon) | Align enum to `VERY_IMPORTANT`, `MEDIUM`, `LOW` (color `#800020`, `#F28C28`, `#FACC15`) |
| **Soft Deletion** | Not present | Soft deletion where appropriate | Add `deleted_at` + `deleted_by_user_id` on mutable entities; partial unique indexes where needed |
| **Excel Dataset Scope** | 3 files inspected: 9,259 Madrasa + 4,876 School & College + 19,718 School | Prompt mentions School & College + Madrasa (14,135) | Support identical schema for all 3 files; clarify whether initial import loads 14,135 or 33,853 |

### 1.4 Database Design Risks
1. **Excel Dirty Data Risk**: 6 real records across the 33,853 rows contain malformed email strings (e.g., `https//bifmadrasah107227@gmail.com`), and 1,677 cells use literal `'None'`. Risk: dropping valid institutions. Mitigation: preserve raw values in `institution_source_records`, normalize `'None'` / malformed email to `NULL` in CRM email column, and log a warning in `import_errors`.
2. **Concurrent Payment Double-Spend Risk**: Multiple clicks or network retries during payment entry could double-credit a voucher. Mitigation: unique `idempotency_key` on `voucher_payments`, `SELECT ... FOR UPDATE` row lock on `vouchers`, and SQL `CHECK` constraints enforcing `paid_amount_paisa <= net_amount_paisa`.
3. **Import Overwrite Risk**: Re-importing BANBEIS spreadsheets could clobber sales assignments, stages, or notes. Mitigation: strict SQL `ON CONFLICT (eiin) DO UPDATE SET` column allowlist limited solely to directory columns.
4. **Realtime + RLS Incompatibility Risk**: Neon Realtime rejects live queries on tables with Postgres Row-Level Security enabled. Mitigation: leave RLS disabled on live-queried tables and enforce authorization inside server-sealed Drizzle queries.
5. **Egress & Search Latency Risk**: Unindexed `ILIKE '%term%'` over 33,853+ institutions causes sequential scans and high Neon compute/egress usage. Mitigation: `pg_trgm` GIN indexes on `institutions.name`, `institutions.name_bn`, `institutions.eiin`, plus composite B-tree filter indexes and strict server pagination (`limit <= 100`).

---

## 2. Target Table Inventory (23 Normalized Tables)

### 2.1 Core 16 Tables Required by Specification
| # | Table | Domain | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | `users` | Auth & RBAC | User accounts, credentials, locale preference (`en`/`bn`), soft-delete |
| 2 | `roles` | Auth & RBAC | Named system roles (`admin`, `manager`, `sales_rep`, `finance`, `viewer`) |
| 3 | `permissions` | Auth & RBAC | Granular capability tokens (`module:action`) |
| 4 | `user_roles` | Auth & RBAC | User-to-role assignments with optional scope metadata & actor tracking |
| 5 | `institutions` | Directory & CRM | Master institution directory keyed by unique string `eiin` + CRM pipeline metadata |
| 6 | `institution_contacts` | Contacts | Multiple contacts per institution with raw + normalized phone/WhatsApp |
| 7 | `sales_records` | Sales Pipeline | Active/closed deal lifecycle per institution (`OPEN`, `WON`, `LOST`), stage, closure mode |
| 8 | `followup_activities` | Sales Pipeline | Immutable outreach attempts, method, contact person, outcome, notes, stage progression |
| 9 | `action_plans` | Tasking | Scheduled follow-up tasks (`PENDING`/`COMPLETED`, independent priority, derived `OVERDUE`) |
| 10 | `vouchers` | Finance | Billing vouchers with gross amount, discount, net amount, paid total, approval status |
| 11 | `voucher_payments` | Finance | Idempotent transactional payment ledger entries linked to vouchers & sales |
| 12 | `institution_locations` | Geography | Verified coordinates, map URLs, geocoding source (never fabricated) |
| 13 | `import_batches` | Ingestion | Excel import jobs, checksums, Blob/S3 keys, row counters |
| 14 | `import_errors` | Ingestion | Row-level validation errors, warnings, and duplicate-EIIN diagnostics |
| 15 | `notifications` | Engagement | Overdue alerts, assignment alerts, voucher approvals, Realtime stream target |
| 16 | `audit_logs` | Governance | Append-only audit log (`before_data`, `after_data`, actor, metadata) |

### 2.2 Justified Supporting Tables (7 Tables)
| # | Table | Justification |
| :--- | :--- | :--- |
| 17 | `role_permissions` | Standard M:N junction between `roles` and `permissions` (avoids array/JSON permission duplication) |
| 18 | `teams` | Sales territories/teams (Bangladesh division/district ownership) |
| 19 | `team_members` | M:N mapping between `users` and `teams` |
| 20 | `accounts`, `sessions`, `verification_tokens` | Required by Auth.js Drizzle Adapter (counted as Auth.js standard trio) |
| 21 | `institution_source_records` | Immutable verbatim snapshot of every imported Excel row (`raw_headers`, `raw_row_data`, `row_checksum`) |
| 22 | `import_staging_rows` | Temporary/auditable staging preview rows prior to batch confirmation |
| 23 | `sale_completion_rules` | Database-persisted policy governing automatic vs manual sale completion criteria |

---

## 3. Architectural Standards

### 3.1 Connection Pooling vs Direct Migrations (Neon)
- **Pooled (`DATABASE_URL_POOLED`)**: Used by Next.js Server Components, Route Handlers, Server Actions, and background jobs (`pg.Pool` + `@vercel/functions` `attachDatabasePool`).
- **Direct (`DATABASE_URL`)**: Used exclusively by `drizzle-kit migrate` and database admin tooling (bypasses PgBouncer for DDL/advisory locks).

### 3.2 Monetary Arithmetic
All monetary fields (`gross_amount_paisa`, `discount_amount_paisa`, `net_amount_paisa`, `paid_amount_paisa`, `amount_paisa`, `final_sale_amount_paisa`) are stored as **64-bit signed integers (`bigint`) in paisa** (`1 BDT = 100 paisa`). Outstanding balance is computed deterministically (`net_amount_paisa - paid_amount_paisa`) or enforced via PostgreSQL `GENERATED ALWAYS AS` / `CHECK` invariants so totals can never drift.

### 3.3 Soft Deletion vs Immutability Policy
- **Soft-deletable (`deleted_at timestamptz`)**: `users`, `teams`, `institutions`, `institution_contacts`, `institution_locations`, `sales_records`, `action_plans`, `notifications`.
  - Unique constraints on soft-deletable entities (e.g., `institutions.eiin`, `users.email`) use **partial unique indexes** (`WHERE deleted_at IS NULL`) or carefully prevent reactivation collisions.
- **Immutable / Append-only (No deletion)**: `audit_logs`, `followup_activities`, `institution_source_records`, `voucher_payments`, `vouchers` (voided/rejected via explicit status transitions, never deleted).

---

## 4. Database Setup, Migration & Rollback Strategy

### 4.1 Setup Instructions
1. Provision Neon Postgres (`neondb`) and configure `.env` with direct `DATABASE_URL` and `-pooler` `DATABASE_URL_POOLED`.
2. Ensure `pg_trgm` extension is enabled via migration (`CREATE EXTENSION IF NOT EXISTS pg_trgm;`).
3. Apply versioned migrations using direct connection: `npm run db:migrate`.
4. Run idempotent RBAC & rules seed script (`npx tsx src/db/seed.ts`) to populate `roles`, `permissions`, `role_permissions`, and default `sale_completion_rules`.

### 4.2 Forward Migration & Rollback Strategy
- **Non-Destructive Incremental Migration (`0001_*.sql`)**:
  - Enable `pg_trgm`.
  - Create new RBAC, location, notification, and error tables (`roles`, `permissions`, `role_permissions`, `user_roles`, `institution_locations`, `import_errors`, `notifications`, `sales_records`, `followup_activities`, `voucher_payments`).
  - Evolve existing empty tables (`users`, `institutions`, `institution_contacts`, `action_plans`, `vouchers`) with new columns (`deleted_at`, `discount_amount_paisa`, `raw_phone`, etc.).
  - Since `institutions`, `vouchers`, `payments`, `sales`, `contact_attempts`, `stage_transitions` currently contain **0 rows** in `neondb`, transitioning to `sales_records`, `followup_activities`, and `voucher_payments` preserves all 3 rows in `audit_logs` cleanly with zero data loss.
- **Rollback Strategy**:
  - **Before production data**: Neon point-in-time branch/snapshot created before running `drizzle-kit migrate` enables instant zero-downtime branch restore.
  - **In production**: Never run blind `DROP` rollbacks; write explicit forward compensating migrations (`0002_revert_...sql`) or restore from a pre-migration Neon snapshot taken automatically in CI before deployment.
