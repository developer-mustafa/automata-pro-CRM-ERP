import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  actionPlanReschedules,
  actionPlans,
  followupActivities,
  institutionContacts,
  institutions,
  salesRecords,
  salesStageHistory,
  users,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import { assertPermission, type AuthenticatedUser } from "@/lib/auth/guards";
import {
  deriveTaskStatus,
  getDhakaTodayEnd,
  getDhakaTodayStart,
  isSuccessfulContactOutcome,
  SALES_STAGE_META,
} from "@/lib/constants";
import { emitNotification } from "@/modules/notifications/notification-service";
import {
  contactMethodZod,
  contactOutcomeZod,
  salesStageZod,
  stageDetailsSchema,
  validateStageTransitionRule,
} from "@/modules/sales/schemas";
import {
  assertCanAccessSalesDeal,
  canReassignSalesDeals,
  hasGlobalSalesVisibility,
} from "@/modules/sales/scope";

export const logFollowupActivitySchema = z.object({
  salesRecordId: z.string().uuid(),
  actionPlanId: z.string().uuid().optional().nullable(),
  stage: salesStageZod,
  contactId: z.string().uuid().optional().nullable(),
  contactPersonName: z.string().trim().max(150).optional().nullable(),
  contactMethod: contactMethodZod,
  outcome: contactOutcomeZod,
  isContactAttempted: z.boolean().default(true),
  stageCompleted: z.boolean().default(false),
  advanceToNextStage: z.boolean().default(false),
  discussionResult: z.string().trim().max(2000).optional().nullable(),
  stageDetails: stageDetailsSchema.optional().nullable(),
  notes: z.string().trim().min(2, "Notes are required").max(4000),
  activityAt: z.string().datetime().optional(),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
  nextFollowUpTitle: z.string().trim().max(250).optional().nullable(),
});

