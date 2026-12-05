"use client";

import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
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
import { Label } from "@/components/ui/label";
import { getAuthCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface ProfileClientProps {
  locale: AppLocale;
  profile: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    image: string | null;
    preferredLocale: "en" | "bn";
    isActive: boolean;
    lastLoginAt: string | null;
    createdAt: string;
    roles: Array<{ id: string; slug: string; nameEn: string; nameBn: string }>;
    teams: Array<{ id: string; name: string; roleInTeam: string }>;
    permissions: string[];
  };
  performance: {
    assignedInstitutions: number;
    totalDeals: number;
    wonDeals: number;
    wonRevenuePaisa: number;
    totalFollowups: number;
    completedContacts: number;
    pendingActionPlans: number;
    overdueActionPlans: number;
    completedActionPlans: number;
  };
}

export function ProfileClient({
  locale,
  profile,
  performance,
}: ProfileClientProps) {
  const router = useRouter();
  const copy = getAuthCopy(locale);
  const isBn = locale === "bn";

  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [image, setImage] = useState(profile.image ?? "");
  const [preferredLocale, setPreferredLocale] = useState<"en" | "bn">(
    profile.preferredLocale
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMessage(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: phone.trim() || null,
          image: image.trim() || null,
          preferredLocale,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setProfileMessage({
          type: "err",
          text: json?.error ?? "Failed to update profile",
        });
        return;
      }

      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: preferredLocale }),
      });

      setProfileMessage({ type: "ok", text: copy.profileSaved });
      router.refresh();
    } catch {
      setProfileMessage({ type: "err", text: "Network error" });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordMessage(null);

    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: "err", text: copy.passwordMismatch });
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setPasswordMessage({
          type: "err",
          text: json?.error ?? "Failed to change password",
        });
        return;
      }

      setPasswordMessage({ type: "ok", text: copy.passwordChanged });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await signOut({ redirect: false });
      router.push("/login");
      router.refresh();
    } catch {
      setPasswordMessage({ type: "err", text: "Network error" });
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {copy.profileTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{profile.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={profile.isActive ? "success" : "destructive"}>
            {profile.isActive ? copy.active : copy.inactive}
          </Badge>
          <span className="text-xs text-slate-500">
            {copy.lastLogin}:{" "}
            {profile.lastLoginAt
              ? new Date(profile.lastLoginAt).toLocaleString()
              : copy.neverLoggedIn}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{copy.profileTitle}</CardTitle>
            <CardDescription>
              {isBn
                ? "আপনার নাম, ফোন নম্বর এবং ভাষা পছন্দ হালনাগাদ করুন।"
                : "Update your contact info and language preference."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="profile-name">{copy.fullName}</Label>
                <Input
                  id="profile-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-email">{copy.email}</Label>
                <Input id="profile-email" value={profile.email} disabled />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-phone">{copy.phone}</Label>
                <Input
                  id="profile-phone"
                  placeholder="+8801XXXXXXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-image">
                  {isBn ? "প্রোফাইল ছবির লিংক (ঐচ্ছিক)" : "Avatar URL (optional)"}
                </Label>
                <Input
                  id="profile-image"
                  type="url"
                  placeholder="https://..."
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-locale">{copy.preferredLocale}</Label>
                <select
                  id="profile-locale"
                  value={preferredLocale}
                  onChange={(e) =>
                    setPreferredLocale(e.target.value === "bn" ? "bn" : "en")
                  }
                  className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900"
                >
                  <option value="en">English</option>
                  <option value="bn">বাংলা</option>
                </select>
              </div>

              {profileMessage ? (
                <p
                  role="alert"
                  className={`rounded-md border px-3 py-2 text-xs ${
                    profileMessage.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {profileMessage.text}
                </p>
              ) : null}

              <Button type="submit" disabled={profileSaving}>
                {profileSaving ? "..." : copy.saveChanges}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{copy.changePasswordTitle}</CardTitle>
            <CardDescription>{copy.resetDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="current-password">{copy.currentPassword}</Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-password">{copy.newPassword}</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">{copy.confirmPassword}</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              {passwordMessage ? (
                <p
                  role="alert"
                  className={`rounded-md border px-3 py-2 text-xs ${
                    passwordMessage.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {passwordMessage.text}
                </p>
              ) : null}

              <Button type="submit" variant="outline" disabled={passwordSaving}>
                {passwordSaving ? "..." : copy.changePasswordSubmit}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{copy.rolesLabel}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {profile.roles.map((r) => (
                <Badge key={r.id} variant="default">
                  {isBn ? r.nameBn : r.nameEn}
                </Badge>
              ))}
            </div>

            {profile.teams.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {isBn ? "টিম / দায়িত্ব" : "Assigned Teams"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {profile.teams.map((t) => (
                    <Badge key={t.id} variant="outline">
                      {t.name} ({t.roleInTeam})
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {copy.permissionsLabel} ({profile.permissions.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {profile.permissions.map((perm) => (
                  <Badge key={perm} variant="secondary" className="font-mono text-[11px]">
                    {perm}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{copy.performanceTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">
                  {isBn ? "নির্ধারিত প্রতিষ্ঠান" : "Institutions"}
                </dt>
                <dd className="mt-1 text-lg font-bold text-slate-900">
                  {performance.assignedInstitutions}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">
                  {isBn ? "মোট / জয়ী বিক্রয়" : "Deals / Won"}
                </dt>
                <dd className="mt-1 text-lg font-bold text-slate-900">
                  {performance.totalDeals} / {performance.wonDeals}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">
                  {isBn ? "জয়ী রাজস্ব (৳)" : "Won Revenue"}
                </dt>
                <dd className="mt-1 text-lg font-bold text-emerald-700">
                  ৳{(performance.wonRevenuePaisa / 100).toLocaleString()}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">
                  {isBn ? "ফলো-আপ / সফল" : "Follow-ups / Done"}
                </dt>
                <dd className="mt-1 text-lg font-bold text-slate-900">
                  {performance.totalFollowups} / {performance.completedContacts}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">
                  {isBn ? "অপেক্ষমাণ / বকেয়া" : "Pending / Overdue"}
                </dt>
                <dd className="mt-1 text-lg font-bold text-slate-900">
                  {performance.pendingActionPlans} /{" "}
                  <span className="text-rose-700">
                    {performance.overdueActionPlans}
                  </span>
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">
                  {isBn ? "সম্পন্ন টাস্ক" : "Completed Tasks"}
                </dt>
                <dd className="mt-1 text-lg font-bold text-emerald-700">
                  {performance.completedActionPlans}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
