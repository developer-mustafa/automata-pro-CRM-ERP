import type { SealedLiveQuery } from "@neon/realtime/client";
import type { Route } from "next";
import { sql } from "drizzle-orm";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  GraduationCap,
  Kanban,
  MapPinned,
  PieChart,
  Receipt,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { AppShellHeader } from "@/components/app-shell-header";
import { NeonServicesPanel } from "@/components/neon-services-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getDb, getPooledDatabaseUrl } from "@/db";
import { institutions } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import {
  formatNumberLocale,
  getBanbeisLabel,
  getDivisionLabel,
  getInstituteTypeLabel,
  getMpoLabel,
  INSTITUTE_TYPE_META,
  PRIORITY_CONFIG,
  SALES_STAGE_META,
  SALES_STAGE_ORDER,
  TASK_STATUS_CONFIG,
  type InstituteType,
} from "@/lib/constants";
import { getAuthCopy, getCrmCopy } from "@/lib/i18n/dictionary";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import {
  recentAuditEventsQuery,
  type LiveAuditEventRow,
} from "@/lib/realtime/queries";
import {
  getNeonDatabaseName,
  getRealtimeServer,
  isRealtimeConfigured,
} from "@/lib/realtime/server";
import {
  getStorageBucketName,
  isObjectStorageConfigured,
} from "@/lib/storage/object-storage";
import { getInstitutionDirectoryStats } from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const locale = await resolveServerLocale(user?.preferredLocale ?? null);
  const copy = getAuthCopy(locale);
  const crmCopy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const canInspectInfra = hasPermission(user, "settings.manage");
  const canManageUsers = hasPermission(user, "users.manage");
  const canManageRoles =
    hasPermission(user, "roles.manage") || hasPermission(user, "users.manage");
  const canViewSales = hasPermission(user, "sales.view");
  const canViewFollowups = hasPermission(user, "followups.view");
  const canViewInstitutions = hasPermission(user, "institutions.view");
  const canViewVouchers = hasPermission(user, "vouchers.view");
  const canManageImports = hasPermission(user, "imports.manage");
  const canViewReports = hasPermission(user, "reports.view");

  const stats = await getInstitutionDirectoryStats();

  let neonProps: {
    initialAuditEvents: LiveAuditEventRow[];
    sealedAuditQuery: SealedLiveQuery<LiveAuditEventRow> | null;
    postgresSummary: {
      database: string;
      tableCount: number;
      institutionCount: number;
      pooled: boolean;
    };
    storageSummary: {
      configured: boolean;
      bucket: string | null;
      region: string | null;
    };
    realtimeConfigured: boolean;
    inngestConfigured: boolean;
  } | null = null;

  if (canInspectInfra) {
    const db = getDb();
    const realtimeConfigured = isRealtimeConfigured();
    const storageConfigured = isObjectStorageConfigured();

    const [dbStats, instStats, initialAuditEvents] = await Promise.all([
      db.execute<{ database_name: string; table_count: number }>(sql`
        SELECT
          current_database() AS database_name,
          (
            SELECT count(*)::int
            FROM information_schema.tables
            WHERE table_schema = 'public'
          ) AS table_count
      `),
      db.select({ count: sql<number>`count(*)::int` }).from(institutions),
      recentAuditEventsQuery(15),
    ]);

    const sealedAuditQuery = realtimeConfigured
      ? await getRealtimeServer().seal({ query: recentAuditEventsQuery(15) })
      : null;

    const dbRow = dbStats.rows[0];
    const pooledUrl = getPooledDatabaseUrl();

    neonProps = {
      initialAuditEvents: initialAuditEvents as LiveAuditEventRow[],
      sealedAuditQuery: sealedAuditQuery as SealedLiveQuery<LiveAuditEventRow> | null,
      postgresSummary: {
        database: dbRow?.database_name ?? getNeonDatabaseName(),
        tableCount: dbRow?.table_count ?? 0,
        institutionCount: instStats[0]?.count ?? 0,
        pooled: pooledUrl.includes("-pooler"),
      },
      storageSummary: {
        configured: storageConfigured,
        bucket: storageConfigured ? getStorageBucketName() : null,
        region: process.env.AWS_REGION ?? null,
      },
      realtimeConfigured,
      inngestConfigured: Boolean(process.env.INNGEST_EVENT_KEY?.trim()),
    };
  }

  const maxDivisionCount = Math.max(
    1,
    ...stats.byDivision.map((d) => d.count)
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />

      <main className="mx-auto max-w-7xl space-y-6 px-3 py-5 sm:px-6 sm:py-8">
        {/* Hero Overview */}
        <section className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-900 via-teal-900 to-slate-900 p-5 text-white shadow-sm sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200">
                <Database className="h-3.5 w-3.5" />
                <span>
                  {isBn
                    ? `ব্যানবেইস বাস্তব ডাটাবেস · ${formatNumberLocale(stats.totalInstitutions, "bn")}টি প্রতিষ্ঠান`
                    : `Live BANBEIS PostgreSQL · ${stats.totalInstitutions.toLocaleString()} Institutions`}
                </span>
              </div>

              <h1 className="text-2xl font-bold leading-snug sm:text-3xl">
                {isBn
                  ? "অটোমাটা প্রো এডুকেশন ইআরপি বিক্রয় ও ফলো-আপ সিআরএম"
                  : "Education ERP Sales & Follow-up Management"}
              </h1>

              <p className="max-w-2xl text-sm text-emerald-100/90">
                {user
                  ? isBn
                    ? `স্বাগতম, ${user.name}। বাংলাদেশের ${formatNumberLocale(stats.totalDistricts, "bn")}টি জেলা ও ${formatNumberLocale(stats.totalThanas, "bn")}টি উপজেলার স্কুল, কলেজ ও মাদ্রাসা ডিরেক্টরি থেকে সরাসরি বিক্রয় কার্যক্রম পরিচালনা করুন।`
                    : `Welcome, ${user.name}. Manage outreach across ${stats.totalDistricts} districts and ${stats.totalThanas} upazilas/thanas from the live BANBEIS institution database.`
                  : isBn
                    ? "বাংলাদেশের সকল স্কুল, কলেজ ও মাদ্রাসার বাস্তব ব্যানবেইস তথ্যভিত্তিক বিক্রয়, ফলো-আপ ও ভাউচার ব্যবস্থাপনা শুরু করতে সাইন ইন করুন।"
                    : "Sign in with your assigned work account to access Bangladesh BANBEIS directory, pipeline, and CRM operations."}
              </p>

              {user ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {user.roles.map((r) => (
                    <Badge
                      key={r.id}
                      variant="secondary"
                      className="bg-white/15 text-white hover:bg-white/20"
                    >
                      {isBn ? r.nameBn : r.nameEn}
                    </Badge>
                  ))}
                </div>
              ) : (
                <div className="pt-2">
                  <Button asChild size="lg" className="bg-emerald-500 text-white hover:bg-emerald-400">
                    <Link href="/login">
                      {copy.signIn}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              )}
            </div>

            {/* Live Hero Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 lg:min-w-80">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-emerald-200">
                  {isBn ? "মোট প্রতিষ্ঠান" : "Institutions"}
                </p>
                <p className="mt-1 text-xl font-bold sm:text-2xl">
                  {formatNumberLocale(stats.totalInstitutions, locale)}
                </p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-emerald-200">
                  {isBn ? "জেলা / উপজেলা" : "Districts / Thanas"}
                </p>
                <p className="mt-1 text-xl font-bold sm:text-2xl">
                  {formatNumberLocale(stats.totalDistricts, locale)} /{" "}
                  {formatNumberLocale(stats.totalThanas, locale)}
                </p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-emerald-200">
                  {isBn ? "সক্রিয় ডিল" : "Active Deals"}
                </p>
                <p className="mt-1 text-xl font-bold sm:text-2xl">
                  {formatNumberLocale(stats.crmSummary.activeDeals, locale)}
                </p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-emerald-200">
                  {isBn ? "সফল বিক্রয় (Won)" : "Won Deals"}
                </p>
                <p className="mt-1 text-xl font-bold sm:text-2xl">
                  {formatNumberLocale(stats.crmSummary.wonDeals, locale)}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Workspace Shortcuts */}
        {user ? (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {canViewInstitutions ? (
              <Link
                href={"/institutions" as Route}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-emerald-300 hover:shadow-md"
              >
                <Building2 className="h-5 w-5 text-emerald-700" />
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-emerald-800">
                    {crmCopy.navInstitutions}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatNumberLocale(stats.totalInstitutions, locale)} {isBn ? "টি" : "records"}
                  </p>
                </div>
              </Link>
            ) : null}

            {canViewSales ? (
              <Link
                href={"/sales" as Route}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-sky-300 hover:shadow-md"
              >
                <TrendingUp className="h-5 w-5 text-sky-700" />
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-sky-800">
                    {crmCopy.navSales}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isBn ? "কেপিআই ও পারফরম্যান্স" : "KPIs & Metrics"}
                  </p>
                </div>
              </Link>
            ) : null}

            {canViewSales ? (
              <Link
                href={"/sales/pipeline" as Route}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
              >
                <Kanban className="h-5 w-5 text-indigo-700" />
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-indigo-800">
                    {crmCopy.navPipeline}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatNumberLocale(stats.crmSummary.activeDeals, locale)} {isBn ? "টি ডিল" : "deals"}
                  </p>
                </div>
              </Link>
            ) : null}

            {canViewFollowups ? (
              <Link
                href={"/followups" as Route}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-amber-300 hover:shadow-md"
              >
                <CalendarClock className="h-5 w-5 text-amber-700" />
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-amber-800">
                    {crmCopy.navFollowups}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatNumberLocale(stats.crmSummary.pendingFollowups, locale)}{" "}
                    {isBn ? "টি চলমান" : "pending"}
                  </p>
                </div>
              </Link>
            ) : null}

            {canViewVouchers ? (
              <Link
                href={"/vouchers" as Route}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-purple-300 hover:shadow-md"
              >
                <Receipt className="h-5 w-5 text-purple-700" />
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-purple-800">
                    {crmCopy.navVouchers}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatNumberLocale(stats.crmSummary.totalVouchers, locale)}{" "}
                    {isBn ? "টি ভাউচার" : "vouchers"}
                  </p>
                </div>
              </Link>
            ) : null}

            {canViewReports || canManageImports ? (
              <Link
                href={(canViewReports ? "/reports" : "/imports") as Route}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-teal-300 hover:shadow-md"
              >
                {canViewReports ? (
                  <PieChart className="h-5 w-5 text-teal-700" />
                ) : (
                  <FileSpreadsheet className="h-5 w-5 text-teal-700" />
                )}
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-teal-800">
                    {canViewReports ? crmCopy.navReports : crmCopy.navImports}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isBn ? "এক্সেল ও পিডিএফ" : "Excel & PDF"}
                  </p>
                </div>
              </Link>
            ) : null}
          </section>
        ) : null}

        {/* Real Excel BANBEIS Institute Type Breakdown */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.byType.map((row) => {
            const meta =
              INSTITUTE_TYPE_META[row.instituteType as InstituteType] ??
              INSTITUTE_TYPE_META.OTHER;
            const pct = stats.totalInstitutions
              ? Math.round((row.count / stats.totalInstitutions) * 100)
              : 0;
            const targetHref = (
              user && canViewInstitutions
                ? `/institutions?instituteType=${row.instituteType}`
                : "/login"
            ) as Route;

            return (
              <Link
                key={row.instituteType}
                href={targetHref}
                className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.accent}`}
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    {getInstituteTypeLabel(row.instituteType, locale)}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {formatNumberLocale(pct, locale)}%
                  </span>
                </div>
                <p className="mt-3 text-2xl font-bold text-slate-900">
                  {formatNumberLocale(row.count, locale)}
                </p>
                <p className="mt-1 text-xs text-slate-500 group-hover:text-emerald-700">
                  {isBn ? "তালিকা দেখুন →" : "Browse institutions →"}
                </p>
              </Link>
            );
          })}
        </section>

        {/* Division-wise & MPO/Area Live Insights */}
        <section className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPinned className="h-4 w-4 text-emerald-700" />
                {isBn
                  ? "বিভাগভিত্তিক শিক্ষা প্রতিষ্ঠান (বাস্তব ব্যানবেইস ডাটা)"
                  : "Institutions by Division (Live BANBEIS Excel Data)"}
              </CardTitle>
              <CardDescription>
                {isBn
                  ? "যে কোনো বিভাগে ক্লিক করে সরাসরি ওই বিভাগের প্রতিষ্ঠান ফিল্টার করুন।"
                  : "Tap any division to jump directly to its filtered institutions list."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {stats.byDivision.map((d) => {
                const widthPct = Math.max(
                  6,
                  Math.round((d.count / maxDivisionCount) * 100)
                );
                const href = (
                  user && canViewInstitutions
                    ? `/institutions?division=${encodeURIComponent(d.division)}`
                    : "/login"
                ) as Route;

                return (
                  <Link
                    key={d.division}
                    href={href}
                    className="block rounded-lg p-1.5 transition hover:bg-slate-50"
                  >
                    <div className="mb-1 flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-semibold text-slate-800">
                        {getDivisionLabel(d.division, locale)}
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatNumberLocale(d.count, locale)}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          {isBn ? "টি" : ""}
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </Link>
                );
              })}
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-sky-700" />
                  {isBn ? "এমপিও ও এলাকা ভিত্তিক তথ্য" : "MPO & Area Breakdown"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {isBn ? "এমপিও অবস্থা" : "MPO Status"}
                  </p>
                  {stats.byMpo.map((m) => (
                    <div
                      key={m.isMpo}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-700">
                        {getMpoLabel(m.isMpo, locale)}
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatNumberLocale(m.count, locale)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {isBn ? "শীর্ষ অবস্থান / এলাকা" : "Area Status"}
                  </p>
                  {stats.byAreaStatus.slice(0, 4).map((a) => (
                    <div
                      key={a.areaStatus}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="truncate pr-2 text-slate-600">
                        {getBanbeisLabel(a.areaStatus, locale)}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {formatNumberLocale(a.count, locale)}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {user && (canManageUsers || canManageRoles) ? (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">
                    {isBn ? "প্রশাসনিক শর্টকাট" : "Administration"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {canManageUsers ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/admin/team">{copy.navTeam}</Link>
                    </Button>
                  ) : null}
                  {canManageRoles ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/admin/roles">{copy.navRoles}</Link>
                    </Button>
                  ) : null}
                  {canManageImports ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/imports">{crmCopy.navImports}</Link>
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
          </div>
        </section>

        {neonProps ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            <NeonServicesPanel locale={locale} {...neonProps} />
          </div>
        ) : null}

        {/* Pipeline & Priority Legend */}
        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="text-sm font-semibold text-slate-800">
              {isBn ? "চারটি বিক্রয় পাইপলাইন ধাপ" : "Four Sales Pipeline Stages"}
            </h2>
            <ol className="mt-3 space-y-2.5 text-sm text-slate-600">
              {SALES_STAGE_ORDER.map((stage) => (
                <li key={stage} className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-xs font-semibold text-white">
                    {formatNumberLocale(SALES_STAGE_META[stage].order, locale)}
                  </span>
                  <span>
                    {isBn
                      ? SALES_STAGE_META[stage].labelBn
                      : SALES_STAGE_META[stage].labelEn}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="text-sm font-semibold text-slate-800">
                {isBn ? "স্বতন্ত্র অগ্রাধিকার স্তর" : "Independent Priority Levels"}
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(PRIORITY_CONFIG).map(([key, cfg]) => (
                  <span
                    key={key}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: cfg.hex }}
                    />
                    {isBn ? cfg.labelBn : cfg.labelEn}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="text-sm font-semibold text-slate-800">
                {isBn ? "স্বতন্ত্র টাস্ক অবস্থা" : "Independent Task Statuses"}
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(TASK_STATUS_CONFIG).map(([key, cfg]) => (
                  <span
                    key={key}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: cfg.hex }}
                    />
                    {isBn ? cfg.labelBn : cfg.labelEn}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
