"use client";

import { useCallback, useState } from "react";
import type { SealedLiveQuery } from "@neon/realtime/client";
import { useLiveQuery } from "@neon/realtime-react";
import { formatNumberLocale } from "@/lib/constants";
import type { AppLocale } from "@/lib/i18n/dictionary";
import type { LiveAuditEventRow } from "@/lib/realtime/queries";

interface NeonServicesPanelProps {
  locale?: AppLocale;
  initialAuditEvents: LiveAuditEventRow[];
  sealedAuditQuery: SealedLiveQuery<LiveAuditEventRow> | null;
  postgresSummary: {
    database: string;
    tableCount: number;
    institutionCount: number;
    pooled: boolean;
  };
  storageSummary: {
    configured: boolean;
    bucket: string | null;
    region: string | null;
  };
  realtimeConfigured: boolean;
  inngestConfigured?: boolean;
}

function LiveFeedSection({
  initialAuditEvents,
  sealedAuditQuery,
}: {
  initialAuditEvents: LiveAuditEventRow[];
  sealedAuditQuery: SealedLiveQuery<LiveAuditEventRow>;
}) {
  const [query] = useState(sealedAuditQuery);
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [pingLoading, setPingLoading] = useState(false);

  const refreshQuery = useCallback(async () => {
    const res = await fetch("/api/neon/realtime/live", { method: "POST" });
    if (!res.ok) {
      throw new Error(`Failed to renew sealed query (${res.status})`);
    }
    return (await res.json()) as SealedLiveQuery<LiveAuditEventRow>;
  }, []);

  const { data, status, error, utils } = useLiveQuery(query, {
    refreshQuery,
    initialData: initialAuditEvents,
  });

  async function handleSendPing() {
    setPingLoading(true);
    setPingResult(null);
    try {
      const res = await fetch("/api/neon/realtime/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "UI live verification ping" }),
      });
      const json = (await res.json()) as {
        kind?: string;
        txid?: string;
        error?: string;
      };
      if (!res.ok || !json.txid) {
        throw new Error(json.error ?? `HTTP ${res.status}`);
      }
      await utils.awaitTxId(json.txid, 10_000);
      setPingResult(`Synced txid ${json.txid}`);
    } catch (err) {
      setPingResult(
        err instanceof Error ? `Ping failed: ${err.message}` : "Ping failed"
      );
    } finally {
      setPingLoading(false);
    }
  }

  const rows = data ?? initialAuditEvents;

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-700">WebSocket Status:</span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-semibold ${
              status === "live"
                ? "bg-emerald-50 text-emerald-700"
                : status === "error"
                  ? "bg-rose-50 text-rose-700"
                  : "bg-amber-50 text-amber-700"
            }`}
          >
            {status}
          </span>
          {error ? (
            <span className="text-rose-600">{error.message}</span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleSendPing}
          disabled={pingLoading}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {pingLoading ? "Syncing..." : "Trigger Live Ping"}
        </button>
      </div>

      {pingResult ? (
        <p className="text-xs font-medium text-emerald-700">{pingResult}</p>
      ) : null}

      <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-xs">
        {rows.length === 0 ? (
          <p className="py-2 text-center text-slate-500">
            No audit events recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 py-1.5"
              >
                <span className="font-mono font-medium text-slate-800">
                  {row.action}
                </span>
                <span className="truncate text-slate-500">{row.entity_id}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function NeonServicesPanel({
  locale = "bn",
  initialAuditEvents,
  sealedAuditQuery,
  postgresSummary,
  storageSummary,
  realtimeConfigured,
  inngestConfigured = false,
}: NeonServicesPanelProps) {
  const isBn = locale === "bn";
  const [storageStatus, setStorageStatus] = useState<string | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);

  async function handleStorageProbe() {
    setStorageLoading(true);
    setStorageStatus(null);
    try {
      const res = await fetch("/api/neon/storage-probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "ui-probe" }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        bucket?: string;
        bytes?: number;
        signedFetchStatus?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? `HTTP ${res.status}`);
      }
      setStorageStatus(
        `Verified bucket ${json.bucket}: uploaded ${json.bytes}B, signed GET HTTP ${json.signedFetchStatus}, cleaned up.`
      );
    } catch (err) {
      setStorageStatus(
        err instanceof Error ? `Probe error: ${err.message}` : "Probe failed"
      );
    } finally {
      setStorageLoading(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isBn
              ? "সংযুক্ত ক্লাউড ও নিওন স্কিলস (Live Infrastructure)"
              : "Connected Cloud & Neon Skills"}
          </h2>
          <p className="text-xs text-slate-500">
            {isBn
              ? "Lakebase Postgres, Object Storage, Realtime, Vercel Custom Metrics এবং ব্যাকগ্রাউন্ড জব অবস্থা।"
              : "Live status of Lakebase Postgres, Object Storage, Realtime, Vercel Custom Metrics, and Inngest."}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
            Vercel Custom Metrics: Active
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-semibold ${
              inngestConfigured
                ? "bg-emerald-50 text-emerald-800"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            Inngest Jobs: {inngestConfigured ? (isBn ? "সক্রিয়" : "Configured") : isBn ? "লোকাল মোড" : "Local/Dev"}
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Lakebase Postgres
            </h3>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
              {isBn ? "সংযুক্ত" : "Connected"}
            </span>
          </div>
          <dl className="mt-3 space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <dt>{isBn ? "ডাটাবেস" : "Database"}</dt>
              <dd className="font-mono">{postgresSummary.database}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{isBn ? "সংযোগ" : "Connection"}</dt>
              <dd>{postgresSummary.pooled ? "Pooled (-pooler)" : "Direct"}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{isBn ? "টেবিল" : "Tables"}</dt>
              <dd>{formatNumberLocale(postgresSummary.tableCount, locale)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{isBn ? "প্রতিষ্ঠান" : "Institutions"}</dt>
              <dd>{formatNumberLocale(postgresSummary.institutionCount, locale)}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Neon Object Storage
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                storageSummary.configured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {storageSummary.configured
                ? isBn
                  ? "সক্রিয়"
                  : "Configured"
                : isBn
                  ? "অসংযুক্ত"
                  : "Not Configured"}
            </span>
          </div>
          <dl className="mt-3 space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <dt>Bucket</dt>
              <dd className="font-mono">{storageSummary.bucket ?? "—"}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Region</dt>
              <dd className="font-mono">{storageSummary.region ?? "—"}</dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={handleStorageProbe}
            disabled={!storageSummary.configured || storageLoading}
            className="mt-3 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {storageLoading
              ? isBn
                ? "S3 যাচাই হচ্ছে..."
                : "Testing S3..."
              : isBn
                ? "S3 সংযোগ যাচাই করুন"
                : "Verify S3 Round-Trip"}
          </button>
          {storageStatus ? (
            <p className="mt-2 text-xs text-slate-600">{storageStatus}</p>
          ) : null}
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Neon Realtime
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                realtimeConfigured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {realtimeConfigured
                ? isBn
                  ? "সক্রিয়"
                  : "Configured"
                : isBn
                  ? "অসংযুক্ত"
                  : "Not Configured"}
            </span>
          </div>
          <p className="mt-3 text-xs text-slate-600">
            {isBn
              ? "ড্রিজল লাইভ কোয়েরি সিলিং ও রিয়েল-টাইম অডিট স্ট্রিম সক্রিয়।"
              : "Drizzle live query sealing (@neon/realtime-drizzle) & React subscription (useLiveQuery)."}
          </p>
        </div>
      </div>

      {sealedAuditQuery ? (
        <div className="rounded-lg border border-slate-200 p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            {isBn
              ? "লাইভ অডিট ইভেন্ট স্ট্রিম (Neon Realtime)"
              : "Live Audit Event Stream (Neon Realtime)"}
          </h3>
          <LiveFeedSection
            key={sealedAuditQuery.queryFingerprint}
            initialAuditEvents={initialAuditEvents}
            sealedAuditQuery={sealedAuditQuery}
          />
        </div>
      ) : null}
    </section>
  );
}