export const scheduleFollowupSchema = z.object({
  salesRecordId: z.string().uuid(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  stage: salesStageZod.optional(),
  title: z.string().trim().min(2).max(250),
  notes: z.string().trim().max(2000).optional().nullable(),
  dueDate: z.string().datetime(),
});

export const updateActionPlanSchema = z.object({
  title: z.string().trim().min(2).max(250).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  stage: salesStageZod.optional(),
});

export const rescheduleFollowupSchema = z.object({
  newDueDate: z.string().datetime(),
  reason: z.string().trim().min(3, "Reschedule reason is required").max(500),
});

export const reassignFollowupSchema = z.object({
  assignedToUserId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

export const cancelFollowupSchema = z.object({
  cancelReason: z
    .string()
    .trim()
    .min(5, "Cancellation reason (min 5 characters) is required")
    .max(500),
});

export const followupListFiltersSchema = z.object({
  bucket: z
    .enum(["all", "today", "overdue", "upcoming", "completed", "cancelled"])
    .default("all"),
  search: z.string().trim().optional(),
  stage: salesStageZod.optional(),
  priority: z.enum(["VERY_IMPORTANT", "MEDIUM", "LOW", "UNSET"]).optional(),
  assignedTo: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export async function logFollowupActivity(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  assertPermission(actor, "followups.create");
  const parsed = logFollowupActivitySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid follow-up activity payload"
    );
  }

  const input = parsed.data;
  const contactSucceeded = isSuccessfulContactOutcome(input.outcome);

  if (!contactSucceeded && (input.stageCompleted || input.advanceToNextStage)) {
    throw new ValidationError(
      "A failed contact attempt can NEVER complete a follow-up stage or advance the pipeline."
    );
  }

  if (
    input.stage === "SECOND_FOLLOW_UP" &&
    (input.stageDetails?.negotiatedTerms?.trim() ||
      input.stageDetails?.agreedAmountBdt !== undefined) &&
    !actor.permissions.includes("sales.negotiate_terms") &&
    !actor.permissions.includes("sales.complete_manual")
  ) {
    throw new ForbiddenError(
      "Negotiating pricing or commercial terms requires sales.negotiate_terms permission"
    );
  }

  const db = getDb();

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(
        and(eq(salesRecords.id, input.salesRecordId), isNull(salesRecords.deletedAt))
      )
      .for("update")
      .limit(1);

    if (!deal || !deal.isActive) {
      throw new NotFoundError("Active sales record not found");
    }

    await assertCanAccessSalesDeal(actor, deal);

    let resolvedContactName = input.contactPersonName?.trim() || null;
    if (input.contactId) {
      const [contactRow] = await tx
        .select({
          id: institutionContacts.id,
          institutionId: institutionContacts.institutionId,
          fullName: institutionContacts.fullName,
        })
        .from(institutionContacts)
        .where(
          and(
            eq(institutionContacts.id, input.contactId),
            isNull(institutionContacts.deletedAt)
          )
        )
        .limit(1);

      if (!contactRow || contactRow.institutionId !== deal.institutionId) {
        throw new ValidationError("Selected contact does not belong to this institution");
      }
      if (!resolvedContactName) {
        resolvedContactName = contactRow.fullName;
      }
    }

    let nextStage = deal.currentStage;
    if (input.advanceToNextStage && contactSucceeded) {
      const order: Array<typeof deal.currentStage> = [
        "PROPOSAL_VISIT",
        "FIRST_FOLLOW_UP",
        "SECOND_FOLLOW_UP",
        "THIRD_FOLLOW_UP",
      ];
      const idx = order.indexOf(deal.currentStage);
      const candidate = order[idx + 1];
      if (!candidate) {
        throw new ValidationError("Deal is already at Stage 4 (Third Follow-up)");
      }
      const rule = validateStageTransitionRule(deal.currentStage, candidate);
      if (!rule.allowed) {
        throw new ValidationError(rule.error ?? "Invalid stage advancement");
      }
      nextStage = candidate;
    }

    const activityAt = input.activityAt ? new Date(input.activityAt) : new Date();
    const nextDue = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null;

    const [createdActivity] = await tx
      .insert(followupActivities)
      .values({
        institutionId: deal.institutionId,
        salesRecordId: deal.id,
        contactId: input.contactId ?? null,
        contactPersonName: resolvedContactName,
        actionPlanId: input.actionPlanId ?? null,
        performedByUserId: actor.id,
        createdByUserId: actor.id,
        stage: input.stage,
        previousStage: nextStage !== deal.currentStage ? deal.currentStage : null,
        nextStage: nextStage !== deal.currentStage ? nextStage : null,
        contactMethod: input.contactMethod,
        outcome: input.outcome,
        isContactAttempted: input.isContactAttempted,
        isContactCompleted: contactSucceeded,
        stageCompleted: contactSucceeded && input.stageCompleted,
        discussionResult: input.discussionResult?.trim() || null,
        stageDetails: input.stageDetails ?? null,
        notes: input.notes.trim(),
        nextFollowUpAt: nextDue,
        activityAt,
      })
      .returning();

    if (!createdActivity) {
      throw new Error("Failed to insert follow-up activity");
    }

    // Handle linked action plan safely under failed-contact guardrail
    let hasPendingActionPlan = false;
    if (input.actionPlanId) {
      const [plan] = await tx
        .select()
        .from(actionPlans)
        .where(
          and(
            eq(actionPlans.id, input.actionPlanId),
            eq(actionPlans.salesRecordId, deal.id),
            isNull(actionPlans.deletedAt)
          )
        )
        .limit(1);

      if (plan && plan.taskStatus === "PENDING") {
        if (contactSucceeded) {
          await tx
            .update(actionPlans)
            .set({
              taskStatus: "COMPLETED",
              completedAt: activityAt,
              completedByActivityId: createdActivity.id,
            })
            .where(eq(actionPlans.id, plan.id));
        } else if (nextDue) {
          // Failed attempt + retry dueDate: keep PENDING, preserve old dueDate in reschedule log!
          await tx.insert(actionPlanReschedules).values({
            actionPlanId: plan.id,
            previousDueDate: plan.dueDate,
            newDueDate: nextDue,
            reason: `Failed attempt retry (${input.outcome}): ${input.notes.trim().slice(0, 200)}`,
            rescheduledByUserId: actor.id,
          });
          await tx
            .update(actionPlans)
            .set({
              dueDate: nextDue,
              dueTodayNotifiedAt: null,
              overdueNotifiedAt: null,
              upcomingNotifiedAt: null,
            })
            .where(eq(actionPlans.id, plan.id));
          hasPendingActionPlan = true;
        } else {
          hasPendingActionPlan = true;
        }
      }
    }

    if (!hasPendingActionPlan) {
      const [existingPending] = await tx
        .select()
        .from(actionPlans)
        .where(
          and(
            eq(actionPlans.salesRecordId, deal.id),
            eq(actionPlans.taskStatus, "PENDING"),
            isNull(actionPlans.deletedAt)
          )
        )
        .limit(1);
      if (existingPending) {
        hasPendingActionPlan = true;
        if (nextDue) {
          await tx.insert(actionPlanReschedules).values({
            actionPlanId: existingPending.id,
            previousDueDate: existingPending.dueDate,
            newDueDate: nextDue,
            reason: "Updated next follow-up date from outreach activity",
            rescheduledByUserId: actor.id,
          });
          await tx
            .update(actionPlans)
            .set({
              dueDate: nextDue,
              stage: nextStage,
              dueTodayNotifiedAt: null,
              overdueNotifiedAt: null,
              upcomingNotifiedAt: null,
            })
            .where(eq(actionPlans.id, existingPending.id));
        }
      }
    }

    if (nextDue && !hasPendingActionPlan) {
      const assigneeId = deal.assignedToUserId ?? actor.id;
      await tx.insert(actionPlans).values({
        institutionId: deal.institutionId,
        salesRecordId: deal.id,
        assignedToUserId: assigneeId,
        assignedByUserId: actor.id,
        stage: nextStage,
        taskStatus: "PENDING",
        title:
          input.nextFollowUpTitle?.trim() ||
          `${SALES_STAGE_META[nextStage].labelEn} Follow-up`,
        dueDate: nextDue,
      });
    }

    const updatedStatus =
      deal.saleStatus === "NEW_LEAD" ? "IN_PROGRESS" : deal.saleStatus;

    const [updatedDeal] = await tx
      .update(salesRecords)
      .set({
        lastContactedAt: activityAt,
        nextFollowUpAt: nextDue ?? deal.nextFollowUpAt,
        currentStage: nextStage,
        saleStatus: updatedStatus,
        version: deal.version + 1,
      })
      .where(eq(salesRecords.id, deal.id))
      .returning();

    if (nextStage !== deal.currentStage) {
      await tx.insert(salesStageHistory).values({
        salesRecordId: deal.id,
        institutionId: deal.institutionId,
        fromStage: deal.currentStage,
        toStage: nextStage,
        fromStatus: deal.saleStatus,
        toStatus: updatedStatus,
        changedByUserId: actor.id,
        followupActivityId: createdActivity.id,
        reason: `Stage completed via follow-up activity (${input.outcome})`,
      });
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: contactSucceeded
          ? "FOLLOWUP_ACTIVITY_COMPLETED"
          : "FOLLOWUP_CONTACT_ATTEMPT_FAILED",
        entityType: "followup_activity",
        entityId: createdActivity.id,
        afterData: {
          salesRecordId: deal.id,
          stage: input.stage,
          nextStage,
          contactMethod: input.contactMethod,
          outcome: input.outcome,
          isContactCompleted: contactSucceeded,
          stageCompleted: createdActivity.stageCompleted,
        },
      },
      tx
    );

    return {
      activity: createdActivity,
      deal: updatedDeal ?? deal,
    };
  });
}

