"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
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
  getMaxRoleRank,
  ROLE_HIERARCHY_RANK,
} from "@/lib/auth/permissions";
import { getAuthCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface UserDetailClientProps {
  locale: AppLocale;
  actorUserId: string;
  actorMaxRoleRank: number;
  member: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    image: string | null;
    preferredLocale: "en" | "bn";
    isActive: boolean;
    lastLoginAt: string | null;
    createdAt: string;
    updatedAt: string;
    roles: Array<{ id: string; slug: string; nameEn: string; nameBn: string }>;
    teams: Array<{ id: string; name: string; roleInTeam: string }>;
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
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
  allRoles: Array<{ id: string; slug: string; nameEn: string; nameBn: string }>;
  allTeams: Array<{ id: string; name: string }>;
}

export function UserDetailClient({
  locale,
  actorUserId,
  actorMaxRoleRank,
  member,
  performance,
  recentActivity,
  allRoles,
  allTeams,
}: UserDetailClientProps) {
  const router = useRouter();
  const copy = getAuthCopy(locale);
  const isBn = locale === "bn";

  const targetMaxRank = useMemo(
    () => getMaxRoleRank(member.roles.map((r) => r.slug)),
    [member.roles]
  );
  const actorIsSuperAdmin = actorMaxRoleRank >= 100;
  const canModifyTarget = actorIsSuperAdmin || targetMaxRank <= actorMaxRoleRank;
  const isSelf = member.id === actorUserId;

  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone ?? "");
  const [image, setImage] = useState(member.image ?? "");
  const [preferredLocale, setPreferredLocale] = useState<"en" | "bn">(
    member.preferredLocale
  );
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>(
    member.teams.map((t) => t.id)
  );
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsMsg, setDetailsMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [selectedRoleSlugs, setSelectedRoleSlugs] = useState<string[]>(
    member.roles.map((r) => r.slug)
  );
  const [savingRoles, setSavingRoles] = useState(false);
  const [rolesMsg, setRolesMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [isActive, setIsActive] = useState(member.isActive);
  const [statusReason, setStatusReason] = useState("");
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resettingPw, setResettingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function toggleTeam(teamId: string) {
    setSelectedTeamIds((prev) =>
      prev.includes(teamId)
        ? prev.filter((id) => id !== teamId)
        : [...prev, teamId]
    );
  }

  function toggleRole(slug: string) {
    setSelectedRoleSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    setDetailsMsg(null);
    setSavingDetails(true);
    try {
      const res = await fetch(`/api/admin/users/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: phone.trim() || null,
          image: image.trim() || null,
          preferredLocale,
          teamIds: selectedTeamIds,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setDetailsMsg({
          type: "err",
          text: json?.error ?? "Failed to update user",
        });
        return;
      }

      setDetailsMsg({ type: "ok", text: copy.profileSaved });
      router.refresh();
    } catch {
      setDetailsMsg({ type: "err", text: "Network error" });
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleSaveRoles(e: FormEvent) {
    e.preventDefault();
    setRolesMsg(null);
    if (selectedRoleSlugs.length === 0) {
      setRolesMsg({
        type: "err",
        text: isBn
          ? "কমপক্ষে একটি ভূমিকা নির্বাচন করুন"
          : "Select at least one role.",
      });
      return;
    }

    setSavingRoles(true);
    try {
      const res = await fetch(`/api/admin/users/${member.id}/roles`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleSlugs: selectedRoleSlugs }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setRolesMsg({
          type: "err",
          text: json?.error ?? "Failed to assign roles",
        });
        return;
      }

      setRolesMsg({
        type: "ok",
        text: isBn
          ? "ভূমিকা আপডেট হয়েছে এবং পুরোনো সেশন বাতিল হয়েছে।"
          : "Roles updated and previous sessions invalidated.",
      });
      router.refresh();
    } catch {
      setRolesMsg({ type: "err", text: "Network error" });
    } finally {
      setSavingRoles(false);
    }
  }

  async function handleToggleStatus() {
    setStatusMsg(null);
    setTogglingStatus(true);
    const targetState = !isActive;
    try {
      const res = await fetch(`/api/admin/users/${member.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive: targetState,
          reason: statusReason.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setStatusMsg({
          type: "err",
          text: json?.error ?? "Failed to update status",
        });
        return;
      }

      setIsActive(targetState);
      setStatusReason("");
      setStatusMsg({
        type: "ok",
        text: targetState
          ? isBn
            ? "অ্যাকাউন্ট সক্রিয় করা হয়েছে।"
            : "Account activated."
          : isBn
            ? "অ্যাকাউন্ট নিষ্ক্রিয় করা হয়েছে এবং সেশন বাতিল হয়েছে।"
            : "Account deactivated and active sessions revoked.",
      });
      router.refresh();
    } catch {
      setStatusMsg({ type: "err", text: "Network error" });
    } finally {
      setTogglingStatus(false);
    }
  }

  async function handleAdminResetPassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: "err", text: copy.passwordMismatch });
      return;
    }

    setResettingPw(true);
    try {
      const res = await fetch(`/api/admin/users/${member.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setPwMsg({
          type: "err",
          text: json?.error ?? "Failed to reset password",
        });
        return;
      }

      setNewPassword("");
      setConfirmPassword("");
      setPwMsg({
        type: "ok",
        text: copy.resetSuccess,
      });
      router.refresh();
    } catch {
      setPwMsg({ type: "err", text: "Network error" });
    } finally {
      setResettingPw(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin/team"
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            ← {copy.navTeam}
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {member.name}
          </h1>
          <p className="text-sm text-slate-600">{member.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isActive ? "success" : "destructive"}>
            {isActive ? copy.active : copy.inactive}
          </Badge>
          <span className="text-xs text-slate-500">
            {copy.createdAt}: {new Date(member.createdAt).toLocaleDateString()}
          </span>
          <span className="text-xs text-slate-500">
            {copy.lastLogin}:{" "}
            {member.lastLoginAt
              ? new Date(member.lastLoginAt).toLocaleString()
              : copy.neverLoggedIn}
          </span>
        </div>
      </div>

      {!canModifyTarget ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {isBn
            ? "এই ব্যবহারকারীর উচ্চতর ভূমিকা থাকায় আপনি তার অ্যাকাউন্ট পরিবর্তন করতে পারবেন না।"
            : "This user holds a higher-ranked role than yours; administrative modifications are restricted server-side."}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              {isBn ? "সদস্যের তথ্য ও দায়িত্ব" : "Member Info & Teams"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveDetails} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="detail-name">{copy.fullName}</Label>
                <Input
                  id="detail-name"
                  required
                  disabled={!canModifyTarget}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-phone">{copy.phone}</Label>
                <Input
                  id="detail-phone"
                  disabled={!canModifyTarget}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-image">
                  {isBn ? "প্রোফাইল ছবি ইউআরএল" : "Avatar URL"}
                </Label>
                <Input
                  id="detail-image"
                  type="url"
                  disabled={!canModifyTarget}
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-locale">{copy.preferredLocale}</Label>
                <select
                  id="detail-locale"
                  disabled={!canModifyTarget}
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

              {allTeams.length > 0 ? (
                <div className="space-y-2">
                  <Label>{isBn ? "টিম / অঞ্চল" : "Assigned Teams"}</Label>
                  <div className="flex flex-wrap gap-2">
                    {allTeams.map((t) => (
                      <label
                        key={t.id}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-xs"
                      >
                        <input
                          type="checkbox"
                          disabled={!canModifyTarget}
                          checked={selectedTeamIds.includes(t.id)}
                          onChange={() => toggleTeam(t.id)}
                        />
                        {t.name}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {detailsMsg ? (
                <p
                  role="alert"
                  className={`rounded-md border px-3 py-2 text-xs ${
                    detailsMsg.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {detailsMsg.text}
                </p>
              ) : null}

              <Button type="submit" disabled={!canModifyTarget || savingDetails}>
                {savingDetails ? "..." : copy.saveChanges}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{copy.updateRolesTitle}</CardTitle>
              <CardDescription>
                {isBn
                  ? "ভূমিকা পরিবর্তনের সাথে সাথে সেশন রিভোক হবে।"
                  : "Role updates are audited and immediately refresh user sessions."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveRoles} className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {allRoles.map((role) => {
                    const rank = ROLE_HIERARCHY_RANK[role.slug] ?? 20;
                    const disabled = !canModifyTarget || rank > actorMaxRoleRank;
                    const checked = selectedRoleSlugs.includes(role.slug);
                    return (
                      <label
                        key={role.id}
                        className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium ${
                          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                        } ${
                          checked
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white text-slate-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          disabled={disabled}
                          checked={checked}
                          onChange={() => toggleRole(role.slug)}
                        />
                        {isBn ? role.nameBn : role.nameEn}
                      </label>
                    );
                  })}
                </div>

                {rolesMsg ? (
                  <p
                    role="alert"
                    className={`rounded-md border px-3 py-2 text-xs ${
                      rolesMsg.type === "ok"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {rolesMsg.text}
                  </p>
                ) : null}

                <Button type="submit" disabled={!canModifyTarget || savingRoles}>
                  {savingRoles ? "..." : copy.updateRolesTitle}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                {isActive ? copy.deactivate : copy.activate}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="status-reason">
                  {isBn ? "কারণ (ঐচ্ছিক)" : "Audit Reason (optional)"}
                </Label>
                <Input
                  id="status-reason"
                  disabled={!canModifyTarget || isSelf}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                />
              </div>

              {statusMsg ? (
                <p
                  role="alert"
                  className={`rounded-md border px-3 py-2 text-xs ${
                    statusMsg.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {statusMsg.text}
                </p>
              ) : null}

              <Button
                type="button"
                variant={isActive ? "destructive" : "default"}
                disabled={!canModifyTarget || isSelf || togglingStatus}
                onClick={handleToggleStatus}
              >
                {togglingStatus
                  ? "..."
                  : isActive
                    ? copy.deactivate
                    : copy.activate}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{copy.adminResetTitle}</CardTitle>
              <CardDescription>{copy.resetDesc}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAdminResetPassword} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="admin-new-pw">{copy.newPassword}</Label>
                  <Input
                    id="admin-new-pw"
                    type="password"
                    required
                    disabled={!canModifyTarget}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="admin-confirm-pw">{copy.confirmPassword}</Label>
                  <Input
                    id="admin-confirm-pw"
                    type="password"
                    required
                    disabled={!canModifyTarget}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>

                {pwMsg ? (
                  <p
                    role="alert"
                    className={`rounded-md border px-3 py-2 text-xs ${
                      pwMsg.type === "ok"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {pwMsg.text}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="outline"
                  disabled={!canModifyTarget || resettingPw}
                >
                  {resettingPw ? "..." : copy.resetSubmit}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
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
                  {isBn ? "মোট / জয়ী বিক্রয়" : "Deals / Won"}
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

        <Card>
          <CardHeader>
            <CardTitle>{copy.activityTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <p className="text-sm text-slate-500">
                {isBn ? "কোনো কার্যক্রম রেকর্ড হয়নি।" : "No recorded activity yet."}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {recentActivity.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <span className="font-mono font-semibold text-slate-800">
                        {item.action}
                      </span>
                      <span className="ml-2 text-slate-500">
                        {item.entityType}
                      </span>
                    </div>
                    <span className="text-slate-400">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
