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
  StageBadge,
  TaskStatusBadge,
} from "@/components/crm/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatDhakaDateTime,
  PRIORITY_CONFIG,
  SALES_STAGE_META,
  SALES_STAGE_ORDER,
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
    mode: "reschedule" | "edit" | "cancel" | "reassign";
    row: FollowupRow;
  } | null>(null);
  const [inputDt, setInputDt] = useState("");
  const [inputText, setInputText] = useState("");
  const [inputTitle, setInputTitle] = useState("");
  const [inputUserId, setInputUserId] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalErr, setModalErr] = useState<string | null>(null);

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
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {copy.followupsTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{copy.followupsDesc}</p>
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

      {activeAction ? (
        <Card className="border-sky-300 bg-sky-50/40">
          <CardContent className="pt-5">
            <form onSubmit={submitModal} className="space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                {activeAction.mode.toUpperCase()}: {activeAction.row.title} (
                {activeAction.row.institutionName})
              </p>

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
                <p className="text-xs text-rose-700">{modalErr}</p>
              ) : null}

              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? "..." : "Save"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setActiveAction(null)}
                >
                  Close
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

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
                    {item.salesRecordId ? (
                      <Button asChild size="sm" variant="outline" className="flex-1">
                        <Link href={`/sales/${item.salesRecordId}` as Route}>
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

