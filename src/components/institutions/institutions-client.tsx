"use client";

import type { Route } from "next";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  SlidersHorizontal,
  UserPlus,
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
  formatNumberLocale,
  getBanbeisLabel,
  getDivisionLabel,
  getInstituteTypeLabel,
  getMpoLabel,
  INSTITUTE_TYPE_ORDER,
  PRIORITY_CONFIG,
  type PriorityLevel,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface InstitutionListRow {
  id: string;
  eiin: string;
  name: string;
  nameBn: string | null;
  instituteType: string;
  educationLevel: string;
  division: string;
  district: string;
  thana: string;
  officialEmail: string | null;
  managementType?: string | null;
  isMpo: string;
  areaStatus?: string | null;
  priority: PriorityLevel | null;
  assignedToUserId: string | null;
  assignedToName: string | null;
  assignedTeamName: string | null;
  activeDealId: string | null;
  currentStage: SalesStage | null;
  saleStatus: SaleStatus | null;
  primaryContact: {
    fullName: string;
    rawPhone: string | null;
    rawWhatsapp: string | null;
  } | null;
  mapUrl: string;
}

interface InstitutionsClientProps {
  locale: AppLocale;
  canCreateInstitution: boolean;
  canUpdateInst?: boolean;
  canAssignInst?: boolean;
  canManageContacts?: boolean;
  canManageSales: boolean;
  data: {
    items: InstitutionListRow[];
    totalCount: number;
    page: number;
    pageSize: number;
    totalPages: number;
    divisions: string[];
    districts: string[];
    thanas: string[];
  };
  filters: {
    search: string;
    instituteType: string;
    division: string;
    district: string;
    thana: string;
    isMpo: string;
    priority: string;
    assignedTo: string;
    hasDeal: string;
  };
  assignableUsers: Array<{ id: string; name: string }>;
}

