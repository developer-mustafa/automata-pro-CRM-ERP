"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SaleStatusBadge, StageBadge } from "@/components/crm/status-badges";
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
  formatDhakaDateTime,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import type { AppLocale } from "@/lib/i18n/dictionary";

interface VoucherDetailClientProps {
  locale: AppLocale;
  canApprove: boolean;
  canSubmitDraft: boolean;
  canRecordPayment: boolean;
  voucher: {
    id: string;
    voucherNumber: string;
    approvalStatus: string;
    paymentStatus: string;
    grossAmountPaisa: number;
    discountAmountPaisa: number;
    netAmountPaisa: number;
    paidAmountPaisa: number;
    attachmentKey?: string | null;
    notes: string | null;
    rejectionReason: string | null;
    createdAt: string;
  };
  institution: {
    id: string;
    eiin: string;
    name: string;
  };
  deal: {
    id: string;
    currentStage: SalesStage;
    saleStatus: SaleStatus;
    completionMode: string | null;
  };
  createdByName: string | null;
  payments: Array<{
    id: string;
    amountPaisa: number;
    paymentMethod: string;
    paymentReference: string | null;
    notes: string | null;
    paidAt: string;
    recordedByName: string;
  }>;
}

export function VoucherDetailClient({
  locale,
  canApprove,
  canSubmitDraft,
  canRecordPayment,
  voucher,
  institution,
  deal,
  createdByName,
  payments,
}: VoucherDetailClientProps) {
  const router = useRouter();
  const [decisionReason, setDecisionReason] = useState("");
  const [deciding, setDeciding] = useState(false);

  const remainingPaisa = Math.max(
    0,
    voucher.netAmountPaisa - voucher.paidAmountPaisa
  );
  const [payAmountBdt, setPayAmountBdt] = useState(
    remainingPaisa > 0 ? String(remainingPaisa / 100) : ""
  );
  const [payMethod, setPayMethod] = useState("BANK_TRANSFER");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [recordingPay, setRecordingPay] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleDecision(
    decision: "SUBMIT" | "APPROVE" | "REJECT" | "VOID"
  ) {
    setFeedback(null);
    setDeciding(true);
    try {
      const res = await fetch(`/api/vouchers/${voucher.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reason: decisionReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Decision failed" });
        return;
      }
      setDecisionReason("");
      setFeedback({ type: "ok", text: `Voucher updated (${decision}).` });
      router.refresh();
    } finally {
      setDeciding(false);
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setRecordingPay(true);
    try {
      const idempotencyKey = `ui-${crypto.randomUUID()}`;
      const res = await fetch(`/api/vouchers/${voucher.id}/payments`, {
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
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        autoCompletedSale?: boolean;
      } | null;
      if (!res.ok) {
        setFeedback({ type: "err", text: json?.error ?? "Payment failed" });
        return;
      }
      setPayRef("");
      setPayNotes("");
      setFeedback({
        type: "ok",
        text: json?.autoCompletedSale
          ? "Payment recorded and sale automatically marked WON!"
          : "Payment recorded cleanly (partial/installment ledger updated).",
      });
      router.refresh();
    } finally {
      setRecordingPay(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/vouchers" className="text-xs text-slate-600 hover:underline">
            ← Vouchers Ledger
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-bold text-slate-900">
              {voucher.voucherNumber}
            </h1>
            <Badge
              variant={
                voucher.approvalStatus === "APPROVED"
                  ? "success"
                  : voucher.approvalStatus === "REJECTED"
                    ? "destructive"
                    : "secondary"
              }
            >
              {voucher.approvalStatus}
            </Badge>
            <Badge
              variant={
                voucher.paymentStatus === "FULLY_PAID"
                  ? "success"
                  : voucher.paymentStatus === "PARTIALLY_PAID"
                    ? "warning"
                    : "outline"
              }
            >
              {voucher.paymentStatus}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {institution.name} (EIIN {institution.eiin}) · Created by{" "}
            {createdByName ?? "—"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StageBadge stage={deal.currentStage} locale={locale} />
          <SaleStatusBadge status={deal.saleStatus} locale={locale} />
          {voucher.attachmentKey ? (
            <Button asChild size="sm" variant="outline">
              <a
                href={`/api/vouchers/${voucher.id}/attachment`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {locale === "bn" ? "সংযুক্তি দেখুন" : "View Attachment"}
              </a>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="outline">
            <Link href={`/sales/${deal.id}` as Route}>
              {locale === "bn" ? "ডিল খুলুন" : "Open Deal"}
            </Link>
          </Button>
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
            <CardTitle>Financial Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Gross Amount</span>
              <span className="font-medium">
                ৳{(voucher.grossAmountPaisa / 100).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Discount</span>
              <span className="font-medium">
                ৳{(voucher.discountAmountPaisa / 100).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2">
              <span className="font-semibold">Net Payable</span>
              <span className="font-bold text-slate-900">
                ৳{(voucher.netAmountPaisa / 100).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Paid So Far</span>
              <span className="font-bold text-emerald-700">
                ৳{(voucher.paidAmountPaisa / 100).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Remaining Balance</span>
              <span className="font-bold text-amber-800">
                ৳{(remainingPaisa / 100).toLocaleString()}
              </span>
            </div>
            {voucher.rejectionReason ? (
              <p className="mt-2 rounded bg-rose-50 p-2 text-xs text-rose-800">
                Reason: {voucher.rejectionReason}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Approval Workflow</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {voucher.approvalStatus === "DRAFT" && canSubmitDraft ? (
              <Button
                type="button"
                size="sm"
                disabled={deciding}
                onClick={() => void handleDecision("SUBMIT")}
              >
                Submit for Approval
              </Button>
            ) : null}

            {canApprove &&
            (voucher.approvalStatus === "DRAFT" ||
              voucher.approvalStatus === "PENDING_APPROVAL") ? (
              <div className="space-y-2">
                <Input
                  placeholder="Reason (required if rejecting/voiding)..."
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={deciding}
                    onClick={() => void handleDecision("APPROVE")}
                  >
                    Approve Voucher
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deciding}
                    onClick={() => void handleDecision("REJECT")}
                  >
                    Reject
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={deciding}
                    onClick={() => void handleDecision("VOID")}
                  >
                    Void
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Approval State: <strong>{voucher.approvalStatus}</strong>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Record Payment</CardTitle>
            <CardDescription>
              Transactional &amp; idempotent. Partial payment marks PARTIALLY_PAID; 100% approved Stage 4 triggers AUTO WON.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canRecordPayment &&
            voucher.approvalStatus === "APPROVED" &&
            remainingPaisa > 0 ? (
              <form onSubmit={handleRecordPayment} className="space-y-2.5">
                <div className="space-y-1">
                  <Label>Amount (BDT) *</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={remainingPaisa / 100}
                    required
                    value={payAmountBdt}
                    onChange={(e) => setPayAmountBdt(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Method *</Label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="BKASH">bKash</option>
                    <option value="NAGAD">Nagad</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <Input
                  placeholder="Reference / TxID (optional)"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                />
                <Input
                  placeholder="Payment notes"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={recordingPay}>
                  {recordingPay ? "..." : "Record Payment"}
                </Button>
              </form>
            ) : (
              <p className="text-xs text-slate-500">
                {voucher.paymentStatus === "FULLY_PAID"
                  ? "Voucher is fully paid."
                  : voucher.approvalStatus !== "APPROVED"
                    ? "Voucher must be APPROVED before recording payments."
                    : "Payment recording requires payments.record permission."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment Ledger ({payments.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-xs text-slate-500">No payments recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-4">Date (BDT)</th>
                  <th className="py-2 pr-4">Method</th>
                  <th className="py-2 pr-4">Amount (BDT)</th>
                  <th className="py-2 pr-4">Reference</th>
                  <th className="py-2">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4">
                      {formatDhakaDateTime(p.paidAt, locale)}
                    </td>
                    <td className="py-2.5 pr-4">
                      <Badge variant="outline">{p.paymentMethod}</Badge>
                    </td>
                    <td className="py-2.5 pr-4 font-semibold text-emerald-700">
                      ৳{(p.amountPaisa / 100).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono">
                      {p.paymentReference ?? "—"}
                    </td>
                    <td className="py-2.5">{p.recordedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
