"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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
import { formatDhakaDateTime } from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface ImportBatchItem {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  sourceSheetName: string;
  sourceBanner: string | null;
  detectedHeaderRow: number;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateInFileRows: number;
  warningRows: number;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  createdAt: string;
  completedAt: string | null;
}

interface StagedPreviewResult {
  batch: ImportBatchItem;
  previewRows: Array<{
    rowNumber: number;
    eiin: string | null;
    status: string;
    errors: string[];
    warnings: string[];
  }>;
  errorsSample: Array<{
    rowNumber: number;
    eiin: string | null;
    severity: string;
    message: string;
  }>;
}

export function ImportsClient({
  locale,
  initialBatches,
}: {
  locale: AppLocale;
  initialBatches: ImportBatchItem[];
}) {
  const router = useRouter();
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";

  const [batches, setBatches] = useState<ImportBatchItem[]>(initialBatches);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [staging, setStaging] = useState(false);
  const [applying, setApplying] = useState(false);
  const [staged, setStaged] = useState<StagedPreviewResult | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function refreshBatches() {
    const res = await fetch("/api/imports", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { batches?: ImportBatchItem[] };
    if (json.batches) setBatches(json.batches);
  }

  async function handleStageSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setFeedback(null);
    setStaging(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/imports", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json().catch(() => null)) as
        | (StagedPreviewResult & { error?: string })
        | null;

      if (!res.ok || !json?.batch) {
        setFeedback({
          type: "err",
          text: json?.error ?? "Failed to stage Excel file",
        });
        return;
      }

      setStaged(json);
      setSelectedFile(null);
      setFeedback({
        type: "ok",
        text: isBn
          ? `ফাইল প্রিভিউ প্রস্তুত (${json.batch.validRows}টি বৈধ সারি)।`
          : `Staged ${json.batch.validRows} valid rows ready to apply.`,
      });
      await refreshBatches();
    } catch {
      setFeedback({ type: "err", text: "Upload failed" });
    } finally {
      setStaging(false);
    }
  }

  async function handleApplyBatch(batchId: string) {
    setApplying(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/imports/${batchId}/apply`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        batch?: ImportBatchItem;
      } | null;

      if (!res.ok || !json?.batch) {
        setFeedback({
          type: "err",
          text: json?.error ?? "Failed to apply import batch",
        });
        return;
      }

      setStaged(null);
      setFeedback({
        type: "ok",
        text: isBn
          ? `ইমপোর্ট সম্পন্ন: নতুন ${json.batch.insertedCount}, হালনাগাদ ${json.batch.updatedCount}, বাদ ${json.batch.skippedCount}।`
          : `Applied: ${json.batch.insertedCount} inserted, ${json.batch.updatedCount} updated, ${json.batch.skippedCount} skipped.`,
      });
      await refreshBatches();
      router.refresh();
    } catch {
      setFeedback({ type: "err", text: "Network error" });
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{copy.importsTitle}</h1>
        <p className="mt-1 text-sm text-slate-600">{copy.importsDesc}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {isBn ? "নতুন এক্সেল ফাইল (.xlsx) আপলোড করুন" : "Upload BANBEIS Excel (.xlsx)"}
          </CardTitle>
          <CardDescription>
            {isBn
              ? "ব্যানবেইস হেডার স্বয়ংক্রিয়ভাবে সনাক্ত হবে। পুনরায় ইমপোর্ট করলেও সিআরএম তথ্য পরিবর্তিত হবে না।"
              : "Auto-detects EIIN_NO headers across banner rows. Re-imports never overwrite CRM priority, assignees, deals, or contacts."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleStageSubmit} className="flex flex-wrap items-center gap-3">
            <Input
              type="file"
              accept=".xlsx"
              required
              className="max-w-md"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
            <Button type="submit" disabled={staging || !selectedFile}>
              {staging
                ? isBn
                  ? "বিশ্লেষণ হচ্ছে..."
                  : "Staging..."
                : isBn
                  ? "প্রিভিউ ও যাচাই করুন"
                  : "Preview & Validate"}
            </Button>
          </form>

          {feedback ? (
            <p
              role="alert"
              className={`mt-4 rounded-md border px-3 py-2 text-xs ${
                feedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {feedback.text}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {staged ? (
        <Card className="border-sky-200">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle>
                  {isBn ? "স্টেজড প্রিভিউ" : "Staged Preview"}: {staged.batch.fileName}
                </CardTitle>
                <CardDescription>
                  {isBn
                    ? `হেডার সারি #${staged.batch.detectedHeaderRow} · মোট ${staged.batch.totalRows} · বৈধ ${staged.batch.validRows} · অবৈধ ${staged.batch.invalidRows} · ডুপ্লিকেট EIIN ${staged.batch.duplicateInFileRows} · সতর্কতা ${staged.batch.warningRows}`
                    : `Header Row #${staged.batch.detectedHeaderRow} · Total ${staged.batch.totalRows} · Valid ${staged.batch.validRows} · Invalid ${staged.batch.invalidRows} · Duplicate EIIN ${staged.batch.duplicateInFileRows} · Warnings ${staged.batch.warningRows}`}
                </CardDescription>
              </div>
              <Button
                type="button"
                disabled={applying || staged.batch.validRows === 0}
                onClick={() => void handleApplyBatch(staged.batch.id)}
              >
                {applying
                  ? isBn
                    ? "আপলোড হচ্ছে..."
                    : "Applying..."
                  : isBn
                    ? "নিশ্চিত করে ডাটাবেসে সংরক্ষণ করুন"
                    : "Confirm & Apply Upsert"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {staged.errorsSample.length > 0 ? (
              <div className="max-h-60 overflow-auto rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs">
                <p className="mb-2 font-semibold text-amber-900">
                  Validation Errors / Warnings ({staged.errorsSample.length} shown)
                </p>
                <ul className="space-y-1">
                  {staged.errorsSample.slice(0, 30).map((err, idx) => (
                    <li key={`${err.rowNumber}-${idx}`}>
                      Row {err.rowNumber} (EIIN {err.eiin ?? "—"}) [{err.severity}]: {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{isBn ? "ইমপোর্ট ইতিহাস" : "Import History"}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">{isBn ? "ফাইল" : "File"}</th>
                  <th className="py-2 pr-3">{isBn ? "অবস্থা" : "Status"}</th>
                  <th className="py-2 pr-3">{isBn ? "মোট / বৈধ" : "Total / Valid"}</th>
                  <th className="py-2 pr-3">{isBn ? "নতুন / আপডেট / বাদ" : "Inserted / Updated / Skipped"}</th>
                  <th className="py-2 pr-3">{isBn ? "সময়" : "Created (BDT)"}</th>
                  <th className="py-2 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      {copy.noRecords}
                    </td>
                  </tr>
                ) : (
                  batches.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        <div>{b.fileName}</div>
                        <div className="text-[11px] text-slate-500">
                          Sheet: {b.sourceSheetName} · Header Row #{b.detectedHeaderRow}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            b.status === "COMPLETED"
                              ? "success"
                              : b.status === "FAILED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {b.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3">
                        {b.totalRows.toLocaleString()} / {b.validRows.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3">
                        {b.insertedCount.toLocaleString()} / {b.updatedCount.toLocaleString()} /{" "}
                        {b.skippedCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {formatDhakaDateTime(b.createdAt, locale)}
                      </td>
                      <td className="py-2.5 text-right">
                        {b.status === "STAGED" ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={applying}
                            onClick={() => void handleApplyBatch(b.id)}
                          >
                            {isBn ? "প্রয়োগ করুন" : "Apply"}
                          </Button>
                        ) : null}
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
