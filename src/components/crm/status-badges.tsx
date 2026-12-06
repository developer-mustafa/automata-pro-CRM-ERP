import { Badge } from "@/components/ui/badge";
import {
  PRIORITY_CONFIG,
  SALES_STAGE_META,
  SALE_STATUS_META,
  TASK_STATUS_CONFIG,
  type DerivedTaskStatus,
  type PriorityLevel,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import type { AppLocale } from "@/lib/i18n/dictionary";

export function PriorityBadge({
  priority,
  locale,
}: {
  priority: PriorityLevel | null | undefined;
  locale: AppLocale;
}) {
  if (!priority) {
    return (
      <Badge variant="outline" className="text-[11px] text-slate-500">
        {locale === "bn" ? "অগ্রাধিকার নির্ধারিত নয়" : "No Priority"}
      </Badge>
    );
  }
  const cfg = PRIORITY_CONFIG[priority];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      title={cfg.labelEn}
    >
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: cfg.hex }}
      />
      <span>{locale === "bn" ? cfg.labelBn : cfg.labelEn}</span>
    </span>
  );
}

export function StageBadge({
  stage,
  locale,
}: {
  stage: SalesStage;
  locale: AppLocale;
}) {
  const meta = SALES_STAGE_META[stage];
  return (
    <Badge variant="secondary" className="text-[11px] font-semibold">
      {meta.order}. {locale === "bn" ? meta.labelBn : meta.labelEn}
    </Badge>
  );
}

const STATUS_STYLE: Record<
  "slate" | "blue" | "amber" | "indigo" | "purple" | "emerald" | "rose",
  string
> = {
  slate:
    "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
  blue: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  amber:
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
  indigo:
    "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200",
  purple:
    "border-purple-300 bg-purple-50 text-purple-900 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200",
  emerald:
    "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  rose: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
};

export function SaleStatusBadge({
  status,
  locale,
}: {
  status: SaleStatus;
  locale: AppLocale;
}) {
  const meta = SALE_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[meta.tone]}`}
    >
      {locale === "bn" ? meta.labelBn : meta.labelEn}
    </span>
  );
}

export function TaskStatusBadge({
  status,
  locale,
}: {
  status: DerivedTaskStatus;
  locale: AppLocale;
}) {
  const cfg = TASK_STATUS_CONFIG[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: cfg.hex }}
      />
      <span>{locale === "bn" ? cfg.labelBn : cfg.labelEn}</span>
    </span>
  );
}
