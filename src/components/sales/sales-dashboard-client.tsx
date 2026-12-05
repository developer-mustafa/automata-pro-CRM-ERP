"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatBdtFromPaisa,
  formatNumberLocale,
  getInstituteTypeLabel,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

interface DashboardProps {
  locale: AppLocale;
  canManageSales: boolean;
  canScanAlerts: boolean;
  hasGlobalVisibility: boolean;
  metrics: {
    todaysFollowups: number;
    overdueFollowups: number;
    upcomingFollowups: number;
    pendingVisits: number;
    awaitingDecisions: number;
    finalizationPending: number;
    voucherSubmissionPending: number;
    successfulSales: number;
    wonRevenuePaisa: number;
    lostOpportunities: number;
    totalActiveDeals: number;
  };
  salespersonPerformance: Array<{
    userId: string;
    userName: string;
    totalDeals: number;
    wonDeals: number;
    lostDeals: number;
    wonRevenuePaisa: number;
    conversionPercent: number;
  }>;
  assignableUsers: Array<{ id: string; name: string }>;
  selectedAssignee: string;
}

export function SalesDashboardClient({
  locale,
  canManageSales,
  canScanAlerts,
  hasGlobalVisibility,
  metrics,
  salespersonPerformance,
  assignableUsers,
  selectedAssignee,
}: DashboardProps) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const [showStartModal, setShowStartModal] = useState(false);
  const [eiinSearch, setEiinSearch] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{
      id: string;
      eiin: string;
      name: string;
      instituteType?: string;
      thana: string;
      district: string;
      activeDealId: string | null;
    }>
  >([]);
  const [searchingInst, setSearchingInst] = useState(false);
  const [creatingDealId, setCreatingDealId] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpiCards: Array<{
    label: string;
    value: string | number;
    href: Route;
    tone: string;
  }> = [
    {
      label: copy.kpiToday,
      value: formatNumberLocale(metrics.todaysFollowups, locale),
      href: "/followups?bucket=today" as Route,
      tone: "border-sky-200 bg-sky-50/40",
    },
    {
      label: copy.kpiOverdue,
      value: formatNumberLocale(metrics.overdueFollowups, locale),
      href: "/followups?bucket=overdue" as Route,
      tone: "border-rose-200 bg-rose-50/50 text-rose-900",
    },
    {
      label: copy.kpiUpcoming,
      value: formatNumberLocale(metrics.upcomingFollowups, locale),
      href: "/followups?bucket=upcoming" as Route,
      tone: "border-slate-200 bg-white",
    },
    {
      label: copy.kpiVisits,
      value: formatNumberLocale(metrics.pendingVisits, locale),
      href: "/sales/pipeline?stage=PROPOSAL_VISIT" as Route,
      tone: "border-slate-200 bg-white",
    },
    {
      label: copy.kpiDecisions,
      value: formatNumberLocale(metrics.awaitingDecisions, locale),
      href: "/sales/pipeline?stage=FIRST_FOLLOW_UP" as Route,
      tone: "border-amber-200 bg-amber-50/40",
    },
    {
      label: copy.kpiFinalization,
      value: formatNumberLocale(metrics.finalizationPending, locale),
      href: "/sales/pipeline?stage=SECOND_FOLLOW_UP" as Route,
      tone: "border-indigo-200 bg-indigo-50/40",
    },
    {
      label: copy.kpiVoucherPending,
      value: formatNumberLocale(metrics.voucherSubmissionPending, locale),
      href: "/sales/pipeline?stage=THIRD_FOLLOW_UP" as Route,
      tone: "border-purple-200 bg-purple-50/40",
    },
    {
      label: copy.kpiWon,
      value: `${formatNumberLocale(metrics.successfulSales, locale)} (${formatBdtFromPaisa(metrics.wonRevenuePaisa, locale)})`,
      href: "/sales/pipeline?saleStatus=WON" as Route,
      tone: "border-emerald-200 bg-emerald-50/50 text-emerald-900",
    },
    {
      label: copy.kpiLost,
      value: formatNumberLocale(metrics.lostOpportunities, locale),
      href: "/sales/pipeline?saleStatus=LOST" as Route,
      tone: "border-rose-200 bg-white",
    },
  ];

  async function handleSearchInst(e: FormEvent) {
    e.preventDefault();
    if (!eiinSearch.trim()) return;
    setSearchingInst(true);
    try {
      const sp = new URLSearchParams({ search: eiinSearch.trim(), pageSize: "10" });
      const res = await fetch(`/api/institutions?${sp.toString()}`);
      if (!res.ok) return;
      const json = (await res.json()) as {
        items?: Array<{
          id: string;
          eiin: string;
          name: string;
          thana: string;
          district: string;
          activeDealId: string | null;
        }>;
      };
      setSearchResults(json.items ?? []);
    } finally {
      setSearchingInst(false);
    }
  }

  async function startDealFor(institutionId: string) {
    setCreatingDealId(institutionId);
    setFeedback(null);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institutionId }),
      });
      const json = (await res.json().catch(() => null)) as {
        deal?: { id: string };
        error?: string;
      } | null;
      if (!res.ok || !json?.deal) {
        setFeedback(json?.error ?? "Failed to create sales deal");
        return;
      }
      router.push(`/sales/${json.deal.id}` as Route);
    } finally {
      setCreatingDealId(null);
    }
  }

  async function runNotificationScan() {
    setScanning(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/notifications", { method: "POST" });
      const json = (await res.json().catch(() => null)) as {
        summary?: {
          overdueSent: number;
          dueTodaySent: number;
          upcomingVisitSent: number;
        };
      } | null;
      if (res.ok && json?.summary) {
        setFeedback(
          isBn
            ? `সতর্কতা যাচাই সম্পন্ন: আজকের ${formatNumberLocale(json.summary.dueTodaySent, "bn")}, মেয়াদোত্তীর্ণ ${formatNumberLocale(json.summary.overdueSent, "bn")}, আসন্ন পরিদর্শন ${formatNumberLocale(json.summary.upcomingVisitSent, "bn")}টি।`
            : `Scanned alerts: ${json.summary.dueTodaySent} due today, ${json.summary.overdueSent} overdue, ${json.summary.upcomingVisitSent} upcoming visits.`
        );
        router.refresh();
      }
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {copy.dashboardTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{copy.dashboardDesc}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasGlobalVisibility ? (
            <select
              aria-label="Filter dashboard by salesperson"
              value={selectedAssignee}
              onChange={(e) => {
                const val = e.target.value;
                router.push((val ? `/sales?assignedTo=${val}` : "/sales") as Route);
              }}
              className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            >
              <option value="">{isBn ? "সকল প্রতিনিধি" : "All Salespeople"}</option>
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          ) : null}

          {canScanAlerts ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={scanning}
              onClick={() => void runNotificationScan()}
            >
              {scanning ? "..." : copy.scanDueNow}
            </Button>
          ) : null}

          <Button asChild variant="outline" size="sm">
            <Link href="/sales/pipeline">{copy.navPipeline}</Link>
          </Button>

          {canManageSales ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowStartModal((v) => !v)}
            >
              {copy.startDeal}
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <p className="rounded-md border border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-900">
          {feedback}
        </p>
      ) : null}

      {showStartModal ? (
        <Card className="border-slate-300">
          <CardHeader>
            <CardTitle>{copy.startDeal}</CardTitle>
            <CardDescription>
              {isBn
                ? "EIIN বা প্রতিষ্ঠানের নাম দিয়ে খুঁজে Stage 1 (Proposal Visit) শুরু করুন।"
                : "Search imported institutions by EIIN or name to initialize Stage 1 (Proposal Visit)."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSearchInst} className="flex flex-wrap gap-2">
              <div className="flex-1 min-w-60">
                <Label htmlFor="quick-eiin" className="sr-only">
                  EIIN or Name
                </Label>
                <Input
                  id="quick-eiin"
                  placeholder={copy.filtersSearchPlaceholder}
                  value={eiinSearch}
                  onChange={(e) => setEiinSearch(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={searchingInst}>
                {searchingInst ? "..." : isBn ? "খুঁজুন" : "Search"}
              </Button>
            </form>

            {searchResults.length > 0 ? (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {searchResults.map((inst) => (
                  <div
                    key={inst.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-slate-800">
                        {inst.eiin}
                      </span>{" "}
                      {inst.instituteType ? (
                        <Badge variant="secondary" className="mx-1 text-[10px]">
                          {getInstituteTypeLabel(inst.instituteType, locale)}
                        </Badge>
                      ) : null}
                      — <span className="font-medium">{inst.name}</span>{" "}
                      <span className="text-slate-500">
                        ({inst.thana}, {inst.district})
                      </span>
                    </div>
                    {inst.activeDealId ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/sales/${inst.activeDealId}` as Route}>
                          {isBn ? "বিদ্যমান ডিল খুলুন" : "Open Active Deal"}
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={creatingDealId === inst.id}
                        onClick={() => void startDealFor(inst.id)}
                      >
                        {creatingDealId === inst.id ? "..." : copy.startDeal}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpiCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className={`block rounded-xl border p-5 shadow-xs transition hover:shadow-md ${card.tone}`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold">{card.value}</p>
            <p className="mt-2 text-[11px] font-medium text-sky-700">
              {isBn ? "সংশ্লিষ্ট রেকর্ড দেখুন →" : "View filtered records →"}
            </p>
          </Link>
        ))}
      </div>

      {hasGlobalVisibility && salespersonPerformance.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {isBn ? "টিম বিক্রয় ও রূপান্তর কর্মক্ষমতা" : "Team Conversion Performance"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2.5 md:hidden">
              {salespersonPerformance.map((row) => (
                <div
                  key={row.userId}
                  className="rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{row.userName}</span>
                    <Badge variant="secondary">
                      {formatNumberLocale(row.conversionPercent, locale)}%
                    </Badge>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-slate-600">
                    <div>
                      {isBn ? "মোট" : "Deals"}:{" "}
                      <strong>{formatNumberLocale(row.totalDeals, locale)}</strong>
                    </div>
                    <div className="text-emerald-700">
                      {isBn ? "সফল" : "Won"}:{" "}
                      <strong>{formatNumberLocale(row.wonDeals, locale)}</strong>
                    </div>
                    <div className="text-rose-700">
                      {isBn ? "হারানো" : "Lost"}:{" "}
                      <strong>{formatNumberLocale(row.lostDeals, locale)}</strong>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
                    <span className="font-semibold text-slate-900">
                      {formatBdtFromPaisa(row.wonRevenuePaisa, locale)}
                    </span>
                    <Link
                      href={`/sales/pipeline?assignedTo=${row.userId}` as Route}
                      className="font-medium text-sky-700 hover:underline"
                    >
                      {isBn ? "পাইপলাইন দেখুন" : "View Pipeline"}
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">{isBn ? "প্রতিনিধি" : "Salesperson"}</th>
                    <th className="py-2 pr-4">{isBn ? "মোট ডিল" : "Total Deals"}</th>
                    <th className="py-2 pr-4">{isBn ? "সফল বিক্রয়" : "Won"}</th>
                    <th className="py-2 pr-4">{isBn ? "হারানো" : "Lost"}</th>
                    <th className="py-2 pr-4">{isBn ? "রূপান্তর হার" : "Conversion"}</th>
                    <th className="py-2 pr-4">{isBn ? "মোট আয়" : "Won Revenue"}</th>
                    <th className="py-2 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salespersonPerformance.map((row) => (
                    <tr key={row.userId}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">
                        {row.userName}
                      </td>
                      <td className="py-2.5 pr-4">{row.totalDeals}</td>
                      <td className="py-2.5 pr-4 text-emerald-700 font-semibold">
                        {row.wonDeals}
                      </td>
                      <td className="py-2.5 pr-4 text-rose-700">{row.lostDeals}</td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="secondary">{row.conversionPercent}%</Badge>
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">
                        ৳{(row.wonRevenuePaisa / 100).toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right">
                        <Link
                          href={`/sales/pipeline?assignedTo=${row.userId}` as Route}
                          className="text-xs font-medium text-sky-700 hover:underline"
                        >
                          {isBn ? "পাইপলাইন দেখুন" : "View Pipeline"}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
