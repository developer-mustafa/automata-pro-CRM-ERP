"use client";

import type { Route } from "next";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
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
  CONTACT_METHOD_ORDER,
  CONTACT_OUTCOME_META,
  formatDhakaDateTime,
  isSuccessfulContactOutcome,
  SALES_STAGE_META,
  SALES_STAGE_ORDER,
  type ContactMethod,
  type ContactOutcome,
  type DerivedTaskStatus,
  type PriorityLevel,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

interface SalesDetailClientProps {
  locale: AppLocale;
  canManageSales: boolean;
  canNegotiateTerms: boolean;
  canCompleteManual: boolean;
  canCreateFollowup: boolean;
  canManageActionPlans: boolean;
  canReassign: boolean;
  canCreateVoucher: boolean;
  detail: {
    deal: {
      id: string;
      institutionId: string;
      currentStage: SalesStage;
      saleStatus: SaleStatus;
      completionMode: string | null;
      finalSaleAmountPaisa: number | null;
      lostReason: string | null;
      holdReason: string | null;
      lastContactedAt: string | null;
      nextFollowUpAt: string | null;
      wonAt: string | null;
      version: number;
      assignedToUserId: string | null;
      assignedTeamId: string | null;
    };
    institution: {
      id: string;
      eiin: string;
      name: string;
      nameBn: string | null;
      instituteType: string;
      division: string;
      district: string;
      thana: string;
      officialEmail: string | null;
      priority: PriorityLevel | null;
    };
    assignedToName: string | null;
    assignedTeamName: string | null;
    contacts: Array<{
      id: string;
      fullName: string;
      designation: string | null;
      normalizedPhone: string | null;
      rawPhone: string | null;
      normalizedWhatsapp: string | null;
      rawWhatsapp: string | null;
      email: string | null;
    }>;
    activities: Array<{
      id: string;
      stage: SalesStage;
      contactMethod: ContactMethod;
      outcome: ContactOutcome;
      isContactCompleted: boolean;
      stageCompleted: boolean;
      discussionResult: string | null;
      stageDetails: Record<string, unknown> | null;
      notes: string;
      nextFollowUpAt: string | null;
      activityAt: string;
      performedByName: string;
      resolvedContactName: string | null;
    }>;
    actionPlans: Array<{
      id: string;
      title: string;
      notes: string | null;
      stage: SalesStage;
      dueDate: string;
      derivedStatus: DerivedTaskStatus;
      taskStatus: string;
      cancelReason: string | null;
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
    completedContactCountInCurrentStage: number;
  };
  assignableUsers: Array<{ id: string; name: string }>;
}

interface ActivityFormValues {
  contactId: string;
  contactPersonName: string;
  contactMethod: ContactMethod;
  outcome: ContactOutcome;
  discussionResult: string;
  notes: string;
  stageCompleted: boolean;
  advanceToNextStage: boolean;
  nextFollowUpLocal: string;
  nextFollowUpTitle: string;
  visitResult: string;
  institutionRequirements: string;
  decisionProgress: string;
  objections: string;
  questionsOrConcerns: string;
  packageName: string;
  agreedAmountBdt: string;
  negotiatedTerms: string;
  purchaseIntentionConfirmed: boolean;
  voucherReference: string;
  finalOutcomeSummary: string;
}

function toDhakaIso(localDt: string): string | null {
  if (!localDt.trim()) return null;
  // Treat HTML datetime-local as Asia/Dhaka (+06:00)
  const normalized = localDt.length === 16 ? `${localDt}:00+06:00` : `${localDt}+06:00`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function SalesDetailClient({
  locale,
  canManageSales,
  canNegotiateTerms,
  canCompleteManual,
  canCreateFollowup,
  canManageActionPlans,
  canReassign,
  canCreateVoucher,
  detail,
  assignableUsers,
}: SalesDetailClientProps) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";
  const deal = detail.deal;
  const inst = detail.institution;
  const pendingPlan =
    detail.actionPlans.find((p) => p.taskStatus === "PENDING") ?? null;

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Activity form powered by react-hook-form
  const form = useForm<ActivityFormValues>({
    defaultValues: {
      contactId: detail.contacts[0]?.id ?? "",
      contactPersonName: "",
      contactMethod: "PHONE",
      outcome: "CONNECTED_INTERESTED",
      discussionResult: "",
      notes: "",
      stageCompleted: false,
      advanceToNextStage: false,
      nextFollowUpLocal: "",
      nextFollowUpTitle: "",
      visitResult: "",
      institutionRequirements: "",
      decisionProgress: "",
      objections: "",
      questionsOrConcerns: "",
      packageName: "",
      agreedAmountBdt: "",
      negotiatedTerms: "",
      purchaseIntentionConfirmed: false,
      voucherReference: "",
      finalOutcomeSummary: "",
    },
  });

  const watchedOutcome = useWatch({
    control: form.control,
    name: "outcome",
    defaultValue: "CONNECTED_INTERESTED",
  });
  const isSuccessfulOutcome = isSuccessfulContactOutcome(watchedOutcome);
  const [submittingActivity, setSubmittingActivity] = useState(false);

  // Status / Stage / Assignment / Manual Close / Voucher states
  const [statusTarget, setStatusTarget] = useState<string>(deal.saleStatus);
  const [statusReason, setStatusReason] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);

