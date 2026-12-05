"use client";

import type { Route } from "next";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  PriorityBadge,
  SaleStatusBadge,
  StageBadge,
  TaskStatusBadge,
} from "@/components/crm/status-badges";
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
  CONTACT_METHOD_META,
  CONTACT_OUTCOME_META,
  formatBdtFromPaisa,
  formatDhakaDateTime,
  getBanbeisLabel,
  getDivisionLabel,
  getInstituteTypeLabel,
  getMpoLabel,
  PRIORITY_CONFIG,
  type ContactMethod,
  type ContactOutcome,
  type DerivedTaskStatus,
  type PriorityLevel,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

interface InstitutionDetailProps {
  locale: AppLocale;
  canUpdateInst: boolean;
  canAssignInst: boolean;
  canManageContacts: boolean;
  canManageLocations: boolean;
  canManageSales: boolean;
  detail: {
    institution: {
      id: string;
      eiin: string;
      name: string;
      nameBn: string | null;
      instituteType: string;
      educationLevel: string;
      division: string;
      district: string;
      thana: string;
      postOffice: string | null;
      officialEmail: string | null;
      managementType: string | null;
      isMpo: string;
      priority: PriorityLevel | null;
      assignedToUserId: string | null;
      assignedToName: string | null;
      assignedTeamId: string | null;
      assignedTeamName: string | null;
      crmNotes: string | null;
      mapUrl: string;
    };
    contacts: Array<{
      id: string;
      fullName: string;
      designation: string | null;
      rawPhone: string | null;
      normalizedPhone: string | null;
      rawWhatsapp: string | null;
      normalizedWhatsapp: string | null;
      email: string | null;
      isPrimary: boolean;
      notes: string | null;
    }>;
    locations: Array<{
      id: string;
      latitude: number | null;
      longitude: number | null;
      verifiedMapUrl: string | null;
      addressLine: string | null;
      source: string;
    }>;
    sourceRecords: Array<{
      id: string;
      sourceFileName: string;
      sourceSheetName: string;
      sourceBanner: string | null;
      sourceRowNumber: number;
      sourceSurveyYear: number | null;
      rowChecksum: string;
      rawRowData: Record<string, string | number | boolean | null>;
    }>;
    activeDeal: {
      deal: {
        id: string;
        currentStage: SalesStage;
        saleStatus: SaleStatus;
        lastContactedAt: string | null;
        nextFollowUpAt: string | null;
        finalSaleAmountPaisa: number | null;
      };
      ownerName: string | null;
    } | null;
    activities: Array<{
      id: string;
      stage: SalesStage;
      contactMethod: ContactMethod;
      outcome: ContactOutcome;
      isContactCompleted: boolean;
      stageCompleted: boolean;
      discussionResult: string | null;
      notes: string;
      nextFollowUpAt: string | null;
      activityAt: string;
      performedByName: string;
      resolvedContactName: string | null;
    }>;
    actionPlans: Array<{
      id: string;
      title: string;
      stage: SalesStage;
      dueDate: string;
      derivedStatus: DerivedTaskStatus;
      assigneeName: string;
    }>;
    stageHistory: Array<{
      id: string;
      fromStage: SalesStage | null;
      toStage: SalesStage;
      fromStatus: SaleStatus | null;
      toStatus: SaleStatus;
      reason: string | null;
      changedByName: string;
      createdAt: string;
    }>;
    vouchers: Array<{
      id: string;
      voucherNumber: string;
      approvalStatus: string;
      paymentStatus: string;
      netAmountPaisa: number;
      paidAmountPaisa: number;
    }>;
    payments: Array<{
      id: string;
      amountPaisa: number;
      paymentMethod: string;
      paidAt: string;
    }>;
  };
  assignableUsers: Array<{ id: string; name: string }>;
  assignableTeams: Array<{ id: string; name: string }>;
}

