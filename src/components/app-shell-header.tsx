"use client";

import type { Route } from "next";
import {
  BarChart3,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  GraduationCap,
  Home,
  Kanban,
  Menu,
  PieChart,
  Receipt,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState, type ComponentType } from "react";
import { NotificationsBell } from "@/components/crm/notifications-bell";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AuthenticatedUser } from "@/lib/auth/guards";
import { getAuthCopy, getCrmCopy, type AppLocale } from "@/lib/i18n/dictionary";

interface AppShellHeaderProps {
  user: AuthenticatedUser | null;
  locale: AppLocale;
}

interface NavItem {
  href: Route;
  label: string;
  compactLabel: string;
  visible: boolean;
  icon: ComponentType<{ className?: string }>;
  mobileBar?: boolean;
}

export function AppShellHeader({ user, locale }: AppShellHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const copy = getAuthCopy(locale);
  const crmCopy = getCrmCopy(locale);
  const isBn = locale === "bn";
  const [switching, setSwitching] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const perms = new Set(user?.permissions ?? []);
  const navLinks: NavItem[] = [
    {
      href: "/" as Route,
      label: copy.navHome,
      compactLabel: copy.navHome,
      visible: Boolean(user),
      icon: Home,
      mobileBar: true,
    },
    {
      href: "/institutions" as Route,
      label: crmCopy.navInstitutions,
      compactLabel: isBn ? "প্রতিষ্ঠান" : "Institutions",
      visible: perms.has("institutions.view"),
      icon: Building2,
      mobileBar: true,
    },
    {
      href: "/sales" as Route,
      label: crmCopy.navSales,
      compactLabel: isBn ? "বিক্রয় ড্যাশবোর্ড" : "Sales",
      visible: perms.has("sales.view"),
      icon: BarChart3,
      mobileBar: true,
    },
    {
      href: "/sales/pipeline" as Route,
      label: crmCopy.navPipeline,
      compactLabel: isBn ? "পাইপলাইন" : "Pipeline",
      visible: perms.has("sales.view"),
      icon: Kanban,
      mobileBar: true,
    },
    {
      href: "/followups" as Route,
      label: crmCopy.navFollowups,
      compactLabel: crmCopy.navFollowups,
      visible: perms.has("followups.view"),
      icon: CalendarClock,
      mobileBar: true,
    },
    {
      href: "/vouchers" as Route,
      label: crmCopy.navVouchers,
      compactLabel: isBn ? "ভাউচার" : "Vouchers",
      visible: perms.has("vouchers.view"),
      icon: Receipt,
    },
    {
      href: "/imports" as Route,
      label: crmCopy.navImports,
      compactLabel: isBn ? "এক্সেল ইমপোর্ট" : "Imports",
      visible: perms.has("imports.manage"),
      icon: FileSpreadsheet,
    },
    {
      href: "/reports" as Route,
      label: crmCopy.navReports,
      compactLabel: crmCopy.navReports,
      visible: perms.has("reports.view"),
      icon: PieChart,
    },
    {
      href: "/admin/team" as Route,
      label: copy.navTeam,
      compactLabel: copy.navTeam,
      visible: perms.has("users.manage"),
      icon: Users,
    },
    {
      href: "/admin/roles" as Route,
      label: copy.navRoles,
      compactLabel: copy.navRoles,
      visible: perms.has("roles.manage") || perms.has("users.manage"),
      icon: ShieldCheck,
    },
    {
      href: "/profile" as Route,
      label: copy.navProfile,
      compactLabel: isBn ? "প্রোফাইল" : "Profile",
      visible: Boolean(user),
      icon: UserCircle,
    },
  ];

  const visibleLinks = navLinks.filter((item) => item.visible);
  const desktopBarLinks = visibleLinks.filter((item) => item.href !== "/profile");
  const mobileBarLinks = visibleLinks.filter((item) => item.mobileBar).slice(0, 5);

  function isActivePath(href: string): boolean {
    if (href === "/") return pathname === "/";
    if (href === "/sales") return pathname === "/sales";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function toggleLocale(nextLocale: AppLocale) {
    if (nextLocale === locale || switching) return;
    setSwitching(true);
    try {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: nextLocale }),
      });
      router.refresh();
    } finally {
      setSwitching(false);
    }
  }

  async function handleSignOut() {
    setMobileMenuOpen(false);
    await signOut({ redirect: false });
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        {/* Top Brand + User Controls Row */}
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
          <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-xs">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="flex flex-col">
              <span className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                {copy.brand}
              </span>
              <span className="hidden whitespace-nowrap text-[11px] text-slate-500 sm:block">
                {copy.subtitle}
              </span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggle locale={locale} />
            {user ? <NotificationsBell locale={locale} /> : null}

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-xs">
              <button
                type="button"
                disabled={switching}
                onClick={() => toggleLocale("bn")}
                className={`rounded-md px-2 py-1 font-semibold transition ${
                  locale === "bn"
                    ? "bg-white text-emerald-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                disabled={switching}
                onClick={() => toggleLocale("en")}
                className={`rounded-md px-2 py-1 font-semibold transition ${
                  locale === "en"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                EN
              </button>
            </div>

            {user ? (
              <div className="hidden items-center gap-2 lg:flex">
                <Link
                  href="/profile"
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1 transition ${
                    isActivePath("/profile")
                      ? "border-emerald-200 bg-emerald-50"
                      : "border-slate-200 bg-slate-50/70 hover:bg-slate-100"
                  }`}
                >
                  <UserCircle className="h-4 w-4 text-slate-600" />
                  <div className="text-left leading-tight">
                    <p className="max-w-36 truncate text-xs font-semibold text-slate-900">
                      {user.name}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {user.roles[0]
                        ? isBn
                          ? user.roles[0].nameBn
                          : user.roles[0].nameEn
                        : copy.navProfile}
                    </p>
                  </div>
                </Link>
                <Button variant="outline" size="sm" onClick={handleSignOut}>
                  {copy.signOut}
                </Button>
              </div>
            ) : (
              <Button asChild size="sm">
                <Link href="/login">{copy.signIn}</Link>
              </Button>
            )}

            {user ? (
              <button
                type="button"
                aria-label={isBn ? "মেনু খুলুন" : "Toggle menu"}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Menu className="h-4 w-4" />
                )}
              </button>
            ) : null}
          </div>
        </div>

        {/* Desktop Clean Navigation Strip (No Horizontal Scrollbar, No Clipping) */}
        {user ? (
          <div className="hidden border-t border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/70 lg:block">
            <nav
              aria-label="Primary Navigation"
              className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-6 py-1.5"
            >
              {desktopBarLinks.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-700 hover:bg-white hover:text-slate-900 hover:shadow-2xs"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{item.compactLabel}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : null}

        {/* Mobile Drawer Menu */}
        {user && mobileMenuOpen ? (
          <div className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg dark:border-slate-800 dark:bg-slate-900 lg:hidden">
            <div className="mb-3 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {user.name}
                </p>
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {user.roles.map((r) => (
                    <Badge key={r.id} variant="secondary" className="text-[10px]">
                      {isBn ? r.nameBn : r.nameEn}
                    </Badge>
                  ))}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                {copy.signOut}
              </Button>
            </div>

            <nav className="grid grid-cols-2 gap-1.5">
              {visibleLinks.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      active
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : null}
      </header>

      {/* Mobile Bottom Quick-Navigation Bar */}
      {user && mobileBarLinks.length > 0 ? (
        <nav
          aria-label="Mobile Quick Navigation"
          className="fixed inset-x-0 bottom-0 z-40 grid border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden"
          style={{
            gridTemplateColumns: `repeat(${mobileBarLinks.length}, minmax(0, 1fr))`,
          }}
        >
          {mobileBarLinks.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${
                  active
                    ? "text-emerald-700"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="max-w-full truncate px-1">
                  {item.compactLabel}
                </span>
              </Link>
            );
          })}
        </nav>
      ) : null}
    </>
  );
}
