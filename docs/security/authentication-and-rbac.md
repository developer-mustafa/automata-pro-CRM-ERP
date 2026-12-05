# Automata Pro CRM — Authentication, Team Management & RBAC Architecture

## 1. Overview & Security Principles

Automata Pro CRM implements server-first authentication, password lifecycle management, team & responsibility administration, and granular Role-Based Access Control (RBAC) built on:

- **Auth.js v5 (`next-auth@5.0.0-beta.32`)** with `@auth/drizzle-adapter` connected to Neon PostgreSQL.
- **Scrypt password hashing** (`node:crypto.scrypt` with `N = 16384, r = 8, p = 1`, random 16-byte salt, constant-time `timingSafeEqual` verification).
- **Database-backed sliding-window rate limiting & account lockout** (`auth_rate_limits`, `users.failed_login_attempts`, `users.locked_until`).
- **Centralized default-deny authorization** in `src/lib/auth/guards.ts`, re-hydrating active database roles and permissions on every protected request/action.
- **Session invalidation via `users.session_version`**, automatically revoking issued JWTs and session rows on deactivation, role change, role permission edits, or password change/reset.

---

## 2. Database Tables (Migration `0003_auth_security_fields`)

- `users`: stores `password_hash`, `is_active`, `deleted_at`, `last_login_at`, `session_version`, `failed_login_attempts`, and `locked_until` alongside profile metadata (`name`, `email`, `phone`, `image`, `preferred_locale`).
- `sessions`: Auth.js session records (cleared on user deactivation, role assignment, or password reset/change).
- `password_reset_tokens`: stores single-use **SHA-256 hashes** (`token_hash`) with `expires_at`, `used_at`, and `requested_ip`. Raw tokens are never persisted in the database or returned in HTTP responses.
- `auth_rate_limits`: persistent PostgreSQL sliding-window counters keyed by action and actor/IP/email hash.
- `roles`, `permissions`, `role_permissions`, `user_roles`: normalized RBAC catalog and mappings.
- `teams`, `team_members`: geographic division/district coverage and team leadership assignments.
- `audit_logs`: immutable audit trail for authentication, user lifecycle, role, permission, and team operations.

---

## 3. Password Hashing, Lockout & Reset Lifecycle

1. **Password Policy** (`strongPasswordSchema` in `src/lib/auth/password.ts`):
   - Minimum 10 characters, at most 128 characters.
   - Requires at least one lowercase letter, one uppercase letter, one digit, and one special character.
2. **Hashing**:
   - Stored as `scrypt$16384$8$1$<salt_hex>$<derived_key_hex>`.
3. **Login Verification & Lockout** (`src/modules/auth/login-service.ts`):
   - Enforces PostgreSQL rate limits by IP (`login:ip:<ip>`, 25 attempts / 15m) and normalized email (`login:email:<email>`, 10 attempts / 15m).
   - Rejects soft-deleted (`deleted_at IS NOT NULL`), deactivated (`is_active = false`), or locked (`locked_until > NOW()`) accounts.
   - Locks accounts for 15 minutes after 5 consecutive bad passwords (`failed_login_attempts >= 5`).
   - Resets failure counters and updates `last_login_at` upon successful authentication.
4. **Forgot / Reset / Change Password** (`src/modules/auth/password-service.ts`):
   - `requestPasswordReset`: uniform anti-enumeration response for unknown, inactive, or valid emails; rate-limited by IP and email; invalidates prior unused tokens for the user; stores only SHA-256(`token`); supports injectable `PasswordResetDelivery`.
   - `completePasswordReset`: validates non-expired, single-use token inside a DB transaction, sets `used_at`, updates `password_hash`, clears `failed_login_attempts`/`locked_until`, increments `session_version`, clears `sessions`, and logs `AUTH_PASSWORD_RESET_COMPLETED`.
   - `changeOwnPassword`: verifies current password via `scrypt`, disallows reusing current password, updates `password_hash`, increments `session_version`, deletes DB sessions, and logs `AUTH_PASSWORD_CHANGED`.

---

## 4. Session Strategy & Instant Revocation

