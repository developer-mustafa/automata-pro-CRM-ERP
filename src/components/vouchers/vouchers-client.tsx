"use client";

import type { Route } from "next";
import { CheckCircle2, FileDown, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SaleStatusBadge, StageBadge } from "@/components/crm/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import {
  formatBdtFromPaisa,
  formatDhakaDateTime,
  formatNumberLocale,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface VoucherListItem {
  id: string;
  voucherNumber: string;
  institutionId: string;
  eiin: string;
  institutionName: string;
  salesRecordId: string;
  dealStage: SalesStage;
  dealStatus: SaleStatus;
  approvalStatus: string;
  paymentStatus: string;
  grossAmountPaisa: number;
  discountAmountPaisa: number;
  netAmountPaisa: number;
  paidAmountPaisa: number;
  attachmentKey?: string | null;
  notes?: string | null;
  createdByName: string | null;
  createdAt: string;
}

export function VouchersClient({
  locale,
  canCreateVoucher = false,
  canApprove = false,
  canRecordPayment = false,
  items,
  totalCount,
  filters,
}: {
  locale: AppLocale;
  canCreateVoucher?: boolean;
  canApprove?: boolean;
  canRecordPayment?: boolean;
  items: VoucherListItem[];
  totalCount: number;
  filters: { approvalStatus: string; paymentStatus: string; search: string };
}) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const [search, setSearch] = useState(filters.search);
  const [approvalStatus, setApprovalStatus] = useState(filters.approvalStatus);
  const [paymentStatus, setPaymentStatus] = useState(filters.paymentStatus);

  // Create Voucher Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [dealQuery, setDealQuery] = useState("");
  const [dealResults, setDealResults] = useState<
    Array<{
      id: string;
      eiin: string;
      institutionName: string;
      currentStage: SalesStage;
      saleStatus: SaleStatus;
    }>
  >([]);
  const [searchingDeals, setSearchingDeals] = useState(false);
  const [selectedDealId, setSelectedDealId] = useState("");
  const [grossBdt, setGrossBdt] = useState("");
  const [discountBdt, setDiscountBdt] = useState("0");
  const [voucherNotes, setVoucherNotes] = useState("");
  const [submitApproval, setSubmitApproval] = useState(true);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [creatingVoucher, setCreatingVoucher] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  // Quick Review Modal
  const [reviewVoucher, setReviewVoucher] = useState<VoucherListItem | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"SUBMIT" | "APPROVE" | "REJECT" | "VOID">("APPROVE");
  const [reviewReason, setReviewReason] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewErr, setReviewErr] = useState<string | null>(null);

  // Quick Payment Modal
  const [payVoucher, setPayVoucher] = useState<VoucherListItem | null>(null);
  const [payAmountBdt, setPayAmountBdt] = useState("");
  const [payMethod, setPayMethod] = useState("BANK_TRANSFER");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState<string | null>(null);

  async function searchDealsForVoucher() {
    if (!dealQuery.trim()) return;
    setSearchingDeals(true);
    try {
      const sp = new URLSearchParams({ search: dealQuery.trim(), pageSize: "10" });
      const res = await fetch(`/api/sales?${sp.toString()}`);
      if (!res.ok) return;
      const json = (await res.json()) as { items?: typeof dealResults };
      const list = (json.items ?? []).filter(
        (d) => d.saleStatus !== "WON" && d.saleStatus !== "LOST"
      );
      setDealResults(list);
      if (list[0]) setSelectedDealId(list[0].id);
    } finally {
      setSearchingDeals(false);
    }
  }

  async function handleCreateVoucher(e: FormEvent) {
    e.preventDefault();
    if (!selectedDealId) {
      setCreateErr(isBn ? "একটি সক্রিয় ডিল নির্বাচন করুন" : "Select an active deal first.");
      return;
    }
    setCreateErr(null);
    setCreatingVoucher(true);
    try {
      let attachmentKey: string | null = null;
      if (attachmentFile) {
        const fd = new FormData();
        fd.append("file", attachmentFile);
        const upRes = await fetch("/api/vouchers/upload", {
          method: "POST",
          body: fd,
        });
        const upJson = (await upRes.json().catch(() => null)) as {
          attachmentKey?: string;
          error?: string;
        } | null;
        if (!upRes.ok || !upJson?.attachmentKey) {
          setCreateErr(upJson?.error ?? "Attachment upload failed");
          return;
        }
        attachmentKey = upJson.attachmentKey;
      }

      const res = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesRecordId: selectedDealId,
          grossAmountBdt: Number(grossBdt),
          discountAmountBdt: Number(discountBdt || "0"),
          attachmentKey,
          notes: voucherNotes.trim() || null,
          submitForApproval: submitApproval,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        voucher?: { id: string };
      } | null;
      if (!res.ok) {
        setCreateErr(json?.error ?? "Failed to create voucher");
        return;
      }
      setShowCreateModal(false);
      setGrossBdt("");
      setDiscountBdt("0");
      setVoucherNotes("");
      setAttachmentFile(null);
      router.refresh();
    } finally {
      setCreatingVoucher(false);
    }
  }

  function openReviewModal(
    v: VoucherListItem,
    defaultDecision: "SUBMIT" | "APPROVE" | "REJECT" | "VOID"
  ) {
    setReviewVoucher(v);
    setReviewDecision(defaultDecision);
    setReviewReason("");
    setReviewErr(null);
  }

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reviewVoucher) return;
    setReviewErr(null);
    setReviewing(true);
    try {
      const res = await fetch(`/api/vouchers/${reviewVoucher.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: reviewDecision,
          reason: reviewReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setReviewErr(json?.error ?? "Review action failed");
        return;
      }
      setReviewVoucher(null);
      router.refresh();
    } finally {
      setReviewing(false);
    }
  }

  function openPaymentModal(v: VoucherListItem) {
    const remaining = Math.max(0, v.netAmountPaisa - v.paidAmountPaisa);
    setPayVoucher(v);
    setPayAmountBdt(remaining > 0 ? String(remaining / 100) : "");
    setPayMethod("BANK_TRANSFER");
    setPayRef("");
    setPayNotes("");
    setPayErr(null);
  }

  async function handlePaymentSubmit(e: FormEvent) {
    e.preventDefault();
    if (!payVoucher) return;
    setPayErr(null);
    setPaying(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `pay-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const res = await fetch(`/api/vouchers/${payVoucher.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountBdt: Number(payAmountBdt),
          paymentMethod: payMethod,
          transactionRef: payRef.trim() || null,
          notes: payNotes.trim() || null,
          idempotencyKey,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setPayErr(json?.error ?? "Payment failed");
        return;
      }
      setPayVoucher(null);
      router.refresh();
    } finally {
      setPaying(false);
    }
  }

  function applyFilters() {
    const sp = new URLSearchParams();
    if (search.trim()) sp.set("search", search.trim());
    if (approvalStatus) sp.set("approvalStatus", approvalStatus);
    if (paymentStatus) sp.set("paymentStatus", paymentStatus);
    const qs = sp.toString();
    router.push((qs ? `/vouchers?${qs}` : "/vouchers") as Route);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            {copy.vouchersTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {copy.vouchersDesc} ({formatNumberLocale(totalCount, locale)})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreateVoucher ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setCreateErr(null);
                setShowCreateModal(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {isBn ? "নতুন ভাউচার" : "New Voucher"}
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link href="/reports">{copy.navReports}</Link>
          </Button>
        </div>
      </div>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title={isBn ? "নতুন ভাউচার তৈরি করুন" : "Create Sales Voucher"}
        subtitle={
          isBn
            ? "বিক্রয় ডিল নির্বাচন করে মোট মূল্য, ডিসকাউন্ট ও সংযুক্তি আপলোড করুন।"
            : "Select an active deal, enter BDT pricing, and optionally attach a voucher file."
        }
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              autoFocus
              placeholder={isBn ? "EIIN বা প্রতিষ্ঠানের নাম লিখে ডিল খুঁজুন..." : "Search deal by EIIN or institution..."}
              value={dealQuery}
              onChange={(e) => setDealQuery(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={searchingDeals}
              onClick={() => void searchDealsForVoucher()}
            >
              {searchingDeals ? "..." : isBn ? "খুঁজুন" : "Search"}
            </Button>
          </div>

          <form onSubmit={handleCreateVoucher} className="space-y-3">
            {dealResults.length > 0 ? (
              <div className="space-y-1">
                <Label>{isBn ? "ডিল নির্বাচন *" : "Select Deal *"}</Label>
                <select
                  required
                  value={selectedDealId}
                  onChange={(e) => setSelectedDealId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  {dealResults.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.eiin} — {d.institutionName} ({d.currentStage})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {isBn
                  ? "উপরে EIIN বা প্রতিষ্ঠানের নাম দিয়ে ডিল খুঁজুন।"
                  : "Search by EIIN or institution name above."}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>{isBn ? "মোট টাকা (BDT) *" : "Gross Amount (BDT) *"}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={grossBdt}
                  onChange={(e) => setGrossBdt(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "ছাড় (BDT)" : "Discount (BDT)"}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountBdt}
                  onChange={(e) => setDiscountBdt(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "নিট প্রদেয়" : "Net Payable"}</Label>
                <div className="flex h-9 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900">
                  ৳
                  {Math.max(
                    0,
                    (Number(grossBdt) || 0) - (Number(discountBdt) || 0)
                  ).toLocaleString()}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label>{isBn ? "ভাউচার ফাইল / সংযুক্তি (ঐচ্ছিক, max 10MB)" : "Attachment File (Optional, max 10MB)"}</Label>
              <Input
                type="file"
                accept=".pdf,image/*,.xlsx,.xls"
                onChange={(e) => setAttachmentFile(e.target.files?.[0] ?? null)}
              />
            </div>

            <div className="space-y-1">
              <Label>{isBn ? "নোট" : "Notes"}</Label>
              <Input
                value={voucherNotes}
                onChange={(e) => setVoucherNotes(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={submitApproval}
                onChange={(e) => setSubmitApproval(e.target.checked)}
              />
              {isBn
                ? "সরাসরি অনুমোদনের জন্য জমা দিন (PENDING_APPROVAL)"
                : "Submit directly for approval (PENDING_APPROVAL)"}
            </label>

            {createErr ? (
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {createErr}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>
                {isBn ? "বাতিল" : "Cancel"}
              </Button>
              <Button type="submit" disabled={creatingVoucher}>
                {creatingVoucher ? "..." : isBn ? "ভাউচার তৈরি করুন" : "Create Voucher"}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        open={Boolean(reviewVoucher)}
        onClose={() => setReviewVoucher(null)}
        title={
          reviewVoucher
            ? `${isBn ? "ভাউচার পর্যালোচনা" : "Review Voucher"}: ${reviewVoucher.voucherNumber}`
            : ""
        }
        subtitle={
          reviewVoucher
            ? `${reviewVoucher.institutionName} · ${formatBdtFromPaisa(reviewVoucher.netAmountPaisa, locale)}`
            : undefined
        }
      >
        {reviewVoucher ? (
          <form onSubmit={handleReviewSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>{isBn ? "সিদ্ধান্ত *" : "Decision *"}</Label>
              <select
                value={reviewDecision}
                onChange={(e) =>
                  setReviewDecision(e.target.value as typeof reviewDecision)
                }
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
              >
                {reviewVoucher.approvalStatus === "DRAFT" ? (
                  <option value="SUBMIT">{isBn ? "অনুমোদনের জন্য জমা দিন" : "SUBMIT"}</option>
                ) : null}
                {canApprove && reviewVoucher.approvalStatus === "PENDING_APPROVAL" ? (
                  <>
                    <option value="APPROVE">{isBn ? "অনুমোদন করুন (APPROVE)" : "APPROVE"}</option>
                    <option value="REJECT">{isBn ? "প্রত্যাখ্যান করুন (REJECT)" : "REJECT"}</option>
                  </>
                ) : null}
                {canApprove && reviewVoucher.approvalStatus !== "VOID" ? (
                  <option value="VOID">{isBn ? "বাতিল করুন (VOID)" : "VOID"}</option>
                ) : null}
              </select>
            </div>
            <div className="space-y-1">
              <Label>{isBn ? "মন্তব্য / কারণ" : "Reason / Note"}</Label>
              <Input
                placeholder={isBn ? "REJECT বা VOID করলে কারণ লিখুন..." : "Mandatory when rejecting or voiding..."}
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
              />
            </div>
            {reviewErr ? (
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {reviewErr}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setReviewVoucher(null)}>
                {isBn ? "বাতিল" : "Cancel"}
              </Button>
              <Button type="submit" disabled={reviewing}>
                {reviewing ? "..." : isBn ? "নিশ্চিত করুন" : "Submit Decision"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(payVoucher)}
        onClose={() => setPayVoucher(null)}
        title={
          payVoucher
            ? `${isBn ? "পেমেন্ট গ্রহণ" : "Record Payment"}: ${payVoucher.voucherNumber}`
            : ""
        }
        subtitle={
          payVoucher
            ? `${payVoucher.institutionName} · ${isBn ? "বাকি" : "Remaining"}: ${formatBdtFromPaisa(Math.max(0, payVoucher.netAmountPaisa - payVoucher.paidAmountPaisa), locale)}`
            : undefined
        }
      >
        {payVoucher ? (
          <form onSubmit={handlePaymentSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{isBn ? "পরিমাণ (BDT) *" : "Amount (BDT) *"}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  autoFocus
                  value={payAmountBdt}
                  onChange={(e) => setPayAmountBdt(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>{isBn ? "পেমেন্ট মাধ্যম *" : "Payment Method *"}</Label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                  <option value="CASH">CASH</option>
                  <option value="BKASH">BKASH</option>
                  <option value="NAGAD">NAGAD</option>
                  <option value="CHEQUE">CHEQUE</option>
                  <option value="OTHER">OTHER</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>{isBn ? "ট্রানজেকশন / রেফারেন্স নম্বর" : "Transaction Reference"}</Label>
              <Input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>{isBn ? "নোট" : "Notes"}</Label>
              <Input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
              />
            </div>
            {payErr ? (
              <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {payErr}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPayVoucher(null)}>
                {isBn ? "বাতিল" : "Cancel"}
              </Button>
              <Button type="submit" disabled={paying}>
                {paying ? "..." : isBn ? "পেমেন্ট সংরক্ষণ" : "Save Payment"}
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
              applyFilters();
            }}
            className="grid gap-3 md:grid-cols-4"
          >
            <Input
              placeholder={
                isBn
                  ? "ভাউচার #, EIIN বা প্রতিষ্ঠানের নাম..."
                  : "Voucher #, EIIN, or institution..."
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              value={approvalStatus}
              onChange={(e) => setApprovalStatus(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">
                {isBn ? "সকল অনুমোদন অবস্থা" : "All Approval Statuses"}
              </option>
              <option value="DRAFT">{isBn ? "খসড়া (DRAFT)" : "DRAFT"}</option>
              <option value="PENDING_APPROVAL">
                {isBn ? "অনুমোদনের অপেক্ষায়" : "PENDING_APPROVAL"}
              </option>
              <option value="APPROVED">{isBn ? "অনুমোদিত" : "APPROVED"}</option>
              <option value="REJECTED">{isBn ? "প্রত্যাখ্যাত" : "REJECTED"}</option>
              <option value="VOID">{isBn ? "বাতিল (VOID)" : "VOID"}</option>
            </select>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">
                {isBn ? "সকল পেমেন্ট অবস্থা" : "All Payment Statuses"}
              </option>
              <option value="UNPAID">{isBn ? "অপরিশোধিত" : "UNPAID"}</option>
              <option value="PARTIALLY_PAID">
                {isBn ? "আংশিক পরিশোধিত" : "PARTIALLY_PAID"}
              </option>
              <option value="FULLY_PAID">
                {isBn ? "সম্পূর্ণ পরিশোধিত" : "FULLY_PAID"}
              </option>
            </select>
            <Button type="submit" size="sm">
              {isBn ? "খুঁজুন" : "Filter"}
            </Button>
          </form>

          {/* Mobile Voucher Cards */}
          <div className="space-y-3 md:hidden">
            {items.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                {copy.noRecords}
              </p>
            ) : (
              items.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {v.voucherNumber}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDhakaDateTime(v.createdAt, locale)}
                    </span>
                  </div>
                  <p className="mt-1.5 font-semibold text-slate-900">
                    {v.institutionName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    EIIN {v.eiin} · {v.createdByName ?? "—"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <StageBadge stage={v.dealStage} locale={locale} />
                    <SaleStatusBadge status={v.dealStatus} locale={locale} />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">
                        {formatBdtFromPaisa(v.netAmountPaisa, locale)}
                      </span>{" "}
                      <span className="text-emerald-700">
                        ({isBn ? "জমা" : "Paid"}: {formatBdtFromPaisa(v.paidAmountPaisa, locale)})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {canApprove && v.approvalStatus === "PENDING_APPROVAL" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openReviewModal(v, "APPROVE")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isBn ? "অনুমোদন" : "Approve"}
                        </Button>
                      ) : null}
                      {canRecordPayment &&
                      v.approvalStatus === "APPROVED" &&
                      v.paymentStatus !== "FULLY_PAID" ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openPaymentModal(v)}
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          {isBn ? "পেমেন্ট" : "Pay"}
                        </Button>
                      ) : null}
                      {v.attachmentKey ? (
                        <Button asChild size="sm" variant="outline">
                          <a
                            href={`/api/vouchers/${v.id}/attachment`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      ) : null}
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/vouchers/${v.id}` as Route}>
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
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-4">{isBn ? "ভাউচার #" : "Voucher #"}</th>
                  <th className="py-2 pr-4">{isBn ? "প্রতিষ্ঠান" : "Institution"}</th>
                  <th className="py-2 pr-4">{isBn ? "অনুমোদন / পেমেন্ট" : "Approval / Payment"}</th>
                  <th className="py-2 pr-4">{isBn ? "নিট / জমা (টাকা)" : "Net / Paid (BDT)"}</th>
                  <th className="py-2 pr-4">{isBn ? "ডিল ধাপ ও অবস্থা" : "Deal Stage & Status"}</th>
                  <th className="py-2 pr-4">{isBn ? "তারিখ" : "Created"}</th>
                  <th className="py-2 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      {copy.noRecords}
                    </td>
                  </tr>
                ) : (
                  items.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">
                        {v.voucherNumber}
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">
                          {v.institutionName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          EIIN {v.eiin} · By {v.createdByName ?? "—"}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 space-x-1">
                        <Badge
                          variant={
                            v.approvalStatus === "APPROVED"
                              ? "success"
                              : v.approvalStatus === "REJECTED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {v.approvalStatus}
                        </Badge>
                        <Badge
                          variant={
                            v.paymentStatus === "FULLY_PAID"
                              ? "success"
                              : v.paymentStatus === "PARTIALLY_PAID"
                                ? "warning"
                                : "outline"
                          }
                        >
                          {v.paymentStatus}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold">
                          ৳{(v.netAmountPaisa / 100).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          Paid: ৳{(v.paidAmountPaisa / 100).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 space-y-1">
                        <div>
                          <StageBadge stage={v.dealStage} locale={locale} />
                        </div>
                        <div>
                          <SaleStatusBadge status={v.dealStatus} locale={locale} />
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-500">
                        {formatDhakaDateTime(v.createdAt, locale)}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {canApprove && v.approvalStatus === "PENDING_APPROVAL" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openReviewModal(v, "APPROVE")}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {isBn ? "অনুমোদন" : "Review"}
                            </Button>
                          ) : null}
                          {canRecordPayment &&
                          v.approvalStatus === "APPROVED" &&
                          v.paymentStatus !== "FULLY_PAID" ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openPaymentModal(v)}
                            >
                              <Wallet className="h-3.5 w-3.5" />
                              {isBn ? "পেমেন্ট" : "Pay"}
                            </Button>
                          ) : null}
                          {v.attachmentKey ? (
                            <Button asChild size="sm" variant="ghost">
                              <a
                                href={`/api/vouchers/${v.id}/attachment`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={isBn ? "সংযুক্তি ডাউনলোড" : "Download Attachment"}
                              >
                                <FileDown className="h-3.5 w-3.5" />
                              </a>
                            </Button>
                          ) : null}
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/vouchers/${v.id}` as Route}>
                              {isBn ? "বিস্তারিত" : "Open"}
                            </Link>
                          </Button>
                        </div>
                      </td>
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
