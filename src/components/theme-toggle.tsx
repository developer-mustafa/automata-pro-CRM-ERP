"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import type { AppLocale } from "@/lib/i18n/dictionary";

export type ThemeMode = "light" | "dark" | "system";

const STORAGE_KEY = "crm-theme";
const THEME_CHANGE_EVENT = "crm-theme-change";

function parseThemeMode(raw: string | null): ThemeMode {
  if (raw === "light" || raw === "dark" || raw === "system") {
    return raw;
  }
  return "system";
}

function getThemeSnapshot(): ThemeMode {
  if (typeof window === "undefined") return "system";
  return parseThemeMode(window.localStorage.getItem(STORAGE_KEY));
}

function getServerThemeSnapshot(): ThemeMode {
  return "system";
}

function subscribeTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  const media = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  media.addEventListener("change", callback);

  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
    media.removeEventListener("change", callback);
  };
}

function subscribeMounted(): () => void {
  return () => undefined;
}

function applyThemeToDom(mode: ThemeMode) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
}

export function ThemeToggle({
  locale,
  compact = false,
}: {
  locale: AppLocale;
  compact?: boolean;
}) {
  const isBn = locale === "bn";
  const mode = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const mounted = useSyncExternalStore(
    subscribeMounted,
    () => true,
    () => false
  );

  useEffect(() => {
    applyThemeToDom(mode);
  }, [mode]);

  function selectMode(next: ThemeMode) {
    window.localStorage.setItem(STORAGE_KEY, next);
    applyThemeToDom(next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  function cycleCompact() {
    const order: ThemeMode[] = ["light", "dark", "system"];
    const next = order[(order.indexOf(mode) + 1) % order.length] ?? "light";
    selectMode(next);
  }

  if (compact) {
    const label =
      mode === "dark"
        ? isBn
          ? "ডার্ক"
          : "Dark"
        : mode === "light"
          ? isBn
            ? "লাইট"
            : "Light"
          : isBn
            ? "অটো"
            : "Auto";
    return (
      <button
        type="button"
        onClick={cycleCompact}
        aria-label={isBn ? "থিম পরিবর্তন করুন" : "Switch theme"}
        title={`${isBn ? "থিম" : "Theme"}: ${label}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        {mounted && mode === "dark" ? (
          <Moon className="h-3.5 w-3.5 text-amber-400" />
        ) : mounted && mode === "light" ? (
          <Sun className="h-3.5 w-3.5 text-amber-500" />
        ) : (
          <Monitor className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
        )}
        <span className="hidden sm:inline">{mounted ? label : ""}</span>
      </button>
    );
  }

  const options: Array<{
    key: ThemeMode;
    label: string;
    icon: typeof Sun;
  }> = [
    { key: "light", label: isBn ? "লাইট" : "Light", icon: Sun },
    { key: "dark", label: isBn ? "ডার্ক" : "Dark", icon: Moon },
    { key: "system", label: isBn ? "অটো" : "Auto", icon: Monitor },
  ];

  return (
    <div
      role="group"
      aria-label={isBn ? "থিম মোড" : "Theme mode"}
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800/90"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = mounted && mode === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => selectMode(opt.key)}
            title={opt.label}
            aria-pressed={active}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
              active
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