export async function scheduleActionPlan(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  assertPermission(actor, "action_plans.manage");
  const parsed = scheduleFollowupSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid follow-up schedule payload"
    );
  }

  const input = parsed.data;
  const dueDate = new Date(input.dueDate);
  const db = getDb();

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(
        and(eq(salesRecords.id, input.salesRecordId), isNull(salesRecords.deletedAt))
      )
      .for("update")
      .limit(1);

    if (!deal || !deal.isActive) {
      throw new NotFoundError("Sales record not found");
    }

    await assertCanAccessSalesDeal(actor, deal);

    const [existingPending] = await tx
      .select({ id: actionPlans.id })
      .from(actionPlans)
      .where(
        and(
          eq(actionPlans.salesRecordId, deal.id),
          eq(actionPlans.taskStatus, "PENDING"),
          isNull(actionPlans.deletedAt)
        )
      )
      .limit(1);

    if (existingPending) {
      throw new ConflictError(
        "An active PENDING follow-up already exists for this sales record. Reschedule, complete, or cancel it instead."
      );
    }

    const assigneeId = input.assignedToUserId ?? deal.assignedToUserId ?? actor.id;
    if (assigneeId !== actor.id && !canReassignSalesDeals(actor)) {
      throw new ForbiddenError(
        "You cannot assign a follow-up task to another user"
      );
    }

    const [plan] = await tx
      .insert(actionPlans)
      .values({
        institutionId: deal.institutionId,
        salesRecordId: deal.id,
        assignedToUserId: assigneeId,
        assignedByUserId: actor.id,
        stage: input.stage ?? deal.currentStage,
        taskStatus: "PENDING",
        title: input.title,
        notes: input.notes?.trim() || null,
        dueDate,
      })
      .returning();

    if (!plan) {
      throw new Error("Failed to create follow-up schedule");
    }

    await tx
      .update(salesRecords)
      .set({ nextFollowUpAt: dueDate, version: deal.version + 1 })
      .where(eq(salesRecords.id, deal.id));

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "FOLLOWUP_SCHEDULED",
        entityType: "action_plan",
        entityId: plan.id,
        afterData: {
          salesRecordId: deal.id,
          assignedToUserId: assigneeId,
          dueDate: dueDate.toISOString(),
          title: plan.title,
        },
      },
      tx
    );

    if (assigneeId !== actor.id) {
      await emitNotification(
        {
          userId: assigneeId,
          institutionId: deal.institutionId,
          type: "TASK_ASSIGNED",
          titleEn: `New follow-up scheduled: ${plan.title}`,
          titleBn: `নতুন ফলো-আপ নির্ধারিত: ${plan.title}`,
          bodyEn: `${actor.name} scheduled a follow-up for you.`,
          bodyBn: `${actor.name} আপনার জন্য একটি ফলো-আপ নির্ধারণ করেছেন।`,
          actionUrl: `/followups`,
        },
        tx
      );
    }

    return plan;
  });
}

