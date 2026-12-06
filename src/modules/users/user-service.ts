import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  actionPlans,
  auditLogs,
  followupActivities,
  institutions,
  roles,
  salesRecords,
  sessions,
  teamMembers,
  teams,
  userRoles,
  users,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  assertCanAssignRoles,
  assertCanModifyTargetUser,
  assertPermission,
  invalidateUserAuthCache,
  type AuthenticatedUser,
} from "@/lib/auth/guards";
import { hashPassword, strongPasswordSchema } from "@/lib/auth/password";
import { getDhakaTodayStart } from "@/lib/constants";
import { normalizeBangladeshPhone } from "@/lib/phone";

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255).toLowerCase(),
  phone: z.string().trim().max(30).optional().nullable(),
  image: z.string().trim().url().max(500).optional().nullable(),
  preferredLocale: z.enum(["en", "bn"]).default("en"),
  password: strongPasswordSchema,
  roleSlugs: z.array(z.string().trim().min(1)).min(1, "Select at least one role"),
  teamIds: z.array(z.string().uuid()).optional(),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().nullable(),
  image: z.string().trim().url().max(500).optional().nullable(),
  preferredLocale: z.enum(["en", "bn"]),
  teamIds: z.array(z.string().uuid()).optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().nullable(),
  image: z.string().trim().url().max(500).optional().nullable(),
  preferredLocale: z.enum(["en", "bn"]),
});

export const assignUserRolesSchema = z.object({
  roleSlugs: z.array(z.string().trim().min(1)).min(1, "At least one role is required"),
});

export const adminResetPasswordSchema = z.object({
  newPassword: strongPasswordSchema,
});

export const toggleUserStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});

export interface SanitizedUserSummary {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
  preferredLocale: "en" | "bn";
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  roles: Array<{ id: string; slug: string; nameEn: string; nameBn: string }>;
  teams: Array<{ id: string; name: string; roleInTeam: string }>;
}

