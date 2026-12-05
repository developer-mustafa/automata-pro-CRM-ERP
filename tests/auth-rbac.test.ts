import "dotenv/config";
import crypto from "node:crypto";
import { eq, inArray, like, or } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mockedSessionUserId = vi.hoisted(() => ({
  id: null as string | null,
  sessionVersion: 1,
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(async () =>
    mockedSessionUserId.id
      ? {
          user: {
            id: mockedSessionUserId.id,
            sessionVersion: mockedSessionUserId.sessionVersion,
            email: "session@test.local",
            name: "Session User",
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        }
      : null
  ),
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: {},
}));

import {
  SESSION_MAX_AGE_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from "@/lib/auth/session-constants";
import { GET as adminRolesGet } from "@/app/api/admin/roles/route";
import { PUT as adminRolePermsPut } from "@/app/api/admin/roles/[id]/permissions/route";
import { GET as adminUsersGet, POST as adminUsersPost } from "@/app/api/admin/users/route";
import { PUT as adminAssignRolesPut } from "@/app/api/admin/users/[id]/roles/route";
import { GET as profileGet, PATCH as profilePatch } from "@/app/api/profile/route";
import { getDb, getPool } from "@/db";
import {
  auditLogs,
  authRateLimits,
  passwordResetTokens,
  rolePermissions,
  roles,
  teams,
  teamMembers,
  userRoles,
  users,
} from "@/db/schema";
import {
  ForbiddenError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  assertCanAssignRoles,
  assertCanModifyTargetUser,
  assertPermission,
  assertRole,
  getUserPermissions,
  hasPermission,
  hasRole,
  loadActiveAuthenticatedUser,
  type AuthenticatedUser,
} from "@/lib/auth/guards";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  strongPasswordSchema,
  verifyPassword,
} from "@/lib/auth/password";
import { PERMISSION_CODES } from "@/lib/auth/permissions";
import { authenticateWithCredentials } from "@/modules/auth/login-service";
import {
  changeOwnPassword,
  completePasswordReset,
  requestPasswordReset,
} from "@/modules/auth/password-service";
import { updateRolePermissions } from "@/modules/rbac/rbac-service";
import {
  adminResetUserPassword,
  assignUserRoles,
  createTeam,
  createTeamMember,
  getTeamMemberDetail,
  listTeamMembers,
  setUserActiveStatus,
  updateOwnProfile,
  updateTeamMember,
} from "@/modules/users/user-service";

const RUN_TAG = crypto.randomBytes(4).toString("hex");
const createdUserIds: string[] = [];
const createdRoleIds: string[] = [];
const createdTeamIds: string[] = [];
const rateLimitScopes: Array<{ scope: string; identifier: string }> = [];

function trackEmail(label: string): string {
  const email = `auth-test-${RUN_TAG}-${label}@automata-test.local`;
  rateLimitScopes.push(
    { scope: "login_email", identifier: email },
    { scope: "forgot_password_email", identifier: email }
  );
  return email;
}

describe("Password cryptography, schema & pure authorization guards", () => {
  it("hashes and verifies passwords via salted scrypt and constant-time equality", async () => {
    const pw = "StrongPass!2026#Test";
    const h1 = await hashPassword(pw);
    const h2 = await hashPassword(pw);

    expect(h1).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]+\$[0-9a-f]+$/);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword(pw, h1)).toBe(true);
    expect(await verifyPassword("WrongPass!2026#", h1)).toBe(false);
    expect(await verifyPassword(pw, null)).toBe(false);
    expect(await verifyPassword(pw, "invalid-hash-format")).toBe(false);
  });

  it("enforces strong password complexity rules", () => {
    expect(strongPasswordSchema.safeParse("short!1A").success).toBe(false);
    expect(strongPasswordSchema.safeParse("alllowercase123!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("ALLUPPERCASE123!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("NoDigitsHere!!").success).toBe(false);
    expect(strongPasswordSchema.safeParse("NoSymbols12345").success).toBe(false);
    expect(strongPasswordSchema.safeParse("ValidPass!2026").success).toBe(true);
  });

  it("produces single-use opaque tokens hashed deterministically with SHA-256", () => {
    const t1 = generateOpaqueToken();
    const t2 = generateOpaqueToken();
    expect(t1).not.toBe(t2);
    expect(hashOpaqueToken(t1)).toHaveLength(64);
    expect(hashOpaqueToken(t1)).toBe(hashOpaqueToken(t1));
  });

  it("enforces default-deny RBAC checks and session expiry constants", () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(8 * 60 * 60);
    expect(SESSION_UPDATE_AGE_SECONDS).toBe(60 * 60);
    expect(PERMISSION_CODES.length).toBe(26);

    expect(hasPermission(null, "users.manage")).toBe(false);
    expect(hasRole(null, "admin")).toBe(false);
    expect(() => assertPermission(null, "users.manage")).toThrow(UnauthorizedError);
    expect(() => assertRole(null, "admin")).toThrow(UnauthorizedError);

    const execUser: AuthenticatedUser = {
      id: crypto.randomUUID(),
      name: "Sales Exec",
      email: "exec@local",
      phone: null,
      image: null,
      preferredLocale: "en",
      isActive: true,
      sessionVersion: 1,
      lastLoginAt: null,
      roles: [
        {
          id: crypto.randomUUID(),
          slug: "sales_executive",
          nameEn: "Sales Executive",
          nameBn: "বিক্রয় প্রতিনিধি",
        },
      ],
      permissions: ["institutions.view", "followups.create"],
      maxRoleRank: 40,
    };

    expect(hasPermission(execUser, "institutions.view")).toBe(true);
    expect(hasPermission(execUser, "users.manage")).toBe(false);
    expect(() => assertPermission(execUser, "users.manage")).toThrow(ForbiddenError);
    expect(() => assertRole(execUser, ["admin", "super_admin"])).toThrow(
      ForbiddenError
    );

    expect(() =>
      assertCanAssignRoles(execUser, ["sales_manager"])
    ).toThrow(ForbiddenError);
    expect(() =>
      assertCanModifyTargetUser(execUser, ["admin"])
    ).toThrow(ForbiddenError);
  });
});

