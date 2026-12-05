import type { Route } from "next";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { ImportsClient } from "@/components/imports/imports-client";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listImportBatches } from "@/modules/imports/import-service";

export const dynamic = "force-dynamic";

export default async function ImportsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/imports" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);

  if (!hasPermission(user, "imports.manage")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <AccessDeniedCard locale={locale} />
        </main>
      </div>
    );
  }

  const batches = await listImportBatches(30);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <ImportsClient
          locale={locale}
          initialBatches={batches.map((b) => ({
            ...b,
            createdAt: b.createdAt.toISOString(),
            completedAt: b.completedAt ? b.completedAt.toISOString() : null,
          }))}
        />
      </main>
    </div>
  );
}
