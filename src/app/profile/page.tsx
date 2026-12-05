import type { Route } from "next";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { ProfileClient } from "@/components/profile/profile-client";
import { getCurrentUser } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getTeamMemberDetail } from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/profile" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  const detail = await getTeamMemberDetail(user, user.id);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <ProfileClient
          locale={locale}
          profile={{
            id: detail.user.id,
            name: detail.user.name,
            email: detail.user.email,
            phone: detail.user.phone,
            image: detail.user.image,
            preferredLocale: detail.user.preferredLocale,
            isActive: detail.user.isActive,
            lastLoginAt: detail.user.lastLoginAt
              ? detail.user.lastLoginAt.toISOString()
              : null,
            createdAt: detail.user.createdAt.toISOString(),
            roles: detail.user.roles,
            teams: detail.user.teams,
            permissions: user.permissions,
          }}
          performance={detail.performance}
        />
      </main>
    </div>
  );
}
