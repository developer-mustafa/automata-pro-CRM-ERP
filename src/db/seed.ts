import "dotenv/config";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { getDb, getPool } from "./index";
import {
  permissions,
  rolePermissions,
  roles,
  saleCompletionRules,
  userRoles,
} from "./schema";
import type { PermissionCode, RoleSlug } from "@/lib/auth/permissions";

export const SEED_ROLES: ReadonlyArray<{
  slug: RoleSlug;
  nameEn: string;
  nameBn: string;
  description: string;
  isSystem: boolean;
}> = [
  {
    slug: "super_admin",
    nameEn: "Super Admin",
    nameBn: "সুপার অ্যাডমিন",
    description:
      "Highest authority: manages Super Admins, system security settings, RBAC, imports, financials, and audit logs.",
    isSystem: true,
  },
  {
    slug: "admin",
    nameEn: "Admin",
    nameBn: "অ্যাডমিন",
    description:
      "Operational administrator: manages team members, non-super-admin roles, institutions, imports, and manual sales.",
    isSystem: true,
  },
  {
    slug: "sales_manager",
    nameEn: "Sales Manager",
    nameBn: "সেলস ম্যানেজার",
    description:
      "Territory and team lead: assigns institutions, monitors follow-ups, manages action plans, and reviews vouchers.",
    isSystem: true,
  },
  {
    slug: "sales_executive",
    nameEn: "Sales Executive",
    nameBn: "সেলস এক্সিকিউটিভ",
    description:
      "Field/inside sales executive: conducts proposal visits, follow-ups, action plans, and submits vouchers.",
    isSystem: true,
  },
  {
    slug: "finance",
    nameEn: "Finance Officer",
    nameBn: "অর্থ কর্মকর্তা",
    description:
      "Finance separation of duties: approves/rejects vouchers, records idempotent payments, and audits ledgers.",
    isSystem: true,
  },
  {
    slug: "viewer",
    nameEn: "Viewer",
    nameBn: "পর্যবেক্ষক",
    description:
      "Read-only visibility into institution directories, pipeline progress, and reports.",
    isSystem: true,
  },
] as const;

export const SEED_PERMISSIONS: ReadonlyArray<{
  code: PermissionCode;
  module: string;
  description: string;
}> = [
  { code: "institutions.view", module: "institutions", description: "View institution directory and source metadata" },
  { code: "institutions.create", module: "institutions", description: "Create institution records" },
  { code: "institutions.update", module: "institutions", description: "Update institution CRM fields and priority" },
  { code: "institutions.delete", module: "institutions", description: "Soft-delete institution records" },
  { code: "institutions.assign", module: "institutions", description: "Assign institutions to users and teams" },
  { code: "contacts.manage", module: "contacts", description: "Create, update, and soft-delete institution contacts" },
  { code: "locations.manage", module: "locations", description: "Verify and manage institution coordinates and map URLs" },
  { code: "sales.view", module: "sales", description: "View sales records and pipeline dashboards" },
  { code: "sales.manage", module: "sales", description: "Create and transition sales pipeline deals" },
  { code: "sales.negotiate_terms", module: "sales", description: "Negotiate pricing, discounts, and terms in finalization stage" },
  { code: "sales.complete_manual", module: "sales", description: "Manually finalize a sale with audit logging" },
  { code: "followups.view", module: "followups", description: "View follow-up history and contact attempts" },
  { code: "followups.create", module: "followups", description: "Record new follow-up contact attempts" },
  { code: "followups.update", module: "followups", description: "Update follow-up activity details" },
  { code: "action_plans.manage", module: "action_plans", description: "Create, assign, and complete follow-up action plans" },
  { code: "vouchers.view", module: "vouchers", description: "View vouchers and payment history" },
  { code: "vouchers.create", module: "vouchers", description: "Generate and submit billing vouchers" },
  { code: "payments.record", module: "payments", description: "Record partial or full idempotent voucher payments" },
  { code: "payments.approve", module: "payments", description: "Approve, reject, or void submitted vouchers" },
  { code: "users.manage", module: "admin", description: "Create, edit, activate/deactivate, and reset team member passwords" },
  { code: "roles.manage", module: "admin", description: "Manage roles and permission assignments" },
  { code: "teams.manage", module: "admin", description: "Manage sales teams and territory allocations" },
  { code: "reports.view", module: "reports", description: "View and export Excel/PDF sales and institution reports" },
  { code: "settings.manage", module: "admin", description: "Manage system settings, completion rules, and diagnostics" },
  { code: "audit_logs.view", module: "admin", description: "Inspect immutable security and financial audit logs" },
  { code: "imports.manage", module: "imports", description: "Preview, validate, and apply Excel import batches" },
] as const;

export const ROLE_PERMISSION_MATRIX: Record<
  RoleSlug,
  readonly PermissionCode[]
