import { and, eq, isNull } from "drizzle-orm";
import { cache } from "react";
import { auth } from "@/auth";
import { getDb } from "@/db";
import { permissions, rolePermissions, roles, userRoles, users } from "@/db/schema";
import { ForbiddenError, UnauthorizedError } from "./errors";
import {
  getMaxRoleRank,
  type PermissionCode,
  type RoleSlug,
} from "./permissions";

const AUTH_CACHE_TTL_MS = 8_000;
const AUTH_CACHE_MAX_ENTRIES = 250;
const authCache = new Map<
  string,
  { expiresAt: number; user: AuthenticatedUser }
>();

function isAuthCacheEnabled(): boolean {
  return process.env.NODE_ENV !== "test" && !process.env.VITEST;
}

/**
 * Clears cached RBAC state after role, status, password, or profile updates.
 */
export function invalidateUserAuthCache(userId?: string): void {
  if (!userId) {
    authCache.clear();
    return;
  }
  for (const key of authCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      authCache.delete(key);
    }
  }
}

export interface AuthenticatedRole {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
  preferredLocale: "en" | "bn";
  isActive: boolean;
  sessionVersion: number;
  lastLoginAt: Date | null;
  roles: AuthenticatedRole[];
  permissions: string[];
  maxRoleRank: number;
}

/**
 * Loads distinct granted permission codes for a user from PostgreSQL.
 */
export async function getUserPermissions(userId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ code: permissions.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(userRoles.userId, userId));

  return [...new Set(rows.map((r) => r.code))].sort();
}

/**
 * Loads a verified active user with roles and permissions from PostgreSQL.
 * Returns null if missing, soft-deleted, deactivated, or if sessionVersion mismatches.
 * Never selects or returns `passwordHash`.
 */
export async function loadActiveAuthenticatedUser(
  userId: string,
  expectedSessionVersion?: number
): Promise<AuthenticatedUser | null> {
  const cacheKey = `${userId}:${expectedSessionVersion ?? "any"}`;
  if (isAuthCacheEnabled()) {
    const cached = authCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.user;
    }
  }

  const db = getDb();

  const [userRow] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      image: users.image,
      preferredLocale: users.preferredLocale,
      isActive: users.isActive,
      sessionVersion: users.sessionVersion,
      lastLoginAt: users.lastLoginAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!userRow || !userRow.isActive) {
    return null;
  }

  if (
    expectedSessionVersion !== undefined &&
    userRow.sessionVersion !== expectedSessionVersion
  ) {
    return null;
  }

  const [roleRows, permList] = await Promise.all([
    db
      .select({
        id: roles.id,
        slug: roles.slug,
        nameEn: roles.nameEn,
        nameBn: roles.nameBn,
      })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(userRoles.userId, userRow.id)),
    getUserPermissions(userRow.id),
  ]);

  const roleSlugs = roleRows.map((r) => r.slug);

  const authUser: AuthenticatedUser = {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    phone: userRow.phone,
    image: userRow.image,
    preferredLocale: userRow.preferredLocale,
    isActive: userRow.isActive,
    sessionVersion: userRow.sessionVersion,
    lastLoginAt: userRow.lastLoginAt,
    roles: roleRows,
    permissions: permList,
    maxRoleRank: getMaxRoleRank(roleSlugs),
  };

  if (isAuthCacheEnabled()) {
    if (authCache.size >= AUTH_CACHE_MAX_ENTRIES) {
      authCache.clear();
    }
    authCache.set(cacheKey, {
      expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
      user: authUser,
    });
  }

  return authUser;
}

/**
 * Returns the currently signed-in active user verified against PostgreSQL,
 * or null when unauthenticated, deactivated, or session-invalidated.
 * Wrapped in React `cache()` to deduplicate layout + page lookups in a single request.
 */
export const getCurrentUser = cache(
  async (): Promise<AuthenticatedUser | null> => {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
      return null;
    }

    return loadActiveAuthenticatedUser(userId, session.user.sessionVersion);
  }
);

/**
 * Default-deny permission check on an authenticated user object.
 */
export function hasPermission(
  user: AuthenticatedUser | null | undefined,
  permission: PermissionCode | string
): boolean {
  if (!user || !user.isActive) {
    return false;
  }
  return user.permissions.includes(permission);
}

export function hasRole(
  user: AuthenticatedUser | null | undefined,
  roleSlug: RoleSlug | string
): boolean {
  if (!user || !user.isActive) {
    return false;
  }
  return user.roles.some((r) => r.slug === roleSlug);
}

/**
 * Pure assertion helpers usable across services, route handlers, and unit tests.
 */
export function assertRole(
  user: AuthenticatedUser | null | undefined,
  allowedRoles: RoleSlug | string | readonly string[]
): AuthenticatedUser {
  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }
  const allowed = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  const matched = user.roles.some((r) => allowed.includes(r.slug));
  if (!matched) {
    throw new ForbiddenError(
      `Required role (${allowed.join(" | ")}) not assigned`
    );
  }
  return user;
}

export function assertPermission(
  user: AuthenticatedUser | null | undefined,
  required: PermissionCode | string | readonly string[]
): AuthenticatedUser {
  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }
  const list = Array.isArray(required) ? required : [required];
  const missing = list.filter((perm) => !hasPermission(user, perm));
  if (missing.length > 0) {
    throw new ForbiddenError(
      `Missing required permission: ${missing.join(", ")}`
    );
  }
  return user;
}

export async function requireAuth(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export async function requireRole(
  allowedRoles: RoleSlug | string | readonly string[]
): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  return assertRole(user, allowedRoles);
}

export async function requirePermission(
  required: PermissionCode | string | readonly string[]
): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  return assertPermission(user, required);
}

/**
 * Prevents privilege escalation:
 * - Only `super_admin` (rank 100) can assign `super_admin` or modify `super_admin` targets.
 * - No actor may assign roles whose rank exceeds their own maximum role rank.
 */
export function assertCanAssignRoles(
  actor: AuthenticatedUser,
  targetRoleSlugs: readonly string[]
): void {
  const targetMaxRank = getMaxRoleRank(targetRoleSlugs);
  if (targetRoleSlugs.includes("super_admin") && !hasRole(actor, "super_admin")) {
    throw new ForbiddenError("Only Super Admin can assign the Super Admin role");
  }
  if (targetMaxRank > actor.maxRoleRank) {
    throw new ForbiddenError(
      "Cannot assign roles with higher privilege than your own"
    );
  }
}

export function assertCanModifyTargetUser(
  actor: AuthenticatedUser,
  targetRoleSlugs: readonly string[]
): void {
  const targetMaxRank = getMaxRoleRank(targetRoleSlugs);
  if (targetRoleSlugs.includes("super_admin") && !hasRole(actor, "super_admin")) {
    throw new ForbiddenError("Only Super Admin can modify a Super Admin account");
  }
  if (targetMaxRank > actor.maxRoleRank) {
    throw new ForbiddenError(
      "Cannot modify an account with higher privilege than your own"
    );
  }
}
