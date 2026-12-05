import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { UserDetailClient } from "@/components/admin/user-detail-client";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotFoundError } from "@/lib/auth/errors";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listRolesWithPermissions } from "@/modules/rbac/rbac-service";
import {
  getTeamMemberDetail,
  listTeamsSummary,
} from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?callbackUrl=/admin/users/${id}` as Route);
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

  const parsedId = uuidSchema.safeParse(id);
  let detail: Awaited<ReturnType<typeof getTeamMemberDetail>> | null = null;
  if (parsedId.success) {
    try {
      detail = await getTeamMemberDetail(user, parsedId.data);
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        throw error;
      }
    }
  }

  if (!detail) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-6xl px-6 py-8">
          <Card className="mx-auto mt-10 max-w-lg">
            <CardHeader>
              <CardTitle>
                {locale === "bn" ? "সদস্য পাওয়া যায়নি" : "Team member not found"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/admin/team">
                  {locale === "bn" ? "টিম তালিকায় ফিরুন" : "Back to Team"}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const [rolesCatalog, teams] = await Promise.all([
    listRolesWithPermissions(user),
    listTeamsSummary(user),
  ]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <UserDetailClient
          locale={locale}
          actorUserId={user.id}
          actorMaxRoleRank={user.maxRoleRank}
          member={{
            ...detail.user,
            lastLoginAt: detail.user.lastLoginAt
              ? detail.user.lastLoginAt.toISOString()
              : null,
            createdAt: detail.user.createdAt.toISOString(),
            updatedAt: detail.user.updatedAt.toISOString(),
          }}
          performance={detail.performance}
          recentActivity={detail.recentActivity.map((item) => ({
            ...item,
            createdAt: item.createdAt.toISOString(),
          }))}
          allRoles={rolesCatalog.roles.map((r) => ({
            id: r.id,
            slug: r.slug,
            nameEn: r.nameEn,
            nameBn: r.nameBn,
          }))}
          allTeams={teams.map((t) => ({ id: t.id, name: t.name }))}
        />
      </main>
    </div>
  );
}
