import "dotenv/config";
import crypto from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mockedSessionUserId = vi.hoisted(() => ({
  id: null as string | null,
  sessionVersion: 1,
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(async () =>
    mockedSessionUserId.id
      ? {
          user: {
            id: mockedSessionUserId.id,
            sessionVersion: mockedSessionUserId.sessionVersion,
            email: "pipeline-test@automata.local",
            name: "Pipeline Test Actor",
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        }
      : null
  ),
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: {},
}));

import { GET as salesListGet } from "@/app/api/sales/route";
import { POST as stageTransitionPost } from "@/app/api/sales/[id]/stage/route";
import { POST as completeManualPost } from "@/app/api/sales/[id]/complete-manual/route";
import { getDb, getPool } from "@/db";
import {
  actionPlanReschedules,
  actionPlans,
  auditLogs,
  followupActivities,
  institutions,
  notifications,
  roles,
  salesRecords,
  salesStageHistory,
  userRoles,
  users,
  voucherPayments,
  vouchers,
} from "@/db/schema";
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  loadActiveAuthenticatedUser,
  type AuthenticatedUser,
} from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { deriveTaskStatus, getDhakaTodayStart } from "@/lib/constants";
import {
  cancelActionPlan,
  logFollowupActivity,
  rescheduleActionPlan,
  scheduleActionPlan,
} from "@/modules/followups/followup-service";
import { createManualInstitution } from "@/modules/institutions/institution-service";
import { scanAndEmitFollowupNotifications } from "@/modules/notifications/notification-service";
import {
  completeSaleManually,
  createSalesRecord,
  getSalesDashboardMetrics,
  getSalesRecordDetail,
  reassignSalesDeal,
  transitionSalesStage,
  updateSalesStatus,
} from "@/modules/sales/sales-service";
import {
  createVoucher,
  decideVoucher,
  recordVoucherPayment,
} from "@/modules/vouchers/voucher-service";

const RUN_TAG = crypto.randomBytes(4).toString("hex");
const createdUserIds: string[] = [];
const createdInstitutionIds: string[] = [];