export async function rescheduleActionPlan(
  actor: AuthenticatedUser,
  planId: string,
  rawInput: unknown
) {
  assertPermission(actor, "action_plans.manage");
  const parsed = rescheduleFollowupSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid reschedule payload"
    );
  }

  const input = parsed.data;
  const newDue = new Date(input.newDueDate);
  const db = getDb();

  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(actionPlans)
      .where(and(eq(actionPlans.id, planId), isNull(actionPlans.deletedAt)))
      .for("update")
      .limit(1);

    if (!plan) {
      throw new NotFoundError("Follow-up task not found");
    }

    if (plan.taskStatus !== "PENDING") {
      throw new ValidationError(
        `Cannot reschedule a ${plan.taskStatus} follow-up task`
      );
    }

    if (plan.salesRecordId) {
      const [deal] = await tx
        .select({
          id: salesRecords.id,
          assignedToUserId: salesRecords.assignedToUserId,
          assignedTeamId: salesRecords.assignedTeamId,
          version: salesRecords.version,
        })
        .from(salesRecords)
        .where(eq(salesRecords.id, plan.salesRecordId))
        .limit(1);
      if (deal) {
        await assertCanAccessSalesDeal(actor, deal);
        await tx
          .update(salesRecords)
          .set({ nextFollowUpAt: newDue, version: deal.version + 1 })
          .where(eq(salesRecords.id, deal.id));
      }
    }

    await tx.insert(actionPlanReschedules).values({
      actionPlanId: plan.id,
      previousDueDate: plan.dueDate,
      newDueDate: newDue,
      reason: input.reason,
      rescheduledByUserId: actor.id,
    });

    const [updated] = await tx
      .update(actionPlans)
      .set({
        dueDate: newDue,
        dueTodayNotifiedAt: null,
        overdueNotifiedAt: null,
        upcomingNotifiedAt: null,
      })
      .where(eq(actionPlans.id, plan.id))
      .returning();

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "FOLLOWUP_RESCHEDULED",
        entityType: "action_plan",
        entityId: plan.id,
        beforeData: { dueDate: plan.dueDate.toISOString() },
        afterData: { dueDate: newDue.toISOString() },
        metadata: { reason: input.reason },
      },
      tx
    );

    return updated;
  });
}

