import type { Route } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { SalesDetailClient } from "@/components/sales/sales-detail-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getSalesRecordDetail } from "@/modules/sales/sales-service";
import { canReassignSalesDeals } from "@/modules/sales/scope";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function SalesDealDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?callbackUrl=/sales/${id}` as Route);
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

  const parsedId = uuidSchema.safeParse(id);
  let detail: Awaited<ReturnType<typeof getSalesRecordDetail>> | null = null;
  let forbidden = false;

  if (parsedId.success) {
    try {
      detail = await getSalesRecordDetail(user, parsedId.data);
    } catch (error) {
      if (error instanceof ForbiddenError) {
        forbidden = true;
      } else if (!(error instanceof NotFoundError)) {
        throw error;
      }
    }
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <AccessDeniedCard locale={locale} />
        </main>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <Card className="mx-auto mt-8 max-w-md">
            <CardHeader>
              <CardTitle>Sales record not found</CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/sales/pipeline">Back to Pipeline</Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const assignableUsers = await getDb()
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
    .orderBy(asc(users.name));

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <SalesDetailClient
          locale={locale}
          canManageSales={hasPermission(user, "sales.manage")}
          canNegotiateTerms={
            hasPermission(user, "sales.negotiate_terms") ||
            hasPermission(user, "sales.complete_manual")
          }
          canCompleteManual={hasPermission(user, "sales.complete_manual")}
          canCreateFollowup={hasPermission(user, "followups.create")}
          canManageActionPlans={hasPermission(user, "action_plans.manage")}
          canReassign={canReassignSalesDeals(user)}
          canCreateVoucher={hasPermission(user, "vouchers.create")}
          detail={{
            deal: {
              ...detail.deal,
              lastContactedAt: detail.deal.lastContactedAt
                ? detail.deal.lastContactedAt.toISOString()
                : null,
              nextFollowUpAt: detail.deal.nextFollowUpAt
                ? detail.deal.nextFollowUpAt.toISOString()
                : null,
              wonAt: detail.deal.wonAt ? detail.deal.wonAt.toISOString() : null,
            },
            institution: detail.institution,
            assignedToName: detail.assignedToName,
            assignedTeamName: detail.assignedTeamName,
            contacts: detail.contacts,
            activities: detail.activities.map((a) => ({
              ...a,
              activityAt: a.activityAt.toISOString(),
              nextFollowUpAt: a.nextFollowUpAt
                ? a.nextFollowUpAt.toISOString()
                : null,
            })),
            actionPlans: detail.actionPlans.map((p) => ({
              ...p,
              dueDate: p.dueDate.toISOString(),
            })),
            stageHistory: detail.stageHistory.map((h) => ({
              ...h,
              createdAt: h.createdAt.toISOString(),
            })),
            vouchers: detail.vouchers,
            payments: detail.payments.map((p) => ({
              ...p,
              paidAt: p.paidAt.toISOString(),
            })),
            completedContactCountInCurrentStage:
              detail.completedContactCountInCurrentStage,
          }}
          assignableUsers={assignableUsers}
        />
      </main>
    </div>
  );
}