describe("Live Neon Sales Pipeline, Follow-ups, Vouchers & RBAC Suite", () => {
  let managerActor: AuthenticatedUser;
  let execOneActor: AuthenticatedUser;
  let execTwoActor: AuthenticatedUser;
  let financeActor: AuthenticatedUser;

  beforeAll(async () => {
    const db = getDb();
    const roleRows = await db
      .select()
      .from(roles)
      .where(
        inArray(roles.slug, [
          "sales_manager",
          "sales_executive",
          "finance",
        ])
      );

    const mgrRole = roleRows.find((r) => r.slug === "sales_manager");
    const execRole = roleRows.find((r) => r.slug === "sales_executive");
    const finRole = roleRows.find((r) => r.slug === "finance");

    if (!mgrRole || !execRole || !finRole) {
      throw new Error("Seeded RBAC roles are missing");
    }

    const pwHash = await hashPassword("PipelineTest!2026#");
    const insertedUsers = await db
      .insert(users)
      .values([
        {
          name: `Mgr ${RUN_TAG}`,
          email: `pipe-mgr-${RUN_TAG}@automata-test.local`,
          passwordHash: pwHash,
          isActive: true,
        },
        {
          name: `Exec1 ${RUN_TAG}`,
          email: `pipe-exec1-${RUN_TAG}@automata-test.local`,
          passwordHash: pwHash,
          isActive: true,
        },
        {
          name: `Exec2 ${RUN_TAG}`,
          email: `pipe-exec2-${RUN_TAG}@automata-test.local`,
          passwordHash: pwHash,
          isActive: true,
        },
        {
          name: `Fin ${RUN_TAG}`,
          email: `pipe-fin-${RUN_TAG}@automata-test.local`,
          passwordHash: pwHash,
          isActive: true,
        },
      ])
      .returning();

    const [uMgr, uE1, uE2, uFin] = insertedUsers;
    if (!uMgr || !uE1 || !uE2 || !uFin) {
      throw new Error("Failed to insert test pipeline users");
    }
    createdUserIds.push(uMgr.id, uE1.id, uE2.id, uFin.id);

    await db.insert(userRoles).values([
      { userId: uMgr.id, roleId: mgrRole.id },
      { userId: uE1.id, roleId: execRole.id },
      { userId: uE2.id, roleId: execRole.id },
      { userId: uFin.id, roleId: finRole.id },
    ]);

    const [lMgr, lE1, lE2, lFin] = await Promise.all([
      loadActiveAuthenticatedUser(uMgr.id),
      loadActiveAuthenticatedUser(uE1.id),
      loadActiveAuthenticatedUser(uE2.id),
      loadActiveAuthenticatedUser(uFin.id),
    ]);
    if (!lMgr || !lE1 || !lE2 || !lFin) {
      throw new Error("Failed to hydrate pipeline test actors");
    }

    managerActor = lMgr;
    execOneActor = lE1;
    execTwoActor = lE2;
    financeActor = lFin;
  }, 45_000);

  afterAll(async () => {
    mockedSessionUserId.id = null;
    const db = getDb();

    if (createdInstitutionIds.length > 0) {
      const deals = await db
        .select({ id: salesRecords.id })
        .from(salesRecords)
        .where(inArray(salesRecords.institutionId, createdInstitutionIds));
      const dealIds = deals.map((d) => d.id);

      const plans = await db
        .select({ id: actionPlans.id })
        .from(actionPlans)
        .where(inArray(actionPlans.institutionId, createdInstitutionIds));
      const planIds = plans.map((p) => p.id);

      await db
        .delete(voucherPayments)
        .where(inArray(voucherPayments.institutionId, createdInstitutionIds));
      await db
        .delete(vouchers)
        .where(inArray(vouchers.institutionId, createdInstitutionIds));
      await db
        .delete(salesStageHistory)
        .where(inArray(salesStageHistory.institutionId, createdInstitutionIds));
      await db
        .delete(followupActivities)
        .where(inArray(followupActivities.institutionId, createdInstitutionIds));
      if (planIds.length > 0) {
        await db
          .delete(actionPlanReschedules)
          .where(inArray(actionPlanReschedules.actionPlanId, planIds));
      }
      await db
        .delete(actionPlans)
        .where(inArray(actionPlans.institutionId, createdInstitutionIds));
      if (dealIds.length > 0) {
        await db
          .delete(salesRecords)
          .where(inArray(salesRecords.id, dealIds));
      }
      await db
        .delete(notifications)
        .where(inArray(notifications.institutionId, createdInstitutionIds));
      await db
        .delete(institutions)
        .where(inArray(institutions.id, createdInstitutionIds));
    }

    if (createdUserIds.length > 0) {
      await db
        .delete(notifications)
        .where(inArray(notifications.userId, createdUserIds));
      await db
        .delete(auditLogs)
        .where(
          or(
            inArray(auditLogs.actorUserId, createdUserIds),
            inArray(auditLogs.entityId, createdUserIds)
          )
        );
      await db
        .delete(userRoles)
        .where(inArray(userRoles.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }

    await getPool().end().catch(() => undefined);
  }, 45_000);

  it("enforces all 4 ordered stages, blocks stage skipping, guards failed contacts, and handles concurrent updates", async () => {
    const inst = await createManualInstitution(managerActor, {
      eiin: `99${String(Math.floor(1000 + Math.random() * 8999))}${RUN_TAG.slice(0, 2).replace(/[^0-9]/g, "1")}`.slice(0, 8),
      name: `Pipeline Guardrail College ${RUN_TAG}`,
      instituteType: "SCHOOL_AND_COLLEGE",
      educationLevel: "Higher Secondary",
      division: "Dhaka",
      district: "Dhaka",
      thana: "Mirpur",
      priority: "VERY_IMPORTANT",
    });
    createdInstitutionIds.push(inst.id);

    const deal = await createSalesRecord(managerActor, {
      institutionId: inst.id,
      assignedToUserId: execOneActor.id,
      initialStatus: "NEW_LEAD",
    });
    expect(deal.currentStage).toBe("PROPOSAL_VISIT");
    expect(deal.saleStatus).toBe("NEW_LEAD");
    expect(deal.version).toBe(1);

    // 1. Cannot skip directly from Stage 1 to Stage 3 or Stage 4
    await expect(
      transitionSalesStage(execOneActor, deal.id, {
        targetStage: "SECOND_FOLLOW_UP",
        expectedVersion: 1,
      })
    ).rejects.toThrow(ValidationError);

    // 2. Cannot advance from Stage 1 to Stage 2 before a completed contact in Stage 1
    await expect(
      transitionSalesStage(execOneActor, deal.id, {
        targetStage: "FIRST_FOLLOW_UP",
        expectedVersion: 1,
      })
    ).rejects.toThrow(ValidationError);

    // 3. Schedule a follow-up and test duplicate prevention
    const initialDue = new Date(Date.now() + 2 * 3600_000).toISOString();
    const plan = await scheduleActionPlan(execOneActor, {
      salesRecordId: deal.id,
      stage: "PROPOSAL_VISIT",
      title: "Initial Proposal Visit Call",
      dueDate: initialDue,
    });
    await expect(
      scheduleActionPlan(execOneActor, {
        salesRecordId: deal.id,
        stage: "PROPOSAL_VISIT",
        title: "Duplicate Overlapping Plan",
        dueDate: initialDue,
      })
    ).rejects.toThrow(ConflictError);

    // 4. Failed contact attempt CANNOT complete stage or close PENDING action_plan
    await expect(
      logFollowupActivity(execOneActor, {
        salesRecordId: deal.id,
        actionPlanId: plan.id,
        stage: "PROPOSAL_VISIT",
        contactMethod: "PHONE",
        outcome: "PHONE_OFF",
        stageCompleted: true,
        notes: "Tried calling Principal, phone switched off",
      })
    ).rejects.toThrow(ValidationError);

    const retryDue = new Date(Date.now() + 24 * 3600_000).toISOString();
    const failedRes = await logFollowupActivity(execOneActor, {
      salesRecordId: deal.id,
      actionPlanId: plan.id,
      stage: "PROPOSAL_VISIT",
      contactMethod: "SMS",
      outcome: "NO_ANSWER",
      stageCompleted: false,
      notes: "No answer; sent SMS and scheduled retry",
      nextFollowUpAt: retryDue,
    });
    expect(failedRes.activity.isContactCompleted).toBe(false);
    expect(failedRes.activity.stageCompleted).toBe(false);

    // Reschedule history preserved previous due date without erasing it
    const db = getDb();
    const rescheduleRows = await db
      .select()
      .from(actionPlanReschedules)
      .where(eq(actionPlanReschedules.actionPlanId, plan.id));
    expect(rescheduleRows.length).toBeGreaterThanOrEqual(1);

    // Explicit reschedule + cancellation path
    const rescheduled = await rescheduleActionPlan(execOneActor, plan.id, {
      newDueDate: new Date(Date.now() + 36 * 3600_000).toISOString(),
      reason: "Principal traveling, rescheduled to morning",
    });
    expect(rescheduled?.dueDate.getTime()).toBeGreaterThan(plan.dueDate.getTime());

    // 5. Log successful Stage 1 visit/contact -> closes PENDING plan & advances to Stage 2
    const okStage1 = await logFollowupActivity(execOneActor, {
      salesRecordId: deal.id,
      actionPlanId: plan.id,
      stage: "PROPOSAL_VISIT",
      contactMethod: "IN_PERSON_VISIT",
      outcome: "PROPOSAL_PRESENTED",
      stageCompleted: true,
      advanceToNextStage: true,
      stageDetails: {
        visitResult: "Demo delivered cleanly",
        institutionRequirements: "Attendance + Fee billing for 1,200 students",
      },
      notes: "Met Principal on campus, presented Automata Pro live demo",
    });
    expect(okStage1.activity.isContactCompleted).toBe(true);
    expect(okStage1.deal.currentStage).toBe("FIRST_FOLLOW_UP");

    // 6. Test optimistic concurrency check on Kanban transition (stale version rejected 409)
    await expect(
      transitionSalesStage(execOneActor, deal.id, {
        targetStage: "SECOND_FOLLOW_UP",
        expectedVersion: 1, // stale!
      })
    ).rejects.toThrow(ConflictError);

    // 7. Complete Stage 2 contact and advance to Stage 3
    await logFollowupActivity(execOneActor, {
      salesRecordId: deal.id,
      stage: "FIRST_FOLLOW_UP",
      contactMethod: "ONLINE_MEETING",
      outcome: "CONNECTED_INTERESTED",
      stageCompleted: true,
      advanceToNextStage: true,
      stageDetails: {
        decisionProgress: "Committee approved moving to pricing negotiation",
        objections: "Wanted SMS bundle pricing clarity",
      },
      notes: "Online meeting held with Vice Principal",
    });

    // 8. Stage 3 term negotiation requires sales.negotiate_terms (execOneActor lacks it -> 403)
    await expect(
      logFollowupActivity(execOneActor, {
        salesRecordId: deal.id,
        stage: "SECOND_FOLLOW_UP",
        contactMethod: "WHATSAPP",
        outcome: "CONNECTED_INTERESTED",
        stageDetails: {
          packageName: "Pro ERP Annual",
          agreedAmountBdt: 45000,
          negotiatedTerms: "10% discount agreed",
        },
        notes: "Attempting unauthorized discount",
      })
    ).rejects.toThrow(ForbiddenError);

    // Manager CAN negotiate terms and advance to Stage 4
    const s3 = await logFollowupActivity(managerActor, {
      salesRecordId: deal.id,
      stage: "SECOND_FOLLOW_UP",
      contactMethod: "WHATSAPP",
      outcome: "VOUCHER_DISCUSSED",
      stageCompleted: true,
      advanceToNextStage: true,
      stageDetails: {
        packageName: "Pro ERP Annual",
        agreedAmountBdt: 45000,
        negotiatedTerms: "10% discount approved by Sales Manager",
        purchaseIntentionConfirmed: true,
      },
      notes: "Terms finalized with governing body",
    });
    expect(s3.deal.currentStage).toBe("THIRD_FOLLOW_UP");

    // Verify vouchers + partial payment NEVER triggers AUTO WON + full payment DOES trigger AUTO WON!
    const voucher = await createVoucher(execOneActor, {
      salesRecordId: deal.id,
      grossAmountBdt: 50000,
      discountAmountBdt: 5000,
      submitForApproval: true,
    });
    expect(voucher.netAmountPaisa).toBe(4_500_000);
    expect(voucher.approvalStatus).toBe("PENDING_APPROVAL");

    const approvedVoucher = await decideVoucher(financeActor, voucher.id, {
      decision: "APPROVE",
    });
    expect(approvedVoucher.approvalStatus).toBe("APPROVED");

    // Partial payment (20,000 BDT out of 45,000 BDT) -> PARTIALLY_PAID (NOT FULLY_PAID / NOT WON)
    const partialPay = await recordVoucherPayment(financeActor, voucher.id, {
      amountBdt: 20000,
      paymentMethod: "BKASH",
      transactionRef: `BK-${RUN_TAG}`,
      idempotencyKey: `idem-part-${RUN_TAG}`,
    });
    expect(partialPay.voucher?.paymentStatus).toBe("PARTIALLY_PAID");
    expect(partialPay.autoCompletedSale).toBe(false);

    // Idempotent replay with same key does NOT double-credit
    const replayPay = await recordVoucherPayment(financeActor, voucher.id, {
      amountBdt: 20000,
      paymentMethod: "BKASH",
      idempotencyKey: `idem-part-${RUN_TAG}`,
    });
    expect(replayPay.idempotentReplay).toBe(true);
    expect(replayPay.voucher?.paidAmountPaisa).toBe(2_000_000);

    // Final remaining payment (25,000 BDT) -> FULLY_PAID + AUTO WON under active rule!
    const fullPay = await recordVoucherPayment(financeActor, voucher.id, {
      amountBdt: 25000,
      paymentMethod: "BANK_TRANSFER",
      transactionRef: `BNK-${RUN_TAG}`,
      idempotencyKey: `idem-full-${RUN_TAG}`,
    });
    expect(fullPay.voucher?.paymentStatus).toBe("FULLY_PAID");
    expect(fullPay.autoCompletedSale).toBe(true);

    const detailAfterWon = await getSalesRecordDetail(managerActor, deal.id);
    expect(detailAfterWon.deal.saleStatus).toBe("WON");
    expect(detailAfterWon.deal.completionMode).toBe("AUTO");
    expect(detailAfterWon.deal.finalSaleAmountPaisa).toBe(4_500_000);
  }, 40_000);

  it("enforces lost reason, manual completion RBAC, overdue calculation, reassignment, and cross-user isolation", async () => {
    const inst2 = await createManualInstitution(managerActor, {
      eiin: `88${String(Math.floor(1000 + Math.random() * 8999))}${RUN_TAG.slice(2, 4).replace(/[^0-9]/g, "2")}`.slice(0, 8),
      name: `Overdue & Lost Test Madrasa ${RUN_TAG}`,
      instituteType: "MADRASHA",
      educationLevel: "Alim",
      division: "Chattogram",
      district: "Cumilla",
      thana: "Kotwali",
      priority: "MEDIUM",
    });
    createdInstitutionIds.push(inst2.id);

    const deal2 = await createSalesRecord(managerActor, {
      institutionId: inst2.id,
      assignedToUserId: execOneActor.id,
    });

    // Cross-user isolation: execTwoActor cannot view or mutate execOneActor's deal
    await expect(
      getSalesRecordDetail(execTwoActor, deal2.id)
    ).rejects.toThrow(ForbiddenError);

    mockedSessionUserId.id = execTwoActor.id;
    mockedSessionUserId.sessionVersion = execTwoActor.sessionVersion;
    const listResp = await salesListGet(
      new Request("http://localhost/api/sales")
    );
    expect(listResp.status).toBe(200);
    const listJson = (await listResp.json()) as {
      items: Array<{ id: string }>;
    };
    expect(listJson.items.some((d) => d.id === deal2.id)).toBe(false);

    // execOneActor cannot mark stage transition via HTTP without valid payload / cannot manually close deal
    mockedSessionUserId.id = execOneActor.id;
    mockedSessionUserId.sessionVersion = execOneActor.sessionVersion;
    const manualRespForbidden = await completeManualPost(
      new Request(`http://localhost/api/sales/${deal2.id}/complete-manual`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: deal2.version,
          finalSaleAmountBdt: 30000,
          reason: "Attempting unauthorized close",
        }),
      }),
      { params: Promise.resolve({ id: deal2.id }) }
    );
    expect(manualRespForbidden.status).toBe(403);

    // Test Dhaka overdue calculation + notification scan
    const yesterday = new Date(
      getDhakaTodayStart().getTime() - 3 * 3600_000
    );
    const overduePlan = await scheduleActionPlan(execOneActor, {
      salesRecordId: deal2.id,
      stage: "PROPOSAL_VISIT",
      title: "Overdue Follow-up Task",
      dueDate: yesterday.toISOString(),
    });
    expect(deriveTaskStatus("PENDING", overduePlan.dueDate)).toBe("OVERDUE");

    const scanRes = await scanAndEmitFollowupNotifications(new Date());
    expect(scanRes.overdueSent).toBeGreaterThanOrEqual(1);

    // Cancel overdue task with reason
    await expect(
      cancelActionPlan(execOneActor, overduePlan.id, { cancelReason: "no" })
    ).rejects.toThrow(ValidationError);
    const cancelled = await cancelActionPlan(execOneActor, overduePlan.id, {
      cancelReason: "Institution requested post-exam scheduling next month",
    });
    expect(cancelled?.taskStatus).toBe("CANCELLED");

    // Reassign deal2 from execOneActor to execTwoActor (manager allowed, execOne blocked)
    await expect(
      reassignSalesDeal(execOneActor, deal2.id, {
        assignedToUserId: execTwoActor.id,
      })
    ).rejects.toThrow(ForbiddenError);

    const reassigned = await reassignSalesDeal(managerActor, deal2.id, {
      assignedToUserId: execTwoActor.id,
      reason: "Territory coverage rotation",
    });
    expect(reassigned?.assignedToUserId).toBe(execTwoActor.id);

    // execTwoActor now has access!
    const detailAsExec2 = await getSalesRecordDetail(execTwoActor, deal2.id);
    expect(detailAsExec2.deal.id).toBe(deal2.id);

    // Lost opportunity requires mandatory reason + can be reopened only by Manager+
    const reassignedVersion = reassigned?.version ?? 1;
    await expect(
      updateSalesStatus(execTwoActor, deal2.id, {
        targetStatus: "LOST",
        expectedVersion: reassignedVersion,
        reason: "x",
      })
    ).rejects.toThrow(ValidationError);

    const lostDeal = await updateSalesStatus(execTwoActor, deal2.id, {
      targetStatus: "LOST",
      expectedVersion: reassignedVersion,
      reason: "Selected local alternative software due to budget freeze",
    });
    expect(lostDeal.saleStatus).toBe("LOST");

    await expect(
      updateSalesStatus(execTwoActor, deal2.id, {
        targetStatus: "IN_PROGRESS",
        expectedVersion: lostDeal.version,
        reason: "Executive trying to reopen",
      })
    ).rejects.toThrow(ForbiddenError);

    const reopened = await updateSalesStatus(managerActor, deal2.id, {
      targetStatus: "IN_PROGRESS",
      expectedVersion: lostDeal.version,
      reason: "Manager approved reopening after new budget allocation",
    });
    expect(reopened.saleStatus).toBe("IN_PROGRESS");

    // Advance to Stage 2 -> Stage 3 cleanly via successful contacts, then test Manual Completion
    const s1 = await logFollowupActivity(managerActor, {
      salesRecordId: deal2.id,
      stage: "PROPOSAL_VISIT",
      contactMethod: "PHONE",
      outcome: "CONNECTED_INTERESTED",
      stageCompleted: true,
      advanceToNextStage: true,
      notes: "Connected and moved to Stage 2",
    });

    // Stage 2 (FIRST_FOLLOW_UP) cannot complete manually yet; must reach Finalization/Voucher
    await expect(
      completeSaleManually(managerActor, deal2.id, {
        expectedVersion: s1.deal.version,
        finalSaleAmountBdt: 35000,
        reason: "Too early in Stage 2",
      })
    ).rejects.toThrow(ValidationError);

    const s2 = await logFollowupActivity(managerActor, {
      salesRecordId: deal2.id,
      stage: "FIRST_FOLLOW_UP",
      contactMethod: "PHONE",
      outcome: "CONNECTED_INTERESTED",
      stageCompleted: true,
      advanceToNextStage: true,
      notes: "Decision progressed to Finalization stage",
    });

    const wonManual = await completeSaleManually(managerActor, deal2.id, {
      expectedVersion: s2.deal.version,
      finalSaleAmountBdt: 35000,
      reason: "Offline institutional PO received cleanly",
    });
    expect(wonManual.saleStatus).toBe("WON");
    expect(wonManual.completionMode).toBe("MANUAL");

    // Dashboard metrics reflect live DB records cleanly
    const dash = await getSalesDashboardMetrics(managerActor);
    expect(dash.metrics.successfulSales).toBeGreaterThanOrEqual(2);

    // Route handler HTTP 400/403 check on stage endpoint
    mockedSessionUserId.id = execOneActor.id;
    mockedSessionUserId.sessionVersion = execOneActor.sessionVersion;
    const forbiddenMove = await stageTransitionPost(
      new Request(`http://localhost/api/sales/${deal2.id}/stage`, {
        method: "POST",
        body: JSON.stringify({ targetStage: "THIRD_FOLLOW_UP", expectedVersion: 1 }),
      }),
      { params: Promise.resolve({ id: deal2.id }) }
    );
    expect(forbiddenMove.status).toBe(403);
  }, 40_000);
});
