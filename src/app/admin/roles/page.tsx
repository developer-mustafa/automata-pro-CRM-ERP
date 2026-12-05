import type { Route } from "next";
import { redirect } from "next/navigation";
import { RolesMatrixClient } from "@/components/admin/roles-matrix-client";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { getCurrentUser, hasPermission, hasRole } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listRolesWithPermissions } from "@/modules/rbac/rbac-service";

export const dynamic = "force-dynamic";

export default async function AdminRolesPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/admin/roles" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);

  if (
    !hasPermission(user, "roles.manage") &&
    !hasPermission(user, "users.manage")
  ) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-6xl px-6 py-8">
          <AccessDeniedCard locale={locale} />
        </main>
      </div>
    );
  }

  const catalog = await listRolesWithPermissions(user);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <RolesMatrixClient
          locale={locale}
          canEditRoles={hasPermission(user, "roles.manage")}
          actorIsSuperAdmin={hasRole(user, "super_admin")}
          actorPermissions={user.permissions}
          roles={catalog.roles.map((r) => ({
            id: r.id,
            slug: r.slug,
            nameEn: r.nameEn,
            nameBn: r.nameBn,
            description: r.description,
            isSystem: r.isSystem,
            permissionCodes: r.permissionCodes,
          }))}
          permissions={catalog.permissions.map((p) => ({
            id: p.id,
            code: p.code,
            module: p.module,
            description: p.description,
          }))}
        />
      </main>
    </div>
  );
}
