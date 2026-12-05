"use client";

import type { Route } from "next";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  PriorityBadge,
  SaleStatusBadge,
  StageBadge,
} from "@/components/crm/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  CONTACT_METHOD_META,
  CONTACT_METHOD_ORDER,
  formatDhakaDate,
  formatDhakaDateTime,
  formatNumberLocale,
  getDivisionLabel,
  getInstituteTypeLabel,
  INSTITUTE_TYPE_ORDER,
  PRIORITY_CONFIG,
  SALES_STAGE_META,
  SALES_STAGE_ORDER,
  SALE_STATUS_META,
  SALE_STATUS_ORDER,
  type PriorityLevel,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface KanbanDealItem {
  id: string;
  institutionId: string;
  eiin: string;
  institutionName: string;
  institutionNameBn: string | null;
  instituteType: string;
  division: string;
  district: string;
  thana: string;
  priority: PriorityLevel | null;
  currentStage: SalesStage;
  saleStatus: SaleStatus;
  lastContactedAt: string | null;
  nextFollowUpAt: string | null;
  version: number;
  assignedToUserId: string | null;
  assignedToName: string | null;
  completedContactsInStage: number;
  activePlan: {
    id: string;
    dueDate: string;
    title: string;
    derivedStatus: string;
  } | null;
}

interface KanbanPipelineClientProps {
  locale: AppLocale;
  canManageSales: boolean;
  items: KanbanDealItem[];
  totalCount: number;
  page: number;
  totalPages: number;
  filters: {
    search: string;
    instituteType: string;
    division: string;
    district: string;
    thana: string;
    priority: string;
    stage: string;
    saleStatus: string;
    assignedTo: string;
    contactMethod: string;
    followUpBucket: string;
    followUpDate: string;
  };
  assignableUsers: Array<{ id: string; name: string }>;
  divisions: string[];
}