export async function listTeamMembers(
  actor: AuthenticatedUser,
  filters?: { search?: string; isActive?: boolean; roleSlug?: string }
): Promise<SanitizedUserSummary[]> {
  assertPermission(actor, "users.manage");

  const db = getDb();
  const userRows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      image: users.image,
      preferredLocale: users.preferredLocale,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(isNull(users.deletedAt))
    .orderBy(desc(users.createdAt));

  if (userRows.length === 0) {
    return [];
  }

  const userIds = userRows.map((u) => u.id);
  const [roleLinks, teamLinks] = await Promise.all([
    db
      .select({
        userId: userRoles.userId,
        id: roles.id,
        slug: roles.slug,
        nameEn: roles.nameEn,
        nameBn: roles.nameBn,
      })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(inArray(userRoles.userId, userIds)),
    db
      .select({
        userId: teamMembers.userId,
        id: teams.id,
        name: teams.name,
        roleInTeam: teamMembers.roleInTeam,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(inArray(teamMembers.userId, userIds), isNull(teams.deletedAt))),
  ]);

  const rolesByUser = new Map<string, SanitizedUserSummary["roles"]>();
  for (const link of roleLinks) {
    const arr = rolesByUser.get(link.userId) ?? [];
    arr.push({
      id: link.id,
      slug: link.slug,
      nameEn: link.nameEn,
      nameBn: link.nameBn,
    });
    rolesByUser.set(link.userId, arr);
  }

  const teamsByUser = new Map<string, SanitizedUserSummary["teams"]>();
  for (const link of teamLinks) {
    const arr = teamsByUser.get(link.userId) ?? [];
    arr.push({
      id: link.id,
      name: link.name,
      roleInTeam: link.roleInTeam,
    });
    teamsByUser.set(link.userId, arr);
  }

  const searchLower = filters?.search?.trim().toLowerCase();

  return userRows
    .map((u) => ({
      ...u,
      roles: rolesByUser.get(u.id) ?? [],
      teams: teamsByUser.get(u.id) ?? [],
    }))
    .filter((u) => {
      if (filters?.isActive !== undefined && u.isActive !== filters.isActive) {
        return false;
      }
      if (
        filters?.roleSlug &&
        !u.roles.some((r) => r.slug === filters.roleSlug)
      ) {
        return false;
      }
      if (
        searchLower &&
        !u.name.toLowerCase().includes(searchLower) &&
        !u.email.toLowerCase().includes(searchLower)
      ) {
        return false;
      }
      return true;
    });
}

export async function getTeamMemberDetail(
  actor: AuthenticatedUser,
  targetUserId: string
) {
  if (actor.id !== targetUserId) {
    assertPermission(actor, "users.manage");
  }

  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      image: users.image,
      preferredLocale: users.preferredLocale,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(and(eq(users.id, targetUserId), isNull(users.deletedAt)))
    .limit(1);

  if (!user) {
    throw new NotFoundError("Team member not found");
  }

  const cutoff = getDhakaTodayStart();

  const [
    assignedRoles,
    assignedTeams,
    instStats,
    salesStats,
    followupStats,
    planStats,
    recentAudit,
  ] = await Promise.all([
    db
      .select({
        id: roles.id,
        slug: roles.slug,
        nameEn: roles.nameEn,
        nameBn: roles.nameBn,
      })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(userRoles.userId, targetUserId)),
    db
      .select({
        id: teams.id,
        name: teams.name,
        roleInTeam: teamMembers.roleInTeam,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.userId, targetUserId), isNull(teams.deletedAt))),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(institutions)
      .where(
        and(
          eq(institutions.assignedToUserId, targetUserId),
          isNull(institutions.deletedAt)
        )
      ),
    db
      .select({
        totalDeals: sql<number>`count(*)::int`,
        wonDeals: sql<number>`count(*) FILTER (WHERE ${salesRecords.saleStatus} = 'WON')::int`,
        wonRevenuePaisa: sql<number>`coalesce(sum(${salesRecords.finalSaleAmountPaisa}) FILTER (WHERE ${salesRecords.saleStatus} = 'WON'), 0)::bigint`,
      })
      .from(salesRecords)
      .where(
        and(
          eq(salesRecords.assignedToUserId, targetUserId),
          isNull(salesRecords.deletedAt)
        )
      ),
    db
      .select({
        totalAttempts: sql<number>`count(*)::int`,
        completedContacts: sql<number>`count(*) FILTER (WHERE ${followupActivities.isContactCompleted} = true)::int`,
      })
      .from(followupActivities)
      .where(eq(followupActivities.performedByUserId, targetUserId)),
    db
      .select({
        pendingCount: sql<number>`count(*) FILTER (WHERE ${actionPlans.taskStatus} = 'PENDING')::int`,
        overdueCount: sql<number>`count(*) FILTER (WHERE ${actionPlans.taskStatus} = 'PENDING' AND ${actionPlans.dueDate} < ${cutoff})::int`,
        completedCount: sql<number>`count(*) FILTER (WHERE ${actionPlans.taskStatus} = 'COMPLETED')::int`,
      })
      .from(actionPlans)
      .where(
        and(
          eq(actionPlans.assignedToUserId, targetUserId),
          isNull(actionPlans.deletedAt)
        )
      ),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, targetUserId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20),
  ]);

  return {
    user: {
      ...user,
      roles: assignedRoles,
      teams: assignedTeams,
    },
    performance: {
      assignedInstitutions: instStats[0]?.count ?? 0,
      totalDeals: salesStats[0]?.totalDeals ?? 0,
      wonDeals: salesStats[0]?.wonDeals ?? 0,
      wonRevenuePaisa: Number(salesStats[0]?.wonRevenuePaisa ?? 0),
      totalFollowups: followupStats[0]?.totalAttempts ?? 0,
      completedContacts: followupStats[0]?.completedContacts ?? 0,
      pendingActionPlans: planStats[0]?.pendingCount ?? 0,
      overdueActionPlans: planStats[0]?.overdueCount ?? 0,
      completedActionPlans: planStats[0]?.completedCount ?? 0,
    },
    recentActivity: recentAudit,
  };
}