- **Auth.js Strategy** (`src/auth.ts`):
  - HTTP-only signed session cookie (`session.strategy = "jwt"`, `maxAge = 8 * 60 * 60` seconds).
  - `secure: process.env.NODE_ENV === "production"`, `sameSite: "lax"`, `httpOnly: true`.
  - On every `jwt` callback execution, the user ID and embedded `sessionVersion` are checked against `loadActiveAuthenticatedUser` in PostgreSQL (`is_active = true`, `deleted_at IS NULL`, matching `session_version`). If invalidated or deactivated, `jwt` returns `null`, terminating session access immediately.
  - `signOut` event emits `AUTH_LOGOUT` into `audit_logs`.

---

## 5. Roles & Granular Permissions (`src/lib/auth/permissions.ts`)

### System Role Hierarchy
| Role Slug | Rank | Intended Scope |
| --- | --- | --- |
| `super_admin` | 100 | Full platform governance, role/permission management, settings, audit logs |
| `admin` | 80 | Operational CRM & team administration (cannot elevate above own rank) |
| `sales_manager` | 60 | Pipeline oversight, assignments, approvals, reports, imports |
| `finance` | 50 | Voucher creation, payment recording, payment approval, financial reports |
| `sales_executive` | 40 | Institution management, contacts, sales deals, follow-ups, daily action plans |
| `viewer` | 10 | Read-only CRM and report inspection |

### 25 Granular Permission Codes
- **Institutions**: `institutions.view`, `institutions.create`, `institutions.update`, `institutions.delete`, `institutions.assign`
- **Contacts & Locations**: `contacts.manage`, `locations.manage`
- **Sales**: `sales.view`, `sales.manage`, `sales.complete_manual`
- **Follow-ups & Action Plans**: `followups.view`, `followups.create`, `followups.update`, `action_plans.manage`
- **Vouchers & Payments**: `vouchers.view`, `vouchers.create`, `payments.record`, `payments.approve`
- **Team, Roles & Governance**: `users.manage`, `roles.manage`, `teams.manage`, `reports.view`, `settings.manage`, `audit_logs.view`, `imports.manage`

Seeded cleanly and idempotently via `npm run db:seed`.

---

## 6. Centralized Authorization Layer (`src/lib/auth/guards.ts`)

- `getCurrentUser()` — loads session and verifies live DB active user + effective role/permission set; returns `null` if unauthenticated, inactive, soft-deleted, or session version mismatched.
- `requireAuth()` — throws `UnauthorizedError` (HTTP 401) if no active user.
- `hasRole(user, role)` / `requireRole(roles)` — verifies role membership or throws `ForbiddenError` (HTTP 403).
- `hasPermission(user, perm)` / `requirePermission(perms)` — verifies permission membership (`users.manage`, `roles.manage`, `settings.manage`, etc.) or throws `ForbiddenError` (HTTP 403).
- `getUserPermissions(userId)` — resolves deduplicated sorted permission codes directly from Postgres.
- **Anti-Escalation Guards**:
  - `assertCanAssignRoles(actor, targetRoleSlugs)` blocks non-`super_admin` actors from assigning `super_admin` or any role whose hierarchy rank exceeds their own.
  - `assertCanModifyTargetUser(actor, targetRoleSlugs)` blocks modifying users holding a strictly higher rank.
  - `updateRolePermissions` (`src/modules/rbac/rbac-service.ts`) blocks non-`super_admin` actors from modifying `super_admin` or granting permissions they do not personally hold, while invalidating affected users' sessions.
  - Self-deactivation and deactivation of the last remaining active `super_admin` are blocked server-side (`src/modules/users/user-service.ts`).

---

## 7. Initial Super Admin Bootstrap (`auth:bootstrap`)

Zero default passwords or hardcoded admin credentials exist in the codebase or seed script. To provision the first Super Admin account on an environment:

```bash
BOOTSTRAP_ADMIN_EMAIL="admin@example.com" \
BOOTSTRAP_ADMIN_PASSWORD="StrongPassword!123" \
BOOTSTRAP_ADMIN_NAME="Primary Super Admin" \
npm run auth:bootstrap
```

The script upserts the `super_admin` user using `scrypt`, sets `is_active = true`, binds the `super_admin` role, and writes an `AUTH_BOOTSTRAP_SUPER_ADMIN` audit log entry.
