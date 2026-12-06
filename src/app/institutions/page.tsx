import type { Route } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { InstitutionsClient } from "@/components/institutions/institutions-client";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listInstitutions } from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

export default async function InstitutionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/institutions" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  if (!hasPermission(user, "institutions.view")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <AccessDeniedCard locale={locale} />
        </main>
      </div>
    );
  }

  const sp = await searchParams;
  const pick = (k: string) =>
    typeof sp[k] === "string" ? sp[k] : "";

  const [data, assignableUsers] = await Promise.all([
    listInstitutions(user, {
      search: pick("search") || undefined,
      instituteType: pick("instituteType") || undefined,
      division: pick("division") || undefined,
      district: pick("district") || undefined,
      thana: pick("thana") || undefined,
      isMpo: pick("isMpo") || undefined,
      priority: pick("priority") || undefined,
      assignedTo: pick("assignedTo") || undefined,
      hasDeal: pick("hasDeal") || undefined,
      page: pick("page") || 1,
      pageSize: 25,
    }),
    getDb()
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
      .orderBy(asc(users.name)),
  ]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <InstitutionsClient
          locale={locale}
          canCreateInstitution={hasPermission(user, "institutions.create")}
          canUpdateInst={hasPermission(user, "institutions.update")}
          canAssignInst={hasPermission(user, "institutions.assign")}
          canManageContacts={hasPermission(user, "contacts.manage")}
          canManageSales={hasPermission(user, "sales.manage")}
          data={data}
          filters={{
            search: pick("search"),
            instituteType: pick("instituteType"),
            division: pick("division"),
            district: pick("district"),
            thana: pick("thana"),
            isMpo: pick("isMpo"),
            priority: pick("priority"),
            assignedTo: pick("assignedTo"),
            hasDeal: pick("hasDeal"),
          }}
          assignableUsers={assignableUsers}
        />
      </main>
    </div>
  );
}
