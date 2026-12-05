import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { VoucherDetailClient } from "@/components/vouchers/voucher-detail-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getVoucherDetail } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function VoucherDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?callbackUrl=/vouchers/${id}` as Route);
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

  const parsedId = uuidSchema.safeParse(id);
  let detail: Awaited<ReturnType<typeof getVoucherDetail>> | null = null;
  let forbidden = false;

  if (parsedId.success) {
    try {
      detail = await getVoucherDetail(user, parsedId.data);
    } catch (error) {
      if (error instanceof ForbiddenError) forbidden = true;
      else if (!(error instanceof NotFoundError)) throw error;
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
              <CardTitle>Voucher not found</CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/vouchers">Back to Vouchers</Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <VoucherDetailClient
          locale={locale}
          canApprove={hasPermission(user, "payments.approve")}
          canSubmitDraft={hasPermission(user, "vouchers.create")}
          canRecordPayment={hasPermission(user, "payments.record")}
          voucher={{
            ...detail.voucher,
            createdAt: detail.voucher.createdAt.toISOString(),
          }}
          institution={detail.institution}
          deal={detail.deal}
          createdByName={detail.createdByName}
          payments={detail.payments.map((p) => ({
            ...p,
            paidAt: p.paidAt.toISOString(),
          }))}
        />
      </main>
    </div>
  );
}
