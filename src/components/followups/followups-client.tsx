"use client";

import type { Route } from "next";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { CheckCircle2, Phone, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  PriorityBadge,
  StageBadge,
  TaskStatusBadge,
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
  formatDhakaDateTime,
  PRIORITY_CONFIG,
  SALES_STAGE_META,
  SALES_STAGE_ORDER,
  type ContactMethod,
  type ContactOutcome,
  type DerivedTaskStatus,
  type PriorityLevel,
  type SalesStage,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface FollowupRow {
  id: string;
  institutionId: string;
  salesRecordId: string | null;
  eiin: string;
  institutionName: string;
  district: string;
  thana: string;
  priority: PriorityLevel | null;
  stage: SalesStage;
  taskStatus: string;
  derivedStatus: DerivedTaskStatus;
  title: string;
  notes: string | null;
  dueDate: string;
  cancelReason: string | null;
  assignedToUserId: string;
  assigneeName: string | null;
  reschedules: Array<{
    id: string;
    previousDueDate: string;
    newDueDate: string;
    reason: string;
    createdAt: string;
  }>;
}

interface FollowupsClientProps {
  locale: AppLocale;
  canManageActionPlans: boolean;
  canReassign: boolean;
  data: {
    items: FollowupRow[];
    totalCount: number;
    page: number;
    totalPages: number;
  };
  filters: {
    bucket: string;
    search: string;
    stage: string;
    priority: string;
    assignedTo: string;
  };
  assignableUsers: Array<{ id: string; name: string }>;
}

const BUCKETS = [
  { key: "all", en: "All", bn: "সব" },
  { key: "today", en: "Due Today", bn: "আজকের" },
  { key: "overdue", en: "Overdue", bn: "মেয়াদোত্তীর্ণ" },
  { key: "upcoming", en: "Upcoming", bn: "আসন্ন" },
  { key: "completed", en: "Completed", bn: "সম্পন্ন" },
  { key: "cancelled", en: "Cancelled", bn: "বাতিল" },
];

export function FollowupsClient({
  locale,
  canManageActionPlans,
  canReassign,
  data,
  filters,
  assignableUsers,
}: FollowupsClientProps) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const [search, setSearch] = useState(filters.search);
  const [stage, setStage] = useState(filters.stage);
  const [priority, setPriority] = useState(filters.priority);
  const [assignedTo, setAssignedTo] = useState(filters.assignedTo);

  const [activeAction, setActiveAction] = useState<{
    mode: "reschedule" | "edit" | "cancel" | "reassign" | "complete";
    row: FollowupRow;
  } | null>(null);
  const [inputDt, setInputDt] = useState("");
  const [inputText, setInputText] = useState("");
  const [inputTitle, setInputTitle] = useState("");
  const [inputUserId, setInputUserId] = useState("");
  const [completeMethod, setCompleteMethod] = useState<ContactMethod>("PHONE");
  const [completeOutcome, setCompleteOutcome] = useState<ContactOutcome>("CONNECTED_INTERESTED");
  const [completeNextDt, setCompleteNextDt] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalErr, setModalErr] = useState<string | null>(null);

  // Create Follow-up Modal State
  const [showNewModal, setShowNewModal] = useState(false);
  const [dealSearch, setDealSearch] = useState("");
  const [dealResults, setDealResults] = useState<
    Array<{
      id: string;
      eiin: string;
      institutionName: string;
      currentStage: SalesStage;
      thana: string;
      district: string;
    }>
  >([]);
  const [searchingDeals, setSearchingDeals] = useState(false);
  const [selectedDealId, setSelectedDealId] = useState("");
  const [newPlanStage, setNewPlanStage] = useState<SalesStage>("PROPOSAL_VISIT");
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanDueDt, setNewPlanDueDt] = useState("");
  const [newPlanAssignee, setNewPlanAssignee] = useState("");
  const [newPlanNotes, setNewPlanNotes] = useState("");
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  async function searchDealsForPlan() {
    if (!dealSearch.trim()) return;
    setSearchingDeals(true);
    try {
      const sp = new URLSearchParams({ search: dealSearch.trim(), pageSize: "10" });
      const res = await fetch(`/api/sales?${sp.toString()}`);
      if (!res.ok) return;
      const json = (await res.json()) as {
        items?: Array<{
          id: string;
          eiin: string;
          institutionName: string;
          currentStage: SalesStage;
          thana: string;
          district: string;
        }>;
      };
      const rows = json.items ?? [];
      setDealResults(rows);
      if (rows[0]) {
        setSelectedDealId(rows[0].id);
        setNewPlanStage(rows[0].currentStage);
      }
    } finally {
      setSearchingDeals(false);
    }
  }

  async function submitCreatePlan(e: FormEvent) {
    e.preventDefault();
    if (!selectedDealId) {
      setCreateErr(isBn ? "একটি ডিল নির্বাচন করুন" : "Select an active deal first.");
      return;
    }
    setCreateErr(null);
    setCreatingPlan(true);
    try {
      const iso = new Date(`${newPlanDueDt}:00+06:00`).toISOString();
      const res = await fetch("/api/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: selectedDealId,
          stage: newPlanStage,
          title: newPlanTitle,
          dueDate: iso,
          assignedToUserId: newPlanAssignee || undefined,
          notes: newPlanNotes.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setCreateErr(json?.error ?? "Failed to create follow-up");
        return;
      }
      setShowNewModal(false);
      setNewPlanTitle("");
      setNewPlanNotes("");
      setNewPlanDueDt("");
      router.refresh();
    } catch {
      setCreateErr("Invalid date or network error");
    } finally {
      setCreatingPlan(false);
    }
  }

  function pushQuery(nextBucket = filters.bucket, nextPage = 1) {
    const sp = new URLSearchParams();
    if (nextBucket && nextBucket !== "all") sp.set("bucket", nextBucket);
    if (search.trim()) sp.set("search", search.trim());
    if (stage) sp.set("stage", stage);
    if (priority) sp.set("priority", priority);
    if (assignedTo) sp.set("assignedTo", assignedTo);
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    router.push((qs ? `/followups?${qs}` : "/followups") as Route);
  }

  async function submitModal(e: FormEvent) {
    e.preventDefault();
    if (!activeAction) return;
    setModalErr(null);
    setSaving(true);
    try {
      const id = activeAction.row.id;
      let res: Response;
      if (activeAction.mode === "reschedule") {
        const iso = new Date(`${inputDt}:00+06:00`).toISOString();
        res = await fetch(`/api/followups/${id}/reschedule`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newDueDate: iso, reason: inputText }),
        });
      } else if (activeAction.mode === "cancel") {
        res = await fetch(`/api/followups/${id}/cancel`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cancelReason: inputText }),
        });
      } else if (activeAction.mode === "edit") {
        res = await fetch(`/api/followups/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: inputTitle, notes: inputText }),
        });
      } else if (activeAction.mode === "complete") {
        if (!activeAction.row.salesRecordId) {
          setModalErr(
            isBn
              ? "এই ফলো-আপের কোনো সক্রিয় ডিল লিংক নেই"
              : "Missing linked sales deal for activity logging"
          );
          return;
        }
        const nextIso = completeNextDt
          ? new Date(`${completeNextDt}:00+06:00`).toISOString()
          : null;
        res = await fetch("/api/followups/activities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            salesRecordId: activeAction.row.salesRecordId,
            actionPlanId: activeAction.row.id,
            stage: activeAction.row.stage,
            contactMethod: completeMethod,
            outcome: completeOutcome,
            notes: inputText,
            nextFollowUpAt: nextIso,
          }),
        });
      } else {
        res = await fetch(`/api/followups/${id}/reassign`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignedToUserId: inputUserId, reason: inputText }),
        });
      }

      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setModalErr(json?.error ?? "Operation failed");
        return;
      }

      setActiveAction(null);
      router.refresh();
    } catch {
      setModalErr("Invalid date or network error");
    } finally {
      setSaving(false);
    }
  }

  const columns = useMemo<ColumnDef<FollowupRow>[]>(
    () => [
      {
        header: isBn ? "প্রতিষ্ঠান ও কাজ" : "Institution & Title",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="flex items-center gap-1.5">
                <Badge variant="outline" className="font-mono text-[10px]">
                  {item.eiin}
                </Badge>
                <span className="text-[11px] text-slate-500">
                  {item.thana}, {item.district}
                </span>
              </div>
              <p className="mt-1 font-semibold text-slate-900">{item.title}</p>
              <Link
                href={
                  (item.salesRecordId
                    ? `/sales/${item.salesRecordId}`
                    : `/institutions/${item.institutionId}`) as Route
                }
                className="text-xs text-sky-700 hover:underline"
              >
                {item.institutionName}
              </Link>
              {item.cancelReason ? (
                <p className="mt-1 text-[11px] text-rose-700">
                  {isBn ? "বাতিলের কারণ" : "Cancel Reason"}: {item.cancelReason}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        header: isBn ? "ধাপ ও অগ্রাধিকার" : "Stage & Priority",
        cell: ({ row }) => (
          <div className="space-y-1">
            <div>
              <StageBadge stage={row.original.stage} locale={locale} />
            </div>
            <div>
              <PriorityBadge priority={row.original.priority} locale={locale} />
            </div>
          </div>
        ),
      },
      {
        header: isBn ? "অবস্থা ও সময়সীমা (Asia/Dhaka)" : "Status & Due (Asia/Dhaka)",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 text-xs">
              <div>
                <TaskStatusBadge status={item.derivedStatus} locale={locale} />
              </div>
              <div className="font-medium text-slate-800">
                {formatDhakaDateTime(item.dueDate, locale)}
              </div>
              {item.reschedules.length > 0 ? (
                <details className="text-[11px] text-slate-500">
                  <summary className="cursor-pointer font-medium text-amber-700">
                    {isBn
                      ? `পুনঃনির্ধারিত (${item.reschedules.length} বার)`
                      : `Rescheduled ${item.reschedules.length}x`}
                  </summary>
                  <ul className="mt-1 space-y-0.5 pl-2">
                    {item.reschedules.map((r) => (
                      <li key={r.id}>
                        {formatDhakaDateTime(r.previousDueDate, locale)} →{" "}
                        {formatDhakaDateTime(r.newDueDate, locale)} ({r.reason})
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          );
        },
      },
      {
        header: isBn ? "প্রতিনিধি" : "Assignee",
        cell: ({ row }) => (
          <span className="text-xs font-medium text-slate-700">
            {row.original.assigneeName ?? "—"}
          </span>
        ),
      },
      {
        header: isBn ? "কার্যক্রম" : "Actions",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="flex flex-wrap justify-end gap-1">
              {item.salesRecordId ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/sales/${item.salesRecordId}` as Route}>
                    {isBn ? "যোগাযোগ লগ" : "Log Call"}
                  </Link>
                </Button>
              ) : null}
              {canManageActionPlans && item.taskStatus === "PENDING" ? (
                <>
                  {item.salesRecordId ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setModalErr(null);
                        setCompleteMethod("PHONE");
                        setCompleteOutcome("CONNECTED_INTERESTED");
                        setInputText("");
                        setCompleteNextDt("");
                        setActiveAction({ mode: "complete", row: item });
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isBn ? "সম্পন্ন" : "Complete"}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setModalErr(null);
                      setInputDt("");
                      setInputText("");
                      setActiveAction({ mode: "reschedule", row: item });
                    }}
                  >
                    {copy.reschedule}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setModalErr(null);
                      setInputTitle(item.title);
                      setInputText(item.notes ?? "");
                      setActiveAction({ mode: "edit", row: item });
                    }}
                  >
                    {isBn ? "সম্পাদনা" : "Edit"}
                  </Button>
                  {canReassign ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setModalErr(null);
                        setInputUserId(item.assignedToUserId);
                        setInputText("");
                        setActiveAction({ mode: "reassign", row: item });
                      }}
                    >
                      {copy.reassign}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setModalErr(null);
                      setInputText("");
                      setActiveAction({ mode: "cancel", row: item });
                    }}
                  >
                    {isBn ? "বাতিল" : "Cancel"}
                  </Button>
                </>
              ) : null}
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, isBn, canManageActionPlans, canReassign]
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: data.items,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: data.totalPages,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {copy.followupsTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{copy.followupsDesc}</p>
        </div>
        {canManageActionPlans ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setCreateErr(null);
              setShowNewModal(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {isBn ? "নতুন ফলো-আপ" : "New Follow-up"}
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {BUCKETS.map((b) => (
          <Button
            key={b.key}
            type="button"
            size="sm"
            variant={filters.bucket === b.key ? "default" : "outline"}
            onClick={() => pushQuery(b.key, 1)}
          >
            {isBn ? b.bn : b.en}
          </Button>
        ))}
      </div>

      <Modal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        title={isBn ? "নতুন ফলো-আপ নির্ধারণ" : "Schedule Follow-up Plan"}
        subtitle={
          isBn
            ? "সক্রিয় ডিল খুঁজে সময়সীমা ও দায়িত্বশীল প্রতিনিধি নির্ধারণ করুন।"
            : "Search an active deal and schedule a Dhaka-timezone reminder."
        }
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              autoFocus
              placeholder={isBn ? "EIIN বা প্রতিষ্ঠানের নাম দিয়ে ডিল খুঁজুন..." : "Search deal by EIIN or institution..."}
              value={dealSearch}
              onChange={(e) => setDealSearch(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={searchingDeals}
              onClick={() => void searchDealsForPlan()}
            >
              {searchingDeals ? "..." : isBn ? "খুঁজুন" : "Search"}
            </Button>
          </div>

          <form onSubmit={submitCreatePlan} className="space-y-3">
            {dealResults.length > 0 ? (
              <div className="space-y-1">
                <Label>{isBn ? "নির্বাচিত ডিল *" : "Select Deal *"}</Label>
                <select
                  required
                  value={selectedDealId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedDealId(id);
                    const found = dealResults.find((d) => d.id === id);
                    if (found) setNewPlanStage(found.currentStage);
                  }}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  {dealResults.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.eiin} — {d.institutionName} ({d.thana}, {d.district})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {isBn
                  ? "উপরে EIIN বা প্রতিষ্ঠানের নাম লিখে খুঁজুন বাটনে ক্লিক করুন।"
                  : "Search by EIIN or institution name above to select a deal."}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{isBn ? "কাজের শিরোনাম *" : "Title *"}</Label>
                <Input
                  required
                  placeholder={isBn ? "যেমন: অধ্যক্ষের সাথে ফলো-আপ কল" : "e.g. Call Principal for decision"}
                  value={newPlanTitle}
                  onChange={(e) => setNewPlanTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "সময়সীমা (Asia/Dhaka) *" : "Due Date & Time *"}</Label>
                <Input
                  type="datetime-local"
                  required
                  value={newPlanDueDt}
                  onChange={(e) => setNewPlanDueDt(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "ধাপ" : "Stage"}</Label>
                <select
                  value={newPlanStage}
                  onChange={(e) => setNewPlanStage(e.target.value as SalesStage)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  {SALES_STAGE_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {isBn ? SALES_STAGE_META[s].labelBn : SALES_STAGE_META[s].labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "প্রতিনিধি" : "Assignee"}</Label>
                <select
                  value={newPlanAssignee}
                  onChange={(e) => setNewPlanAssignee(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  <option value="">{isBn ? "ডিলের মালিক" : "Deal Owner (Default)"}</option>
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>{isBn ? "নোট" : "Notes"}</Label>
              <Input
                value={newPlanNotes}
                onChange={(e) => setNewPlanNotes(e.target.value)}
              />
            </div>
            {createErr ? (
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {createErr}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowNewModal(false)}>
                {isBn ? "বাতিল" : "Cancel"}
              </Button>
              <Button type="submit" disabled={creatingPlan}>
                {creatingPlan ? "..." : isBn ? "সংরক্ষণ করুন" : "Create Follow-up"}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        open={Boolean(activeAction)}
        onClose={() => setActiveAction(null)}
        title={
          activeAction
            ? activeAction.mode === "complete"
              ? isBn
                ? "ফলো-আপ সম্পন্ন ও কল লগ"
                : "Complete Follow-up & Log Call"
              : activeAction.mode === "reschedule"
                ? copy.reschedule
                : activeAction.mode === "edit"
                  ? isBn
                    ? "ফলো-আপ সম্পাদনা"
                    : "Edit Follow-up"
                  : activeAction.mode === "reassign"
                    ? copy.reassign
                    : isBn
                      ? "ফলো-আপ বাতিল"
                      : "Cancel Follow-up"
            : ""
        }
        subtitle={
          activeAction
            ? `${activeAction.row.title} · ${activeAction.row.institutionName}`
            : undefined
        }
        size="md"
      >
        {activeAction ? (
          <form onSubmit={submitModal} className="space-y-3">
            {activeAction.mode === "complete" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>{isBn ? "মাধ্যম *" : "Contact Method *"}</Label>
                    <select
                      value={completeMethod}
                      onChange={(e) => setCompleteMethod(e.target.value as ContactMethod)}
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
                      value={completeOutcome}
                      onChange={(e) => setCompleteOutcome(e.target.value as ContactOutcome)}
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
                  <Label>{isBn ? "আলোচনার সারসংক্ষেপ *" : "Activity Notes *"}</Label>
                  <textarea
                    required
                    rows={3}
                    placeholder={isBn ? "যোগাযোগের ফলাফল লিখুন..." : "Summary of call or meeting..."}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    className="w-full rounded-md border border-slate-300 p-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label>{isBn ? "পরবর্তী ফলো-আপ (ঐচ্ছিক)" : "Schedule Next Follow-up (Optional)"}</Label>
                  <Input
                    type="datetime-local"
                    value={completeNextDt}
                    onChange={(e) => setCompleteNextDt(e.target.value)}
                  />
                </div>
              </>
            ) : null}

            {activeAction.mode === "reschedule" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>New Due Date &amp; Time (Asia/Dhaka) *</Label>
                  <Input
                    type="datetime-local"
                    required
                    value={inputDt}
                    onChange={(e) => setInputDt(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Reason *</Label>
                  <Input
                    required
                    placeholder="Why was this rescheduled?"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {activeAction.mode === "cancel" ? (
              <div className="space-y-1">
                <Label>Cancellation Reason *</Label>
                <Input
                  required
                  placeholder="Reason (min 5 characters)..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                />
              </div>
            ) : null}

            {activeAction.mode === "edit" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Title *</Label>
                  <Input
                    required
                    value={inputTitle}
                    onChange={(e) => setInputTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Notes</Label>
                  <Input
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {activeAction.mode === "reassign" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Assign To *</Label>
                  <select
                    value={inputUserId}
                    onChange={(e) => setInputUserId(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    {assignableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Note</Label>
                  <Input
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {modalErr ? (
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {modalErr}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setActiveAction(null)}
              >
                {isBn ? "বাতিল" : "Close"}
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? "..." : isBn ? "সংরক্ষণ করুন" : "Save"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Card>
        <CardContent className="space-y-4 pt-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pushQuery(filters.bucket, 1);
            }}
            className="grid gap-3 md:grid-cols-5"
          >
            <Input
              placeholder={copy.filtersSearchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল ধাপ" : "All Stages"}</option>
              {SALES_STAGE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {isBn ? SALES_STAGE_META[s].labelBn : SALES_STAGE_META[s].labelEn}
                </option>
              ))}
            </select>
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
            </select>
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">{isBn ? "সকল প্রতিনিধি" : "All Assignees"}</option>
              <option value="me">{isBn ? "আমার কাজসমূহ" : "My Tasks"}</option>
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm">
              {isBn ? "খুঁজুন" : "Filter"}
            </Button>
          </form>

          {/* Mobile Followup Cards */}
          <div className="space-y-3 md:hidden">
            {data.items.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                {copy.noRecords}
              </p>
            ) : (
              data.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      EIIN {item.eiin}
                    </Badge>
                    <TaskStatusBadge status={item.derivedStatus} locale={locale} />
                  </div>
                  <p className="mt-2 font-bold text-slate-900">{item.title}</p>
                  <Link
                    href={
                      (item.salesRecordId
                        ? `/sales/${item.salesRecordId}`
                        : `/institutions/${item.institutionId}`) as Route
                    }
                    className="text-xs font-medium text-sky-700 hover:underline"
                  >
                    {item.institutionName}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {item.thana}, {item.district} · {item.assigneeName ?? "—"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <StageBadge stage={item.stage} locale={locale} />
                    <PriorityBadge priority={item.priority} locale={locale} />
                  </div>
                  <p className="mt-2 text-xs font-medium text-slate-700">
                    {isBn ? "নির্ধারিত সময়" : "Due"}: {formatDhakaDateTime(item.dueDate, locale)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
                    {canManageActionPlans && item.taskStatus === "PENDING" && item.salesRecordId ? (
                      <Button
                        type="button"
                        size="sm"
                        className="flex-1"
                        onClick={() => {
                          setModalErr(null);
                          setCompleteMethod("PHONE");
                          setCompleteOutcome("CONNECTED_INTERESTED");
                          setInputText("");
                          setCompleteNextDt("");
                          setActiveAction({ mode: "complete", row: item });
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isBn ? "সম্পন্ন" : "Complete"}
                      </Button>
                    ) : item.salesRecordId ? (
                      <Button asChild size="sm" variant="outline" className="flex-1">
                        <Link href={`/sales/${item.salesRecordId}` as Route}>
                          <Phone className="h-3.5 w-3.5" />
                          {isBn ? "যোগাযোগ লগ" : "Log Call"}
                        </Link>
                      </Button>
                    ) : null}
                    {canManageActionPlans && item.taskStatus === "PENDING" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setModalErr(null);
                          setInputDt("");
                          setInputText("");
                          setActiveAction({ mode: "reschedule", row: item });
                        }}
                      >
                        {copy.reschedule}
                      </Button>
                    ) : null}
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
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      {copy.noRecords}
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="py-3 pr-4 align-top">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

