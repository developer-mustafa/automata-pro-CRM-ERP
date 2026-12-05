import type { Route } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { SalesDashboardClient } from "@/components/sales/sales-dashboard-client";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getSalesDashboardMetrics } from "@/modules/sales/sales-service";
import { hasGlobalSalesVisibility } from "@/modules/sales/scope";

export const dynamic = "force-dynamic";

export default async function SalesDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ assignedTo?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/sales" as Route);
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
  const validAssignee =
    sp.assignedTo && z.string().uuid().safeParse(sp.assignedTo).success
      ? sp.assignedTo
      : undefined;

  const [dashboard, assignableUsers] = await Promise.all([
    getSalesDashboardMetrics(user, validAssignee),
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
        <SalesDashboardClient
          locale={locale}
          canManageSales={hasPermission(user, "sales.manage")}
          canScanAlerts={hasPermission(user, "action_plans.manage")}
          hasGlobalVisibility={hasGlobalSalesVisibility(user)}
          metrics={dashboard.metrics}
          salespersonPerformance={dashboard.salespersonPerformance}
          assignableUsers={assignableUsers}
          selectedAssignee={validAssignee ?? ""}
        />
      </main>
    </div>
  );
}
