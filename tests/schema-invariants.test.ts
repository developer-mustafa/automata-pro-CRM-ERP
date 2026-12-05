import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import {
  ROLE_PERMISSION_MATRIX,
  SEED_PERMISSIONS,
  SEED_ROLES,
} from "@/db/seed";
import {
  PRIORITY_CONFIG,
  SALES_STAGE_ORDER,
  TASK_STATUS_CONFIG,
  deriveTaskStatus,
  getDhakaTodayStart,
  isSuccessfulContactOutcome,
} from "@/lib/constants";
import { bdtToPaisa, formatBdtFromPaisa, paisaToBdt } from "@/lib/money";
import { normalizeBangladeshPhone } from "@/lib/phone";

describe("CRM domain, RBAC seed & schema invariants", () => {
  it("defines all four sales stages in exact order", () => {
    expect(SALES_STAGE_ORDER).toEqual([
      "PROPOSAL_VISIT",
      "FIRST_FOLLOW_UP",
      "SECOND_FOLLOW_UP",
      "THIRD_FOLLOW_UP",
    ]);
  });

  it("enforces independent priority levels (Maroon/Orange/Yellow) and derived overdue task status", () => {
    expect(PRIORITY_CONFIG.VERY_IMPORTANT.hex).toBe("#800020");
    expect(PRIORITY_CONFIG.MEDIUM.hex).toBe("#F28C28");
    expect(PRIORITY_CONFIG.LOW.hex).toBe("#FACC15");

    expect(TASK_STATUS_CONFIG.PENDING.hex).toBe("#D1D5DB");
    expect(TASK_STATUS_CONFIG.COMPLETED.hex).toBe("#16A34A");

    const cutoff = getDhakaTodayStart(new Date("2026-12-05T12:00:00Z"));
    const yesterday = new Date(cutoff.getTime() - 60_000);
    const tomorrow = new Date(cutoff.getTime() + 86_400_000);

    expect(deriveTaskStatus("PENDING", yesterday, cutoff)).toBe("OVERDUE");
    expect(deriveTaskStatus("PENDING", tomorrow, cutoff)).toBe("PENDING");
    expect(deriveTaskStatus("COMPLETED", yesterday, cutoff)).toBe("COMPLETED");
  });

  it("never classifies failed contact outcomes as successful follow-ups", () => {
    expect(isSuccessfulContactOutcome("NO_ANSWER")).toBe(false);
    expect(isSuccessfulContactOutcome("PHONE_OFF")).toBe(false);
    expect(isSuccessfulContactOutcome("WRONG_NUMBER")).toBe(false);
    expect(isSuccessfulContactOutcome("EMAIL_BOUNCED")).toBe(false);
    expect(isSuccessfulContactOutcome("MEETING_CANCELLED")).toBe(false);

    expect(isSuccessfulContactOutcome("CONNECTED_INTERESTED")).toBe(true);
    expect(isSuccessfulContactOutcome("PROPOSAL_PRESENTED")).toBe(true);
    expect(isSuccessfulContactOutcome("VOUCHER_DISCUSSED")).toBe(true);
  });

  it("normalizes Bangladesh phone numbers without fabricating missing values", () => {
    expect(normalizeBangladeshPhone(null)).toBeNull();
    expect(normalizeBangladeshPhone("")).toBeNull();
    expect(normalizeBangladeshPhone("01712-345678")).toBe("+8801712345678");
    expect(normalizeBangladeshPhone("+880 1811-223344")).toBe("+8801811223344");
    expect(normalizeBangladeshPhone("০১৭১২৩৪৫৬৭৮")).toBe("+8801712345678");
  });

  it("handles BDT <-> paisa arithmetic strictly in integer minor units", () => {
    expect(bdtToPaisa("12500.50")).toBe(1250050);
    expect(bdtToPaisa(50000)).toBe(5000000);
    expect(paisaToBdt(1250050)).toBe(12500.5);
    expect(formatBdtFromPaisa(5000000, "en")).toContain("50,000");
  });

  it("exports all finalized Drizzle tables and unique string EIIN column", () => {
    const requiredTables = [
      "users",
      "passwordResetTokens",
      "authRateLimits",
      "roles",
      "permissions",
      "rolePermissions",
      "userRoles",
      "accounts",
      "sessions",
      "verificationTokens",
      "teams",
      "teamMembers",
      "institutions",
      "institutionContacts",
      "institutionLocations",
      "importBatches",
      "importStagingRows",
      "importErrors",
      "institutionSourceRecords",
      "saleCompletionRules",
      "salesRecords",
      "salesStageHistory",
      "actionPlans",
      "actionPlanReschedules",
      "followupActivities",
      "vouchers",
      "voucherPayments",
      "notifications",
      "auditLogs",
    ] as const;

    for (const tableName of requiredTables) {
      expect(schema[tableName], `Missing schema table: ${tableName}`).toBeDefined();
    }

    expect(schema.institutions.eiin.dataType).toBe("string");
    expect(schema.institutions.eiin.isUnique).toBe(true);
    expect(schema.voucherPayments.idempotencyKey.isUnique).toBe(true);
  });

  it("validates RBAC seed matrix references only declared roles and permissions", () => {
    const roleSlugs = new Set<string>(SEED_ROLES.map((r) => r.slug));
    const permCodes = new Set<string>(SEED_PERMISSIONS.map((p) => p.code));

    for (const [slug, codes] of Object.entries(ROLE_PERMISSION_MATRIX)) {
      expect(roleSlugs.has(slug)).toBe(true);
      for (const code of codes) {
        expect(permCodes.has(code), `Unknown permission ${code}`).toBe(true);
      }
    }
  });
});