export function InstitutionDetailClient({
  locale,
  canUpdateInst,
  canAssignInst,
  canManageContacts,
  canManageLocations,
  canManageSales,
  detail,
  assignableUsers,
  assignableTeams,
}: InstitutionDetailProps) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";
  const inst = detail.institution;

  const [priority, setPriority] = useState<string>(inst.priority ?? "");
  const [nameBn, setNameBn] = useState(inst.nameBn ?? "");
  const [crmNotes, setCrmNotes] = useState(inst.crmNotes ?? "");
  const [savingMeta, setSavingMeta] = useState(false);

  const [assignedToUserId, setAssignedToUserId] = useState(
    inst.assignedToUserId ?? ""
  );
  const [assignedTeamId, setAssignedTeamId] = useState(
    inst.assignedTeamId ?? ""
  );
  const [savingAssign, setSavingAssign] = useState(false);

  const [contactName, setContactName] = useState("");
  const [contactDesig, setContactDesig] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactWa, setContactWa] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPrimary, setContactPrimary] = useState(false);
  const [savingContact, setSavingContact] = useState(false);

  const primaryLoc = detail.locations[0];
  const [latStr, setLatStr] = useState(
    primaryLoc?.latitude !== null && primaryLoc?.latitude !== undefined
      ? String(primaryLoc.latitude)
      : ""
  );
  const [lngStr, setLngStr] = useState(
    primaryLoc?.longitude !== null && primaryLoc?.longitude !== undefined
      ? String(primaryLoc.longitude)
      : ""
  );
  const [mapUrlInput, setMapUrlInput] = useState(
    primaryLoc?.verifiedMapUrl ?? ""
  );
  const [addressLine, setAddressLine] = useState(primaryLoc?.addressLine ?? "");
  const [savingLocation, setSavingLocation] = useState(false);

  const [startingDeal, setStartingDeal] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function saveMeta(e: FormEvent) {
    e.preventDefault();
    setSavingMeta(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/institutions/${inst.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priority: priority ? (priority as PriorityLevel) : null,
          nameBn: nameBn.trim() || null,
          crmNotes: crmNotes.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Update failed" });
        return;
      }
      setFeedback({ type: "ok", text: "Institution CRM metadata updated." });
      router.refresh();
    } finally {
      setSavingMeta(false);
    }
  }

  async function saveAssignment(e: FormEvent) {
    e.preventDefault();
    setSavingAssign(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/institutions/${inst.id}/assign`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignedToUserId: assignedToUserId || null,
          assignedTeamId: assignedTeamId || null,
          syncActiveDeal: true,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Assignment failed" });
        return;
      }
      setFeedback({ type: "ok", text: "Assignment updated cleanly." });
      router.refresh();
    } finally {
      setSavingAssign(false);
    }
  }

  async function addContact(e: FormEvent) {
    e.preventDefault();
    setSavingContact(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/institutions/${inst.id}/contacts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: contactName,
          designation: contactDesig.trim() || null,
          rawPhone: contactPhone.trim() || null,
          rawWhatsapp: contactWa.trim() || null,
          email: contactEmail.trim() || null,
          isPrimary: contactPrimary,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Failed to add contact" });
        return;
      }
      setContactName("");
      setContactDesig("");
      setContactPhone("");
      setContactWa("");
      setContactEmail("");
      setContactPrimary(false);
      setFeedback({ type: "ok", text: "Contact added." });
      router.refresh();
    } finally {
      setSavingContact(false);
    }
  }

  async function removeContact(contactId: string) {
    await fetch(`/api/institutions/${inst.id}/contacts/${contactId}`, {
      method: "DELETE",
    });
    router.refresh();
  }

  async function saveLocation(e: FormEvent) {
    e.preventDefault();
    setSavingLocation(true);
    setFeedback(null);
    try {
      const lat = latStr.trim() ? Number(latStr.trim()) : null;
      const lng = lngStr.trim() ? Number(lngStr.trim()) : null;
      const res = await fetch(`/api/institutions/${inst.id}/location`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          latitude: lat,
          longitude: lng,
          verifiedMapUrl: mapUrlInput.trim() || null,
          addressLine: addressLine.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Location save failed" });
        return;
      }
      setFeedback({ type: "ok", text: "Location saved." });
      router.refresh();
    } finally {
      setSavingLocation(false);
    }
  }

  async function startDeal() {
    setStartingDeal(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institutionId: inst.id }),
      });
      const json = (await res.json().catch(() => null)) as {
        deal?: { id: string };
        error?: string;
      } | null;
      if (res.ok && json?.deal?.id) {
        router.push(`/sales/${json.deal.id}` as Route);
        return;
      }
      setFeedback({ type: "err", text: json?.error ?? "Could not start deal" });
    } finally {
      setStartingDeal(false);
    }
  }

  const totalNetPaisa = detail.vouchers.reduce((sum, v) => sum + v.netAmountPaisa, 0);
  const totalPaidPaisa = detail.vouchers.reduce((sum, v) => sum + v.paidAmountPaisa, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/institutions"
            className="text-xs font-medium text-slate-600 hover:underline"
          >
            ← {copy.navInstitutions}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono">
              EIIN: {inst.eiin}
            </Badge>
            <Badge variant="secondary">
              {getInstituteTypeLabel(inst.instituteType, locale)}
            </Badge>
            <Badge variant="outline">
              {getMpoLabel(inst.isMpo, locale)}
            </Badge>
            <PriorityBadge priority={inst.priority} locale={locale} />
          </div>
          <h1 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">{inst.name}</h1>
          {inst.nameBn ? (
            <p className="text-sm text-slate-600">{inst.nameBn}</p>
          ) : null}
          <p className="mt-1 text-xs text-slate-500">
            {inst.thana}, {inst.district}, {getDivisionLabel(inst.division, locale)} ·{" "}
            {getBanbeisLabel(inst.educationLevel, locale)}
            {inst.managementType
              ? ` · ${getBanbeisLabel(inst.managementType, locale)}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={inst.mapUrl} target="_blank" rel="noopener noreferrer">
              <MapPin className="h-4 w-4" />
              {isBn ? "গুগল ম্যাপ" : "Open Google Maps"}
            </a>
          </Button>
          {inst.officialEmail ? (
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${inst.officialEmail}`}>
                <Mail className="h-4 w-4" />
                {inst.officialEmail}
              </a>
            </Button>
          ) : null}
          {detail.activeDeal ? (
            <Button asChild size="sm">
              <Link href={`/sales/${detail.activeDeal.deal.id}` as Route}>
                {isBn ? "বিক্রয় ডিল পরিচালনা করুন" : "Manage Active Deal"}
              </Link>
            </Button>
          ) : canManageSales ? (
            <Button type="button" size="sm" disabled={startingDeal} onClick={() => void startDeal()}>
              {startingDeal ? "..." : copy.startDeal}
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <p
          role="alert"
          className={`rounded-md border px-4 py-2 text-xs ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{isBn ? "বিক্রয় প্রোফাইল সারসংক্ষেপ" : "Sales Profile Summary"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {detail.activeDeal ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">{isBn ? "ধাপ" : "Stage"}</span>
                  <StageBadge stage={detail.activeDeal.deal.currentStage} locale={locale} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">{isBn ? "বিক্রয় অবস্থা" : "Sales Status"}</span>
                  <SaleStatusBadge status={detail.activeDeal.deal.saleStatus} locale={locale} />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{isBn ? "প্রতিনিধি" : "Salesperson"}</span>
                  <span className="font-medium text-slate-900">
                    {detail.activeDeal.ownerName ??
                      inst.assignedToName ??
                      (isBn ? "অনির্ধারিত" : "Unassigned")}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{isBn ? "সর্বশেষ যোগাযোগ" : "Last Contact"}</span>
                  <span>{formatDhakaDateTime(detail.activeDeal.deal.lastContactedAt, locale)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{isBn ? "পরবর্তী ফলো-আপ" : "Next Follow-up"}</span>
                  <span>{formatDhakaDateTime(detail.activeDeal.deal.nextFollowUpAt, locale)}</span>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                {isBn
                  ? "এই প্রতিষ্ঠানের কোনো সক্রিয় বিক্রয় ডিল শুরু হয়নি।"
                  : "No active pipeline deal yet."}
              </p>
            )}

            <div className="border-t border-slate-100 pt-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {isBn ? `ভাউচার (${detail.vouchers.length})` : `Vouchers (${detail.vouchers.length})`}
                </span>
                <span className="font-semibold">
                  {formatBdtFromPaisa(totalNetPaisa, locale)}
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">{isBn ? "মোট পরিশোধিত" : "Total Paid"}</span>
                <span className="font-semibold text-emerald-700">
                  {formatBdtFromPaisa(totalPaidPaisa, locale)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{isBn ? "অগ্রাধিকার ও সিআরএম নোট" : "Priority & CRM Notes"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveMeta} className="space-y-3">
              <div className="space-y-1">
                <Label>{isBn ? "অগ্রাধিকার" : "Priority"}</Label>
                <select
                  disabled={!canUpdateInst}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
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
              <div className="space-y-1">
                <Label>{isBn ? "বাংলা নাম" : "Bangla Name"}</Label>
                <Input
                  disabled={!canUpdateInst}
                  value={nameBn}
                  onChange={(e) => setNameBn(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "নোট" : "CRM Notes"}</Label>
                <textarea
                  disabled={!canUpdateInst}
                  rows={2}
                  value={crmNotes}
                  onChange={(e) => setCrmNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 p-2 text-sm"
                />
              </div>
              {canUpdateInst ? (
                <Button type="submit" size="sm" disabled={savingMeta}>
                  {savingMeta ? "..." : isBn ? "সংরক্ষণ করুন" : "Save CRM Info"}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{isBn ? "টিম ও দায়িত্ব নির্ধারণ" : "Salesperson Assignment"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={saveAssignment} className="space-y-3">
              <div className="space-y-1">
                <Label>{isBn ? "বিক্রয় প্রতিনিধি" : "Assigned Salesperson"}</Label>
                <select
                  disabled={!canAssignInst}
                  value={assignedToUserId}
                  onChange={(e) => setAssignedToUserId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "বিক্রয় টিম" : "Assigned Team"}</Label>
                <select
                  disabled={!canAssignInst}
                  value={assignedTeamId}
                  onChange={(e) => setAssignedTeamId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  <option value="">None</option>
                  {assignableTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              {canAssignInst ? (
                <Button type="submit" size="sm" disabled={savingAssign}>
                  {savingAssign ? "..." : copy.reassign}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              {isBn ? "যোগাযোগের ব্যক্তিবর্গ" : "Institution Contacts"} ({detail.contacts.length})
            </CardTitle>
            <CardDescription>
              {isBn
                ? "ফোন, হোয়াটসঅ্যাপ ও ইমেইল বাটনে ক্লিক করে সরাসরি যোগাযোগ করুন।"
                : "Click Phone, WhatsApp, or Email links directly. Missing fields stay blank cleanly."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {detail.contacts.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isBn ? "কোনো যোগাযোগ যোগ করা হয়নি।" : "No contacts recorded yet."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {detail.contacts.map((c) => {
                  const phone = c.normalizedPhone ?? c.rawPhone;
                  const wa = c.normalizedWhatsapp ?? c.rawWhatsapp ?? phone;
                  const waDigits = wa ? wa.replace(/[^0-9]/g, "") : "";
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {c.fullName}
                          </span>
                          {c.isPrimary ? <Badge variant="success">Primary</Badge> : null}
                        </div>
                        {c.designation ? (
                          <div className="text-slate-500">{c.designation}</div>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap gap-3">
                          {phone ? (
                            <a
                              href={`tel:${phone}`}
                              className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline"
                            >
                              <Phone className="h-3 w-3" /> {phone}
                            </a>
                          ) : null}
                          {waDigits.length >= 10 ? (
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                            >
                              <MessageCircle className="h-3 w-3" /> WhatsApp
                            </a>
                          ) : null}
                          {c.email ? (
                            <a
                              href={`mailto:${c.email}`}
                              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline"
                            >
                              <Mail className="h-3 w-3" /> {c.email}
                            </a>
                          ) : null}
                        </div>
                      </div>
                      {canManageContacts ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void removeContact(c.id)}
                        >
                          {isBn ? "মুছুন" : "Remove"}
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {canManageContacts ? (
              <form
                onSubmit={addContact}
                className="space-y-3 border-t border-slate-100 pt-4"
              >
                <p className="text-xs font-semibold text-slate-800">
                  {isBn ? "নতুন যোগাযোগ যোগ করুন" : "Add New Contact"}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    required
                    placeholder="Full Name *"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                  <Input
                    placeholder="Designation (e.g. Principal / Super)"
                    value={contactDesig}
                    onChange={(e) => setContactDesig(e.target.value)}
                  />
                  <Input
                    placeholder="Phone (e.g. 017XXXXXXXX)"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                  <Input
                    placeholder="WhatsApp (if different)"
                    value={contactWa}
                    onChange={(e) => setContactWa(e.target.value)}
                  />
                  <Input
                    type="email"
                    placeholder="Email (optional)"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={contactPrimary}
                      onChange={(e) => setContactPrimary(e.target.checked)}
                    />
                    {isBn ? "প্রধান যোগাযোগ" : "Primary Contact"}
                  </label>
                </div>
                <Button type="submit" size="sm" disabled={savingContact}>
                  {savingContact ? "..." : isBn ? "যোগাযোগ যোগ করুন" : "Save Contact"}
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{isBn ? "যাচাইকৃত অবস্থান ও ম্যাপ পিন" : "Verified Map Coordinates"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveLocation} className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Latitude</Label>
                  <Input
                    disabled={!canManageLocations}
                    placeholder="23.8103"
                    value={latStr}
                    onChange={(e) => setLatStr(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Longitude</Label>
                  <Input
                    disabled={!canManageLocations}
                    placeholder="90.4125"
                    value={lngStr}
                    onChange={(e) => setLngStr(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Verified Google Maps Link</Label>
                <Input
                  type="url"
                  disabled={!canManageLocations}
                  placeholder="https://maps.google.com/..."
                  value={mapUrlInput}
                  onChange={(e) => setMapUrlInput(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Address Line</Label>
                <Input
                  disabled={!canManageLocations}
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                />
              </div>
              {canManageLocations ? (
                <Button type="submit" size="sm" variant="outline" disabled={savingLocation}>
                  {savingLocation ? "..." : isBn ? "অবস্থান সংরক্ষণ" : "Save Location"}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isBn ? "ধারাবাহিক কার্যক্রম ও ফলো-আপ টাইমলাইন" : "Chronological Sales & Follow-up Timeline"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                Contact & Visit History ({detail.activities.length})
              </h3>
              {detail.activities.length === 0 ? (
                <p className="text-xs text-slate-500">No follow-up activities recorded.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {detail.activities.map((a) => (
                    <li
                      key={a.id}
                      className="rounded-lg border border-slate-200 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StageBadge stage={a.stage} locale={locale} />
                          <Badge variant={a.isContactCompleted ? "success" : "destructive"}>
                            {isBn
                              ? CONTACT_OUTCOME_META[a.outcome].labelBn
                              : CONTACT_OUTCOME_META[a.outcome].labelEn}
                          </Badge>
                        </div>
                        <span className="text-slate-400">
                          {formatDhakaDateTime(a.activityAt, locale)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-slate-800">{a.notes}</p>
                      <div className="mt-1.5 text-[11px] text-slate-500">
                        {isBn
                          ? CONTACT_METHOD_META[a.contactMethod].labelBn
                          : CONTACT_METHOD_META[a.contactMethod].labelEn}{" "}
                        · By {a.performedByName}
                        {a.resolvedContactName ? ` · Contact: ${a.resolvedContactName}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                Scheduled Tasks & Stage Transitions
              </h3>
              <div className="space-y-3 text-xs">
                {detail.actionPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{plan.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {plan.assigneeName} · Due {formatDhakaDateTime(plan.dueDate, locale)}
                      </div>
                    </div>
                    <TaskStatusBadge status={plan.derivedStatus} locale={locale} />
                  </div>
                ))}

                {detail.stageHistory.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                  >
                    <div className="flex justify-between">
                      <span className="font-medium text-slate-800">
                        {h.fromStage ?? "INIT"} → {h.toStage} ({h.toStatus})
                      </span>
                      <span className="text-slate-400">
                        {formatDhakaDateTime(h.createdAt, locale)}
                      </span>
                    </div>
                    {h.reason ? <p className="mt-1 text-slate-600">{h.reason}</p> : null}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {detail.sourceRecords.length > 0 ? (
            <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-800">
                {isBn
                  ? `মূল ব্যানবেইস এক্সেল তথ্য (${detail.sourceRecords[0]?.sourceFileName} · সারি #${detail.sourceRecords[0]?.sourceRowNumber})`
                  : `Original BANBEIS Excel Source Snapshot (${detail.sourceRecords[0]?.sourceFileName} · Row #${detail.sourceRecords[0]?.sourceRowNumber})`}
              </summary>
              <pre className="mt-2 max-h-60 overflow-auto rounded bg-white p-2 text-[11px]">
                {JSON.stringify(detail.sourceRecords[0]?.rawRowData, null, 2)}
              </pre>
            </details>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