export async function updateActionPlanDetails(
  actor: AuthenticatedUser,
  planId: string,
  rawInput: unknown
) {
  assertPermission(actor, "action_plans.manage");
  const parsed = updateActionPlanSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid follow-up edit payload"
    );
  }

  const input = parsed.data;
  const db = getDb();

  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(actionPlans)
      .where(and(eq(actionPlans.id, planId), isNull(actionPlans.deletedAt)))
      .for("update")
      .limit(1);

    if (!plan) {
      throw new NotFoundError("Follow-up task not found");
    }
    if (plan.taskStatus !== "PENDING") {
      throw new ValidationError("Only PENDING follow-ups can be edited");
    }
    if (plan.assignedToUserId !== actor.id && !hasGlobalSalesVisibility(actor)) {
      throw new ForbiddenError("You can only edit follow-ups assigned to you");
    }

    const [updated] = await tx
      .update(actionPlans)
      .set({
        title: input.title ?? plan.title,
        notes:
          input.notes !== undefined ? input.notes?.trim() || null : plan.notes,
        stage: input.stage ?? plan.stage,
      })
      .where(eq(actionPlans.id, plan.id))
      .returning();

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "FOLLOWUP_UPDATED",
        entityType: "action_plan",
        entityId: plan.id,
        beforeData: { title: plan.title, stage: plan.stage, notes: plan.notes },
        afterData: updated
          ? { title: updated.title, stage: updated.stage, notes: updated.notes }
          : null,
      },
      tx
    );

    return updated;
  });
}

export async function reassignActionPlan(
  actor: AuthenticatedUser,
  planId: string,
  rawInput: unknown
) {
  if (!canReassignSalesDeals(actor)) {
    throw new ForbiddenError("Missing permission to reassign follow-up tasks");
  }
  const parsed = reassignFollowupSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid reassignment payload"
    );
  }

  const input = parsed.data;
  const db = getDb();

  const [targetUser] = await db
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(and(eq(users.id, input.assignedToUserId), isNull(users.deletedAt)))
    .limit(1);

  if (!targetUser || !targetUser.isActive) {
    throw new ValidationError("Target assignee must be an active user");
  }

  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(actionPlans)
      .where(and(eq(actionPlans.id, planId), isNull(actionPlans.deletedAt)))
      .for("update")
      .limit(1);

    if (!plan) {
      throw new NotFoundError("Follow-up task not found");
    }

    const [updated] = await tx
      .update(actionPlans)
      .set({
        assignedToUserId: input.assignedToUserId,
        assignedByUserId: actor.id,
      })
      .where(eq(actionPlans.id, plan.id))
      .returning();

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "FOLLOWUP_REASSIGNED",
        entityType: "action_plan",
        entityId: plan.id,
        beforeData: { assignedToUserId: plan.assignedToUserId },
        afterData: { assignedToUserId: input.assignedToUserId },
        metadata: { reason: input.reason ?? null },
      },
      tx
    );

    if (input.assignedToUserId !== plan.assignedToUserId) {
      await emitNotification(
        {
          userId: input.assignedToUserId,
          institutionId: plan.institutionId,
          type: "TASK_ASSIGNED",
          titleEn: `Follow-up reassigned: ${plan.title}`,
          titleBn: `ফলো-আপ পুনরায় নির্ধারিত: ${plan.title}`,
          bodyEn: `${actor.name} assigned follow-up "${plan.title}" to you.`,
          bodyBn: `${actor.name} "${plan.title}" ফলো-আপটি আপনাকে দায়িত্ব দিয়েছেন।`,
          actionUrl: `/followups`,
        },
        tx
      );
    }

    return updated;
  });
}

