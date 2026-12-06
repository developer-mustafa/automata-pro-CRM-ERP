"use client";

import type { Route } from "next";
import { KeyRound, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { ROLE_HIERARCHY_RANK } from "@/lib/auth/permissions";
import { getAuthCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface TeamMemberRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  preferredLocale: "en" | "bn";
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: Array<{ id: string; slug: string; nameEn: string; nameBn: string }>;
  teams: Array<{ id: string; name: string; roleInTeam: string }>;
}

export interface RoleCatalogOption {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
}

export interface TeamSummaryOption {
  id: string;
  name: string;
  description: string | null;
  assignedDivisions: string[];
  assignedDistricts: string[];
  isActive: boolean;
}

interface TeamManagementClientProps {
  locale: AppLocale;
  actorMaxRoleRank: number;
  canManageTeams: boolean;
  initialMembers: TeamMemberRow[];
  roles: RoleCatalogOption[];
  initialTeams: TeamSummaryOption[];
}

export function TeamManagementClient({
  locale,
  actorMaxRoleRank,
  canManageTeams,
  initialMembers,
  roles,
  initialTeams,
}: TeamManagementClientProps) {
  const router = useRouter();
  const copy = getAuthCopy(locale);
  const isBn = locale === "bn";

  const [members, setMembers] = useState<TeamMemberRow[]>(initialMembers);
  const [teams, setTeams] = useState<TeamSummaryOption[]>(initialTeams);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [roleFilter, setRoleFilter] = useState("");
  const [loadingList, setLoadingList] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newLocale, setNewLocale] = useState<"en" | "bn">("en");
  const [newPassword, setNewPassword] = useState("");
  const [selectedRoleSlugs, setSelectedRoleSlugs] = useState<string[]>([
    "sales_executive",
  ]);
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [creatingUser, setCreatingUser] = useState(false);
  const [createUserMsg, setCreateUserMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [showTeamForm, setShowTeamForm] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamDesc, setTeamDesc] = useState("");
  const [teamDivisions, setTeamDivisions] = useState("");
  const [teamDistricts, setTeamDistricts] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [createTeamMsg, setCreateTeamMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Quick Manage Member Modal
  const [manageMember, setManageMember] = useState<TeamMemberRow | null>(null);
  const [memberActive, setMemberActive] = useState(true);
  const [memberRoleSlugs, setMemberRoleSlugs] = useState<string[]>([]);
  const [resetPassValue, setResetPassValue] = useState("");
  const [savingMember, setSavingMember] = useState(false);
  const [manageMemberMsg, setManageMemberMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function openQuickManageMember(member: TeamMemberRow) {
    setManageMember(member);
    setMemberActive(member.isActive);
    setMemberRoleSlugs(member.roles.map((r) => r.slug));
    setResetPassValue("");
    setManageMemberMsg(null);
  }

  async function submitQuickMemberUpdate(e: FormEvent) {
    e.preventDefault();
    if (!manageMember) return;
    if (memberRoleSlugs.length === 0) {
      setManageMemberMsg({
        type: "err",
        text: isBn ? "কমপক্ষে একটি ভূমিকা নির্বাচন করুন।" : "Select at least one role.",
      });
      return;
    }
    setSavingMember(true);
    setManageMemberMsg(null);
    try {
      const ops: Promise<Response>[] = [
        fetch(`/api/admin/users/${manageMember.id}/roles`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roleSlugs: memberRoleSlugs }),
        }),
      ];
      if (memberActive !== manageMember.isActive) {
        ops.push(
          fetch(`/api/admin/users/${manageMember.id}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isActive: memberActive }),
          })
        );
      }
      if (resetPassValue.trim()) {
        ops.push(
          fetch(`/api/admin/users/${manageMember.id}/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ newPassword: resetPassValue }),
          })
        );
      }

      const responses = await Promise.all(ops);
      for (const r of responses) {
        if (!r.ok) {
          const json = (await r.json().catch(() => null)) as { error?: string } | null;
          setManageMemberMsg({
            type: "err",
            text: json?.error ?? "Update failed",
          });
          return;
        }
      }

      setResetPassValue("");
      setManageMemberMsg({
        type: "ok",
        text: isBn ? "সদস্যের তথ্য আপডেট হয়েছে।" : "Member updated successfully.",
      });
      await refreshMembers();
      router.refresh();
    } finally {
      setSavingMember(false);
    }
  }

  const assignableRoles = useMemo(
    () =>
      roles.filter(
        (r) => (ROLE_HIERARCHY_RANK[r.slug] ?? 20) <= actorMaxRoleRank
      ),
    [roles, actorMaxRoleRank]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter === "active" && !m.isActive) return false;
      if (statusFilter === "inactive" && m.isActive) return false;
      if (roleFilter && !m.roles.some((r) => r.slug === roleFilter)) {
        return false;
      }
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !m.email.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [members, search, statusFilter, roleFilter]);

  async function refreshMembers() {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/users");
      if (!res.ok) return;
      const json = (await res.json()) as { users?: TeamMemberRow[] };
      if (json.users) {
        setMembers(json.users);
      }
    } finally {
      setLoadingList(false);
    }
  }

  function toggleRoleSelection(slug: string) {
    setSelectedRoleSlugs((prev) =>
      prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug]
    );
  }

  function toggleTeamSelection(teamId: string) {
    setSelectedTeamIds((prev) =>
      prev.includes(teamId)
        ? prev.filter((item) => item !== teamId)
        : [...prev, teamId]
    );
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreateUserMsg(null);
    if (selectedRoleSlugs.length === 0) {
      setCreateUserMsg({
        type: "err",
        text: isBn ? "কমপক্ষে একটি ভূমিকা নির্বাচন করুন" : "Select at least one role.",
      });
      return;
    }

    setCreatingUser(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          phone: newPhone.trim() || null,
          preferredLocale: newLocale,
          password: newPassword,
          roleSlugs: selectedRoleSlugs,
          teamIds: selectedTeamIds,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setCreateUserMsg({
          type: "err",
          text: json?.error ?? "Failed to create team member",
        });
        return;
      }

      setCreateUserMsg({
        type: "ok",
        text: isBn
          ? "নতুন টিম সদস্য সফলভাবে যোগ করা হয়েছে।"
          : "Team member created successfully.",
      });
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setNewPassword("");
      setSelectedRoleSlugs(["sales_executive"]);
      setSelectedTeamIds([]);
      await refreshMembers();
      router.refresh();
    } catch {
      setCreateUserMsg({ type: "err", text: "Network error" });
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleCreateTeam(e: FormEvent) {
    e.preventDefault();
    setCreateTeamMsg(null);
    setCreatingTeam(true);
    try {
      const divisions = teamDivisions
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const districts = teamDistricts
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/admin/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: teamName,
          description: teamDesc.trim() || null,
          assignedDivisions: divisions,
          assignedDistricts: districts,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        team?: TeamSummaryOption;
      } | null;

      const createdTeam = json?.team;
      if (!res.ok || !createdTeam) {
        setCreateTeamMsg({
          type: "err",
          text: json?.error ?? "Failed to create team",
        });
        return;
      }

      setTeams((prev) =>
        [...prev, createdTeam].sort((a, b) => a.name.localeCompare(b.name))
      );
      setTeamName("");
      setTeamDesc("");
      setTeamDivisions("");
      setTeamDistricts("");
      setCreateTeamMsg({
        type: "ok",
        text: isBn ? "বিক্রয় টিম তৈরি হয়েছে।" : "Sales team created.",
      });
      router.refresh();
    } catch {
      setCreateTeamMsg({ type: "err", text: "Network error" });
    } finally {
      setCreatingTeam(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{copy.teamTitle}</h1>
          <p className="mt-1 text-sm text-slate-600">{copy.teamDesc}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canManageTeams ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCreateTeamMsg(null);
                setShowTeamForm(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {copy.createTeamTitle}
            </Button>
          ) : null}
          <Button
            type="button"
            onClick={() => {
              setCreateUserMsg(null);
              setShowCreateForm(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {copy.addMemberTitle}
          </Button>
        </div>
      </div>

      <Modal
        open={showCreateForm}
        onClose={() => setShowCreateForm(false)}
        title={copy.addMemberTitle}
        subtitle={copy.resetDesc}
        size="lg"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-user-name">{copy.fullName}</Label>
              <Input
                id="new-user-name"
                required
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-email">{copy.email}</Label>
              <Input
                id="new-user-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-phone">{copy.phone}</Label>
              <Input
                id="new-user-phone"
                placeholder="+8801XXXXXXXXX"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-password">{copy.password}</Label>
              <Input
                id="new-user-password"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="new-user-locale">{copy.preferredLocale}</Label>
              <select
                id="new-user-locale"
                value={newLocale}
                onChange={(e) =>
                  setNewLocale(e.target.value === "bn" ? "bn" : "en")
                }
                className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>{copy.rolesLabel}</Label>
            <div className="flex flex-wrap gap-2">
              {assignableRoles.map((role) => {
                const checked = selectedRoleSlugs.includes(role.slug);
                return (
                  <label
                    key={role.id}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium ${
                      checked
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleRoleSelection(role.slug)}
                    />
                    {isBn ? role.nameBn : role.nameEn}
                  </label>
                );
              })}
            </div>
          </div>

          {teams.length > 0 ? (
            <div className="space-y-2">
              <Label>
                {isBn ? "অঞ্চল / টিম দায়িত্ব" : "Team / Territory Responsibilities"}
              </Label>
              <div className="flex flex-wrap gap-2">
                {teams.map((t) => {
                  const checked = selectedTeamIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium ${
                        checked
                          ? "border-slate-900 bg-slate-100 text-slate-900"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTeamSelection(t.id)}
                      />
                      {t.name}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          {createUserMsg ? (
            <p
              role="alert"
              className={`rounded-md border px-3 py-2 text-xs ${
                createUserMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {createUserMsg.text}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowCreateForm(false)}
            >
              {isBn ? "বন্ধ করুন" : "Close"}
            </Button>
            <Button type="submit" disabled={creatingUser}>
              {creatingUser ? "..." : copy.addMemberTitle}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={showTeamForm && canManageTeams}
        onClose={() => setShowTeamForm(false)}
        title={copy.createTeamTitle}
        size="md"
      >
        <form onSubmit={handleCreateTeam} className="space-y-4">
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="team-name">
                {isBn ? "টিমের নাম" : "Team Name"}
              </Label>
              <Input
                id="team-name"
                required
                autoFocus
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Dhaka North Sales Team"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-desc">
                {isBn ? "বিবরণ" : "Description"}
              </Label>
              <Input
                id="team-desc"
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-divisions">
                {isBn
                  ? "বিভাগসমূহ (কমা দিয়ে আলাদা করুন)"
                  : "Divisions (comma-separated)"}
              </Label>
              <Input
                id="team-divisions"
                value={teamDivisions}
                onChange={(e) => setTeamDivisions(e.target.value)}
                placeholder="Dhaka, Gazipur"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-districts">
                {isBn
                  ? "জেলাসমূহ (কমা দিয়ে আলাদা করুন)"
                  : "Districts (comma-separated)"}
              </Label>
              <Input
                id="team-districts"
                value={teamDistricts}
                onChange={(e) => setTeamDistricts(e.target.value)}
                placeholder="Dhaka, Narayanganj"
              />
            </div>
          </div>

          {createTeamMsg ? (
            <p
              role="alert"
              className={`rounded-md border px-3 py-2 text-xs ${
                createTeamMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {createTeamMsg.text}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowTeamForm(false)}>
              {isBn ? "বাতিল" : "Cancel"}
            </Button>
            <Button type="submit" disabled={creatingTeam}>
              {creatingTeam ? "..." : copy.createTeamTitle}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(manageMember)}
        onClose={() => setManageMember(null)}
        title={manageMember ? manageMember.name : ""}
        subtitle={manageMember ? manageMember.email : undefined}
        size="md"
      >
        {manageMember ? (
          <form onSubmit={submitQuickMemberUpdate} className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
              <span className="font-medium text-slate-800">
                {isBn ? "অ্যাকাউন্ট অবস্থা" : "Account Status"}
              </span>
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={memberActive}
                  onChange={(e) => setMemberActive(e.target.checked)}
                />
                {memberActive ? copy.active : copy.inactive}
              </label>
            </div>

            <div className="space-y-2">
              <Label>{copy.rolesLabel}</Label>
              <div className="flex flex-wrap gap-2">
                {assignableRoles.map((role) => {
                  const checked = memberRoleSlugs.includes(role.slug);
                  return (
                    <label
                      key={role.id}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium ${
                        checked
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() =>
                          setMemberRoleSlugs((prev) =>
                            prev.includes(role.slug)
                              ? prev.filter((s) => s !== role.slug)
                              : [...prev, role.slug]
                          )
                        }
                      />
                      {isBn ? role.nameBn : role.nameEn}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="inline-flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" />
                {isBn ? "নতুন পাসওয়ার্ড (ঐচ্ছিক)" : "Reset Password (Optional)"}
              </Label>
              <Input
                type="password"
                placeholder={isBn ? "পরিবর্তন না করলে খালি রাখুন" : "Leave blank to keep current password"}
                value={resetPassValue}
                onChange={(e) => setResetPassValue(e.target.value)}
              />
            </div>

            {manageMemberMsg ? (
              <p
                role="alert"
                className={`rounded-md border px-3 py-2 text-xs ${
                  manageMemberMsg.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {manageMemberMsg.text}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setManageMember(null)}>
                {isBn ? "বন্ধ করুন" : "Close"}
              </Button>
              <Button type="submit" disabled={savingMember}>
                {savingMember ? "..." : isBn ? "সংরক্ষণ করুন" : "Save Changes"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Input
              aria-label={copy.searchPlaceholder}
              placeholder={copy.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-xs"
            />
            <select
              aria-label={copy.allStatuses}
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "all" | "active" | "inactive"
                )
              }
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="all">{copy.allStatuses}</option>
              <option value="active">{copy.active}</option>
              <option value="inactive">{copy.inactive}</option>
            </select>
            <select
              aria-label={copy.allRoles}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">{copy.allRoles}</option>
              {roles.map((r) => (
                <option key={r.id} value={r.slug}>
                  {isBn ? r.nameBn : r.nameEn}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={refreshMembers}
              disabled={loadingList}
            >
              {loadingList ? "..." : isBn ? "রিফ্রেশ" : "Refresh"}
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">{copy.fullName}</th>
                  <th className="py-2.5 pr-4">{copy.phone}</th>
                  <th className="py-2.5 pr-4">{copy.rolesLabel}</th>
                  <th className="py-2.5 pr-4">{isBn ? "টিম" : "Teams"}</th>
                  <th className="py-2.5 pr-4">{isBn ? "অবস্থা" : "Status"}</th>
                  <th className="py-2.5 pr-4">{copy.createdAt}</th>
                  <th className="py-2.5 pr-4">{copy.lastLogin}</th>
                  <th className="py-2.5 text-right">{copy.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      {isBn
                        ? "কোনো টিম সদস্য পাওয়া যায়নি।"
                        : "No team members matched your filters."}
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">
                          {member.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {member.email}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-700">
                        {member.phone ?? "—"}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {member.roles.map((r) => (
                            <Badge key={r.id} variant="secondary">
                              {isBn ? r.nameBn : r.nameEn}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {member.teams.length > 0 ? (
                            member.teams.map((t) => (
                              <Badge key={t.id} variant="outline">
                                {t.name}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          variant={member.isActive ? "success" : "destructive"}
                        >
                          {member.isActive ? copy.active : copy.inactive}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {new Date(member.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {member.lastLoginAt
                          ? new Date(member.lastLoginAt).toLocaleDateString()
                          : copy.neverLoggedIn}
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openQuickManageMember(member)}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {isBn ? "দ্রুত সম্পাদনা" : "Quick Edit"}
                          </Button>
                          <Button asChild size="sm" variant="ghost">
                            <Link href={`/admin/users/${member.id}` as Route}>
                              {copy.manageUser}
                            </Link>
                          </Button>
                        </div>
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
