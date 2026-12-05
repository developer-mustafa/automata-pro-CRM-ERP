export const SYSTEM_ROLE_SLUGS = [
  "super_admin",
  "admin",
  "sales_manager",
  "sales_executive",
  "finance",
  "viewer",
] as const;

export type RoleSlug = (typeof SYSTEM_ROLE_SLUGS)[number];

export const ROLE_HIERARCHY_RANK: Record<string, number> = {
  super_admin: 100,
  admin: 80,
  sales_manager: 60,
  finance: 50,
  sales_executive: 40,
  viewer: 10,
};

export const PERMISSION_CODES = [
  "institutions.view",
  "institutions.create",
  "institutions.update",
  "institutions.delete",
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
  "payments.record",
  "payments.approve",
  "users.manage",
  "roles.manage",
  "teams.manage",
  "reports.view",
  "settings.manage",
  "audit_logs.view",
  "imports.manage",
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export function getMaxRoleRank(roleSlugs: readonly string[]): number {
  let max = 0;
  for (const slug of roleSlugs) {
    const rank = ROLE_HIERARCHY_RANK[slug] ?? 20;
    if (rank > max) {
      max = rank;
    }
  }
  return max;
}