export async function cancelActionPlan(
  actor: AuthenticatedUser,
  planId: string,
  rawInput: unknown
) {
  assertPermission(actor, "action_plans.manage");
  const parsed = cancelFollowupSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Cancellation reason is required"
    );
  }

  const input = parsed.data;
  const db = getDb();

  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(actionPlans)
      .where(and(eq(actionPlans.id, planId), isNull(actionPlans.deletedAt)))
      .for("update")
      .limit(1);

    if (!plan) {
      throw new NotFoundError("Follow-up task not found");
    }
    if (plan.taskStatus !== "PENDING") {
      throw new ValidationError("Only PENDING follow-ups can be cancelled");
    }
    if (plan.assignedToUserId !== actor.id && !hasGlobalSalesVisibility(actor)) {
      throw new ForbiddenError("You cannot cancel another user's follow-up");
    }

    const now = new Date();
    const [updated] = await tx
      .update(actionPlans)
      .set({
        taskStatus: "CANCELLED",
        cancelledAt: now,
        cancelReason: input.cancelReason,
      })
      .where(eq(actionPlans.id, plan.id))
      .returning();

    if (plan.salesRecordId) {
      await tx
        .update(salesRecords)
        .set({ nextFollowUpAt: null })
        .where(eq(salesRecords.id, plan.salesRecordId));
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "FOLLOWUP_CANCELLED",
        entityType: "action_plan",
        entityId: plan.id,
        afterData: { taskStatus: "CANCELLED", cancelReason: input.cancelReason },
      },
      tx
    );

    return updated;
  });
}