export async function createTeamMember(
  actor: AuthenticatedUser,
  rawInput: unknown
): Promise<SanitizedUserSummary> {
  assertPermission(actor, "users.manage");

  const parsed = createUserSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid user data"
    );
  }

  const input = parsed.data;
  assertCanAssignRoles(actor, input.roleSlugs);

  const db = getDb();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, input.email), isNull(users.deletedAt)))
    .limit(1);

  if (existing) {
    throw new ConflictError("A user with this email already exists");
  }

  const passwordHash = await hashPassword(input.password);
  const normalizedPhone = normalizeBangladeshPhone(input.phone) ?? input.phone ?? null;

  const createdUser = await db.transaction(async (tx) => {
    const roleRows = await tx
      .select()
      .from(roles)
      .where(inArray(roles.slug, input.roleSlugs));

    if (roleRows.length !== new Set(input.roleSlugs).size) {
      throw new ValidationError("One or more specified roles do not exist");
    }

    const [inserted] = await tx
      .insert(users)
      .values({
        name: input.name,
        email: input.email,
        phone: normalizedPhone,
        image: input.image ?? null,
        preferredLocale: input.preferredLocale,
        passwordHash,
        isActive: true,
        sessionVersion: 1,
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        image: users.image,
        preferredLocale: users.preferredLocale,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });

    if (!inserted) {
      throw new Error("Failed to insert user");
    }

    for (const roleRow of roleRows) {
      await tx.insert(userRoles).values({
        userId: inserted.id,
        roleId: roleRow.id,
        assignedByUserId: actor.id,
      });
    }

    const assignedTeams: SanitizedUserSummary["teams"] = [];
    if (input.teamIds && input.teamIds.length > 0) {
      const validTeams = await tx
        .select({ id: teams.id, name: teams.name })
        .from(teams)
        .where(and(inArray(teams.id, input.teamIds), isNull(teams.deletedAt)));

      for (const team of validTeams) {
        await tx
          .insert(teamMembers)
          .values({
            teamId: team.id,
            userId: inserted.id,
            roleInTeam: "MEMBER",
          })
          .onConflictDoNothing();
        assignedTeams.push({ id: team.id, name: team.name, roleInTeam: "MEMBER" });
      }
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "USER_CREATED",
        entityType: "user",
        entityId: inserted.id,
        afterData: {
          name: inserted.name,
          email: inserted.email,
          roles: roleRows.map((r) => r.slug),
        },
      },
      tx
    );

    return {
      ...inserted,
      roles: roleRows.map((r) => ({
        id: r.id,
        slug: r.slug,
        nameEn: r.nameEn,
        nameBn: r.nameBn,
      })),
      teams: assignedTeams,
    };
  });

  return createdUser;
}

async function getTargetUserWithRoles(targetUserId: string) {
  const db = getDb();
  const [target] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      image: users.image,
      preferredLocale: users.preferredLocale,
      isActive: users.isActive,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(and(eq(users.id, targetUserId), isNull(users.deletedAt)))
    .limit(1);

  if (!target) {
    throw new NotFoundError("User not found");
  }

  const targetRoleRows = await db
    .select({ id: roles.id, slug: roles.slug })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, target.id));

  return { target, roleSlugs: targetRoleRows.map((r) => r.slug) };
}

async function ensureAnotherActiveSuperAdminExists(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  excludeUserId: string
) {
  const otherSuperAdmins = await tx
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(
      and(
        eq(roles.slug, "super_admin"),
        eq(users.isActive, true),
        isNull(users.deletedAt),
        ne(users.id, excludeUserId)
      )
    )
    .limit(1);

  if (otherSuperAdmins.length === 0) {
    throw new ConflictError(
      "Cannot deactivate or remove the last active Super Admin account"
    );
  }
}

