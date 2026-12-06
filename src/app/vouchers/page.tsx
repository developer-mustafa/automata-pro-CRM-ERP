import type { Route } from "next";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { VouchersClient } from "@/components/vouchers/vouchers-client";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listVouchers } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/vouchers" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  if (!hasPermission(user, "vouchers.view")) {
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

  const data = await listVouchers(user, {
    approvalStatus: pick("approvalStatus") || undefined,
    paymentStatus: pick("paymentStatus") || undefined,
    search: pick("search") || undefined,
    page: pick("page") || 1,
    pageSize: 30,
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <VouchersClient
          locale={locale}
          canCreateVoucher={hasPermission(user, "vouchers.create")}
          canApprove={hasPermission(user, "vouchers.approve")}
          canRecordPayment={hasPermission(user, "payments.record")}
          items={data.items.map((v) => ({
            ...v,
            createdAt: v.createdAt.toISOString(),
          }))}
          totalCount={data.totalCount}
          filters={{
            approvalStatus: pick("approvalStatus"),
            paymentStatus: pick("paymentStatus"),
            search: pick("search"),
          }}
        />
      </main>
    </div>
  );
}
