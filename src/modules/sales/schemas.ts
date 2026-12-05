import { z } from "zod";
import {
  CONTACT_METHOD_ORDER,
  SALES_STAGE_ORDER,
  SALE_STATUS_ORDER,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";

export const salesStageZod = z.enum(SALES_STAGE_ORDER);
export const saleStatusZod = z.enum(SALE_STATUS_ORDER);
export const contactMethodZod = z.enum(CONTACT_METHOD_ORDER);

export const contactOutcomeZod = z.enum([
  "CONNECTED_INTERESTED",
  "CONNECTED_CALLBACK_REQUESTED",
  "CONNECTED_NOT_INTERESTED",
  "PROPOSAL_PRESENTED",
  "VOUCHER_DISCUSSED",
  "NO_ANSWER",
  "PHONE_OFF",
  "WRONG_NUMBER",
  "EMAIL_BOUNCED",
  "MEETING_CANCELLED",
]);

export const STAGE_INDEX: Record<SalesStage, number> = {
  PROPOSAL_VISIT: 0,
  FIRST_FOLLOW_UP: 1,
  SECOND_FOLLOW_UP: 2,
  THIRD_FOLLOW_UP: 3,
};

export function validateStageTransitionRule(
  fromStage: SalesStage,
  toStage: SalesStage
): { allowed: boolean; direction: "forward" | "backward" | "same"; error?: string } {
  if (fromStage === toStage) {
    return { allowed: false, direction: "same", error: "Already in selected stage" };
  }
  const diff = STAGE_INDEX[toStage] - STAGE_INDEX[fromStage];
  if (diff === 1) {
    return { allowed: true, direction: "forward" };
  }
  if (diff === -1) {
    return { allowed: true, direction: "backward" };
  }
  return {
    allowed: false,
    direction: diff > 0 ? "forward" : "backward",
    error: `Skipping pipeline stages (${fromStage} -> ${toStage}) is not permitted`,
  };
}

export const ALLOWED_MANUAL_STATUS_TRANSITIONS: Record<
  SaleStatus,
  readonly SaleStatus[]
> = {
  NEW_LEAD: ["IN_PROGRESS", "AWAITING_DECISION", "INTERESTED", "ON_HOLD", "LOST"],
  IN_PROGRESS: ["AWAITING_DECISION", "INTERESTED", "NEGOTIATION", "ON_HOLD", "LOST"],
  AWAITING_DECISION: ["IN_PROGRESS", "INTERESTED", "NEGOTIATION", "ON_HOLD", "LOST"],
  INTERESTED: ["AWAITING_DECISION", "NEGOTIATION", "VOUCHER_SUBMITTED", "ON_HOLD", "LOST"],
  NEGOTIATION: ["INTERESTED", "VOUCHER_SUBMITTED", "ON_HOLD", "LOST"],
  VOUCHER_SUBMITTED: ["NEGOTIATION", "PARTIALLY_PAID", "ON_HOLD", "LOST"],
  PARTIALLY_PAID: ["ON_HOLD"],
  WON: [],
  LOST: ["IN_PROGRESS", "AWAITING_DECISION", "INTERESTED"],
  ON_HOLD: ["IN_PROGRESS", "AWAITING_DECISION", "INTERESTED", "NEGOTIATION", "LOST"],
};

export const stageDetailsSchema = z
  .object({
    institutionRequirements: z.string().trim().max(1500).optional(),
    presentationSummary: z.string().trim().max(1500).optional(),
    visitResult: z.string().trim().max(500).optional(),
    decisionProgress: z.string().trim().max(1000).optional(),
    objections: z.string().trim().max(1500).optional(),
    questionsOrConcerns: z.string().trim().max(1500).optional(),
    packageName: z.string().trim().max(200).optional(),
    agreedAmountBdt: z.coerce.number().nonnegative().optional(),
    negotiatedTerms: z.string().trim().max(1500).optional(),
    purchaseIntentionConfirmed: z.boolean().optional(),
    finalDecisionStatus: z.string().trim().max(200).optional(),
    voucherReference: z.string().trim().max(120).optional(),
    paymentVerified: z.boolean().optional(),
    finalOutcomeSummary: z.string().trim().max(1000).optional(),
  })
  .passthrough();

export const createSalesDealSchema = z.object({
  institutionId: z.string().uuid(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  initialStatus: z
    .enum(["NEW_LEAD", "IN_PROGRESS"])
    .default("NEW_LEAD"),
  notes: z.string().trim().max(2000).optional().nullable(),
  initialFollowUpDueAt: z.string().datetime().optional().nullable(),
  initialFollowUpTitle: z.string().trim().max(250).optional().nullable(),
});

export const transitionStageSchema = z.object({
  targetStage: salesStageZod,
  expectedVersion: z.coerce.number().int().min(1),
  reason: z.string().trim().max(500).optional().nullable(),
  nextStatus: saleStatusZod.optional(),
});

export const updateSaleStatusSchema = z.object({
  targetStatus: z.enum([
    "IN_PROGRESS",
    "AWAITING_DECISION",
    "INTERESTED",
    "NEGOTIATION",
    "VOUCHER_SUBMITTED",
    "ON_HOLD",
    "LOST",
  ]),
  expectedVersion: z.coerce.number().int().min(1),
  reason: z.string().trim().max(600).optional().nullable(),
});

export const reassignDealSchema = z.object({
  assignedToUserId: z.string().uuid().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  syncInstitution: z.boolean().default(true),
  syncPendingFollowups: z.boolean().default(true),
  reason: z.string().trim().max(400).optional().nullable(),
});

export const manualCompleteSaleSchema = z.object({
  expectedVersion: z.coerce.number().int().min(1),
  finalSaleAmountBdt: z.coerce.number().positive(),
  reason: z
    .string()
    .trim()
    .min(5, "Audit justification reason (min 5 chars) is required")
    .max(600),
});

export const salesFilterSchema = z.object({
  search: z.string().trim().optional(),
  instituteType: z
    .enum(["MADRASHA", "SCHOOL", "COLLEGE", "SCHOOL_AND_COLLEGE", "OTHER"])
    .optional(),
  division: z.string().trim().optional(),
  district: z.string().trim().optional(),
  thana: z.string().trim().optional(),
  priority: z.enum(["VERY_IMPORTANT", "MEDIUM", "LOW", "UNSET"]).optional(),
  stage: salesStageZod.optional(),
  saleStatus: saleStatusZod.optional(),
  assignedTo: z.string().trim().optional(),
  contactMethod: contactMethodZod.optional(),
  followUpBucket: z.enum(["today", "overdue", "upcoming"]).optional(),
  followUpDate: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});