  const [stageReason, setStageReason] = useState("");
  const [transitioningStage, setTransitioningStage] = useState(false);

  const [reassignUserId, setReassignUserId] = useState(
    deal.assignedToUserId ?? ""
  );
  const [reassignReason, setReassignReason] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const [manualAmountBdt, setManualAmountBdt] = useState("");
  const [manualReason, setManualReason] = useState("");
  const [completingManual, setCompletingManual] = useState(false);

  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleLocalDt, setScheduleLocalDt] = useState("");
  const [rescheduleLocalDt, setRescheduleLocalDt] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  const [voucherGrossBdt, setVoucherGrossBdt] = useState("");
  const [voucherDiscountBdt, setVoucherDiscountBdt] = useState("0");
  const [voucherNotes, setVoucherNotes] = useState("");
  const [creatingVoucher, setCreatingVoucher] = useState(false);

  async function onSubmitActivity(values: ActivityFormValues) {
    setFeedback(null);
    setSubmittingActivity(true);
    try {
      const stageDetails: Record<string, unknown> = {};
      if (deal.currentStage === "PROPOSAL_VISIT") {
        if (values.visitResult) stageDetails.visitResult = values.visitResult;
        if (values.institutionRequirements)
          stageDetails.institutionRequirements = values.institutionRequirements;
      } else if (deal.currentStage === "FIRST_FOLLOW_UP") {
        if (values.decisionProgress)
          stageDetails.decisionProgress = values.decisionProgress;
        if (values.objections) stageDetails.objections = values.objections;
        if (values.questionsOrConcerns)
          stageDetails.questionsOrConcerns = values.questionsOrConcerns;
      } else if (deal.currentStage === "SECOND_FOLLOW_UP") {
        if (values.packageName) stageDetails.packageName = values.packageName;
        if (values.agreedAmountBdt.trim())
          stageDetails.agreedAmountBdt = Number(values.agreedAmountBdt);
        if (values.negotiatedTerms)
          stageDetails.negotiatedTerms = values.negotiatedTerms;
        stageDetails.purchaseIntentionConfirmed = values.purchaseIntentionConfirmed;
      } else if (deal.currentStage === "THIRD_FOLLOW_UP") {
        if (values.voucherReference)
          stageDetails.voucherReference = values.voucherReference;
        if (values.finalOutcomeSummary)
          stageDetails.finalOutcomeSummary = values.finalOutcomeSummary;
      }

      const nextIso = toDhakaIso(values.nextFollowUpLocal);
      const res = await fetch("/api/followups/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: deal.id,
          actionPlanId: pendingPlan?.id ?? null,
          stage: deal.currentStage,
          contactId: values.contactId || null,
          contactPersonName: values.contactPersonName.trim() || null,
          contactMethod: values.contactMethod,
          outcome: values.outcome,
          stageCompleted: isSuccessfulOutcome && values.stageCompleted,
          advanceToNextStage: isSuccessfulOutcome && values.advanceToNextStage,
          discussionResult: values.discussionResult.trim() || null,
          stageDetails:
            Object.keys(stageDetails).length > 0 ? stageDetails : undefined,
          notes: values.notes,
          nextFollowUpAt: nextIso,
          nextFollowUpTitle: values.nextFollowUpTitle.trim() || null,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Activity logging failed" });
        return;
      }

      form.reset();
      setFeedback({
        type: "ok",
        text: isSuccessfulOutcome
          ? "Follow-up activity logged successfully."
          : "Failed contact attempt recorded cleanly in history.",
      });
      router.refresh();
    } finally {
      setSubmittingActivity(false);
    }
  }

  async function handleStageStep(targetStage: SalesStage) {
    setFeedback(null);
    setTransitioningStage(true);
    try {
      const res = await fetch(`/api/sales/${deal.id}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetStage,
          expectedVersion: deal.version,
          reason: stageReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Stage change failed" });
        return;
      }
      setStageReason("");
      setFeedback({ type: "ok", text: `Moved stage to ${targetStage}.` });
      router.refresh();
    } finally {
      setTransitioningStage(false);
    }
  }

  async function handleStatusUpdate(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingStatus(true);
    try {
      const res = await fetch(`/api/sales/${deal.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetStatus: statusTarget,
          expectedVersion: deal.version,
          reason: statusReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Status update failed" });
        return;
      }
      setStatusReason("");
      setFeedback({ type: "ok", text: `Updated status to ${statusTarget}.` });
      router.refresh();
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleReassign(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setReassigning(true);
    try {
      const res = await fetch(`/api/sales/${deal.id}/assign`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignedToUserId: reassignUserId || null,
          reason: reassignReason.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Reassignment failed" });
        return;
      }
      setReassignReason("");
      setFeedback({ type: "ok", text: "Deal reassigned cleanly." });
      router.refresh();
    } finally {
      setReassigning(false);
    }
  }

  async function handleManualComplete(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setCompletingManual(true);
    try {
      const res = await fetch(`/api/sales/${deal.id}/complete-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: deal.version,
          finalSaleAmountBdt: Number(manualAmountBdt),
          reason: manualReason,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json?.error ?? "Manual sale completion failed",
        });
        return;
      }
      setManualAmountBdt("");
      setManualReason("");
      setFeedback({ type: "ok", text: "Sale completed manually (WON)." });
      router.refresh();
    } finally {
      setCompletingManual(false);
    }
  }

  async function handleScheduleFollowup(e: FormEvent) {
    e.preventDefault();
    const dueIso = toDhakaIso(scheduleLocalDt);
    if (!dueIso) {
      setFeedback({ type: "err", text: "Enter a valid due date/time" });
      return;
    }
    setSavingPlan(true);
    try {
      const res = await fetch("/api/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: deal.id,
          stage: deal.currentStage,
          title: scheduleTitle,
          dueDate: dueIso,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Scheduling failed" });
        return;
      }
      setScheduleTitle("");
      setScheduleLocalDt("");
      setFeedback({ type: "ok", text: "Follow-up scheduled cleanly." });
      router.refresh();
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleReschedulePending(e: FormEvent) {
    e.preventDefault();
    if (!pendingPlan) return;
    const newIso = toDhakaIso(rescheduleLocalDt);
    if (!newIso) {
      setFeedback({ type: "err", text: "Enter a valid new due date/time" });
      return;
    }
    setSavingPlan(true);
    try {
      const res = await fetch(`/api/followups/${pendingPlan.id}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newDueDate: newIso, reason: rescheduleReason }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Reschedule failed" });
        return;
      }
      setRescheduleLocalDt("");
      setRescheduleReason("");
      setFeedback({
        type: "ok",
        text: "Follow-up rescheduled (previous date preserved in history).",
      });
      router.refresh();
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleCancelPending(e: FormEvent) {
    e.preventDefault();
    if (!pendingPlan) return;
    setSavingPlan(true);
    try {
      const res = await fetch(`/api/followups/${pendingPlan.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancelReason }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Cancel failed" });
        return;
      }
      setCancelReason("");
      setFeedback({ type: "ok", text: "Follow-up cancelled with reason." });
      router.refresh();
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleCreateVoucher(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setCreatingVoucher(true);
    try {
      const res = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: deal.id,
          grossAmountBdt: Number(voucherGrossBdt),
          discountAmountBdt: Number(voucherDiscountBdt || "0"),
          notes: voucherNotes.trim() || null,
          submitForApproval: true,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        voucher?: { id: string; voucherNumber: string };
      } | null;
      if (!res.ok || !json?.voucher) {
        setFeedback({
          type: "err",
          text: json?.error ?? "Voucher creation failed",
        });
        return;
      }
      setVoucherGrossBdt("");
      setVoucherDiscountBdt("0");
      setVoucherNotes("");
      setFeedback({
        type: "ok",
        text: `Voucher ${json.voucher.voucherNumber} submitted for approval.`,
      });
      router.refresh();
    } finally {
      setCreatingVoucher(false);
    }
  }

  const stageIdx = SALES_STAGE_ORDER.indexOf(deal.currentStage);
  const prevStage = stageIdx > 0 ? SALES_STAGE_ORDER[stageIdx - 1] : null;
  const nextStage = stageIdx < 3 ? SALES_STAGE_ORDER[stageIdx + 1] : null;
  const isTerminalWon = deal.saleStatus === "WON";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Link href="/sales/pipeline" className="hover:underline">
              ← {copy.navPipeline}
            </Link>
            <span>/</span>
            <Link href={`/institutions/${inst.id}` as Route} className="hover:underline">
              {copy.viewDetails}
            </Link>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono">
              EIIN {inst.eiin}
            </Badge>
            <PriorityBadge priority={inst.priority} locale={locale} />
            <StageBadge stage={deal.currentStage} locale={locale} />
            <SaleStatusBadge status={deal.saleStatus} locale={locale} />
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{inst.name}</h1>
          <p className="text-xs text-slate-500">
            {inst.thana}, {inst.district}, {inst.division} · Salesperson:{" "}
            {detail.assignedToName ?? "Unassigned"} · Version v{deal.version}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${inst.name}, ${inst.thana}, ${inst.district}, Bangladesh`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPin className="h-4 w-4" /> Maps
            </a>
          </Button>
          {detail.contacts.map((c) => {
            const p = c.normalizedPhone ?? c.rawPhone;
            const w = c.normalizedWhatsapp ?? c.rawWhatsapp ?? p;
            const wd = w ? w.replace(/[^0-9]/g, "") : "";
            return (
              <div key={c.id} className="flex gap-1">
                {p ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={`tel:${p}`}>
                      <Phone className="h-3.5 w-3.5" /> {p}
                    </a>
                  </Button>
                ) : null}
                {wd.length >= 10 ? (
                  <Button asChild size="sm" variant="outline">
                    <a
                      href={`https://wa.me/${wd}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-700" /> WhatsApp
                    </a>
                  </Button>
                ) : null}
                {c.email ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={`mailto:${c.email}`}>
                      <Mail className="h-3.5 w-3.5" /> Email
                    </a>
                  </Button>
                ) : null}
              </div>
            );
          })}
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
        <div className="space-y-6 lg:col-span-2">
          {canCreateFollowup && !isTerminalWon ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  {copy.logActivity} —{" "}
                  {isBn
                    ? SALES_STAGE_META[deal.currentStage].labelBn
                    : SALES_STAGE_META[deal.currentStage].labelEn}
                </CardTitle>
                <CardDescription>
                  {isBn
                    ? "প্রতিটি যোগাযোগের চেষ্টা রেকর্ড হবে। ব্যর্থ যোগাযোগ কখনোই ধাপ সম্পন্ন করতে পারবে না।"
                    : "Records every attempt (Phone, WhatsApp, SMS, Visit, Email, Online Meeting). Failed attempts stay in history and cannot advance a stage."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={form.handleSubmit(onSubmitActivity)}
                  className="space-y-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Saved Contact Person</Label>
                      <select
                        {...form.register("contactId")}
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      >
                        <option value="">-- Enter name below / None --</option>
                        {detail.contacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName} {c.designation ? `(${c.designation})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Contact Person Name (optional override)</Label>
                      <Input
                        placeholder="e.g. Principal Md. Rahim"
                        {...form.register("contactPersonName")}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Contact Method *</Label>
                      <select
                        {...form.register("contactMethod")}
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      >
                        {CONTACT_METHOD_ORDER.map((m) => (
                          <option key={m} value={m}>
                            {isBn
                              ? CONTACT_METHOD_META[m].labelBn
                              : CONTACT_METHOD_META[m].labelEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Outcome *</Label>
                      <select
                        {...form.register("outcome")}
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      >
                        {Object.entries(CONTACT_OUTCOME_META).map(([key, meta]) => (
                          <option key={key} value={key}>
                            {isBn ? meta.labelBn : meta.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {!isSuccessfulOutcome ? (
                    <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      This outcome is marked as a <strong>failed contact attempt</strong>. It will be saved in outreach history, keep the scheduled task PENDING, and optionally record a retry date.
                    </p>
                  ) : null}

                  {deal.currentStage === "PROPOSAL_VISIT" ? (
                    <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
                      <Input
                        placeholder="Visit Result (e.g. Presented to Principal)"
                        {...form.register("visitResult")}
                      />
                      <Input
                        placeholder="Institution Requirements"
                        {...form.register("institutionRequirements")}
                      />
                    </div>
                  ) : null}

                  {deal.currentStage === "FIRST_FOLLOW_UP" ? (
                    <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-3">
                      <Input
                        placeholder="Decision Progress"
                        {...form.register("decisionProgress")}
                      />
                      <Input
                        placeholder="Objections Identified"
                        {...form.register("objections")}
                      />
                      <Input
                        placeholder="Questions or Concerns"
                        {...form.register("questionsOrConcerns")}
                      />
                    </div>
                  ) : null}

                  {deal.currentStage === "SECOND_FOLLOW_UP" ? (
                    <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
                      <Input
                        placeholder="Package Name (e.g. Standard ERP)"
                        {...form.register("packageName")}
                      />
                      <Input
                        type="number"
                        placeholder="Agreed Amount BDT"
                        disabled={!canNegotiateTerms}
                        {...form.register("agreedAmountBdt")}
                      />
                      <Input
                        placeholder={
                          canNegotiateTerms
                            ? "Negotiated Terms"
                            : "Negotiation restricted to Managers/Admins"
                        }
                        disabled={!canNegotiateTerms}
                        {...form.register("negotiatedTerms")}
                      />
                      <label className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          {...form.register("purchaseIntentionConfirmed")}
                        />
                        Purchase Intention Confirmed
                      </label>
                    </div>
                  ) : null}

                  {deal.currentStage === "THIRD_FOLLOW_UP" ? (
                    <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
                      <Input
                        placeholder="Voucher Reference #"
                        {...form.register("voucherReference")}
                      />
                      <Input
                        placeholder="Final Outcome Summary"
                        {...form.register("finalOutcomeSummary")}
                      />
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <Label>Discussion Result (Summary)</Label>
                    <Input
                      placeholder="Short summary..."
                      {...form.register("discussionResult")}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Detailed Notes *</Label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Write detailed meeting/call notes..."
                      {...form.register("notes")}
                      className="w-full rounded-md border border-slate-300 p-2 text-sm"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Next Follow-up Date/Time (Asia/Dhaka)</Label>
                      <Input
                        type="datetime-local"
                        {...form.register("nextFollowUpLocal")}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Next Action Title</Label>
                      <Input
                        placeholder="e.g. Decision follow-up call"
                        {...form.register("nextFollowUpTitle")}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!isSuccessfulOutcome}
                        {...form.register("stageCompleted")}
                      />
                      Mark Current Stage Completed
                    </label>
                    {nextStage ? (
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!isSuccessfulOutcome}
                          {...form.register("advanceToNextStage")}
                        />
                        Advance to {SALES_STAGE_META[nextStage].labelEn}
                      </label>
                    ) : null}
                  </div>

                  <Button type="submit" disabled={submittingActivity}>
                    {submittingActivity ? "..." : copy.logActivity}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>
                Outreach Timeline ({detail.activities.length}) &amp; Stage History ({detail.stageHistory.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {detail.activities.length === 0 ? (
                <p className="text-xs text-slate-500">No outreach logged yet.</p>
              ) : (
                <ul className="space-y-3 text-xs">
                  {detail.activities.map((a) => (
                    <li
                      key={a.id}
                      className="rounded-lg border border-slate-200 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StageBadge stage={a.stage} locale={locale} />
                          <Badge variant={a.isContactCompleted ? "success" : "destructive"}>
                            {isBn
                              ? CONTACT_OUTCOME_META[a.outcome].labelBn
                              : CONTACT_OUTCOME_META[a.outcome].labelEn}
                          </Badge>
                          <Badge variant="outline">
                            {isBn
                              ? CONTACT_METHOD_META[a.contactMethod].labelBn
                              : CONTACT_METHOD_META[a.contactMethod].labelEn}
                          </Badge>
                        </div>
                        <span className="text-slate-400">
                          {formatDhakaDateTime(a.activityAt, locale)}
                        </span>
                      </div>
                      {a.discussionResult ? (
                        <p className="mt-1.5 font-semibold text-slate-900">
                          {a.discussionResult}
                        </p>
                      ) : null}
                      <p className="mt-1 text-slate-700">{a.notes}</p>
                      {a.stageDetails ? (
                        <div className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                          {Object.entries(a.stageDetails).map(([k, v]) => (
                            <span key={k} className="mr-3">
                              <strong>{k}:</strong> {String(v)}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      <div className="mt-1.5 text-[11px] text-slate-500">
                        By {a.performedByName}
                        {a.resolvedContactName ? ` · Spoke with: ${a.resolvedContactName}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {canManageSales && !isTerminalWon ? (
            <Card>
              <CardHeader>
                <CardTitle>Stage &amp; Sales Status</CardTitle>
                <CardDescription>
                  Completed contacts in current stage: {detail.completedContactCountInCurrentStage}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Input
                    placeholder="Reason for stage move (required when moving back)..."
                    value={stageReason}
                    onChange={(e) => setStageReason(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    {prevStage ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={transitioningStage}
                        onClick={() => void handleStageStep(prevStage)}
                      >
                        ← {SALES_STAGE_META[prevStage].order}. Back
                      </Button>
                    ) : null}
                    {nextStage ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={transitioningStage}
                        onClick={() => void handleStageStep(nextStage)}
                      >
                        Advance to Stage {SALES_STAGE_META[nextStage].order} →
                      </Button>
                    ) : null}
                  </div>
                </div>

                <form
                  onSubmit={handleStatusUpdate}
                  className="space-y-2 border-t border-slate-100 pt-3"
                >
                  <Label>Sales Status</Label>
                  <select
                    value={statusTarget}
                    onChange={(e) => setStatusTarget(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="AWAITING_DECISION">Awaiting Decision</option>
                    <option value="INTERESTED">Interested</option>
                    <option value="NEGOTIATION">Negotiation</option>
                    <option value="VOUCHER_SUBMITTED">Voucher Submitted</option>
                    <option value="ON_HOLD">On Hold</option>
                    <option value="LOST">Lost (Requires Reason)</option>
                  </select>
                  <Input
                    placeholder="Reason (required for Lost / On Hold / Reopen)..."
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="outline" disabled={savingStatus}>
                    {savingStatus ? "..." : "Update Status"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canManageActionPlans ? (
            <Card>
              <CardHeader>
                <CardTitle>Scheduled Follow-up</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {pendingPlan ? (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-lg border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {pendingPlan.title}
                        </span>
                        <TaskStatusBadge status={pendingPlan.derivedStatus} locale={locale} />
                      </div>
                      <p className="mt-1 text-slate-600">
                        Due (Dhaka): {formatDhakaDateTime(pendingPlan.dueDate, locale)}
                      </p>
                      <p className="text-slate-500">Assignee: {pendingPlan.assigneeName}</p>
                    </div>

                    <form onSubmit={handleReschedulePending} className="space-y-2">
                      <Label>Reschedule Follow-up (Preserves Old Date)</Label>
                      <Input
                        type="datetime-local"
                        required
                        value={rescheduleLocalDt}
                        onChange={(e) => setRescheduleLocalDt(e.target.value)}
                      />
                      <Input
                        required
                        placeholder="Reschedule reason *"
                        value={rescheduleReason}
                        onChange={(e) => setRescheduleReason(e.target.value)}
                      />
                      <Button type="submit" size="sm" variant="outline" disabled={savingPlan}>
                        {copy.reschedule}
                      </Button>
                    </form>

                    <form
                      onSubmit={handleCancelPending}
                      className="space-y-2 border-t border-slate-100 pt-3"
                    >
                      <Input
                        required
                        placeholder="Cancellation reason (min 5 chars)..."
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                      />
                      <Button type="submit" size="sm" variant="destructive" disabled={savingPlan}>
                        {copy.cancelTask}
                      </Button>
                    </form>
                  </div>
                ) : !isTerminalWon ? (
                  <form onSubmit={handleScheduleFollowup} className="space-y-2 text-xs">
                    <Label>{copy.scheduleFollowup}</Label>
                    <Input
                      required
                      placeholder="Follow-up title *"
                      value={scheduleTitle}
                      onChange={(e) => setScheduleTitle(e.target.value)}
                    />
                    <Input
                      type="datetime-local"
                      required
                      value={scheduleLocalDt}
                      onChange={(e) => setScheduleLocalDt(e.target.value)}
                    />
                    <Button type="submit" size="sm" disabled={savingPlan}>
                      {copy.scheduleFollowup}
                    </Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {canReassign ? (
            <Card>
              <CardHeader>
                <CardTitle>{copy.reassign}</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleReassign} className="space-y-2">
                  <select
                    value={reassignUserId}
                    onChange={(e) => setReassignUserId(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {assignableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    placeholder="Reassignment note (optional)"
                    value={reassignReason}
                    onChange={(e) => setReassignReason(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="outline" disabled={reassigning}>
                    {copy.reassign}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canCreateVoucher && !isTerminalWon ? (
            <Card>
              <CardHeader>
                <CardTitle>{copy.createVoucher}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {detail.vouchers.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between rounded border border-slate-200 p-2 text-xs"
                  >
                    <div>
                      <Link
                        href={`/vouchers/${v.id}` as Route}
                        className="font-mono font-semibold text-sky-700 hover:underline"
                      >
                        {v.voucherNumber}
                      </Link>
                      <div className="text-slate-500">
                        {v.approvalStatus} · {v.paymentStatus}
                      </div>
                    </div>
                    <div className="text-right font-semibold">
                      ৳{(v.paidAmountPaisa / 100).toLocaleString()} / ৳
                      {(v.netAmountPaisa / 100).toLocaleString()}
                    </div>
                  </div>
                ))}

                <form onSubmit={handleCreateVoucher} className="space-y-2">
                  <Input
                    type="number"
                    min={1}
                    required
                    placeholder="Gross Amount (BDT) *"
                    value={voucherGrossBdt}
                    onChange={(e) => setVoucherGrossBdt(e.target.value)}
                  />
                  <Input
                    type="number"
                    min={0}
                    placeholder="Discount Amount (BDT)"
                    value={voucherDiscountBdt}
                    onChange={(e) => setVoucherDiscountBdt(e.target.value)}
                  />
                  <Input
                    placeholder="Voucher notes"
                    value={voucherNotes}
                    onChange={(e) => setVoucherNotes(e.target.value)}
                  />
                  <Button type="submit" size="sm" disabled={creatingVoucher}>
                    {creatingVoucher ? "..." : copy.createVoucher}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canCompleteManual && !isTerminalWon ? (
            <Card className="border-emerald-200">
              <CardHeader>
                <CardTitle>{copy.completeManual}</CardTitle>
                <CardDescription>
                  Authorized override requiring justification in audit logs.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleManualComplete} className="space-y-2">
                  <Input
                    type="number"
                    min={1}
                    required
                    placeholder="Final Sale Amount (BDT) *"
                    value={manualAmountBdt}
                    onChange={(e) => setManualAmountBdt(e.target.value)}
                  />
                  <Input
                    required
                    placeholder="Audit justification (min 5 chars) *"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                  />
                  <Button type="submit" size="sm" disabled={completingManual}>
                    {completingManual ? "..." : copy.completeManual}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
