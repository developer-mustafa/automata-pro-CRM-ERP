# Automata Pro CRM — Indexing & Performance Strategy

Target scale: **14,135 to 33,853+ initial institutions** growing with multi-year follow-up histories, action plans, vouchers, payments, and audit logs on Neon Serverless PostgreSQL.

---

## 1. Required Extensions
- `pg_trgm`: Enables fast case-insensitive substring (`ILIKE '%keyword%'`) and fuzzy name searches across 33,853+ institution names in both English (`name`) and Bangla (`name_bn`) without full sequential scans.

---

## 2. Comprehensive Index Catalog

### `institutions` (Filter & Search Workhorse)
| Index Name | Type / Columns | Purpose |
| :--- | :--- | :--- |
| `institutions_eiin_uidx` | `UNIQUE (eiin)` | Instant `O(log n)` lookup & strict EIIN deduplication |
| `institutions_eiin_trgm_idx` | `GIN (eiin gin_trgm_ops)` | Partial EIIN prefix/substring search (`1001%`) |
| `institutions_name_trgm_idx` | `GIN (name gin_trgm_ops)` | Fast `ILIKE '%madrasah%'` search across 33,853+ rows |
| `institutions_name_bn_trgm_idx` | `GIN (name_bn gin_trgm_ops) WHERE name_bn IS NOT NULL` | Bangla Unicode substring search |
| `institutions_geo_active_idx` | `BTREE (division, district, thana) WHERE deleted_at IS NULL` | Cascading geographical filters |
| `institutions_type_level_idx` | `BTREE (institute_type, education_level) WHERE deleted_at IS NULL` | Type & education-level filters |
| `institutions_priority_idx` | `BTREE (priority) WHERE deleted_at IS NULL` | Priority filter (`VERY_IMPORTANT`, `MEDIUM`, `LOW`) |
| `institutions_assignee_idx` | `BTREE (assigned_to_user_id, assigned_team_id) WHERE deleted_at IS NULL` | Assigned user / team scoping |

### `sales_records`, `followup_activities`, `action_plans`
- `sales_records_active_inst_uidx`: `UNIQUE (institution_id) WHERE is_active = true AND deleted_at IS NULL` (enforces 1 active deal per institution).
- `sales_records_stage_status_idx`: `BTREE (current_stage, sale_status, next_follow_up_at) WHERE is_active = true AND deleted_at IS NULL`.
- `sales_records_assignee_idx`: `BTREE (assigned_to_user_id, sale_status, current_stage) WHERE is_active = true AND deleted_at IS NULL`.
- `followup_activities_inst_time_idx`: `BTREE (institution_id, activity_at DESC)` & `(sales_record_id, activity_at DESC)`.
- `followup_activities_user_time_idx`: `BTREE (performed_by_user_id, activity_at DESC)`.
- `action_plans_assignee_status_due_idx`: `BTREE (assigned_to_user_id, task_status, due_date) WHERE deleted_at IS NULL` (powers Daily, Upcoming, and Overdue action plan views).
- `action_plans_overdue_scan_idx`: `BTREE (due_date) WHERE task_status = 'PENDING' AND deleted_at IS NULL` (used by Inngest overdue cron).

### `vouchers`, `voucher_payments`, `institution_contacts`, `notifications`, `audit_logs`
- `vouchers_number_uidx`: `UNIQUE (voucher_number)`.
- `vouchers_status_idx`: `BTREE (approval_status, payment_status, created_at DESC)`.
- `vouchers_inst_idx`: `BTREE (institution_id, sales_record_id)`.
- `voucher_payments_idempotency_uidx`: `UNIQUE (idempotency_key)`.
- `voucher_payments_voucher_paid_idx`: `BTREE (voucher_id, paid_at DESC)`.
- `institution_contacts_primary_uidx`: `UNIQUE (institution_id) WHERE is_primary = true AND deleted_at IS NULL`.
- `institution_contacts_phone_idx`: `BTREE (normalized_phone) WHERE deleted_at IS NULL`.
- `institution_locations_primary_uidx`: `UNIQUE (institution_id) WHERE is_primary = true AND deleted_at IS NULL`.
- `notifications_user_unread_idx`: `BTREE (user_id, is_read, created_at DESC) WHERE deleted_at IS NULL`.
- `audit_logs_entity_idx`: `BTREE (entity_type, entity_id, created_at DESC)`.
- `audit_logs_actor_idx`: `BTREE (actor_user_id, created_at DESC)`.

---

## 3. Query & Neon Egress Optimization Rules

1. **Mandatory Server-Side Pagination**: List endpoints default to `limit = 25` (hard cap `limit <= 100`) and return `{ items, totalCount, page, pageSize }`, or keyset pagination `(created_at, id)` for infinite/export cursors.
2. **Column Projection (No `SELECT *` on Wide Tables)**: Directory list queries select only grid columns (`id`, `eiin`, `name`, `division`, `district`, `thana`, `institute_type`, `priority`, `current_stage`, `sale_status`, `next_follow_up_at`, primary contact summary) and avoid pulling `institution_source_records.raw_row_data` in list queries.
3. **Zero N+1 Queries**: Primary contact and active sales record join in a single SQL query (`LEFT JOIN` via partial unique index `is_primary = true` / `is_active = true` — guaranteed `<= 1` row per institution, eliminating row multiplication!).
4. **Filter-Aware `COUNT(*)` Caching / Two-Step Query**: Run filtered `SELECT` + filtered `COUNT(*)` in parallel over pooled connections.
