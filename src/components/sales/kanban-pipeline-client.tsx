"use client";

import type { Route } from "next";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  CalendarPlus,
  ExternalLink,
  MessageCircle,
  Phone,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  PriorityBadge,
  SaleStatusBadge,
  StageBadge,
} from "@/components/crm/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import {
  CONTACT_METHOD_META,
  CONTACT_METHOD_ORDER,
  CONTACT_OUTCOME_META,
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
  type ContactMethod,
  type ContactOutcome,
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
  canCreateFollowup?: boolean;
  canManageActionPlans?: boolean;
  canReassign?: boolean;
  canCreateVoucher?: boolean;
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
  canCreateFollowup = false,
  canManageActionPlans = false,
  canReassign = false,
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

  const [boardItems, setBoardItems] = useState<KanbanDealItem[]>(items);
  useEffect(() => {
    setBoardItems(items);
  }, [items]);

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

  // Quick Create Deal Modal
  const [showNewDealModal, setShowNewDealModal] = useState(false);
  const [instQuery, setInstQuery] = useState("");
  const [instSearchResults, setInstSearchResults] = useState<
    Array<{
      id: string;
      eiin: string;
      name: string;
      thana: string;
      district: string;
      activeDealId: string | null;
    }>
  >([]);
  const [searchingInst, setSearchingInst] = useState(false);
  const [startingInstId, setStartingInstId] = useState<string | null>(null);
  const [newDealError, setNewDealError] = useState<string | null>(null);

  // Quick Manage Deal Modal
  const [manageDeal, setManageDeal] = useState<KanbanDealItem | null>(null);
  const [manageTab, setManageTab] = useState<"activity" | "status" | "plan">("activity");
  const [dealContacts, setDealContacts] = useState<
    Array<{
      id: string;
      fullName: string;
      designation: string | null;
      normalizedPhone: string | null;
      rawPhone: string | null;
      normalizedWhatsapp: string | null;
      rawWhatsapp: string | null;
    }>
  >([]);
  const [loadingDealContacts, setLoadingDealContacts] = useState(false);
  const [actContactId, setActContactId] = useState("");
  const [actMethod, setActMethod] = useState<ContactMethod>("PHONE");
  const [actOutcome, setActOutcome] = useState<ContactOutcome>("CONNECTED_INTERESTED");
  const [actNotes, setActNotes] = useState("");
  const [actStageCompleted, setActStageCompleted] = useState(false);
  const [actNextDt, setActNextDt] = useState("");
  const [targetStatus, setTargetStatus] = useState<
    | "IN_PROGRESS"
    | "AWAITING_DECISION"
    | "INTERESTED"
    | "NEGOTIATION"
    | "VOUCHER_SUBMITTED"
    | "ON_HOLD"
    | "LOST"
  >("IN_PROGRESS");
  const [statusReason, setStatusReason] = useState("");
  const [reassignUserId, setReassignUserId] = useState("");
  const [planTitle, setPlanTitle] = useState("");
  const [planDueDt, setPlanDueDt] = useState("");
  const [planNotes, setPlanNotes] = useState("");
  const [savingManage, setSavingManage] = useState(false);
  const [manageFeedback, setManageFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function openQuickManageDeal(
    deal: KanbanDealItem,
    defaultTab: "activity" | "status" | "plan" = "activity"
  ) {
    setManageDeal(deal);
    setManageTab(defaultTab);
    setManageFeedback(null);
    setActContactId("");
    setActMethod("PHONE");
    setActOutcome("CONNECTED_INTERESTED");
    setActNotes("");
    setActStageCompleted(false);
    setActNextDt("");
    setStatusReason("");
    setReassignUserId(deal.assignedToUserId ?? "");
    setPlanTitle(
      isBn
        ? `${SALES_STAGE_META[deal.currentStage].labelBn} ফলো-আপ`
        : `${SALES_STAGE_META[deal.currentStage].labelEn} follow-up`
    );
    setPlanDueDt("");
    setPlanNotes("");
    setDealContacts([]);
    setLoadingDealContacts(true);

    void fetch(`/api/sales/${deal.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            contacts?: Array<{
              id: string;
              fullName: string;
              designation: string | null;
              normalizedPhone: string | null;
              rawPhone: string | null;
              normalizedWhatsapp: string | null;
              rawWhatsapp: string | null;
            }>;
          } | null
        ) => {
          const list = json?.contacts ?? [];
          setDealContacts(list);
          if (list[0]) setActContactId(list[0].id);
        }
      )
      .finally(() => setLoadingDealContacts(false));
  }

  async function searchInstitutionsForDeal(e: FormEvent) {
    e.preventDefault();
    if (!instQuery.trim()) return;
    setSearchingInst(true);
    setNewDealError(null);
    try {
      const sp = new URLSearchParams({ search: instQuery.trim(), pageSize: "10" });
      const res = await fetch(`/api/institutions?${sp.toString()}`);
      if (!res.ok) {
        setNewDealError(isBn ? "খুঁজতে ব্যর্থ হয়েছে" : "Search failed");
        return;
      }
      const json = (await res.json()) as {
        items?: typeof instSearchResults;
      };
      setInstSearchResults(json.items ?? []);
    } finally {
      setSearchingInst(false);
    }
  }

  async function createDealFromBoard(institutionId: string) {
    setStartingInstId(institutionId);
    setNewDealError(null);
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
        setNewDealError(json?.error ?? "Could not start deal");
        return;
      }
      setShowNewDealModal(false);
      router.refresh();
      router.push(`/sales/${json.deal.id}` as Route);
    } finally {
      setStartingInstId(null);
    }
  }

  async function submitQuickActivity(e: FormEvent) {
    e.preventDefault();
    if (!manageDeal) return;
    setSavingManage(true);
    setManageFeedback(null);
    try {
      const nextIso = actNextDt ? new Date(`${actNextDt}:00+06:00`).toISOString() : null;
      const res = await fetch("/api/followups/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: manageDeal.id,
          stage: manageDeal.currentStage,
          contactId: actContactId || null,
          contactMethod: actMethod,
          outcome: actOutcome,
          stageCompleted: actStageCompleted,
          notes: actNotes,
          nextFollowUpAt: nextIso,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setManageFeedback({
          type: "err",
          text: json?.error ?? (isBn ? "লগ সংরক্ষণ করা যায়নি" : "Failed to log activity"),
        });
        return;
      }
      setActNotes("");
      setManageFeedback({
        type: "ok",
        text: isBn ? "যোগাযোগ লগ সংরক্ষিত হয়েছে।" : "Contact activity logged.",
      });
      router.refresh();
    } finally {
      setSavingManage(false);
    }
  }

  async function submitQuickStatusAndAssign(e: FormEvent) {
    e.preventDefault();
    if (!manageDeal) return;
    setSavingManage(true);
    setManageFeedback(null);
    try {
      const statusRes = await fetch(`/api/sales/${manageDeal.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetStatus,
          expectedVersion: manageDeal.version,
          reason: statusReason.trim() || undefined,
        }),
      });
      const statusJson = (await statusRes.json().catch(() => null)) as {
        deal?: { saleStatus: SaleStatus; version: number };
        error?: string;
      } | null;
      if (!statusRes.ok) {
        setManageFeedback({
          type: "err",
          text: statusJson?.error ?? "Status update failed",
        });
        return;
      }

      if (canReassign && reassignUserId !== (manageDeal.assignedToUserId ?? "")) {
        const assignRes = await fetch(`/api/sales/${manageDeal.id}/assign`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignedToUserId: reassignUserId || null,
          }),
        });
        if (!assignRes.ok) {
          const assignErr = (await assignRes.json().catch(() => null)) as {
            error?: string;
          } | null;
          setManageFeedback({
            type: "err",
            text: assignErr?.error ?? "Reassignment failed",
          });
          return;
        }
      }

      const nextStatus = statusJson?.deal?.saleStatus ?? targetStatus;
      const nextVersion = statusJson?.deal?.version ?? manageDeal.version + 1;
      const nextAssigneeName =
        assignableUsers.find((u) => u.id === reassignUserId)?.name ??
        manageDeal.assignedToName;

      setBoardItems((prev) =>
        prev.map((d) =>
          d.id === manageDeal.id
            ? {
                ...d,
                saleStatus: nextStatus,
                version: nextVersion,
                assignedToUserId: canReassign
                  ? reassignUserId || null
                  : d.assignedToUserId,
                assignedToName: canReassign ? nextAssigneeName : d.assignedToName,
              }
            : d
        )
      );
      setManageDeal((prev) =>
        prev ? { ...prev, saleStatus: nextStatus, version: nextVersion } : null
      );
      setManageFeedback({
        type: "ok",
        text: isBn ? "অবস্থা আপডেট হয়েছে।" : "Deal status updated.",
      });
      router.refresh();
    } finally {
      setSavingManage(false);
    }
  }

  async function submitQuickPlan(e: FormEvent) {
    e.preventDefault();
    if (!manageDeal) return;
    setSavingManage(true);
    setManageFeedback(null);
    try {
      const iso = new Date(`${planDueDt}:00+06:00`).toISOString();
      const res = await fetch("/api/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: manageDeal.id,
          stage: manageDeal.currentStage,
          title: planTitle,
          dueDate: iso,
          notes: planNotes.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setManageFeedback({
          type: "err",
          text: json?.error ?? "Could not schedule follow-up",
        });
        return;
      }
      setPlanNotes("");
      setManageFeedback({
        type: "ok",
        text: isBn ? "ফলো-আপ নির্ধারিত হয়েছে।" : "Follow-up scheduled.",
      });
      router.refresh();
    } catch {
      setManageFeedback({ type: "err", text: "Invalid date or network error" });
    } finally {
      setSavingManage(false);
    }
  }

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
    const snapshot = boardItems;
    const movingId = transitionModal.deal.id;
    const nextStage = transitionModal.targetStage;

    // Optimistic card relocation for snappy UX
    setBoardItems((prev) =>
      prev.map((d) =>
        d.id === movingId
          ? { ...d, currentStage: nextStage, version: d.version + 1 }
          : d
      )
    );

    try {
      const res = await fetch(`/api/sales/${movingId}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetStage: nextStage,
          expectedVersion: transitionModal.deal.version,
          reason: transitionReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setBoardItems(snapshot);
        setMoveError(json?.error ?? "Stage transition failed");
        return;
      }

      setTransitionModal(null);
      router.refresh();
    } catch {
      setBoardItems(snapshot);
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
    for (const item of boardItems) {
      grouped[item.currentStage].push(item);
    }
    return grouped;
  }, [boardItems]);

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
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openQuickManageDeal(row.original, "activity")}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {isBn ? "পরিচালনা" : "Manage"}
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href={`/sales/${row.original.id}` as Route}>
                <ExternalLink className="h-3.5 w-3.5" />
                {isBn ? "খুলুন" : "Open"}
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, isBn]
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: boardItems,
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
          {canManageSales ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setNewDealError(null);
                setShowNewDealModal(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {copy.startDeal}
            </Button>
          ) : null}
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

      <Modal
        open={Boolean(transitionModal)}
        onClose={() => setTransitionModal(null)}
        title={
          transitionModal
            ? isBn
              ? `ধাপ পরিবর্তন: ${transitionModal.deal.institutionName}`
              : `Confirm Stage Move: ${transitionModal.deal.institutionName}`
            : ""
        }
        subtitle={
          transitionModal
            ? `${SALES_STAGE_META[transitionModal.deal.currentStage].labelEn} → ${SALES_STAGE_META[transitionModal.targetStage].labelEn} (EIIN ${transitionModal.deal.eiin})`
            : undefined
        }
      >
        {transitionModal ? (
          <form onSubmit={confirmStageMove} className="space-y-4">
            <div className="space-y-1.5">
              <Label>
                {isBn
                  ? "পরিবর্তনের কারণ বা সারসংক্ষেপ"
                  : "Transition reason / summary"}
              </Label>
              <Input
                autoFocus
                placeholder={
                  isBn
                    ? "পিছনের ধাপে নিলে কারণ অবশ্যই লিখুন..."
                    : "Mandatory for backward moves..."
                }
                value={transitionReason}
                onChange={(e) => setTransitionReason(e.target.value)}
              />
            </div>

            {moveError ? (
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {moveError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setTransitionModal(null)}
              >
                {isBn ? "বাতিল" : "Cancel"}
              </Button>
              <Button type="submit" size="sm" disabled={submittingMove}>
                {submittingMove ? "..." : isBn ? "নিশ্চিত করুন" : "Confirm Stage Move"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={showNewDealModal}
        onClose={() => setShowNewDealModal(false)}
        title={copy.startDeal}
        subtitle={
          isBn
            ? "EIIN বা প্রতিষ্ঠানের নাম লিখে খুঁজুন এবং সরাসরি ডিল শুরু করুন।"
            : "Search BANBEIS institutions by EIIN or name to start Stage 1."
        }
        size="lg"
      >
        <div className="space-y-4">
          <form onSubmit={searchInstitutionsForDeal} className="flex gap-2">
            <Input
              autoFocus
              placeholder={copy.filtersSearchPlaceholder}
              value={instQuery}
              onChange={(e) => setInstQuery(e.target.value)}
            />
            <Button type="submit" disabled={searchingInst}>
              {searchingInst ? "..." : isBn ? "খুঁজুন" : "Search"}
            </Button>
          </form>
          {newDealError ? (
            <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {newDealError}
            </p>
          ) : null}
          {instSearchResults.length > 0 ? (
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {instSearchResults.map((inst) => (
                <div
                  key={inst.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-800">
                      {inst.eiin}
                    </span>{" "}
                    — <span className="font-medium text-slate-900">{inst.name}</span>{" "}
                    <span className="text-slate-500">
                      ({inst.thana}, {inst.district})
                    </span>
                  </div>
                  {inst.activeDealId ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/sales/${inst.activeDealId}` as Route}>
                        {isBn ? "ডিল খুলুন" : "Open Deal"}
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={startingInstId === inst.id}
                      onClick={() => void createDealFromBoard(inst.id)}
                    >
                      {startingInstId === inst.id ? "..." : copy.startDeal}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(manageDeal)}
        onClose={() => setManageDeal(null)}
        title={manageDeal ? manageDeal.institutionName : ""}
        subtitle={
          manageDeal
            ? `EIIN ${manageDeal.eiin} · ${SALES_STAGE_META[manageDeal.currentStage][isBn ? "labelBn" : "labelEn"]}`
            : undefined
        }
        size="lg"
      >
        {manageDeal ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
              {canCreateFollowup ? (
                <Button
                  type="button"
                  size="sm"
                  variant={manageTab === "activity" ? "default" : "outline"}
                  onClick={() => {
                    setManageFeedback(null);
                    setManageTab("activity");
                  }}
                >
                  <Phone className="h-3.5 w-3.5" />
                  {isBn ? "যোগাযোগ লগ" : "Log Activity"}
                </Button>
              ) : null}
              {canManageSales ? (
                <Button
                  type="button"
                  size="sm"
                  variant={manageTab === "status" ? "default" : "outline"}
                  onClick={() => {
                    setManageFeedback(null);
                    setManageTab("status");
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {isBn ? "অবস্থা ও দায়িত্ব" : "Status & Assign"}
                </Button>
              ) : null}
              {canManageActionPlans ? (
                <Button
                  type="button"
                  size="sm"
                  variant={manageTab === "plan" ? "default" : "outline"}
                  onClick={() => {
                    setManageFeedback(null);
                    setManageTab("plan");
                  }}
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  {isBn ? "ফলো-আপ" : "Follow-up"}
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline" className="ml-auto">
                <Link href={`/sales/${manageDeal.id}` as Route}>
                  <ExternalLink className="h-3.5 w-3.5" />
                  {isBn ? "সম্পূর্ণ পাতা" : "Full View"}
                </Link>
              </Button>
            </div>

            {manageFeedback ? (
              <p
                role="alert"
                className={`rounded-md border px-3 py-2 text-xs ${
                  manageFeedback.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-800"
                }`}
              >
                {manageFeedback.text}
              </p>
            ) : null}

            {manageTab === "activity" && canCreateFollowup ? (
              <form onSubmit={submitQuickActivity} className="space-y-3">
                {loadingDealContacts ? (
                  <p className="text-xs text-slate-500">Loading contacts...</p>
                ) : dealContacts.length > 0 ? (
                  <div className="space-y-1">
                    <Label>{isBn ? "যোগাযোগের ব্যক্তি" : "Contact Person"}</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={actContactId}
                        onChange={(e) => setActContactId(e.target.value)}
                        className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm"
                      >
                        <option value="">{isBn ? "নির্বাচন করুন" : "Optional"}</option>
                        {dealContacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName} {c.normalizedPhone ?? c.rawPhone ? `(${c.normalizedPhone ?? c.rawPhone})` : ""}
                          </option>
                        ))}
                      </select>
                      {(() => {
                        const sel = dealContacts.find((c) => c.id === actContactId);
                        const ph = sel?.normalizedPhone ?? sel?.rawPhone;
                        const wa = sel?.normalizedWhatsapp ?? sel?.rawWhatsapp ?? ph;
                        const waDigits = wa ? wa.replace(/[^0-9]/g, "") : "";
                        return (
                          <>
                            {ph ? (
                              <Button asChild size="sm" variant="outline">
                                <a href={`tel:${ph}`}>
                                  <Phone className="h-3.5 w-3.5" />
                                </a>
                              </Button>
                            ) : null}
                            {waDigits.length >= 10 ? (
                              <Button asChild size="sm" variant="outline">
                                <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noopener noreferrer">
                                  <MessageCircle className="h-3.5 w-3.5 text-emerald-700" />
                                </a>
                              </Button>
                            ) : null}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>{isBn ? "মাধ্যম *" : "Method *"}</Label>
                    <select
                      value={actMethod}
                      onChange={(e) => setActMethod(e.target.value as ContactMethod)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      {CONTACT_METHOD_ORDER.map((m) => (
                        <option key={m} value={m}>
                          {isBn ? CONTACT_METHOD_META[m].labelBn : CONTACT_METHOD_META[m].labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>{isBn ? "ফলাফল *" : "Outcome *"}</Label>
                    <select
                      value={actOutcome}
                      onChange={(e) => setActOutcome(e.target.value as ContactOutcome)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      {Object.entries(CONTACT_OUTCOME_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {isBn ? v.labelBn : v.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>{isBn ? "আলোচনার সারসংক্ষেপ *" : "Discussion Notes *"}</Label>
                  <textarea
                    required
                    rows={3}
                    placeholder={isBn ? "কী আলোচনা হয়েছে লিখুন..." : "Summary of call or visit..."}
                    value={actNotes}
                    onChange={(e) => setActNotes(e.target.value)}
                    className="w-full rounded-md border border-slate-300 p-2 text-sm"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>{isBn ? "পরবর্তী ফলো-আপ (ঐচ্ছিক)" : "Next Follow-up (Optional)"}</Label>
                    <Input
                      type="datetime-local"
                      value={actNextDt}
                      onChange={(e) => setActNextDt(e.target.value)}
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={actStageCompleted}
                      onChange={(e) => setActStageCompleted(e.target.checked)}
                    />
                    {isBn ? "বর্তমান ধাপ সম্পন্ন চিহ্নিত করুন" : "Mark current stage completed"}
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setManageDeal(null)}>
                    {isBn ? "বন্ধ করুন" : "Close"}
                  </Button>
                  <Button type="submit" disabled={savingManage}>
                    {savingManage ? "..." : isBn ? "লগ সংরক্ষণ করুন" : "Save Activity"}
                  </Button>
                </div>
              </form>
            ) : null}

            {manageTab === "status" && canManageSales ? (
              <form onSubmit={submitQuickStatusAndAssign} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>{isBn ? "নতুন অবস্থা *" : "Target Status *"}</Label>
                    <select
                      value={targetStatus}
                      onChange={(e) =>
                        setTargetStatus(e.target.value as typeof targetStatus)
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                    >
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="AWAITING_DECISION">AWAITING_DECISION</option>
                      <option value="INTERESTED">INTERESTED</option>
                      <option value="NEGOTIATION">NEGOTIATION</option>
                      <option value="VOUCHER_SUBMITTED">VOUCHER_SUBMITTED</option>
                      <option value="ON_HOLD">ON_HOLD</option>
                      <option value="LOST">LOST</option>
                    </select>
                  </div>
                  {canReassign ? (
                    <div className="space-y-1">
                      <Label>{isBn ? "দায়িত্বপ্রাপ্ত প্রতিনিধি" : "Assigned Salesperson"}</Label>
                      <select
                        value={reassignUserId}
                        onChange={(e) => setReassignUserId(e.target.value)}
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      >
                        <option value="">{isBn ? "অনির্ধারিত" : "Unassigned"}</option>
                        {assignableUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label>{isBn ? "কারণ / মন্তব্য" : "Reason / Note"}</Label>
                  <Input
                    placeholder={isBn ? "HOLD বা LOST করলে কারণ লিখুন" : "Required if ON_HOLD or LOST"}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setManageDeal(null)}>
                    {isBn ? "বন্ধ করুন" : "Close"}
                  </Button>
                  <Button type="submit" disabled={savingManage}>
                    {savingManage ? "..." : isBn ? "আপডেট করুন" : "Update Deal"}
                  </Button>
                </div>
              </form>
            ) : null}

            {manageTab === "plan" && canManageActionPlans ? (
              <form onSubmit={submitQuickPlan} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>{isBn ? "কাজের শিরোনাম *" : "Follow-up Title *"}</Label>
                    <Input
                      required
                      value={planTitle}
                      onChange={(e) => setPlanTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{isBn ? "সময়সীমা (Asia/Dhaka) *" : "Due Date & Time *"}</Label>
                    <Input
                      type="datetime-local"
                      required
                      value={planDueDt}
                      onChange={(e) => setPlanDueDt(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>{isBn ? "নোট" : "Notes"}</Label>
                  <Input
                    value={planNotes}
                    onChange={(e) => setPlanNotes(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setManageDeal(null)}>
                    {isBn ? "বন্ধ করুন" : "Close"}
                  </Button>
                  <Button type="submit" disabled={savingManage}>
                    {savingManage ? "..." : isBn ? "নির্ধারণ করুন" : "Schedule"}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </Modal>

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

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openQuickManageDeal(deal, "activity")}
                                className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {isBn ? "পরিচালনা" : "Manage"}
                              </button>
                              <Link
                                href={`/sales/${deal.id}` as Route}
                                className="text-[11px] font-medium text-sky-700 hover:underline"
                              >
                                {isBn ? "বিস্তারিত" : "Details"}
                              </Link>
                            </div>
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
              {boardItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  {copy.noRecords}
                </p>
              ) : (
                boardItems.map((d) => (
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
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openQuickManageDeal(d, "activity")}
                        >
                          {isBn ? "পরিচালনা" : "Manage"}
                        </Button>
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/sales/${d.id}` as Route}>
                            {isBn ? "বিস্তারিত" : "Open"}
                          </Link>
                        </Button>
                      </div>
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
