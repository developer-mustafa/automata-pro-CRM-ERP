import type { Route } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { InstitutionDetailClient } from "@/components/institutions/institution-detail-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { teams, users } from "@/db/schema";
import { NotFoundError } from "@/lib/auth/errors";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getInstitutionDetail } from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function InstitutionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?callbackUrl=/institutions/${id}` as Route);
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

  const parsedId = uuidSchema.safeParse(id);
  let detail: Awaited<ReturnType<typeof getInstitutionDetail>> | null = null;
  if (parsedId.success) {
    try {
      detail = await getInstitutionDetail(user, parsedId.data);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }

  if (!detail) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <Card className="mx-auto mt-8 max-w-md">
            <CardHeader>
              <CardTitle>Institution not found</CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/institutions">Back to Directory</Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const db = getDb();
  const [assignableUsers, assignableTeams] = await Promise.all([
    db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
      .orderBy(asc(users.name)),
    db
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(and(eq(teams.isActive, true), isNull(teams.deletedAt)))
      .orderBy(asc(teams.name)),
  ]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <InstitutionDetailClient
          locale={locale}
          canUpdateInst={hasPermission(user, "institutions.update")}
          canAssignInst={hasPermission(user, "institutions.assign")}
          canManageContacts={hasPermission(user, "contacts.manage")}
          canManageLocations={hasPermission(user, "locations.manage")}
          canManageSales={hasPermission(user, "sales.manage")}
          detail={{
            institution: detail.institution,
            contacts: detail.contacts,
            locations: detail.locations,
            sourceRecords: detail.sourceRecords,
            activeDeal: detail.activeDeal
              ? {
                  ownerName: detail.activeDeal.ownerName,
                  deal: {
                    id: detail.activeDeal.deal.id,
                    currentStage: detail.activeDeal.deal.currentStage,
                    saleStatus: detail.activeDeal.deal.saleStatus,
                    finalSaleAmountPaisa: detail.activeDeal.deal.finalSaleAmountPaisa,
                    lastContactedAt: detail.activeDeal.deal.lastContactedAt
                      ? detail.activeDeal.deal.lastContactedAt.toISOString()
                      : null,
                    nextFollowUpAt: detail.activeDeal.deal.nextFollowUpAt
                      ? detail.activeDeal.deal.nextFollowUpAt.toISOString()
                      : null,
                  },
                }
              : null,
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
          }}
          assignableUsers={assignableUsers}
          assignableTeams={assignableTeams}
        />
      </main>
    </div>
  );
}
