import type { Route } from "next";
import { redirect } from "next/navigation";
import { TeamManagementClient } from "@/components/admin/team-management-client";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listRolesWithPermissions } from "@/modules/rbac/rbac-service";
import { listTeamMembers, listTeamsSummary } from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

export default async function AdminTeamPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/admin/team" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);

  if (!hasPermission(user, "users.manage")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-6xl px-6 py-8">
          <AccessDeniedCard locale={locale} />
        </main>
      </div>
    );
  }

  const [members, rolesCatalog, teams] = await Promise.all([
    listTeamMembers(user),
    listRolesWithPermissions(user),
    listTeamsSummary(user),
  ]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <TeamManagementClient
          locale={locale}
          actorMaxRoleRank={user.maxRoleRank}
          canManageTeams={hasPermission(user, "teams.manage")}
          initialMembers={members.map((m) => ({
            ...m,
            lastLoginAt: m.lastLoginAt ? m.lastLoginAt.toISOString() : null,
            createdAt: m.createdAt.toISOString(),
          }))}
          roles={rolesCatalog.roles.map((r) => ({
            id: r.id,
            slug: r.slug,
            nameEn: r.nameEn,
            nameBn: r.nameBn,
          }))}
          initialTeams={teams}
        />
      </main>
    </div>
  );
}
