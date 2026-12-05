"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SaleStatusBadge, StageBadge } from "@/components/crm/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  createdByName: string | null;
  createdAt: string;
}

export function VouchersClient({
  locale,
  items,
  totalCount,
  filters,
}: {
  locale: AppLocale;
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
        <Button asChild variant="outline" size="sm">
          <Link href="/reports">{copy.navReports}</Link>
        </Button>
      </div>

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
                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">
                        {formatBdtFromPaisa(v.netAmountPaisa, locale)}
                      </span>{" "}
                      <span className="text-emerald-700">
                        ({isBn ? "জমা" : "Paid"}: {formatBdtFromPaisa(v.paidAmountPaisa, locale)})
                      </span>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/vouchers/${v.id}` as Route}>
                        {isBn ? "বিস্তারিত" : "Open"}
                      </Link>
                    </Button>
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
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/vouchers/${v.id}` as Route}>
                            {isBn ? "পরিচালনা" : "Manage"}
                          </Link>
                        </Button>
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
