import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { PrintReportButton } from "@/components/reports/print-button";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import {
  formatDhakaDateTime,
  formatNumberLocale,
  getDivisionLabel,
  getInstituteTypeLabel,
  getMpoLabel,
  SALES_STAGE_META,
  SALE_STATUS_META,
  TASK_STATUS_CONFIG,
} from "@/lib/constants";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { listFollowups } from "@/modules/followups/followup-service";
import { getInstitutionDirectoryStats } from "@/modules/institutions/institution-service";
import { listSalesPipeline } from "@/modules/sales/sales-service";
import { listVouchers } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

export default async function PrintableReportPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/reports" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  if (!hasPermission(user, "reports.view")) {
    return <AccessDeniedCard locale={locale} />;
  }

  const sp = await searchParams;
  const type = sp.type ?? "sales";
  const isBn = locale === "bn";

  const generatedAt = formatDhakaDateTime(new Date(), locale);

  const salesData =
    type === "sales"
      ? await listSalesPipeline(user, { page: 1, pageSize: 100 })
      : null;
  const followupsData =
    type === "followups"
      ? await listFollowups(user, { bucket: "all", page: 1, pageSize: 100 })
      : null;
  const vouchersData =
    type === "vouchers"
      ? await listVouchers(user, { page: 1, pageSize: 100 })
      : null;
  const institutionsStats =
    type === "institutions" ? await getInstitutionDirectoryStats() : null;

  return (
    <main className="mx-auto max-w-5xl bg-white p-6 text-slate-900 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Automata Pro CRM — {type.toUpperCase()} REPORT
          </p>
          <h1 className="text-xl font-bold">
            {type === "institutions"
              ? isBn
                ? "ব্যানবেইস শিক্ষা প্রতিষ্ঠান সারসংক্ষেপ"
                : "BANBEIS Institutions Territory Summary"
              : type === "sales"
                ? isBn
                  ? "বিক্রয় পাইপলাইন রিপোর্ট"
                  : "Sales Pipeline Summary"
                : type === "followups"
                  ? isBn
                    ? "ফলো-আপ রিপোর্ট"
                    : "Follow-ups Summary"
                  : isBn
                    ? "ভাউচার ও পেমেন্ট রিপোর্ট"
                    : "Vouchers & Collections Summary"}
          </h1>
          <p className="text-xs text-slate-500">
            {isBn ? "তৈরির সময় (Asia/Dhaka)" : "Generated (Asia/Dhaka)"}: {generatedAt} ·{" "}
            {isBn ? "প্রস্তুতকারক" : "Requested by"}: {user.name}
          </p>
        </div>

        <div className="flex gap-2 print:hidden">
          <Link
            href="/reports"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {isBn ? "ফিরে যান" : "Back"}
          </Link>
          <PrintReportButton
            label={isBn ? "পিডিএফ সংরক্ষণ / প্রিন্ট" : "Save PDF / Print"}
          />
        </div>
      </div>

      {institutionsStats ? (
        <div className="space-y-6 text-xs">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded border border-slate-200 p-3">
              <div className="text-slate-500">{isBn ? "মোট প্রতিষ্ঠান" : "Total Institutions"}</div>
              <div className="mt-1 text-lg font-bold">
                {formatNumberLocale(institutionsStats.totalInstitutions, locale)}
              </div>
            </div>
            <div className="rounded border border-slate-200 p-3">
              <div className="text-slate-500">{isBn ? "মোট জেলা" : "Districts"}</div>
              <div className="mt-1 text-lg font-bold">
                {formatNumberLocale(institutionsStats.totalDistricts, locale)}
              </div>
            </div>
            <div className="rounded border border-slate-200 p-3">
              <div className="text-slate-500">{isBn ? "উপজেলা / থানা" : "Upazilas / Thanas"}</div>
              <div className="mt-1 text-lg font-bold">
                {formatNumberLocale(institutionsStats.totalThanas, locale)}
              </div>
            </div>
            <div className="rounded border border-slate-200 p-3">
              <div className="text-slate-500">{isBn ? "সক্রিয় ডিল" : "Active Deals"}</div>
              <div className="mt-1 text-lg font-bold">
                {formatNumberLocale(institutionsStats.crmSummary.activeDeals, locale)}
              </div>
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-slate-300 bg-slate-50">
                  <th className="p-2">{isBn ? "প্রতিষ্ঠানের ধরন" : "Institute Type"}</th>
                  <th className="p-2 text-right">{isBn ? "সংখ্যা" : "Count"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {institutionsStats.byType.map((t) => (
                  <tr key={t.instituteType}>
                    <td className="p-2 font-medium">
                      {getInstituteTypeLabel(t.instituteType, locale)}
                    </td>
                    <td className="p-2 text-right font-semibold">
                      {formatNumberLocale(t.count, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-slate-300 bg-slate-50">
                  <th className="p-2">{isBn ? "এমপিও অবস্থা" : "MPO Status"}</th>
                  <th className="p-2 text-right">{isBn ? "সংখ্যা" : "Count"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {institutionsStats.byMpo.map((m) => (
                  <tr key={m.isMpo}>
                    <td className="p-2 font-medium">{getMpoLabel(m.isMpo, locale)}</td>
                    <td className="p-2 text-right font-semibold">
                      {formatNumberLocale(m.count, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-slate-300 bg-slate-50">
                <th className="p-2">{isBn ? "বিভাগ" : "Division"}</th>
                <th className="p-2 text-right">{isBn ? "প্রতিষ্ঠানের সংখ্যা" : "Institutions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {institutionsStats.byDivision.map((d) => (
                <tr key={d.division}>
                  <td className="p-2 font-medium">{getDivisionLabel(d.division, locale)}</td>
                  <td className="p-2 text-right font-semibold">
                    {formatNumberLocale(d.count, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {salesData ? (
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b-2 border-slate-300 bg-slate-50">
              <th className="p-2">EIIN</th>
              <th className="p-2">Institution</th>
              <th className="p-2">Thana / District</th>
              <th className="p-2">Stage</th>
              <th className="p-2">Status</th>
              <th className="p-2">Salesperson</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {salesData.items.map((r) => (
              <tr key={r.id}>
                <td className="p-2 font-mono">{r.eiin}</td>
                <td className="p-2 font-medium">{r.institutionName}</td>
                <td className="p-2">
                  {r.thana}, {r.district}
                </td>
                <td className="p-2">{SALES_STAGE_META[r.currentStage].labelEn}</td>
                <td className="p-2">{SALE_STATUS_META[r.saleStatus].labelEn}</td>
                <td className="p-2">{r.assignedToName ?? "Unassigned"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {followupsData ? (
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b-2 border-slate-300 bg-slate-50">
              <th className="p-2">EIIN</th>
              <th className="p-2">Institution</th>
              <th className="p-2">Task</th>
              <th className="p-2">Stage</th>
              <th className="p-2">Status</th>
              <th className="p-2">Due (BDT)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {followupsData.items.map((r) => (
              <tr key={r.id}>
                <td className="p-2 font-mono">{r.eiin}</td>
                <td className="p-2 font-medium">{r.institutionName}</td>
                <td className="p-2">{r.title}</td>
                <td className="p-2">{SALES_STAGE_META[r.stage].labelEn}</td>
                <td className="p-2">{TASK_STATUS_CONFIG[r.derivedStatus].labelEn}</td>
                <td className="p-2">{formatDhakaDateTime(r.dueDate, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {vouchersData ? (
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b-2 border-slate-300 bg-slate-50">
              <th className="p-2">Voucher #</th>
              <th className="p-2">EIIN</th>
              <th className="p-2">Institution</th>
              <th className="p-2">Approval</th>
              <th className="p-2">Payment</th>
              <th className="p-2">Net / Paid (BDT)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {vouchersData.items.map((r) => (
              <tr key={r.id}>
                <td className="p-2 font-mono">{r.voucherNumber}</td>
                <td className="p-2 font-mono">{r.eiin}</td>
                <td className="p-2 font-medium">{r.institutionName}</td>
                <td className="p-2">{r.approvalStatus}</td>
                <td className="p-2">{r.paymentStatus}</td>
                <td className="p-2">
                  ৳{(r.netAmountPaisa / 100).toLocaleString()} / ৳
                  {(r.paidAmountPaisa / 100).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </main>
  );
}
