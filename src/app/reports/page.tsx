import type { Route } from "next";
import { Building2, FileSpreadsheet, Printer } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { AccessDeniedCard } from "@/components/auth/access-denied-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import {
  formatNumberLocale,
  getDivisionLabel,
  getInstituteTypeLabel,
} from "@/lib/constants";
import { getCrmCopy } from "@/lib/i18n/dictionary";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getInstitutionDirectoryStats } from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/reports" as Route);
  }

  const locale = await resolveServerLocale(user.preferredLocale);
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  if (!hasPermission(user, "reports.view")) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppShellHeader user={user} locale={locale} />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <AccessDeniedCard locale={locale} />
        </main>
      </div>
    );
  }

  const stats = await getInstitutionDirectoryStats();

  const reportCards = [
    {
      title: isBn
        ? "ব্যানবেইস শিক্ষা প্রতিষ্ঠান সারসংক্ষেপ"
        : "BANBEIS Institutions Territory Summary",
      desc: isBn
        ? `সর্বমোট ${formatNumberLocale(stats.totalInstitutions, "bn")}টি প্রতিষ্ঠানের বিভাগ, ধরন ও এমপিও ভিত্তিক বাস্তব ডাটাবেস রিপোর্ট।`
        : `Live PostgreSQL directory summary across ${stats.totalInstitutions.toLocaleString()} schools, colleges, and madrasas.`,
      xlsxHref: "/api/reports/export?type=institutions",
      printHref: "/reports/print?type=institutions" as Route,
    },
    {
      title: isBn ? "বিক্রয় পাইপলাইন রিপোর্ট" : "Sales Pipeline Report",
      desc: isBn
        ? "ধাপ, বিক্রয় অবস্থা, অগ্রাধিকার, দায়িত্ব ও আয়সহ সম্পূর্ণ পাইপলাইন।"
        : "Active deals, stages, sales statuses, priorities, and won revenue.",
      xlsxHref: "/api/reports/export?type=sales",
      printHref: "/reports/print?type=sales" as Route,
    },
    {
      title: isBn
        ? "ফলো-আপ ও মেয়াদোত্তীর্ণ রিপোর্ট"
        : "Follow-ups & Overdue Action Plan Report",
      desc: isBn
        ? "আজকের, আসন্ন এবং মেয়াদোত্তীর্ণ ফলো-আপ তালিকা (বাংলাদেশ সময়)।"
        : "Scheduled due dates, overdue detection (Asia/Dhaka), and assignees.",
      xlsxHref: "/api/reports/export?type=followups",
      printHref: "/reports/print?type=followups" as Route,
    },
    {
      title: isBn
        ? "ভাউচার ও পেমেন্ট সংগ্রহ রিপোর্ট"
        : "Vouchers & Collections Ledger Report",
      desc: isBn
        ? "অনুমোদিত ভাউচার, আংশিক ও পূর্ণ পেমেন্টের হিসাব।"
        : "Gross, discount, net, paid amounts, and approval/payment states.",
      xlsxHref: "/api/reports/export?type=vouchers",
      printHref: "/reports/print?type=vouchers" as Route,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {copy.reportsTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{copy.reportsDesc}</p>
        </div>

        <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-sky-50/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-emerald-700" />
              {isBn
                ? "ব্যানবেইস বাস্তব ডাটাবেস পরিসংখ্যান"
                : "Live BANBEIS Database Snapshot"}
            </CardTitle>
            <CardDescription>
              {isBn
                ? `${formatNumberLocale(stats.totalInstitutions, "bn")}টি প্রতিষ্ঠান · ${formatNumberLocale(stats.totalDistricts, "bn")}টি জেলা · ${formatNumberLocale(stats.totalThanas, "bn")}টি উপজেলা/থানা`
                : `${stats.totalInstitutions.toLocaleString()} institutions · ${stats.totalDistricts} districts · ${stats.totalThanas} upazilas/thanas`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stats.byType.map((row) => (
              <div
                key={row.instituteType}
                className="rounded-lg border border-slate-200/80 bg-white/90 px-4 py-3"
              >
                <p className="text-xs font-medium text-slate-500">
                  {getInstituteTypeLabel(row.instituteType, locale)}
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {formatNumberLocale(row.count, locale)}
                </p>
              </div>
            ))}
          </CardContent>
          <CardContent className="pt-0">
            <div className="flex flex-wrap gap-2">
              {stats.byDivision.map((d) => (
                <Link
                  key={d.division}
                  href={`/institutions?division=${encodeURIComponent(d.division)}` as Route}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
                >
                  <span>{getDivisionLabel(d.division, locale)}</span>
                  <span className="font-bold text-emerald-800">
                    {formatNumberLocale(d.count, locale)}
                  </span>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-5 sm:grid-cols-2">
          {reportCards.map((card) => (
            <Card key={card.title} className="flex flex-col justify-between">
              <CardHeader>
                <CardTitle className="text-base">{card.title}</CardTitle>
                <CardDescription>{card.desc}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <a href={card.xlsxHref}>
                    <FileSpreadsheet className="h-4 w-4" />
                    Excel (.xlsx)
                  </a>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={card.printHref}>
                    <Printer className="h-4 w-4" />
                    {isBn ? "পিডিএফ / প্রিন্ট" : "PDF / Print"}
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
}