export async function updateTeamMember(
  actor: AuthenticatedUser,
  targetUserId: string,
  rawInput: unknown
) {
  assertPermission(actor, "users.manage");
  const parsed = updateUserSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid user update payload"
    );
  }

  const { target, roleSlugs } = await getTargetUserWithRoles(targetUserId);
  assertCanModifyTargetUser(actor, roleSlugs);

  const normalizedPhone =
    normalizeBangladeshPhone(parsed.data.phone) ?? parsed.data.phone ?? null;

  const db = getDb();
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(users)
      .set({
        name: parsed.data.name,
        phone: normalizedPhone,
        image: parsed.data.image ?? null,
        preferredLocale: parsed.data.preferredLocale,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        image: users.image,
        preferredLocale: users.preferredLocale,
        isActive: users.isActive,
      });

    if (parsed.data.teamIds !== undefined) {
      await tx.delete(teamMembers).where(eq(teamMembers.userId, target.id));
      if (parsed.data.teamIds.length > 0) {
        const validTeams = await tx
          .select({ id: teams.id })
          .from(teams)
          .where(
            and(inArray(teams.id, parsed.data.teamIds), isNull(teams.deletedAt))
          );
        for (const team of validTeams) {
          await tx.insert(teamMembers).values({
            teamId: team.id,
            userId: target.id,
            roleInTeam: "MEMBER",
          });
        }
      }
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "USER_UPDATED",
        entityType: "user",
        entityId: target.id,
        beforeData: {
          name: target.name,
          phone: target.phone,
          preferredLocale: target.preferredLocale,
        },
        afterData: {
          name: updated?.name,
          phone: updated?.phone,
          preferredLocale: updated?.preferredLocale,
        },
      },
      tx
    );

    return updated;
  });
}

export async function setUserActiveStatus(
  actor: AuthenticatedUser,
  targetUserId: string,
  rawInput: unknown
) {
  assertPermission(actor, "users.manage");
  const parsed = toggleUserStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid account status payload"
    );
  }

  if (actor.id === targetUserId && !parsed.data.isActive) {
    throw new ForbiddenError("You cannot deactivate your own account");
  }

  const { target, roleSlugs } = await getTargetUserWithRoles(targetUserId);
  assertCanModifyTargetUser(actor, roleSlugs);

  const db = getDb();
  return db.transaction(async (tx) => {
    if (!parsed.data.isActive && roleSlugs.includes("super_admin")) {
      await ensureAnotherActiveSuperAdminExists(tx, target.id);
    }

    const [updated] = await tx
      .update(users)
      .set({
        isActive: parsed.data.isActive,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning({
        id: users.id,
        email: users.email,
        isActive: users.isActive,
        sessionVersion: users.sessionVersion,
      });

    if (!parsed.data.isActive) {
      await tx.delete(sessions).where(eq(sessions.userId, target.id));
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: parsed.data.isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        entityType: "user",
        entityId: target.id,
        beforeData: { isActive: target.isActive },
        afterData: { isActive: parsed.data.isActive },
        metadata: { reason: parsed.data.reason ?? null },
      },
      tx
    );

    invalidateUserAuthCache(target.id);
    return updated;
  });
}

export async function assignUserRoles(
  actor: AuthenticatedUser,
  targetUserId: string,
  rawInput: unknown
) {
  assertPermission(actor, "users.manage");
  const parsed = assignUserRolesSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid roles payload"
    );
  }

  const { target, roleSlugs: currentRoleSlugs } =
    await getTargetUserWithRoles(targetUserId);
  assertCanModifyTargetUser(actor, currentRoleSlugs);
  assertCanAssignRoles(actor, parsed.data.roleSlugs);

  const db = getDb();
  return db.transaction(async (tx) => {
    if (
      currentRoleSlugs.includes("super_admin") &&
      !parsed.data.roleSlugs.includes("super_admin")
    ) {
      await ensureAnotherActiveSuperAdminExists(tx, target.id);
    }

    const newRoleRows = await tx
      .select()
      .from(roles)
      .where(inArray(roles.slug, parsed.data.roleSlugs));

    if (newRoleRows.length !== new Set(parsed.data.roleSlugs).size) {
      throw new ValidationError("One or more specified roles do not exist");
    }

    await tx.delete(userRoles).where(eq(userRoles.userId, target.id));
    for (const roleRow of newRoleRows) {
      await tx.insert(userRoles).values({
        userId: target.id,
        roleId: roleRow.id,
        assignedByUserId: actor.id,
      });
    }

    await tx
      .update(users)
      .set({
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id));

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "USER_ROLE_ASSIGNED",
        entityType: "user",
        entityId: target.id,
        beforeData: { roles: currentRoleSlugs },
        afterData: { roles: newRoleRows.map((r) => r.slug) },
      },
      tx
    );

    invalidateUserAuthCache(target.id);
    return newRoleRows.map((r) => ({
      id: r.id,
      slug: r.slug,
      nameEn: r.nameEn,
      nameBn: r.nameBn,
    }));
  });
}

