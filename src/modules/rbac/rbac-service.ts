import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  permissions,
  rolePermissions,
  roles,
  userRoles,
  users,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  assertPermission,
  hasRole,
  type AuthenticatedUser,
} from "@/lib/auth/guards";

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string().trim().min(1)),
});

export async function listRolesWithPermissions(actor: AuthenticatedUser) {
  // Either roles.manage or users.manage can inspect the role catalog
  if (
    !actor.permissions.includes("roles.manage") &&
    !actor.permissions.includes("users.manage")
  ) {
    assertPermission(actor, "roles.manage");
  }

  const db = getDb();
  const [roleList, permList, links] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.slug)),
    db
      .select()
      .from(permissions)
      .orderBy(asc(permissions.module), asc(permissions.code)),
    db
      .select({
        roleId: rolePermissions.roleId,
        permissionCode: permissions.code,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId)),
  ]);

  const permsByRole = new Map<string, string[]>();
  for (const link of links) {
    const arr = permsByRole.get(link.roleId) ?? [];
    arr.push(link.permissionCode);
    permsByRole.set(link.roleId, arr);
  }

  return {
    roles: roleList.map((r) => ({
      ...r,
      permissionCodes: (permsByRole.get(r.id) ?? []).sort(),
    })),
    permissions: permList,
  };
}

export async function updateRolePermissions(
  actor: AuthenticatedUser,
  roleId: string,
  rawInput: unknown
) {
  assertPermission(actor, "roles.manage");

  const parsed = updateRolePermissionsSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid permissions list"
    );
  }

  const db = getDb();
  const [role] = await db
    .select()
    .from(roles)
    .where(eq(roles.id, roleId))
    .limit(1);

  if (!role) {
    throw new NotFoundError("Role not found");
  }

  if (role.slug === "super_admin" && !hasRole(actor, "super_admin")) {
    throw new ForbiddenError(
      "Only Super Admin can modify Super Admin permissions"
    );
  }

  const uniqueCodes = [...new Set(parsed.data.permissionCodes)];
  if (!hasRole(actor, "super_admin")) {
    const unauthorizedGrants = uniqueCodes.filter(
      (code) => !actor.permissions.includes(code)
    );
    if (unauthorizedGrants.length > 0) {
      throw new ForbiddenError(
        `Cannot grant permissions you do not hold: ${unauthorizedGrants.join(", ")}`
      );
    }
  }

  return db.transaction(async (tx) => {
    const oldLinks = await tx
      .select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(rolePermissions.roleId, role.id));

    const targetPerms =
      uniqueCodes.length > 0
        ? await tx
            .select({ id: permissions.id, code: permissions.code })
            .from(permissions)
            .where(inArray(permissions.code, uniqueCodes))
        : [];

    if (targetPerms.length !== uniqueCodes.length) {
      throw new ValidationError("One or more permission codes are invalid");
    }

    await tx
      .delete(rolePermissions)
      .where(eq(rolePermissions.roleId, role.id));

    for (const perm of targetPerms) {
      await tx.insert(rolePermissions).values({
        roleId: role.id,
        permissionId: perm.id,
      });
    }

    // Bump sessionVersion for users holding this role so updated permissions apply cleanly
    const affectedUsers = await tx
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(eq(userRoles.roleId, role.id));

    if (affectedUsers.length > 0) {
      await tx
        .update(users)
        .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
        .where(
          inArray(
            users.id,
            affectedUsers.map((u) => u.userId)
          )
        );
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "ROLE_PERMISSIONS_UPDATED",
        entityType: "role",
        entityId: role.id,
        beforeData: {
          slug: role.slug,
          permissions: oldLinks.map((l) => l.code).sort(),
        },
        afterData: {
          slug: role.slug,
          permissions: targetPerms.map((p) => p.code).sort(),
        },
      },
      tx
    );

    return {
      roleId: role.id,
      slug: role.slug,
      permissionCodes: targetPerms.map((p) => p.code).sort(),
    };
  });
}
