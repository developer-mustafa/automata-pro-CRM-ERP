"use client";

import type { Route } from "next";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatDhakaDateTime } from "@/lib/constants";
import { getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

interface NotificationItem {
  id: string;
  type: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsBell({ locale }: { locale: AppLocale }) {
  const copy = getCrmCopy(locale);
  const isBn = locale === "bn";
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        items?: NotificationItem[];
        unreadCount?: number;
      };
      setItems(json.items ?? []);
      setUnreadCount(json.unreadCount ?? 0);
    } catch {
      // Ignore transient network polling errors in header widget
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/notifications", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            items?: NotificationItem[];
            unreadCount?: number;
          } | null
        ) => {
          if (!active || !json) return;
          setItems(json.items ?? []);
          setUnreadCount(json.unreadCount ?? 0);
        }
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function markRead(id: string) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    await fetch(`/api/notifications/${id}/read`, { method: "POST" });
  }

  async function markAllRead() {
    setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
    setUnreadCount(0);
    await fetch("/api/notifications/read-all", { method: "POST" });
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={copy.notificationsTitle}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-700 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="text-xs font-semibold text-slate-900">
              {copy.notificationsTitle} ({unreadCount})
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] font-medium text-sky-700 hover:underline"
              >
                {copy.markAllRead}
              </button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                {copy.notificationsEmpty}
              </p>
            ) : (
              items.slice(0, 15).map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 text-xs ${
                    item.isRead ? "bg-white text-slate-600" : "bg-sky-50/40 text-slate-900"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">
                      {isBn ? item.titleBn : item.titleEn}
                    </p>
                    {!item.isRead ? (
                      <button
                        type="button"
                        onClick={() => void markRead(item.id)}
                        className="shrink-0 text-[10px] text-sky-700 hover:underline"
                      >
                        ✓
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1 text-slate-600">
                    {isBn ? item.bodyBn : item.bodyEn}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{formatDhakaDateTime(item.createdAt, locale)}</span>
                    {item.actionUrl ? (
                      <Link
                        href={item.actionUrl as Route}
                        onClick={() => {
                          if (!item.isRead) void markRead(item.id);
                          setOpen(false);
                        }}
                        className="font-medium text-sky-700 hover:underline"
                      >
                        {isBn ? "খুলুন →" : "Open →"}
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