export async function adminResetUserPassword(
  actor: AuthenticatedUser,
  targetUserId: string,
  rawInput: unknown
) {
  assertPermission(actor, "users.manage");
  const parsed = adminResetPasswordSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid password"
    );
  }

  const { target, roleSlugs } = await getTargetUserWithRoles(targetUserId);
  assertCanModifyTargetUser(actor, roleSlugs);

  const newHash = await hashPassword(parsed.data.newPassword);
  const db = getDb();

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash: newHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id));

    await tx.delete(sessions).where(eq(sessions.userId, target.id));

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "AUTH_PASSWORD_RESET_BY_ADMIN",
        entityType: "user",
        entityId: target.id,
        metadata: { sessionInvalidated: true },
      },
      tx
    );
  });

  invalidateUserAuthCache(target.id);
  return { ok: true };
}

export async function updateOwnProfile(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = updateProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid profile data"
    );
  }

  const normalizedPhone =
    normalizeBangladeshPhone(parsed.data.phone) ?? parsed.data.phone ?? null;

  const db = getDb();
  const [updated] = await db
    .update(users)
    .set({
      name: parsed.data.name,
      phone: normalizedPhone,
      image: parsed.data.image ?? null,
      preferredLocale: parsed.data.preferredLocale,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, actor.id), isNull(users.deletedAt)))
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      image: users.image,
      preferredLocale: users.preferredLocale,
    });

  await recordAuditLog({
    actorUserId: actor.id,
    action: "USER_PROFILE_UPDATED",
    entityType: "user",
    entityId: actor.id,
    beforeData: {
      name: actor.name,
      phone: actor.phone,
      preferredLocale: actor.preferredLocale,
    },
    afterData: updated ?? null,
  });

  return updated;
}

export const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().nullable(),
  leadUserId: z.string().uuid().optional().nullable(),
  assignedDivisions: z.array(z.string().trim().min(1)).default([]),
  assignedDistricts: z.array(z.string().trim().min(1)).default([]),
});

export async function listTeamsSummary(actor: AuthenticatedUser) {
  if (
    !actor.permissions.includes("teams.manage") &&
    !actor.permissions.includes("users.manage")
  ) {
    assertPermission(actor, "teams.manage");
  }

  const db = getDb();
  return db
    .select({
      id: teams.id,
      name: teams.name,
      description: teams.description,
      leadUserId: teams.leadUserId,
      assignedDivisions: teams.assignedDivisions,
      assignedDistricts: teams.assignedDistricts,
      isActive: teams.isActive,
    })
    .from(teams)
    .where(isNull(teams.deletedAt))
    .orderBy(teams.name);
}

export async function createTeam(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  assertPermission(actor, "teams.manage");
  const parsed = createTeamSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid team payload"
    );
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: teams.id })
    .from(teams)
    .where(and(eq(teams.name, parsed.data.name), isNull(teams.deletedAt)))
    .limit(1);

  if (existing) {
    throw new ConflictError("A team with this name already exists");
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(teams)
      .values({
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        leadUserId: parsed.data.leadUserId ?? null,
        assignedDivisions: parsed.data.assignedDivisions,
        assignedDistricts: parsed.data.assignedDistricts,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create team");
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "TEAM_CREATED",
        entityType: "team",
        entityId: created.id,
        afterData: {
          name: created.name,
          assignedDivisions: created.assignedDivisions,
          assignedDistricts: created.assignedDistricts,
        },
      },
      tx
    );

    return created;
  });
}