export async function listFollowups(
  actor: AuthenticatedUser,
  rawFilters: unknown
) {
  assertPermission(actor, "followups.view");
  const parsed = followupListFiltersSchema.safeParse(rawFilters);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid follow-up filters"
    );
  }

  const filters = parsed.data;
  const db = getDb();
  const todayStart = getDhakaTodayStart();
  const todayEnd = getDhakaTodayEnd();

  const conditions: SQL[] = [isNull(actionPlans.deletedAt)];

  if (!hasGlobalSalesVisibility(actor)) {
    conditions.push(eq(actionPlans.assignedToUserId, actor.id));
  } else if (filters.assignedTo === "me") {
    conditions.push(eq(actionPlans.assignedToUserId, actor.id));
  } else if (
    filters.assignedTo &&
    z.string().uuid().safeParse(filters.assignedTo).success
  ) {
    conditions.push(eq(actionPlans.assignedToUserId, filters.assignedTo));
  }

  if (filters.bucket === "today") {
    conditions.push(
      eq(actionPlans.taskStatus, "PENDING"),
      gte(actionPlans.dueDate, todayStart),
      lt(actionPlans.dueDate, todayEnd)
    );
  } else if (filters.bucket === "overdue") {
    conditions.push(
      eq(actionPlans.taskStatus, "PENDING"),
      lt(actionPlans.dueDate, todayStart)
    );
  } else if (filters.bucket === "upcoming") {
    conditions.push(
      eq(actionPlans.taskStatus, "PENDING"),
      gte(actionPlans.dueDate, todayEnd)
    );
  } else if (filters.bucket === "completed") {
    conditions.push(eq(actionPlans.taskStatus, "COMPLETED"));
  } else if (filters.bucket === "cancelled") {
    conditions.push(eq(actionPlans.taskStatus, "CANCELLED"));
  }

  if (filters.stage) {
    conditions.push(eq(actionPlans.stage, filters.stage));
  }
  if (filters.priority === "UNSET") {
    conditions.push(isNull(institutions.priority));
  } else if (filters.priority) {
    conditions.push(eq(institutions.priority, filters.priority));
  }

  if (filters.search) {
    const q = `%${filters.search}%`;
    const c = or(
      ilike(institutions.eiin, q),
      ilike(institutions.name, q),
      ilike(actionPlans.title, q)
    );
    if (c) conditions.push(c);
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.pageSize;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(actionPlans)
      .innerJoin(institutions, eq(institutions.id, actionPlans.institutionId))
      .where(whereClause),
    db
      .select({
        id: actionPlans.id,
        institutionId: actionPlans.institutionId,
        salesRecordId: actionPlans.salesRecordId,
        eiin: institutions.eiin,
        institutionName: institutions.name,
        institutionNameBn: institutions.nameBn,
        district: institutions.district,
        thana: institutions.thana,
        priority: institutions.priority,
        stage: actionPlans.stage,
        taskStatus: actionPlans.taskStatus,
        title: actionPlans.title,
        notes: actionPlans.notes,
        dueDate: actionPlans.dueDate,
        completedAt: actionPlans.completedAt,
        cancelledAt: actionPlans.cancelledAt,
        cancelReason: actionPlans.cancelReason,
        assignedToUserId: actionPlans.assignedToUserId,
        assigneeName: users.name,
        saleStatus: salesRecords.saleStatus,
      })
      .from(actionPlans)
      .innerJoin(institutions, eq(institutions.id, actionPlans.institutionId))
      .leftJoin(users, eq(users.id, actionPlans.assignedToUserId))
      .leftJoin(salesRecords, eq(salesRecords.id, actionPlans.salesRecordId))
      .where(whereClause)
      .orderBy(asc(actionPlans.dueDate), desc(actionPlans.createdAt))
      .limit(filters.pageSize)
      .offset(offset),
  ]);

  const planIds = rows.map((r) => r.id);
  const reschedulesMap = new Map<
    string,
    Array<{
      id: string;
      previousDueDate: Date;
      newDueDate: Date;
      reason: string;
      createdAt: Date;
    }>
  >();

  if (planIds.length > 0) {
    const rescheduleRows = await db
      .select({
        id: actionPlanReschedules.id,
        actionPlanId: actionPlanReschedules.actionPlanId,
        previousDueDate: actionPlanReschedules.previousDueDate,
        newDueDate: actionPlanReschedules.newDueDate,
        reason: actionPlanReschedules.reason,
        createdAt: actionPlanReschedules.createdAt,
      })
      .from(actionPlanReschedules)
      .where(inArray(actionPlanReschedules.actionPlanId, planIds))
      .orderBy(desc(actionPlanReschedules.createdAt));

    for (const r of rescheduleRows) {
      const list = reschedulesMap.get(r.actionPlanId) ?? [];
      list.push(r);
      reschedulesMap.set(r.actionPlanId, list);
    }
  }

  const totalCount = countRows[0]?.count ?? 0;

  return {
    items: rows.map((row) => ({
      ...row,
      derivedStatus: deriveTaskStatus(row.taskStatus, row.dueDate, todayStart),
      reschedules: reschedulesMap.get(row.id) ?? [],
    })),
    totalCount,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / filters.pageSize)),
  };
}