export function KanbanPipelineClient({
  locale,
  canManageSales,
  items,
  totalCount,
  page,
  totalPages,
  filters,
  assignableUsers,
  divisions,
}: KanbanPipelineClientProps) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [mobileStage, setMobileStage] = useState<SalesStage>("PROPOSAL_VISIT");

  const [search, setSearch] = useState(filters.search);
  const [instituteType, setInstituteType] = useState(filters.instituteType);
  const [division, setDivision] = useState(filters.division);
  const [district, setDistrict] = useState(filters.district);
  const [thana, setThana] = useState(filters.thana);
  const [priority, setPriority] = useState(filters.priority);
  const [stage, setStage] = useState(filters.stage);
  const [saleStatus, setSaleStatus] = useState(filters.saleStatus);
  const [assignedTo, setAssignedTo] = useState(filters.assignedTo);
  const [contactMethod, setContactMethod] = useState(filters.contactMethod);
  const [followUpBucket, setFollowUpBucket] = useState(filters.followUpBucket);
  const [followUpDate, setFollowUpDate] = useState(filters.followUpDate);

  const [draggedDeal, setDraggedDeal] = useState<KanbanDealItem | null>(null);
  const [transitionModal, setTransitionModal] = useState<{
    deal: KanbanDealItem;
    targetStage: SalesStage;
  } | null>(null);
  const [transitionReason, setTransitionReason] = useState("");
  const [submittingMove, setSubmittingMove] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  function pushFilters(nextPage = 1) {
    const sp = new URLSearchParams();
    if (search.trim()) sp.set("search", search.trim());
    if (instituteType) sp.set("instituteType", instituteType);
    if (division) sp.set("division", division);
    if (district.trim()) sp.set("district", district.trim());
    if (thana.trim()) sp.set("thana", thana.trim());
    if (priority) sp.set("priority", priority);
    if (stage) sp.set("stage", stage);
    if (saleStatus) sp.set("saleStatus", saleStatus);
    if (assignedTo) sp.set("assignedTo", assignedTo);
    if (contactMethod) sp.set("contactMethod", contactMethod);
    if (followUpBucket) sp.set("followUpBucket", followUpBucket);
    if (followUpDate.trim()) sp.set("followUpDate", followUpDate.trim());
    if (nextPage > 1) sp.set("page", String(nextPage));

    const qs = sp.toString();
    router.push((qs ? `/sales/pipeline?${qs}` : "/sales/pipeline") as Route);
  }

  function requestStageMove(deal: KanbanDealItem, targetStage: SalesStage) {
    if (!canManageSales || deal.currentStage === targetStage) return;
    setMoveError(null);
    setTransitionReason("");
    setTransitionModal({ deal, targetStage });
  }

  async function confirmStageMove(e: FormEvent) {
    e.preventDefault();
    if (!transitionModal) return;
    setMoveError(null);
    setSubmittingMove(true);
    try {
      const res = await fetch(`/api/sales/${transitionModal.deal.id}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetStage: transitionModal.targetStage,
          expectedVersion: transitionModal.deal.version,
          reason: transitionReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setMoveError(json?.error ?? "Stage transition failed");
        return;
      }

      setTransitionModal(null);
      router.refresh();
    } catch {
      setMoveError("Network error while updating stage");
    } finally {
      setSubmittingMove(false);
    }
  }

  const dealsByStage = useMemo(() => {
    const grouped: Record<SalesStage, KanbanDealItem[]> = {
      PROPOSAL_VISIT: [],
      FIRST_FOLLOW_UP: [],
      SECOND_FOLLOW_UP: [],
      THIRD_FOLLOW_UP: [],
    };
    for (const item of items) {
      grouped[item.currentStage].push(item);
    }
    return grouped;
  }, [items]);

  const tableColumns = useMemo<ColumnDef<KanbanDealItem>[]>(
    () => [
      {
        header: isBn ? "EIIN ও প্রতিষ্ঠান" : "EIIN & Institution",
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div>
              <div className="flex items-center gap-1.5">
                <Badge variant="outline" className="font-mono text-[11px]">
                  {d.eiin}
                </Badge>
                <span className="text-[11px] text-slate-500">
                  {getInstituteTypeLabel(d.instituteType, locale)}
                </span>
              </div>
              <Link
                href={`/sales/${d.id}` as Route}
                className="mt-0.5 block font-semibold text-slate-900 hover:underline"
              >
                {d.institutionName}
              </Link>
              <span className="text-xs text-slate-500">
                {d.thana}, {d.district}
              </span>
            </div>
          );
        },
      },
      {
        header: isBn ? "ধাপ ও অবস্থা" : "Stage & Status",
        cell: ({ row }) => (
          <div className="space-y-1">
            <div>
              <StageBadge stage={row.original.currentStage} locale={locale} />
            </div>
            <div>
              <SaleStatusBadge status={row.original.saleStatus} locale={locale} />
            </div>
          </div>
        ),
      },
      {
        header: isBn ? "অগ্রাধিকার" : "Priority",
        cell: ({ row }) => (
          <PriorityBadge priority={row.original.priority} locale={locale} />
        ),
      },
      {
        header: isBn ? "প্রতিনিধি ও তারিখ" : "Assignee & Dates",
        cell: ({ row }) => (
          <div className="text-xs text-slate-700">
            <div className="font-medium">
              {row.original.assignedToName ?? "Unassigned"}
            </div>
            <div className="text-slate-500">
              Last: {formatDhakaDate(row.original.lastContactedAt, locale)}
            </div>
            <div className="text-slate-500">
              Next: {formatDhakaDateTime(row.original.nextFollowUpAt, locale)}
            </div>
          </div>
        ),
      },
      {
        header: isBn ? "কার্যক্রম" : "Actions",
        cell: ({ row }) => (
          <Button asChild size="sm" variant="outline">
            <Link href={`/sales/${row.original.id}` as Route}>
              {isBn ? "খুলুন" : "Open"}
            </Link>
          </Button>
        ),
      },
    ],
    [locale, isBn]
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: items,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: totalPages,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {copy.kanbanTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {copy.kanbanDesc} ({totalCount.toLocaleString()} {isBn ? "টি ডিল" : "deals"})
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={viewMode === "kanban" ? "default" : "outline"}
            size="sm"
            onClick={() => setViewMode("kanban")}
          >
            {isBn ? "কানবান বোর্ড" : "Kanban"}
          </Button>
          <Button
            type="button"
            variant={viewMode === "table" ? "default" : "outline"}
            size="sm"
            onClick={() => setViewMode("table")}
          >
            {isBn ? "তালিকা" : "Table"}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/sales">{copy.navSales}</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="pt-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pushFilters(1);
            }}
            className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            <Input
              placeholder={copy.filtersSearchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              value={instituteType}
              onChange={(e) => setInstituteType(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল ধরন" : "All Types"}</option>
              {INSTITUTE_TYPE_ORDER.filter((t) => t !== "OTHER").map((t) => (
                <option key={t} value={t}>
                  {getInstituteTypeLabel(t, locale)}
                </option>
              ))}
            </select>
            <select
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল বিভাগ" : "All Divisions"}</option>
              {divisions.map((d) => (
                <option key={d} value={d}>
                  {getDivisionLabel(d, locale)}
                </option>
              ))}
            </select>
            <Input
              placeholder={isBn ? "জেলা" : "District"}
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            />
            <Input
              placeholder={isBn ? "উপজেলা / থানা" : "Upazila / Thana"}
              value={thana}
              onChange={(e) => setThana(e.target.value)}
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল অগ্রাধিকার" : "All Priorities"}</option>
              <option value="VERY_IMPORTANT">
                {isBn ? PRIORITY_CONFIG.VERY_IMPORTANT.labelBn : PRIORITY_CONFIG.VERY_IMPORTANT.labelEn}
              </option>
              <option value="MEDIUM">
                {isBn ? PRIORITY_CONFIG.MEDIUM.labelBn : PRIORITY_CONFIG.MEDIUM.labelEn}
              </option>
              <option value="LOW">
                {isBn ? PRIORITY_CONFIG.LOW.labelBn : PRIORITY_CONFIG.LOW.labelEn}
              </option>
              <option value="UNSET">{isBn ? "নির্ধারিত নয়" : "Unset"}</option>
            </select>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল ধাপ" : "All Stages"}</option>
              {SALES_STAGE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {SALES_STAGE_META[s].order}.{" "}
                  {isBn ? SALES_STAGE_META[s].labelBn : SALES_STAGE_META[s].labelEn}
                </option>
              ))}
            </select>
            <select
              value={saleStatus}
              onChange={(e) => setSaleStatus(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল বিক্রয় অবস্থা" : "All Sales Statuses"}</option>
              {SALE_STATUS_ORDER.map((st) => (
                <option key={st} value={st}>
                  {isBn ? SALE_STATUS_META[st].labelBn : SALE_STATUS_META[st].labelEn}
                </option>
              ))}
            </select>
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল প্রতিনিধি" : "All Salespeople"}</option>
              <option value="me">{isBn ? "আমার ডিলসমূহ" : "My Deals"}</option>
              <option value="unassigned">{isBn ? "অনির্ধারিত" : "Unassigned"}</option>
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={contactMethod}
              onChange={(e) => setContactMethod(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল যোগাযোগ মাধ্যম" : "Any Contact Method"}</option>
              {CONTACT_METHOD_ORDER.map((m) => (
                <option key={m} value={m}>
                  {isBn ? CONTACT_METHOD_META[m].labelBn : CONTACT_METHOD_META[m].labelEn}
                </option>
              ))}
            </select>
            <select
              value={followUpBucket}
              onChange={(e) => setFollowUpBucket(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "ফলো-আপ সময়" : "Follow-up Bucket"}</option>
              <option value="today">{isBn ? "আজকের" : "Due Today"}</option>
              <option value="overdue">{isBn ? "মেয়াদোত্তীর্ণ" : "Overdue"}</option>
              <option value="upcoming">{isBn ? "আসন্ন" : "Upcoming"}</option>
            </select>
            <Input
              type="date"
              aria-label="Specific follow-up date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
            <div className="flex gap-2">
              <Button type="submit" size="sm">
                {isBn ? "প্রয়োগ" : "Apply"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => router.push("/sales/pipeline")}
              >
                {copy.clearFilters}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {transitionModal ? (
        <Card className="border-sky-300 bg-sky-50/40">
          <CardContent className="pt-5">
            <form onSubmit={confirmStageMove} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {isBn ? "ধাপ পরিবর্তন নিশ্চিত করুন" : "Confirm Stage Transition"}:{" "}
                  {transitionModal.deal.institutionName} (EIIN {transitionModal.deal.eiin})
                </p>
                <span className="text-xs text-slate-600">
                  {SALES_STAGE_META[transitionModal.deal.currentStage].labelEn} →{" "}
                  <strong>{SALES_STAGE_META[transitionModal.targetStage].labelEn}</strong>
                </span>
              </div>

              <Input
                placeholder={
                  isBn
                    ? "পরিবর্তনের কারণ বা সারসংক্ষেপ (পিছনে নিলে অবশ্যই কারণ লিখুন)..."
                    : "Transition reason / summary (mandatory for backward stage moves)..."
                }
                value={transitionReason}
                onChange={(e) => setTransitionReason(e.target.value)}
              />

              {moveError ? (
                <p className="rounded border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
                  {moveError}
                </p>
              ) : null}

              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={submittingMove}>
                  {submittingMove ? "..." : isBn ? "নিশ্চিত করুন" : "Confirm Stage Move"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setTransitionModal(null)}
                >
                  {isBn ? "বাতিল" : "Cancel"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {viewMode === "kanban" ? (
        <div className="space-y-3">
          {/* Mobile Stage Selector Tabs */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 md:hidden no-scrollbar">
            {SALES_STAGE_ORDER.map((s) => {
              const m = SALES_STAGE_META[s];
              const active = mobileStage === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setMobileStage(s)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {formatNumberLocale(m.order, locale)}. {isBn ? m.labelBn : m.labelEn} (
                  {formatNumberLocale(dealsByStage[s].length, locale)})
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {SALES_STAGE_ORDER.map((stageKey, colIdx) => {
              const meta = SALES_STAGE_META[stageKey];
              const colItems = dealsByStage[stageKey];
              const prevStage = colIdx > 0 ? SALES_STAGE_ORDER[colIdx - 1] : null;
              const nextStage = colIdx < 3 ? SALES_STAGE_ORDER[colIdx + 1] : null;
              const mobileVisibility = mobileStage === stageKey ? "flex" : "hidden md:flex";

              return (
                <div
                  key={stageKey}
                  onDragOver={(e) => {
                    if (canManageSales) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (draggedDeal && draggedDeal.currentStage !== stageKey) {
                      requestStageMove(draggedDeal, stageKey);
                    }
                    setDraggedDeal(null);
                  }}
                  className={`${mobileVisibility} min-h-80 flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {formatNumberLocale(meta.order, locale)}. {isBn ? meta.labelBn : meta.labelEn}
                      </p>
                    </div>
                    <Badge variant="secondary">{formatNumberLocale(colItems.length, locale)}</Badge>
                  </div>

                  <div className="space-y-3">
                    {colItems.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-400">
                        {isBn ? "কোনো কার্ড নেই" : "No deals in this stage"}
                      </p>
                    ) : (
                      colItems.map((deal) => (
                        <div
                          key={deal.id}
                          draggable={canManageSales}
                          onDragStart={() => setDraggedDeal(deal)}
                          onDragEnd={() => setDraggedDeal(null)}
                          className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs transition hover:border-slate-300"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {deal.eiin}
                            </Badge>
                            <span className="text-[10px] text-slate-500">
                              {getInstituteTypeLabel(deal.instituteType, locale)}
                            </span>
                          </div>

                          <Link
                            href={`/sales/${deal.id}` as Route}
                            className="mt-1.5 block text-sm font-semibold text-slate-900 hover:underline"
                          >
                            {deal.institutionName}
                          </Link>
                          <p className="text-[11px] text-slate-500">
                            {deal.thana}, {deal.district}
                          </p>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <PriorityBadge priority={deal.priority} locale={locale} />
                            <SaleStatusBadge status={deal.saleStatus} locale={locale} />
                          </div>

                          <div className="mt-2.5 space-y-0.5 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                            <div>
                              👤 {deal.assignedToName ?? (isBn ? "অনির্ধারিত" : "Unassigned")}
                            </div>
                            <div>
                              {isBn ? "সর্বশেষ" : "Last"}: {formatDhakaDate(deal.lastContactedAt, locale)}
                            </div>
                            <div>
                              {isBn ? "পরবর্তী" : "Next"}: {formatDhakaDateTime(deal.nextFollowUpAt, locale)}
                              {deal.activePlan?.derivedStatus === "OVERDUE" ? (
                                <span className="ml-1 font-bold text-rose-700">
                                  ({isBn ? "মেয়াদোত্তীর্ণ" : "OVERDUE"})
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2">
                            {canManageSales ? (
                              <div className="flex gap-1">
                                {prevStage ? (
                                  <button
                                    type="button"
                                    aria-label={`Move ${deal.institutionName} back to ${SALES_STAGE_META[prevStage].labelEn}`}
                                    onClick={() => requestStageMove(deal, prevStage)}
                                    className="rounded border border-slate-300 px-2 py-0.5 text-[11px] hover:bg-slate-50"
                                  >
                                    ←
                                  </button>
                                ) : null}
                                {nextStage ? (
                                  <button
                                    type="button"
                                    aria-label={`Advance ${deal.institutionName} to ${SALES_STAGE_META[nextStage].labelEn}`}
                                    onClick={() => requestStageMove(deal, nextStage)}
                                    className="rounded bg-slate-900 px-2 py-0.5 text-[11px] text-white hover:bg-slate-800"
                                  >
                                    {isBn ? "পরবর্তী ধাপ →" : "Advance →"}
                                  </button>
                                ) : null}
                              </div>
                            ) : (
                              <span />
                            )}

                            <Link
                              href={`/sales/${deal.id}` as Route}
                              className="text-[11px] font-medium text-sky-700 hover:underline"
                            >
                              {isBn ? "বিস্তারিত" : "Details"}
                            </Link>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <Card>
          <CardContent className="pt-5">
            <div className="space-y-3 md:hidden">
              {items.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  {copy.noRecords}
                </p>
              ) : (
                items.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        EIIN {d.eiin}
                      </Badge>
                      <span className="text-slate-500">
                        {getInstituteTypeLabel(d.instituteType, locale)}
                      </span>
                    </div>
                    <Link
                      href={`/sales/${d.id}` as Route}
                      className="mt-1.5 block text-sm font-bold text-slate-900 hover:underline"
                    >
                      {d.institutionName}
                    </Link>
                    <p className="text-[11px] text-slate-500">
                      {d.thana}, {d.district}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <StageBadge stage={d.currentStage} locale={locale} />
                      <SaleStatusBadge status={d.saleStatus} locale={locale} />
                      <PriorityBadge priority={d.priority} locale={locale} />
                    </div>
                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
                      <span className="text-slate-600">
                        {d.assignedToName ?? (isBn ? "অনির্ধারিত" : "Unassigned")}
                      </span>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/sales/${d.id}` as Route}>
                          {isBn ? "বিস্তারিত" : "Open"}
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr
                      key={hg.id}
                      className="border-b border-slate-200 text-xs uppercase text-slate-500"
                    >
                      {hg.headers.map((h) => (
                        <th key={h.id} className="py-2 pr-4">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="py-3 pr-4">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {totalPages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {isBn
              ? `পৃষ্ঠা ${formatNumberLocale(page, "bn")} / ${formatNumberLocale(totalPages, "bn")}`
              : `Page ${page} of ${totalPages}`}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => pushFilters(page - 1)}
            >
              {isBn ? "পূর্ববর্তী" : "Previous"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => pushFilters(page + 1)}
            >
              {isBn ? "পরবর্তী" : "Next"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
