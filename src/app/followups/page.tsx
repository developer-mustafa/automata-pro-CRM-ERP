import type { Route } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { FollowupsClient } from "@/components/followups/followups-client";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listFollowups } from "@/modules/followups/followup-service";
import { canReassignSalesDeals } from "@/modules/sales/scope";

export const dynamic = "force-dynamic";

export default async function FollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/followups" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  if (!hasPermission(user, "followups.view")) {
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
  const bucket = pick("bucket") || "all";

  const [data, assignableUsers] = await Promise.all([
    listFollowups(user, {
      bucket,
      search: pick("search") || undefined,
      stage: pick("stage") || undefined,
      priority: pick("priority") || undefined,
      assignedTo: pick("assignedTo") || undefined,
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
        <FollowupsClient
          locale={locale}
          canManageActionPlans={hasPermission(user, "action_plans.manage")}
          canReassign={canReassignSalesDeals(user)}
          data={{
            totalCount: data.totalCount,
            page: data.page,
            totalPages: data.totalPages,
            items: data.items.map((item) => ({
              ...item,
              dueDate: item.dueDate.toISOString(),
              reschedules: item.reschedules.map((r) => ({
                ...r,
                previousDueDate: r.previousDueDate.toISOString(),
                newDueDate: r.newDueDate.toISOString(),
                createdAt: r.createdAt.toISOString(),
              })),
            })),
          }}
          filters={{
            bucket,
            search: pick("search"),
            stage: pick("stage"),
            priority: pick("priority"),
            assignedTo: pick("assignedTo"),
          }}
          assignableUsers={assignableUsers}
        />
      </main>
    </div>
  );
}