> = {
  super_admin: SEED_PERMISSIONS.map((p) => p.code),
  admin: SEED_PERMISSIONS.filter((p) => p.code !== "settings.manage").map(
    (p) => p.code
  ),
  sales_manager: [
    "institutions.view",
    "institutions.create",
    "institutions.update",
    "institutions.assign",
    "contacts.manage",
    "locations.manage",
    "sales.view",
    "sales.manage",
    "sales.negotiate_terms",
    "sales.complete_manual",
    "followups.view",
    "followups.create",
    "followups.update",
    "action_plans.manage",
    "vouchers.view",
    "vouchers.create",
    "payments.approve",
    "teams.manage",
    "reports.view",
    "audit_logs.view",
    "imports.manage",
  ],
  sales_executive: [
    "institutions.view",
    "institutions.update",
    "contacts.manage",
    "locations.manage",
    "sales.view",
    "sales.manage",
    "followups.view",
    "followups.create",
    "followups.update",
    "action_plans.manage",
    "vouchers.view",
    "vouchers.create",
    "reports.view",
  ],
  finance: [
    "institutions.view",
    "sales.view",
    "vouchers.view",
    "vouchers.create",
    "payments.record",
    "payments.approve",
    "reports.view",
    "audit_logs.view",
  ],
  viewer: [
    "institutions.view",
    "sales.view",
    "followups.view",
    "vouchers.view",
    "reports.view",
  ],
};

/**
 * Idempotently seeds roles, permissions, role_permissions, and the default active
 * sale completion policy. Cleans unused legacy colon-formatted permissions safely.
 */
export async function seedDatabase() {
  const db = getDb();

  return db.transaction(async (tx) => {
    // Clean legacy colon-delimited permission codes from pre-RBAC-alignment seed
    await tx.delete(permissions).where(like(permissions.code, "%:%"));

    // Clean unused legacy role slugs ('manager', 'sales_rep') only if unassigned
    const legacyRoles = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(inArray(roles.slug, ["manager", "sales_rep"]));
    for (const legacy of legacyRoles) {
      const assigned = await tx
        .select({ id: userRoles.id })
        .from(userRoles)
        .where(eq(userRoles.roleId, legacy.id))
        .limit(1);
      if (assigned.length === 0) {
        await tx.delete(roles).where(eq(roles.id, legacy.id));
      }
    }

    for (const role of SEED_ROLES) {
      await tx
        .insert(roles)
        .values(role)
        .onConflictDoUpdate({
          target: roles.slug,
          set: {
            nameEn: role.nameEn,
            nameBn: role.nameBn,
            description: role.description,
            isSystem: role.isSystem,
            updatedAt: sql`now()`,
          },
        });
    }

    for (const perm of SEED_PERMISSIONS) {
      await tx
        .insert(permissions)
        .values(perm)
        .onConflictDoUpdate({
          target: permissions.code,
          set: {
            module: perm.module,
            description: perm.description,
            updatedAt: sql`now()`,
          },
        });
    }

    const allRoles = await tx.select().from(roles);
    const allPerms = await tx.select().from(permissions);

    const roleBySlug = new Map(allRoles.map((r) => [r.slug, r.id]));
    const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

    const allLinkPairs: Array<{ roleId: string; permissionId: string }> = [];
    for (const [slug, codes] of Object.entries(ROLE_PERMISSION_MATRIX)) {
      const roleId = roleBySlug.get(slug);
      if (!roleId) continue;

      const desiredPermIds = codes
        .map((c) => permByCode.get(c))
        .filter((id): id is string => Boolean(id));

      for (const permissionId of desiredPermIds) {
        allLinkPairs.push({ roleId, permissionId });
      }
    }

    if (allLinkPairs.length > 0) {
      await tx
        .insert(rolePermissions)
        .values(allLinkPairs)
        .onConflictDoNothing({
          target: [rolePermissions.roleId, rolePermissions.permissionId],
        });
    }

    const adminRoleId = roleBySlug.get("admin");
    const settingsPermId = permByCode.get("settings.manage");
    if (adminRoleId && settingsPermId) {
      await tx
        .delete(rolePermissions)
        .where(
          and(
            eq(rolePermissions.roleId, adminRoleId),
            eq(rolePermissions.permissionId, settingsPermId)
          )
        );
    }

    const mappedLinks = allLinkPairs.length;

    const existingRule = await tx
      .select()
      .from(saleCompletionRules)
      .where(eq(saleCompletionRules.isActive, true))
      .limit(1);

    if (existingRule.length === 0) {
      await tx.insert(saleCompletionRules).values({
        ruleName: "Default Full-Payment Approved-Voucher Rule",
        isActive: true,
        requireApprovedVoucher: true,
        requireFullPayment: true,
        minimumPaymentPercent: 100,
        requireThirdFollowUpStage: true,
      });
    }

    return {
      rolesCount: allRoles.length,
      permissionsCount: allPerms.length,
      mappedLinks,
      activeRuleSeeded: existingRule.length === 0,
    };
  });
}

async function main() {
  const result = await seedDatabase();
  console.log("Seed completed:", JSON.stringify(result));
  await getPool().end();
}

const isDirectExecution =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isDirectExecution) {
  main().catch(async (error) => {
    console.error("Seed failed:", error);
    await getPool().end().catch(() => undefined);
    process.exit(1);
  });
}