describe("Live Neon PostgreSQL Auth, Password Reset, RBAC & Route Guards", () => {
  let superAdminActor: AuthenticatedUser;
  let adminActor: AuthenticatedUser;
  let execActor: AuthenticatedUser;
  let customRoleId: string;

  const superEmail = trackEmail("super");
  const adminEmail = trackEmail("admin");
  const execEmail = trackEmail("exec");
  const testIp = `10.99.${RUN_TAG.slice(0, 2)}.1`;

  beforeAll(async () => {
    rateLimitScopes.push(
      { scope: "login_ip", identifier: testIp },
      { scope: "forgot_password_ip", identifier: testIp },
      { scope: "login_email", identifier: `unknown-${RUN_TAG}@automata-test.local` }
    );
    const db = getDb();

    const seedRolesList = await db
      .select()
      .from(roles)
      .where(inArray(roles.slug, ["super_admin", "admin", "sales_executive"]));
    const superRole = seedRolesList.find((r) => r.slug === "super_admin");
    const adminRole = seedRolesList.find((r) => r.slug === "admin");
    const execRole = seedRolesList.find((r) => r.slug === "sales_executive");

    if (!superRole || !adminRole || !execRole) {
      throw new Error("Seed roles must exist before running live Auth/RBAC tests");
    }

    const pwHash = await hashPassword("Bootstrap!2026#Test");

    const insertedUsers = await db
      .insert(users)
      .values([
        {
          name: "Test Super Admin",
          email: superEmail,
          passwordHash: pwHash,
          isActive: true,
          preferredLocale: "en",
        },
        {
          name: "Test Admin",
          email: adminEmail,
          passwordHash: pwHash,
          isActive: true,
          preferredLocale: "en",
        },
        {
          name: "Test Sales Executive",
          email: execEmail,
          passwordHash: pwHash,
          isActive: true,
          preferredLocale: "bn",
        },
      ])
      .returning();

    const [uSuper, uAdmin, uExec] = insertedUsers;
    if (!uSuper || !uAdmin || !uExec) {
      throw new Error("Failed to insert test users");
    }
    createdUserIds.push(uSuper.id, uAdmin.id, uExec.id);

    await db.insert(userRoles).values([
      { userId: uSuper.id, roleId: superRole.id },
      { userId: uAdmin.id, roleId: adminRole.id },
      { userId: uExec.id, roleId: execRole.id },
    ]);

    const [tempRole] = await db
      .insert(roles)
      .values({
        slug: `test_role_${RUN_TAG}`,
        nameEn: `Temp Role ${RUN_TAG}`,
        nameBn: "টেস্ট ভূমিকা",
        description: "Temporary test role for permission matrix testing",
        isSystem: false,
      })
      .returning();

    if (!tempRole) {
      throw new Error("Failed to create temp role");
    }
    customRoleId = tempRole.id;
    createdRoleIds.push(tempRole.id);

    const [loadedSuper, loadedAdmin, loadedExec] = await Promise.all([
      loadActiveAuthenticatedUser(uSuper.id),
      loadActiveAuthenticatedUser(uAdmin.id),
      loadActiveAuthenticatedUser(uExec.id),
    ]);
    if (!loadedSuper || !loadedAdmin || !loadedExec) {
      throw new Error("Failed to hydrate test actors");
    }

    superAdminActor = loadedSuper;
    adminActor = loadedAdmin;
    execActor = loadedExec;
  }, 45_000);

  afterAll(async () => {
    mockedSessionUserId.id = null;
    const db = getDb();

    // Also include any test-prefixed rows that might exist if a prior hook failed mid-setup
    const testUserRows = await db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, "auth-test-%@automata-test.local"));
    const allCleanupUserIds = [
      ...new Set([...createdUserIds, ...testUserRows.map((u) => u.id)]),
    ];

    if (createdTeamIds.length > 0) {
      await db
        .delete(teamMembers)
        .where(inArray(teamMembers.teamId, createdTeamIds));
      await db.delete(teams).where(inArray(teams.id, createdTeamIds));
    }

    if (createdRoleIds.length > 0) {
      await db
        .delete(rolePermissions)
        .where(inArray(rolePermissions.roleId, createdRoleIds));
      await db.delete(roles).where(inArray(roles.id, createdRoleIds));
    }

    if (allCleanupUserIds.length > 0) {
      await db
        .delete(passwordResetTokens)
        .where(inArray(passwordResetTokens.userId, allCleanupUserIds));
      await db
        .delete(userRoles)
        .where(inArray(userRoles.userId, allCleanupUserIds));
      await db
        .delete(teamMembers)
        .where(inArray(teamMembers.userId, allCleanupUserIds));
      await db
        .delete(auditLogs)
        .where(
          or(
            inArray(auditLogs.actorUserId, allCleanupUserIds),
            inArray(auditLogs.entityId, allCleanupUserIds)
          )
        );
      await db.delete(users).where(inArray(users.id, allCleanupUserIds));
    }

    if (rateLimitScopes.length > 0) {
      const hashes = rateLimitScopes.map((item) =>
        hashOpaqueToken(`${item.scope}:${item.identifier.toLowerCase().trim()}`)
      );
      await db
        .delete(authRateLimits)
        .where(inArray(authRateLimits.identifierHash, hashes));
    }

    await getPool().end().catch(() => undefined);
  }, 45_000);

  it("authenticates valid credentials, locks account after 5 failed passwords, and records audit logs", async () => {
    const victimEmail = trackEmail("lockout");
    const created = await createTeamMember(adminActor, {
      name: "Lockout Victim",
      email: victimEmail,
      password: "InitialPass!2026",
      roleSlugs: ["viewer"],
      preferredLocale: "en",
    });
    createdUserIds.push(created.id);

    const okLogin = await authenticateWithCredentials({
      email: victimEmail,
      password: "InitialPass!2026",
      ipAddress: testIp,
    });
    expect(okLogin?.id).toBe(created.id);

    for (let i = 0; i < 5; i += 1) {
      const bad = await authenticateWithCredentials({
        email: victimEmail,
        password: "WrongPassword!999",
        ipAddress: testIp,
      });
      expect(bad).toBeNull();
    }

    // 6th attempt even with correct password must fail while locked_until > now()
    const lockedAttempt = await authenticateWithCredentials({
      email: victimEmail,
      password: "InitialPass!2026",
      ipAddress: testIp,
    });
    expect(lockedAttempt).toBeNull();

    const db = getDb();
    const logs = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, created.id));
    expect(logs.some((l) => l.action === "AUTH_LOGIN_SUCCESS")).toBe(true);
    expect(logs.some((l) => l.action === "AUTH_LOGIN_FAILURE")).toBe(true);
  });

  it("issues SHA-256 hashed single-use password reset tokens, invalidates stale sessions, and enforces rate limits", async () => {
    const memberEmail = trackEmail("pwreset");
    const created = await createTeamMember(adminActor, {
      name: "Reset Target",
      email: memberEmail,
      password: "StartPass!2026",
      roleSlugs: ["sales_executive"],
      preferredLocale: "en",
    });
    createdUserIds.push(created.id);

    const deliveredUrls: string[] = [];
    await requestPasswordReset(
      {
        email: memberEmail,
        ipAddress: `10.88.${RUN_TAG.slice(0, 2)}.2`,
        origin: "https://crm.example.com",
      },
      {
        async sendResetEmail({ resetUrl }) {
          deliveredUrls.push(resetUrl);
        },
      }
    );
    rateLimitScopes.push({
      scope: "forgot_password_ip",
      identifier: `10.88.${RUN_TAG.slice(0, 2)}.2`,
    });

    expect(deliveredUrls).toHaveLength(1);
    const token = new URL(deliveredUrls[0]!).searchParams.get("token");
    expect(token).toBeTruthy();

    const db = getDb();
    const [tokenRow] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, created.id))
      .limit(1);
    expect(tokenRow).toBeTruthy();
    expect(tokenRow?.tokenHash).toBe(hashOpaqueToken(token!));
    expect(tokenRow?.tokenHash).not.toBe(token);

    // Complete password reset
    await completePasswordReset({
      token: token!,
      newPassword: "RotatedPass!2026",
      ipAddress: `10.88.${RUN_TAG.slice(0, 2)}.2`,
    });

    // Stale sessionVersion (1) is now invalidated; new version is 2
    expect(await loadActiveAuthenticatedUser(created.id, 1)).toBeNull();
    const activeAfterReset = await loadActiveAuthenticatedUser(created.id, 2);
    expect(activeAfterReset?.id).toBe(created.id);

    // Token cannot be reused a second time
    await expect(
      completePasswordReset({
        token: token!,
        newPassword: "AnotherPass!2026",
      })
    ).rejects.toThrow(ValidationError);

    // Old password rejected, new password succeeds
    expect(
      await authenticateWithCredentials({
        email: memberEmail,
        password: "StartPass!2026",
      })
    ).toBeNull();
    const loginNew = await authenticateWithCredentials({
      email: memberEmail,
      password: "RotatedPass!2026",
    });
    expect(loginNew?.id).toBe(created.id);

    // Authenticated self-password change bumps sessionVersion again
    const loadedTarget = await loadActiveAuthenticatedUser(created.id);
    expect(loadedTarget).toBeTruthy();
    const changeRes = await changeOwnPassword({
      userId: created.id,
      currentPassword: "RotatedPass!2026",
      newPassword: "ThirdPass!2026",
    });
    expect(changeRes.newSessionVersion).toBe(3);
    expect(await loadActiveAuthenticatedUser(created.id, 2)).toBeNull();

    // Forgot-password email rate limiting triggers RateLimitError after 5 attempts
    const burstEmail = trackEmail("burst");
    const burstIp = `10.77.${RUN_TAG.slice(0, 2)}.3`;
    rateLimitScopes.push({ scope: "forgot_password_ip", identifier: burstIp });
    for (let i = 0; i < 5; i += 1) {
      await requestPasswordReset({ email: burstEmail, ipAddress: burstIp });
    }
    await expect(
      requestPasswordReset({ email: burstEmail, ipAddress: burstIp })
    ).rejects.toThrow(RateLimitError);
  });

  it("prevents privilege escalation and enforces deactivation and cross-user isolation", async () => {
    // 1. Admin cannot create a user with super_admin role
    await expect(
      createTeamMember(adminActor, {
        name: "Illegal Super",
        email: trackEmail("illegal-super"),
        password: "ValidPass!2026",
        roleSlugs: ["super_admin"],
      })
    ).rejects.toThrow(ForbiddenError);

    // 2. Admin cannot modify Super Admin or grant super_admin role to an executive
    await expect(
      assignUserRoles(adminActor, superAdminActor.id, { roleSlugs: ["viewer"] })
    ).rejects.toThrow(ForbiddenError);
    await expect(
      assignUserRoles(adminActor, execActor.id, { roleSlugs: ["super_admin"] })
    ).rejects.toThrow(ForbiddenError);

    // 3. Admin cannot modify super_admin role permissions OR grant permissions admin lacks
    const db = getDb();
    const [superRoleRow] = await db
      .select()
      .from(roles)
      .where(eq(roles.slug, "super_admin"))
      .limit(1);
    expect(superRoleRow).toBeTruthy();

    await expect(
      updateRolePermissions(adminActor, superRoleRow!.id, {
        permissionCodes: ["users.manage"],
      })
    ).rejects.toThrow(ForbiddenError);

    // Admin does not hold settings.manage in seeded matrix, so granting it fails with 403 (anti-escalation)
    await expect(
      updateRolePermissions(adminActor, customRoleId, {
        permissionCodes: ["settings.manage"],
      })
    ).rejects.toThrow(ForbiddenError);

    // Super Admin CAN update customRoleId permissions cleanly
    const updatedRole = await updateRolePermissions(superAdminActor, customRoleId, {
      permissionCodes: ["institutions.view", "sales.view"],
    });
    expect(updatedRole.permissionCodes).toEqual(["institutions.view", "sales.view"]);

    // 4. Cross-user access restrictions: Sales Executive cannot view/edit other users or list team admin
    await expect(listTeamMembers(execActor)).rejects.toThrow(ForbiddenError);
    await expect(
      getTeamMemberDetail(execActor, adminActor.id)
    ).rejects.toThrow(ForbiddenError);
    await expect(
      updateTeamMember(execActor, adminActor.id, {
        name: "Tampered",
        preferredLocale: "en",
      })
    ).rejects.toThrow(ForbiddenError);
    await expect(
      adminResetUserPassword(execActor, adminActor.id, {
        newPassword: "ValidPass!2026",
      })
    ).rejects.toThrow(ForbiddenError);
    await expect(
      setUserActiveStatus(execActor, adminActor.id, { isActive: false })
    ).rejects.toThrow(ForbiddenError);

    // Sales Executive CAN read their own detail and update their own profile (without touching role)
    const ownDetail = await getTeamMemberDetail(execActor, execActor.id);
    expect(ownDetail.user.id).toBe(execActor.id);
    const updatedOwn = await updateOwnProfile(execActor, {
      name: "Updated Exec Name",
      phone: "01712-345678",
      preferredLocale: "bn",
    });
    expect(updatedOwn?.phone).toBe("+8801712345678");

    // 5. Super Admin cannot self-deactivate
    await expect(
      setUserActiveStatus(superAdminActor, superAdminActor.id, {
        isActive: false,
      })
    ).rejects.toThrow(ForbiddenError);

    // 6. Deactivating an account revokes active sessions and blocks credential login
    const tempEmail = trackEmail("deactivate");
    const tempUser = await createTeamMember(adminActor, {
      name: "Deactivate Target",
      email: tempEmail,
      password: "ActivePass!2026",
      roleSlugs: ["viewer"],
    });
    createdUserIds.push(tempUser.id);

    const activePerms = await getUserPermissions(tempUser.id);
    expect(activePerms).toContain("institutions.view");
    expect(await loadActiveAuthenticatedUser(tempUser.id, 1)).toBeTruthy();

    await setUserActiveStatus(adminActor, tempUser.id, {
      isActive: false,
      reason: "Test deactivation",
    });

    expect(await loadActiveAuthenticatedUser(tempUser.id, 1)).toBeNull();
    expect(await loadActiveAuthenticatedUser(tempUser.id, 2)).toBeNull();
    expect(
      await authenticateWithCredentials({
        email: tempEmail,
        password: "ActivePass!2026",
      })
    ).toBeNull();

    // Reactivating restores access cleanly
    await setUserActiveStatus(adminActor, tempUser.id, {
      isActive: true,
      reason: "Test reactivation",
    });
    expect(await loadActiveAuthenticatedUser(tempUser.id)).toBeTruthy();
  });

  it("creates sales teams with territory metadata under teams.manage", async () => {
    const teamName = `Dhaka-Test-Team-${RUN_TAG}`;
    const team = await createTeam(superAdminActor, {
      name: teamName,
      description: "Test territory",
      assignedDivisions: ["Dhaka"],
      assignedDistricts: ["Dhaka", "Gazipur"],
    });
    createdTeamIds.push(team.id);
    expect(team.name).toBe(teamName);

    // Sales Executive lacks teams.manage
    await expect(
      createTeam(execActor, { name: `Illegal-${RUN_TAG}` })
    ).rejects.toThrow(ForbiddenError);
  });

  it("enforces server-side 401 and 403 status codes on protected Next.js API Route Handlers", async () => {
    // Unauthenticated (401)
    mockedSessionUserId.id = null;
    expect((await profileGet()).status).toBe(401);
    expect(
      (
        await profilePatch(
          new Request("http://localhost/api/profile", {
            method: "PATCH",
            body: JSON.stringify({ name: "X", preferredLocale: "en" }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (await adminUsersGet(new Request("http://localhost/api/admin/users"))).status
    ).toBe(401);
    expect((await adminRolesGet()).status).toBe(401);

    // Authenticated Sales Executive lacking admin permissions -> 403 on admin routes, 200 on /api/profile
    mockedSessionUserId.id = execActor.id;
    mockedSessionUserId.sessionVersion = execActor.sessionVersion;

    expect((await profileGet()).status).toBe(200);
    expect(
      (await adminUsersGet(new Request("http://localhost/api/admin/users"))).status
    ).toBe(403);
    expect(
      (
        await adminUsersPost(
          new Request("http://localhost/api/admin/users", {
            method: "POST",
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(403);
    expect((await adminRolesGet()).status).toBe(403);
    expect(
      (
        await adminRolePermsPut(
          new Request(`http://localhost/api/admin/roles/${customRoleId}/permissions`, {
            method: "PUT",
            body: JSON.stringify({ permissionCodes: [] }),
          }),
          { params: Promise.resolve({ id: customRoleId }) }
        )
      ).status
    ).toBe(403);

    // Admin lacks super_admin rank -> 403 when attempting to escalate roles via HTTP route
    mockedSessionUserId.id = adminActor.id;
    mockedSessionUserId.sessionVersion = adminActor.sessionVersion;
    expect(
      (
        await adminAssignRolesPut(
          new Request(`http://localhost/api/admin/users/${execActor.id}/roles`, {
            method: "PUT",
            body: JSON.stringify({ roleSlugs: ["super_admin"] }),
          }),
          { params: Promise.resolve({ id: execActor.id }) }
        )
      ).status
    ).toBe(403);

    // Super Admin can GET /api/admin/roles and PUT /api/admin/roles/[id]/permissions
    mockedSessionUserId.id = superAdminActor.id;
    mockedSessionUserId.sessionVersion = superAdminActor.sessionVersion;
    expect((await adminRolesGet()).status).toBe(200);
    expect(
      (
        await adminRolePermsPut(
          new Request(`http://localhost/api/admin/roles/${customRoleId}/permissions`, {
            method: "PUT",
            body: JSON.stringify({ permissionCodes: ["institutions.view"] }),
          }),
          { params: Promise.resolve({ id: customRoleId }) }
        )
      ).status
    ).toBe(200);
  });
});
