"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAuthCopy, type AppLocale } from "@/lib/i18n/dictionary";

export interface RoleWithPermsItem {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  description: string | null;
  isSystem: boolean;
  permissionCodes: string[];
}

export interface PermissionCatalogItem {
  id: string;
  code: string;
  module: string;
  description: string | null;
}

interface RolesMatrixClientProps {
  locale: AppLocale;
  canEditRoles: boolean;
  actorIsSuperAdmin: boolean;
  actorPermissions: string[];
  roles: RoleWithPermsItem[];
  permissions: PermissionCatalogItem[];
}

export function RolesMatrixClient({
  locale,
  canEditRoles,
  actorIsSuperAdmin,
  actorPermissions,
  roles: initialRoles,
  permissions,
}: RolesMatrixClientProps) {
  const router = useRouter();
  const copy = getAuthCopy(locale);
  const isBn = locale === "bn";

  const [roles, setRoles] = useState<RoleWithPermsItem[]>(initialRoles);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(
    initialRoles[0]?.id ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId]
  );

  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, PermissionCatalogItem[]>();
    for (const perm of permissions) {
      const list = groups.get(perm.module) ?? [];
      list.push(perm);
      groups.set(perm.module, list);
    }
    return Array.from(groups.entries());
  }, [permissions]);

  const roleEditable = Boolean(
    selectedRole &&
      canEditRoles &&
      (selectedRole.slug !== "super_admin" || actorIsSuperAdmin)
  );

  function togglePermissionCode(code: string) {
    if (!selectedRole || !roleEditable) return;
    if (!actorIsSuperAdmin && !actorPermissions.includes(code)) {
      return;
    }

    setRoles((prev) =>
      prev.map((role) => {
        if (role.id !== selectedRole.id) return role;
        const exists = role.permissionCodes.includes(code);
        return {
          ...role,
          permissionCodes: exists
            ? role.permissionCodes.filter((c) => c !== code)
            : [...role.permissionCodes, code].sort(),
        };
      })
    );
  }

  async function handleSave() {
    if (!selectedRole || !roleEditable) return;
    setFeedback(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/admin/roles/${selectedRole.id}/permissions`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            permissionCodes: selectedRole.permissionCodes,
          }),
        }
      );
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        permissionCodes?: string[];
      } | null;

      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json?.error ?? "Failed to update permissions",
        });
        return;
      }

      setFeedback({ type: "ok", text: copy.permissionsSaved });
      router.refresh();
    } catch {
      setFeedback({ type: "err", text: "Network error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {copy.rolesMatrixTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{copy.rolesMatrixDesc}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {roles.map((role) => (
          <Button
            key={role.id}
            type="button"
            variant={role.id === selectedRole?.id ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setSelectedRoleId(role.id);
              setFeedback(null);
            }}
          >
            {isBn ? role.nameBn : role.nameEn}
            <Badge variant="secondary" className="ml-2">
              {role.permissionCodes.length}
            </Badge>
          </Button>
        ))}
      </div>

      {selectedRole ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle>
                  {isBn ? selectedRole.nameBn : selectedRole.nameEn}{" "}
                  <span className="ml-2 font-mono text-xs text-slate-500">
                    ({selectedRole.slug})
                  </span>
                </CardTitle>
                <CardDescription>{selectedRole.description ?? ""}</CardDescription>
              </div>
              {roleEditable ? (
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {saving ? "..." : copy.savePermissions}
                </Button>
              ) : (
                <Badge variant="outline">
                  {isBn ? "শুধুমাত্র দেখার জন্য" : "Read-only"}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {feedback ? (
              <p
                role="alert"
                className={`rounded-md border px-3 py-2 text-xs ${
                  feedback.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {feedback.text}
              </p>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {groupedPermissions.map(([moduleName, perms]) => (
                <div
                  key={moduleName}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                >
                  <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
                    {moduleName}
                  </h2>
                  <div className="space-y-2.5">
                    {perms.map((perm) => {
                      const checked = selectedRole.permissionCodes.includes(
                        perm.code
                      );
                      const disabled =
                        !roleEditable ||
                        (!actorIsSuperAdmin &&
                          !actorPermissions.includes(perm.code));
                      return (
                        <label
                          key={perm.id}
                          className={`flex items-start gap-2.5 text-xs ${
                            disabled
                              ? "cursor-not-allowed opacity-60"
                              : "cursor-pointer"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            disabled={disabled}
                            checked={checked}
                            onChange={() => togglePermissionCode(perm.code)}
                          />
                          <div>
                            <div className="font-mono font-medium text-slate-900">
                              {perm.code}
                            </div>
                            <div className="text-slate-500">
                              {perm.description ?? perm.code}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
