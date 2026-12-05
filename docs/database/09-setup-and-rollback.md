# Automata Pro CRM — Database Setup, Migration & Rollback Guide

## 1. Environment Variables

Ensure `.env` (or `.env.local`) defines both Neon connection strings:
- **`DATABASE_URL`**: Direct (non-pooled) Neon endpoint — used exclusively by `drizzle-kit migrate` and administrative DDL scripts.
- **`DATABASE_URL_POOLED`**: Pooled (`-pooler`) Neon endpoint — used by Next.js runtime queries and transactional services in `src/db/index.ts`.

---

## 2. Database Setup & Verification

```bash
# 1. Inspect pending Drizzle migrations against schema
npm run db:generate

# 2. Apply versioned SQL migrations (uses direct DATABASE_URL)
npm run db:migrate

# 3. Seed RBAC roles, permissions, role_permissions, and default sale completion rule
npm run db:seed
```

---

## 3. Migration History & Applied Blueprint Chain

1. **`drizzle/0000_same_dragon_lord.sql`**: Initial Phase 1 scaffold (19 baseline tables).
2. **`drizzle/0001_enable_pg_trgm.sql`**: Enables `pg_trgm` extension for fast Bangla/English substring search (`gin_trgm_ops`).
3. **`drizzle/0002_*.sql`**: Evolves schema cleanly into the finalized 23-table blueprint (`roles`, `permissions`, `role_permissions`, `user_roles`, `institution_locations`, `import_errors`, `notifications`, `sales_records`, `followup_activities`, `voucher_payments`, soft-deletion columns, partial unique indexes, financial `CHECK` constraints, and `pg_trgm` GIN indexes).

---

## 4. Rollback Strategy

### Pre-Migration Safety (Mandatory for Staging & Production)
1. Never run `drizzle-kit push` or destructive ad-hoc SQL on production.
2. Before running `npm run db:migrate` against production, create a **Neon Instant Snapshot or Branch** (`neon branches create` / Neon Console).
3. Test every new migration against a copy-on-write Neon branch cloned from production data first.

### Recovery Procedures
- **Scenario A (Migration failed mid-run or broke schema)**: Restore or promote the pre-migration Neon snapshot/branch (`neon branches restore`) for instant point-in-time recovery.
- **Scenario B (Post-migration application regression with live writes)**: Do **not** blindly drop tables/columns containing new live CRM data. Author a forward compensating migration (`0003_compensating_fix.sql`) via `drizzle-kit generate --custom` that preserves committed customer/financial rows while reverting or adapting the faulty object.