export function InstitutionsClient({
  locale,
  canCreateInstitution,
  canUpdateInst = false,
  canAssignInst = false,
  canManageContacts = false,
  canManageSales,
  data,
  filters,
  assignableUsers,
}: InstitutionsClientProps) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const [rows, setRows] = useState<InstitutionListRow[]>(data.items);
  useEffect(() => {
    setRows(data.items);
  }, [data.items]);

  const [search, setSearch] = useState(filters.search);
  const [instituteType, setInstituteType] = useState(filters.instituteType);
  const [division, setDivision] = useState(filters.division);
  const [district, setDistrict] = useState(filters.district);
  const [thana, setThana] = useState(filters.thana);
  const [isMpo, setIsMpo] = useState(filters.isMpo);
  const [priority, setPriority] = useState(filters.priority);
  const [assignedTo, setAssignedTo] = useState(filters.assignedTo);
  const [hasDeal, setHasDeal] = useState(filters.hasDeal);

  const [districtOptions, setDistrictOptions] = useState<string[]>(data.districts);
  const [thanaOptions, setThanaOptions] = useState<string[]>(data.thanas);
  const [loadingGeo, setLoadingGeo] = useState(false);

  async function refreshGeoOptions(nextDivision: string, nextDistrict: string) {
    setLoadingGeo(true);
    try {
      const sp = new URLSearchParams();
      if (nextDivision) sp.set("division", nextDivision);
      if (nextDistrict) sp.set("district", nextDistrict);
      const res = await fetch(`/api/institutions/geo?${sp.toString()}`);
      if (!res.ok) return;
      const json = (await res.json()) as {
        districts?: string[];
        thanas?: string[];
      };
      if (json.districts) setDistrictOptions(json.districts);
      if (json.thanas) setThanaOptions(json.thanas);
    } finally {
      setLoadingGeo(false);
    }
  }

  const [startingDealId, setStartingDealId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [eiin, setEiin] = useState("");
  const [instName, setInstName] = useState("");
  const [instNameBn, setInstNameBn] = useState("");
  const [newType, setNewType] = useState("SCHOOL");
  const [eduLevel, setEduLevel] = useState("Secondary");
  const [newDiv, setNewDiv] = useState("Dhaka");
  const [newDist, setNewDist] = useState("");
  const [newThana, setNewThana] = useState("");

  // Quick Manage Modal State
  const [manageRow, setManageRow] = useState<InstitutionListRow | null>(null);
  const [manageTab, setManageTab] = useState<"meta" | "contact">("meta");
  const [quickPriority, setQuickPriority] = useState("");
  const [quickNameBn, setQuickNameBn] = useState("");
  const [quickNotes, setQuickNotes] = useState("");
  const [quickAssignee, setQuickAssignee] = useState("");
  const [contactFullName, setContactFullName] = useState("");
  const [contactDesig, setContactDesig] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactWa, setContactWa] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPrimary, setContactPrimary] = useState(true);
  const [savingManage, setSavingManage] = useState(false);
  const [manageFeedback, setManageFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function openQuickManage(row: InstitutionListRow, defaultTab: "meta" | "contact" = "meta") {
    setManageRow(row);
    setManageTab(defaultTab);
    setQuickPriority(row.priority ?? "");
    setQuickNameBn(row.nameBn ?? "");
    setQuickNotes("");
    setQuickAssignee(row.assignedToUserId ?? "");
    setContactFullName("");
    setContactDesig("");
    setContactPhone("");
    setContactWa("");
    setContactEmail("");
    setContactPrimary(!row.primaryContact);
    setManageFeedback(null);

    // Fetch latest CRM notes silently so edit doesn't blank out existing notes
    void fetch(`/api/institutions/${row.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { institution?: { crmNotes?: string | null } } | null) => {
        if (json?.institution?.crmNotes !== undefined) {
          setQuickNotes(json.institution.crmNotes ?? "");
        }
      })
      .catch(() => undefined);
  }

  async function submitQuickMeta(e: FormEvent) {
    e.preventDefault();
    if (!manageRow) return;
    setSavingManage(true);
    setManageFeedback(null);
    try {
      const ops: Promise<Response>[] = [];
      if (canUpdateInst) {
        ops.push(
          fetch(`/api/institutions/${manageRow.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              priority: quickPriority ? (quickPriority as PriorityLevel) : null,
              nameBn: quickNameBn.trim() || null,
              crmNotes: quickNotes.trim() || null,
            }),
          })
        );
      }
      if (canAssignInst && quickAssignee !== (manageRow.assignedToUserId ?? "")) {
        ops.push(
          fetch(`/api/institutions/${manageRow.id}/assign`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              assignedToUserId: quickAssignee || null,
              syncActiveDeal: true,
            }),
          })
        );
      }

      const responses = await Promise.all(ops);
      for (const r of responses) {
        if (!r.ok) {
          const errJson = (await r.json().catch(() => null)) as { error?: string } | null;
          setManageFeedback({
            type: "err",
            text: errJson?.error ?? (isBn ? "আপডেট ব্যর্থ হয়েছে" : "Update failed"),
          });
          return;
        }
      }

      const assigneeObj = assignableUsers.find((u) => u.id === quickAssignee);
      const nextPriority = quickPriority ? (quickPriority as PriorityLevel) : null;
      const nextNameBn = quickNameBn.trim() || null;

      setRows((prev) =>
        prev.map((item) =>
          item.id === manageRow.id
            ? {
                ...item,
                priority: canUpdateInst ? nextPriority : item.priority,
                nameBn: canUpdateInst ? nextNameBn : item.nameBn,
                assignedToUserId: canAssignInst ? quickAssignee || null : item.assignedToUserId,
                assignedToName: canAssignInst
                  ? assigneeObj?.name ?? null
                  : item.assignedToName,
              }
            : item
        )
      );
      setManageFeedback({
        type: "ok",
        text: isBn ? "প্রতিষ্ঠানের তথ্য সংরক্ষিত হয়েছে।" : "Institution updated successfully.",
      });
      router.refresh();
    } finally {
      setSavingManage(false);
    }
  }

  async function submitQuickContact(e: FormEvent) {
    e.preventDefault();
    if (!manageRow) return;
    setSavingManage(true);
    setManageFeedback(null);
    try {
      const res = await fetch(`/api/institutions/${manageRow.id}/contacts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: contactFullName,
          designation: contactDesig.trim() || null,
          rawPhone: contactPhone.trim() || null,
          rawWhatsapp: contactWa.trim() || null,
          email: contactEmail.trim() || null,
          isPrimary: contactPrimary,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        contact?: {
          fullName: string;
          normalizedPhone?: string | null;
          rawPhone?: string | null;
          normalizedWhatsapp?: string | null;
          rawWhatsapp?: string | null;
          isPrimary?: boolean;
        };
      } | null;

      if (!res.ok || !json?.contact) {
        setManageFeedback({
          type: "err",
          text: json?.error ?? (isBn ? "যোগাযোগ যোগ করা যায়নি" : "Failed to add contact"),
        });
        return;
      }

      const added = json.contact;
      setRows((prev) =>
        prev.map((item) =>
          item.id === manageRow.id && (!item.primaryContact || contactPrimary)
            ? {
                ...item,
                primaryContact: {
                  fullName: added.fullName,
                  rawPhone: added.normalizedPhone ?? added.rawPhone ?? null,
                  rawWhatsapp: added.normalizedWhatsapp ?? added.rawWhatsapp ?? null,
                },
              }
            : item
        )
      );

      setContactFullName("");
      setContactDesig("");
      setContactPhone("");
      setContactWa("");
      setContactEmail("");
      setManageFeedback({
        type: "ok",
        text: isBn ? "যোগাযোগ যোগ করা হয়েছে।" : "Contact saved.",
      });
      router.refresh();
    } finally {
      setSavingManage(false);
    }
  }

  function navigateWithFilters(nextPage = 1, overrides?: Partial<typeof filters>) {
    const merged = {
      search,
      instituteType,
      division,
      district,
      thana,
      isMpo,
      priority,
      assignedTo,
      hasDeal,
      ...overrides,
    };
    const sp = new URLSearchParams();
    if (merged.search.trim()) sp.set("search", merged.search.trim());
    if (merged.instituteType) sp.set("instituteType", merged.instituteType);
    if (merged.division) sp.set("division", merged.division);
    if (merged.district.trim()) sp.set("district", merged.district.trim());
    if (merged.thana.trim()) sp.set("thana", merged.thana.trim());
    if (merged.isMpo) sp.set("isMpo", merged.isMpo);
    if (merged.priority) sp.set("priority", merged.priority);
    if (merged.assignedTo) sp.set("assignedTo", merged.assignedTo);
    if (merged.hasDeal) sp.set("hasDeal", merged.hasDeal);
    if (nextPage > 1) sp.set("page", String(nextPage));

    const qs = sp.toString();
    router.push((qs ? `/institutions?${qs}` : "/institutions") as Route);
  }

  async function handleStartDeal(institutionId: string) {
    setStartingDealId(institutionId);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institutionId }),
      });
      const json = (await res.json().catch(() => null)) as {
        deal?: { id: string };
      } | null;
      if (res.ok && json?.deal?.id) {
        router.push(`/sales/${json.deal.id}` as Route);
        return;
      }
      router.refresh();
    } finally {
      setStartingDealId(null);
    }
  }

  async function handleCreateInstitution(e: FormEvent) {
    e.preventDefault();
    setCreateErr(null);
    setCreating(true);
    try {
      const res = await fetch("/api/institutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eiin,
          name: instName,
          nameBn: instNameBn.trim() || null,
          instituteType: newType,
          educationLevel: eduLevel,
          division: newDiv,
          district: newDist,
          thana: newThana,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        institution?: { id: string };
      } | null;
      if (!res.ok || !json?.institution) {
        setCreateErr(json?.error ?? "Failed to create institution");
        return;
      }
      setShowCreateModal(false);
      router.push(`/institutions/${json.institution.id}` as Route);
    } catch {
      setCreateErr("Network error");
    } finally {
      setCreating(false);
    }
  }

  const columns = useMemo<ColumnDef<InstitutionListRow>[]>(
    () => [
      {
        header: isBn ? "EIIN ও প্রতিষ্ঠান" : "EIIN & Institution",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="font-mono text-[11px]">
                  {item.eiin}
                </Badge>
                <Badge variant="secondary" className="text-[10px]">
                  {getInstituteTypeLabel(item.instituteType, locale)}
                </Badge>
                <Badge variant="outline" className="text-[10px] text-slate-600">
                  {getMpoLabel(item.isMpo, locale)}
                </Badge>
              </div>
              <Link
                href={`/institutions/${item.id}` as Route}
                className="mt-1 block font-semibold text-slate-900 hover:underline"
              >
                {item.name}
              </Link>
              <span className="text-xs text-slate-500">
                {item.nameBn ? `${item.nameBn} · ` : ""}
                {getBanbeisLabel(item.educationLevel, locale)}
              </span>
            </div>
          );
        },
      },
      {
        header: isBn ? "অবস্থান" : "Location",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="text-xs text-slate-700">
              <div>
                {item.thana}, {item.district}
              </div>
              <div className="text-slate-500">
                {getDivisionLabel(item.division, locale)}
              </div>
              <a
                href={item.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline"
              >
                <MapPin className="h-3 w-3" /> {isBn ? "গুগল ম্যাপ" : "Maps"}
              </a>
            </div>
          );
        },
      },
      {
        header: isBn ? "অগ্রাধিকার" : "Priority",
        cell: ({ row }) => (
          <PriorityBadge priority={row.original.priority} locale={locale} />
        ),
      },
      {
        header: isBn ? "পাইপলাইন" : "Sales Pipeline",
        cell: ({ row }) => {
          const item = row.original;
          if (!item.activeDealId || !item.currentStage || !item.saleStatus) {
            return (
              <span className="text-xs text-slate-400">
                {isBn ? "কোনো ডিল নেই" : "No active deal"}
              </span>
            );
          }
          return (
            <div className="space-y-1">
              <div>
                <StageBadge stage={item.currentStage} locale={locale} />
              </div>
              <div>
                <SaleStatusBadge status={item.saleStatus} locale={locale} />
              </div>
            </div>
          );
        },
      },
      {
        header: isBn ? "যোগাযোগ ও দায়িত্ব" : "Contact & Assignee",
        cell: ({ row }) => {
          const item = row.original;
          const phone = item.primaryContact?.rawPhone;
          const wa = item.primaryContact?.rawWhatsapp ?? phone;
          const waDigits = wa ? wa.replace(/[^0-9]/g, "") : "";
          return (
            <div className="space-y-1 text-xs">
              <div className="font-medium text-slate-800">
                {item.assignedToName ?? (
                  <span className="text-slate-400">
                    {isBn ? "অনির্ধারিত" : "Unassigned"}
                  </span>
                )}
              </div>
              {item.primaryContact ? (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  <span>{item.primaryContact.fullName}</span>
                  {phone ? (
                    <a
                      href={`tel:${phone}`}
                      className="inline-flex items-center gap-0.5 text-sky-700 hover:underline"
                    >
                      <Phone className="h-3 w-3" /> {phone}
                    </a>
                  ) : null}
                  {waDigits.length >= 10 ? (
                    <a
                      href={`https://wa.me/${waDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline"
                    >
                      <MessageCircle className="h-3 w-3" /> WA
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        header: isBn ? "কার্যক্রম" : "Actions",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="flex flex-wrap justify-end gap-1.5">
              {(canUpdateInst || canAssignInst || canManageContacts) ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openQuickManage(item, "meta")}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {isBn ? "দ্রুত পরিচালনা" : "Quick Manage"}
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href={`/institutions/${item.id}` as Route}>
                  <ExternalLink className="h-3.5 w-3.5" />
                  {copy.viewDetails}
                </Link>
              </Button>
              {item.activeDealId ? (
                <Button asChild size="sm">
                  <Link href={`/sales/${item.activeDealId}` as Route}>
                    {isBn ? "ডিল খুলুন" : "Deal"}
                  </Link>
                </Button>
              ) : canManageSales ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={startingDealId === item.id}
                  onClick={() => void handleStartDeal(item.id)}
                >
                  {startingDealId === item.id ? "..." : copy.startDeal}
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
  // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, isBn, canManageSales, canUpdateInst, canAssignInst, canManageContacts, startingDealId]
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: data.totalPages,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            {copy.institutionsTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {copy.institutionsDesc} ({formatNumberLocale(data.totalCount, locale)}{" "}
            {isBn ? "টি প্রতিষ্ঠান" : "institutions"})
          </p>
        </div>
        {canCreateInstitution ? (
          <Button type="button" onClick={() => setShowCreateModal(true)}>
            <Plus className="h-4 w-4" />
            {isBn ? "নতুন প্রতিষ্ঠান যোগ করুন" : "Add Institution"}
          </Button>
        ) : null}
      </div>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title={isBn ? "নতুন প্রতিষ্ঠান তৈরি করুন" : "Register Institution"}
        subtitle={
          isBn
            ? "ব্যানবেইস ডিরেক্টরির বাইরে নতুন শিক্ষা প্রতিষ্ঠান যোগ করুন"
            : "Register an educational institution outside the BANBEIS baseline"
        }
        size="lg"
      >
        <form onSubmit={handleCreateInstitution} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>EIIN *</Label>
            <Input
              required
              autoFocus
              placeholder="108123"
              value={eiin}
              onChange={(e) => setEiin(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{isBn ? "প্রতিষ্ঠানের ধরন *" : "Type *"}</Label>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="MADRASHA">MADRASHA</option>
              <option value="SCHOOL">SCHOOL</option>
              <option value="COLLEGE">COLLEGE</option>
              <option value="SCHOOL_AND_COLLEGE">SCHOOL_AND_COLLEGE</option>
              <option value="OTHER">OTHER</option>
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>{isBn ? "ইংরেজি নাম *" : "Institution Name (EN) *"}</Label>
            <Input
              required
              value={instName}
              onChange={(e) => setInstName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{isBn ? "বাংলা নাম" : "Bangla Name"}</Label>
            <Input
              value={instNameBn}
              onChange={(e) => setInstNameBn(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{isBn ? "শিক্ষার স্তর *" : "Level *"}</Label>
            <Input
              required
              value={eduLevel}
              onChange={(e) => setEduLevel(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{isBn ? "বিভাগ *" : "Division *"}</Label>
            <Input
              required
              value={newDiv}
              onChange={(e) => setNewDiv(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{isBn ? "জেলা *" : "District *"}</Label>
            <Input
              required
              value={newDist}
              onChange={(e) => setNewDist(e.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>{isBn ? "উপজেলা / থানা *" : "Upazila/Thana *"}</Label>
            <Input
              required
              value={newThana}
              onChange={(e) => setNewThana(e.target.value)}
            />
          </div>
          {createErr ? (
            <p className="sm:col-span-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createErr}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowCreateModal(false)}
            >
              {isBn ? "বাতিল" : "Cancel"}
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "..." : isBn ? "সংরক্ষণ করুন" : "Save Institution"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(manageRow)}
        onClose={() => setManageRow(null)}
        title={manageRow ? manageRow.name : ""}
        subtitle={
          manageRow
            ? `EIIN ${manageRow.eiin} · ${manageRow.thana}, ${manageRow.district}`
            : undefined
        }
        size="lg"
      >
        {manageRow ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              {(canUpdateInst || canAssignInst) ? (
                <Button
                  type="button"
                  size="sm"
                  variant={manageTab === "meta" ? "default" : "outline"}
                  onClick={() => {
                    setManageFeedback(null);
                    setManageTab("meta");
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {isBn ? "অগ্রাধিকার ও দায়িত্ব" : "Priority & Assign"}
                </Button>
              ) : null}
              {canManageContacts ? (
                <Button
                  type="button"
                  size="sm"
                  variant={manageTab === "contact" ? "default" : "outline"}
                  onClick={() => {
                    setManageFeedback(null);
                    setManageTab("contact");
                  }}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isBn ? "যোগাযোগ যোগ" : "Add Contact"}
                </Button>
              ) : null}
              <div className="ml-auto flex gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href={`/institutions/${manageRow.id}` as Route}>
                    <ExternalLink className="h-3.5 w-3.5" />
                    {copy.viewDetails}
                  </Link>
                </Button>
                {manageRow.activeDealId ? (
                  <Button asChild size="sm">
                    <Link href={`/sales/${manageRow.activeDealId}` as Route}>
                      {isBn ? "ডিল খুলুন" : "Open Deal"}
                    </Link>
                  </Button>
                ) : canManageSales ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={startingDealId === manageRow.id}
                    onClick={() => void handleStartDeal(manageRow.id)}
                  >
                    {startingDealId === manageRow.id ? "..." : copy.startDeal}
                  </Button>
                ) : null}
              </div>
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

            {manageTab === "meta" && (canUpdateInst || canAssignInst) ? (
              <form onSubmit={submitQuickMeta} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  {canUpdateInst ? (
                    <div className="space-y-1">
                      <Label>{isBn ? "অগ্রাধিকার" : "Priority"}</Label>
                      <select
                        value={quickPriority}
                        onChange={(e) => setQuickPriority(e.target.value)}
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      >
                        <option value="">{isBn ? "নির্ধারিত নয়" : "Unset"}</option>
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
                    </div>
                  ) : null}
                  {canAssignInst ? (
                    <div className="space-y-1">
                      <Label>{isBn ? "বিক্রয় প্রতিনিধি" : "Assigned Salesperson"}</Label>
                      <select
                        value={quickAssignee}
                        onChange={(e) => setQuickAssignee(e.target.value)}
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
                {canUpdateInst ? (
                  <>
                    <div className="space-y-1">
                      <Label>{isBn ? "বাংলা নাম" : "Bangla Name"}</Label>
                      <Input
                        value={quickNameBn}
                        onChange={(e) => setQuickNameBn(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>{isBn ? "সিআরএম নোট" : "CRM Notes"}</Label>
                      <textarea
                        rows={3}
                        value={quickNotes}
                        onChange={(e) => setQuickNotes(e.target.value)}
                        className="w-full rounded-md border border-slate-300 p-2 text-sm"
                      />
                    </div>
                  </>
                ) : null}
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setManageRow(null)}>
                    {isBn ? "বন্ধ করুন" : "Close"}
                  </Button>
                  <Button type="submit" disabled={savingManage}>
                    {savingManage ? "..." : isBn ? "সংরক্ষণ করুন" : "Save Changes"}
                  </Button>
                </div>
              </form>
            ) : null}

            {manageTab === "contact" && canManageContacts ? (
              <form onSubmit={submitQuickContact} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>{isBn ? "নাম *" : "Full Name *"}</Label>
                    <Input
                      required
                      value={contactFullName}
                      onChange={(e) => setContactFullName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{isBn ? "পদবি" : "Designation"}</Label>
                    <Input
                      placeholder={isBn ? "অধ্যক্ষ / প্রধান শিক্ষক" : "Principal / Super"}
                      value={contactDesig}
                      onChange={(e) => setContactDesig(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{isBn ? "ফোন নম্বর" : "Phone"}</Label>
                    <Input
                      placeholder="017XXXXXXXX"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>WhatsApp</Label>
                    <Input
                      placeholder="017XXXXXXXX"
                      value={contactWa}
                      onChange={(e) => setContactWa(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label>{isBn ? "ইমেইল" : "Email"}</Label>
                    <Input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={contactPrimary}
                    onChange={(e) => setContactPrimary(e.target.checked)}
                  />
                  {isBn ? "প্রধান যোগাযোগ হিসেবে নির্ধারণ করুন" : "Set as primary contact"}
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setManageRow(null)}>
                    {isBn ? "বন্ধ করুন" : "Close"}
                  </Button>
                  <Button type="submit" disabled={savingManage}>
                    {savingManage ? "..." : isBn ? "যোগাযোগ যোগ করুন" : "Save Contact"}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Card>
        <CardContent className="space-y-4 pt-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateWithFilters(1);
            }}
            className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5"
          >
            <Input
              placeholder={copy.filtersSearchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              value={instituteType}
              onChange={(e) => setInstituteType(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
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
              onChange={(e) => {
                const nextDiv = e.target.value;
                setDivision(nextDiv);
                setDistrict("");
                setThana("");
                void refreshGeoOptions(nextDiv, "");
              }}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="">{isBn ? "সকল বিভাগ" : "All Divisions"}</option>
              {data.divisions.map((d) => (
                <option key={d} value={d}>
                  {getDivisionLabel(d, locale)}
                </option>
              ))}
            </select>
            <select
              value={district}
              disabled={loadingGeo}
              onChange={(e) => {
                const nextDist = e.target.value;
                setDistrict(nextDist);
                setThana("");
                void refreshGeoOptions(division, nextDist);
              }}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm disabled:opacity-60"
            >
              <option value="">{isBn ? "সকল জেলা" : "All Districts"}</option>
              {districtOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={thana}
              disabled={loadingGeo}
              onChange={(e) => setThana(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm disabled:opacity-60"
            >
              <option value="">{isBn ? "সকল উপজেলা / থানা" : "All Upazilas / Thanas"}</option>
              {thanaOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={isMpo}
              onChange={(e) => setIsMpo(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="">{isBn ? "সকল এমপিও অবস্থা" : "All MPO Status"}</option>
              <option value="YES">{getMpoLabel("YES", locale)}</option>
              <option value="NO">{getMpoLabel("NO", locale)}</option>
              <option value="NOT_APPLICABLE">{getMpoLabel("NOT_APPLICABLE", locale)}</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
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
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="">{isBn ? "সকল প্রতিনিধি" : "All Salespeople"}</option>
              <option value="me">{isBn ? "আমার নির্ধারিত" : "Assigned to me"}</option>
              <option value="unassigned">{isBn ? "অনির্ধারিত" : "Unassigned"}</option>
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={hasDeal}
              onChange={(e) => setHasDeal(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="">{isBn ? "সকল রেকর্ড" : "All Deal States"}</option>
              <option value="true">{isBn ? "সক্রিয় ডিল আছে" : "In Pipeline"}</option>
              <option value="false">{isBn ? "পাইপলাইনে নেই" : "Not in Pipeline"}</option>
            </select>
            <div className="flex gap-2">
              <Button type="submit" size="sm" className="flex-1 sm:flex-none">
                {isBn ? "খুঁজুন" : "Filter"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setInstituteType("");
                  setDivision("");
                  setDistrict("");
                  setThana("");
                  setIsMpo("");
                  setPriority("");
                  setAssignedTo("");
                  setHasDeal("");
                  void refreshGeoOptions("", "");
                  router.push("/institutions");
                }}
              >
                {copy.clearFilters}
              </Button>
            </div>
          </form>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                {copy.noRecords}
              </p>
            ) : (
              rows.map((item) => {
                const phone = item.primaryContact?.rawPhone;
                const wa = item.primaryContact?.rawWhatsapp ?? phone;
                const waDigits = wa ? wa.replace(/[^0-9]/g, "") : "";
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          EIIN {item.eiin}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {getInstituteTypeLabel(item.instituteType, locale)}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {getMpoLabel(item.isMpo, locale)}
                        </Badge>
                      </div>
                      <PriorityBadge priority={item.priority} locale={locale} />
                    </div>

                    <Link
                      href={`/institutions/${item.id}` as Route}
                      className="mt-2 block text-base font-bold text-slate-900 hover:underline"
                    >
                      {item.name}
                    </Link>
                    {item.nameBn ? (
                      <p className="text-xs text-slate-600">{item.nameBn}</p>
                    ) : null}

                    <p className="mt-1 text-xs text-slate-500">
                      {item.thana}, {item.district}, {getDivisionLabel(item.division, locale)} ·{" "}
                      {getBanbeisLabel(item.educationLevel, locale)}
                    </p>

                    {item.activeDealId && item.currentStage && item.saleStatus ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <StageBadge stage={item.currentStage} locale={locale} />
                        <SaleStatusBadge status={item.saleStatus} locale={locale} />
                      </div>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      {(canUpdateInst || canAssignInst || canManageContacts) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openQuickManage(item, "meta")}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          {isBn ? "পরিচালনা" : "Manage"}
                        </Button>
                      ) : null}
                      <Button asChild size="sm" variant="outline" className="flex-1">
                        <Link href={`/institutions/${item.id}` as Route}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          {copy.viewDetails}
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <a href={item.mapUrl} target="_blank" rel="noopener noreferrer">
                          <MapPin className="h-3.5 w-3.5" />
                          {isBn ? "ম্যাপ" : "Map"}
                        </a>
                      </Button>
                      {phone ? (
                        <Button asChild size="sm" variant="outline">
                          <a href={`tel:${phone}`}>
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      ) : null}
                      {waDigits.length >= 10 ? (
                        <Button asChild size="sm" variant="outline">
                          <a
                            href={`https://wa.me/${waDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-700" />
                          </a>
                        </Button>
                      ) : null}
                      {item.activeDealId ? (
                        <Button asChild size="sm" className="flex-1">
                          <Link href={`/sales/${item.activeDealId}` as Route}>
                            {isBn ? "ডিল খুলুন" : "Deal"}
                          </Link>
                        </Button>
                      ) : canManageSales ? (
                        <Button
                          type="button"
                          size="sm"
                          className="flex-1"
                          disabled={startingDealId === item.id}
                          onClick={() => void handleStartDeal(item.id)}
                        >
                          {startingDealId === item.id ? "..." : copy.startDeal}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })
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
                    {hg.headers.map((header) => (
                      <th key={header.id} className="py-2.5 pr-4">
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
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
                      className="py-10 text-center text-sm text-slate-500"
                    >
                      {copy.noRecords}
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="py-3 pr-4 align-top">
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span>
              {isBn
                ? `পৃষ্ঠা ${formatNumberLocale(data.page, "bn")} / ${formatNumberLocale(data.totalPages, "bn")} (${formatNumberLocale(data.totalCount, "bn")} টি রেকর্ড)`
                : `Page ${data.page} of ${data.totalPages} (${data.totalCount.toLocaleString()} records)`}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={data.page <= 1}
                onClick={() => navigateWithFilters(data.page - 1)}
              >
                {isBn ? "পূর্ববর্তী" : "Previous"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={data.page >= data.totalPages}
                onClick={() => navigateWithFilters(data.page + 1)}
              >
                {isBn ? "পরবর্তী" : "Next"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
