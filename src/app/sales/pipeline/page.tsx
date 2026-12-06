import type { Route } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { KanbanPipelineClient } from "@/components/sales/kanban-pipeline-client";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getInstitutionGeoOptions } from "@/modules/institutions/institution-service";
import { listSalesPipeline } from "@/modules/sales/sales-service";
import { canReassignSalesDeals } from "@/modules/sales/scope";

export const dynamic = "force-dynamic";

export default async function SalesPipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/sales/pipeline" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  if (!hasPermission(user, "sales.view")) {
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
  const pick = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");

  const db = getDb();
  const [pipelineData, assignableUsers, geoOptions] = await Promise.all([
    listSalesPipeline(user, {
      search: pick("search") || undefined,
      instituteType: pick("instituteType") || undefined,
      division: pick("division") || undefined,
      district: pick("district") || undefined,
      thana: pick("thana") || undefined,
      priority: pick("priority") || undefined,
      stage: pick("stage") || undefined,
      saleStatus: pick("saleStatus") || undefined,
      assignedTo: pick("assignedTo") || undefined,
      contactMethod: pick("contactMethod") || undefined,
      followUpBucket: pick("followUpBucket") || undefined,
      followUpDate: pick("followUpDate") || undefined,
      page: pick("page") || 1,
      pageSize: 60,
    }),
    db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
      .orderBy(asc(users.name)),
    getInstitutionGeoOptions(user, {}),
  ]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <KanbanPipelineClient
          locale={locale}
          canManageSales={hasPermission(user, "sales.manage")}
          canCreateFollowup={hasPermission(user, "followups.create")}
          canManageActionPlans={hasPermission(user, "action_plans.manage")}
          canReassign={canReassignSalesDeals(user)}
          canCreateVoucher={hasPermission(user, "vouchers.create")}
          items={pipelineData.items.map((item) => ({
            ...item,
            lastContactedAt: item.lastContactedAt
              ? item.lastContactedAt.toISOString()
              : null,
            nextFollowUpAt: item.nextFollowUpAt
              ? item.nextFollowUpAt.toISOString()
              : null,
            activePlan: item.activePlan
              ? {
                  ...item.activePlan,
                  dueDate: item.activePlan.dueDate.toISOString(),
                }
              : null,
          }))}
          totalCount={pipelineData.totalCount}
          page={pipelineData.page}
          totalPages={pipelineData.totalPages}
          filters={{
            search: pick("search"),
            instituteType: pick("instituteType"),
            division: pick("division"),
            district: pick("district"),
            thana: pick("thana"),
            priority: pick("priority"),
            stage: pick("stage"),
            saleStatus: pick("saleStatus"),
            assignedTo: pick("assignedTo"),
            contactMethod: pick("contactMethod"),
            followUpBucket: pick("followUpBucket"),
            followUpDate: pick("followUpDate"),
          }}
          assignableUsers={assignableUsers}
          divisions={geoOptions.divisions}
        />
      </main>
    </div>
  );
}
