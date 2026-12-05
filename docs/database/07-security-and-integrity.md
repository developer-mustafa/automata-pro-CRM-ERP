# Automata Pro CRM — Security, RBAC & Data Integrity Specification

## 1. Server-Side RBAC Model

Authorization is verified exclusively on the server via Auth.js session -> `user_roles` -> `role_permissions` -> `permissions` (cached briefly per request, never trusted from client props or hidden fields).

### Seeded Roles (`roles`)
| Slug | Name (EN) | Name (BN) | Intended Scope |
| :--- | :--- | :--- | :--- |
| `admin` | System Administrator | সিস্টেম অ্যাডমিনিস্ট্রেটর | Full system governance, rules, RBAC, imports, manual closure |
| `manager` | Sales Manager | সেলস ম্যানেজার | Team/territory management, reassignments, import execution, manual closure, voucher approval |
| `sales_rep` | Sales Representative | বিক্রয় প্রতিনিধি | Assigned directory leads, contacts, follow-ups, action plans, draft voucher submission |
| `finance` | Finance Officer | অর্থ কর্মকর্তা | Voucher approval/rejection, payment recording, financial reports |
| `viewer` | Read-Only Auditor | পর্যবেক্ষক | Read-only access to directory, pipeline, and reports |

### Seeded Permissions Matrix (`permissions` -> `role_permissions`)
| Permission Code | `admin` | `manager` | `sales_rep` | `finance` | `viewer` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `institutions:read` | Y | Y | Y | Y | Y |
| `institutions:write` | Y | Y | Y (assigned) | — | — |
| `institutions:assign` | Y | Y | — | — | — |
| `institutions:delete` | Y | — | — | — | — |
| `contacts:manage` | Y | Y | Y (assigned) | — | — |
| `locations:manage` | Y | Y | Y (assigned) | — | — |
| `pipeline:transition` | Y | Y | Y (assigned) | — | — |
| `action_plans:manage` | Y | Y | Y (own/assigned) | — | — |
| `imports:preview` | Y | Y | — | — | — |
| `imports:apply` | Y | Y | — | — | — |
| `vouchers:create` | Y | Y | Y (assigned) | Y | — |
| `vouchers:approve` | Y | Y | — | Y | — |
| `payments:record` | Y | — | — | Y | — |
| `sales:complete_manual` | Y | Y | — | — | — |
| `rules:manage` | Y | — | — | — | — |
| `reports:export` | Y | Y | Y (scoped) | Y | Y |
| `rbac:manage` | Y | — | — | — | — |
| `audit:read` | Y | Y | — | Y | — |

---

## 2. Transaction & Concurrency Integrity

1. **Stage Transitions**: Executed inside `db.transaction()` using `SELECT ... FROM sales_records WHERE id = $1 FOR UPDATE`, updating `current_stage`, logging `followup_activities`, and writing `audit_logs` atomically.
2. **Payment Recording**:
   - Enforces `idempotency_key` (`UNIQUE` on `voucher_payments`) to prevent duplicate charges on double-submit or retry.
   - Acquires `FOR UPDATE` row lock on `vouchers`, verifies `approval_status = 'APPROVED'`, verifies `paid_amount_paisa + amount_paisa <= net_amount_paisa`, updates `payment_status`, checks active `sale_completion_rules` for automatic `WON` completion, and writes `audit_logs` inside the same transaction.
3. **Database-Level Guardrails**:
   - `vouchers` CHECK constraints forbid `paid_amount_paisa > net_amount_paisa`, negative discounts, or marking a partially paid voucher `FULLY_PAID`.
   - `followup_activities` CHECK constraint forbids `stage_completed = true` when `is_contact_completed = false`.
   - `institutions` CHECK constraint forbids non-digit or malformed `eiin`.

---

## 3. Audit Logging & Neon Realtime Compatibility

- **Audit Coverage**: All critical mutations — role changes, team assignments, institution priority changes, stage transitions, manual/auto sale completion, voucher approvals/rejections, payment recording, import batch execution, soft deletions, and rule updates — append an immutable row to `audit_logs` inside the same database transaction.
- **Immutability**: Application DB queries never issue `UPDATE` or `DELETE` against `audit_logs`, `voucher_payments`, `followup_activities`, or `institution_source_records`.
- **Neon Realtime Safety**: Tables subscribed via Neon Realtime (`audit_logs`, `notifications`) must **not** enable PostgreSQL RLS (`unsupported query: row security` in Neon Realtime). Authorization is enforced inside trusted server code before sealing queries (`WHERE user_id = $authenticated_user_id`), and `NEON_REALTIME_SECRET` / `DATABASE_URL` / `AUTH_SECRET` never reach client bundles.
