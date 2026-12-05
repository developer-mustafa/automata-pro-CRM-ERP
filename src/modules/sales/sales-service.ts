import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  actionPlans,
  followupActivities,
  institutionContacts,
  institutions,
  saleCompletionRules,
  salesRecords,
  salesStageHistory,
  teams,
  users,
  voucherPayments,
  vouchers,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  assertPermission,
  hasRole,
  type AuthenticatedUser,
} from "@/lib/auth/guards";
import {
  deriveTaskStatus,
  getDhakaTodayEnd,
  getDhakaTodayStart,
  SALES_STAGE_META,
  type SalesStage,
  type SaleStatus,
} from "@/lib/constants";
import { bdtToPaisa } from "@/lib/money";
import { emitNotification } from "@/modules/notifications/notification-service";
import {
  ALLOWED_MANUAL_STATUS_TRANSITIONS,
  createSalesDealSchema,
  manualCompleteSaleSchema,
  reassignDealSchema,
  salesFilterSchema,
  STAGE_INDEX,
  transitionStageSchema,
  updateSaleStatusSchema,
  validateStageTransitionRule,
} from "./schemas";
import {
  assertCanAccessSalesDeal,
  buildSalesScopeFilter,
  canReassignSalesDeals,
  hasGlobalSalesVisibility,
} from "./scope";

const DEFAULT_STAGE_STATUS: Record<SalesStage, SaleStatus> = {
  PROPOSAL_VISIT: "IN_PROGRESS",
  FIRST_FOLLOW_UP: "AWAITING_DECISION",
  SECOND_FOLLOW_UP: "NEGOTIATION",
  THIRD_FOLLOW_UP: "VOUCHER_SUBMITTED",
};

function parseDhakaDayWindow(dateStr: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const start = new Date(`${dateStr}T00:00:00+06:00`);
  if (Number.isNaN(start.getTime())) {
    return null;
  }
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export async function createSalesRecord(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  assertPermission(actor, "sales.manage");
  const parsed = createSalesDealSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid sales deal payload"
    );
  }

  const input = parsed.data;
  const db = getDb();

  const [inst] = await db
    .select()
    .from(institutions)
    .where(
      and(eq(institutions.id, input.institutionId), isNull(institutions.deletedAt))
    )
    .limit(1);

  if (!inst) {
    throw new NotFoundError("Institution not found");
  }

  const targetUserId =
    input.assignedToUserId ?? inst.assignedToUserId ?? actor.id;

  if (
    targetUserId !== actor.id &&
    !canReassignSalesDeals(actor)
  ) {
    throw new ForbiddenError(
      "You do not have permission to assign a sales deal to another user"
    );
  }

  if (targetUserId) {
    const [assignee] = await db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(and(eq(users.id, targetUserId), isNull(users.deletedAt)))
      .limit(1);
    if (!assignee || !assignee.isActive) {
      throw new ValidationError("Assigned user must be active");
    }
  }

  const [existingActiveDeal] = await db
    .select({ id: salesRecords.id })
    .from(salesRecords)
    .where(
      and(
        eq(salesRecords.institutionId, inst.id),
        eq(salesRecords.isActive, true),
        isNull(salesRecords.deletedAt)
      )
    )
    .limit(1);

  if (existingActiveDeal) {
    throw new ConflictError(
      "An active sales deal already exists for this institution"
    );
  }

  const [activeRule] = await db
    .select({ id: saleCompletionRules.id })
    .from(saleCompletionRules)
    .where(eq(saleCompletionRules.isActive, true))
    .limit(1);

  const initialDue = input.initialFollowUpDueAt
    ? new Date(input.initialFollowUpDueAt)
    : null;

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(salesRecords)
      .values({
        institutionId: inst.id,
        assignedToUserId: targetUserId,
        assignedTeamId: input.assignedTeamId ?? inst.assignedTeamId ?? null,
        currentStage: "PROPOSAL_VISIT",
        saleStatus: input.initialStatus,
        ruleId: activeRule?.id ?? null,
        notes: input.notes?.trim() || null,
        nextFollowUpAt: initialDue,
        version: 1,
        isActive: true,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create sales record");
    }

    if (!inst.assignedToUserId && targetUserId) {
      await tx
        .update(institutions)
        .set({
          assignedToUserId: targetUserId,
          assignedTeamId: input.assignedTeamId ?? inst.assignedTeamId ?? null,
        })
        .where(eq(institutions.id, inst.id));
    }

    await tx.insert(salesStageHistory).values({
      salesRecordId: created.id,
      institutionId: inst.id,
      fromStage: null,
      toStage: "PROPOSAL_VISIT",
      fromStatus: null,
      toStatus: created.saleStatus,
      changedByUserId: actor.id,
      reason: "Sales opportunity initialized at Proposal Visit",
    });

    if (initialDue && targetUserId) {
      await tx.insert(actionPlans).values({
        institutionId: inst.id,
        salesRecordId: created.id,
        assignedToUserId: targetUserId,
        assignedByUserId: actor.id,
        stage: "PROPOSAL_VISIT",
        taskStatus: "PENDING",
        title:
          input.initialFollowUpTitle?.trim() ||
          `Proposal Visit — ${inst.name}`,
        dueDate: initialDue,
      });
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "SALES_DEAL_CREATED",
        entityType: "sales_record",
        entityId: created.id,
        afterData: {
          institutionId: inst.id,
          eiin: inst.eiin,
          currentStage: created.currentStage,
          saleStatus: created.saleStatus,
          assignedToUserId: created.assignedToUserId,
        },
      },
      tx
    );

    if (targetUserId && targetUserId !== actor.id) {
      await emitNotification(
        {
          userId: targetUserId,
          institutionId: inst.id,
          type: "INSTITUTION_REASSIGNED",
          titleEn: `New deal assigned: ${inst.name}`,
          titleBn: `নতুন বিক্রয় সুযোগ নির্ধারিত হয়েছে: ${inst.nameBn ?? inst.name}`,
          bodyEn: `${actor.name} started a sales pipeline record for EIIN ${inst.eiin} and assigned it to you.`,
          bodyBn: `${actor.name} EIIN ${inst.eiin}-এর বিক্রয় কার্যক্রম শুরু করে আপনাকে দায়িত্ব দিয়েছেন।`,
          actionUrl: `/sales/${created.id}`,
        },
        tx
      );
    }

    return created;
  });
}

export async function listSalesPipeline(
  actor: AuthenticatedUser,
  rawFilters: unknown
) {
  assertPermission(actor, "sales.view");
  const parsed = salesFilterSchema.safeParse(rawFilters);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid sales pipeline filters"
    );
  }

  const filters = parsed.data;
  const db = getDb();
  const todayStart = getDhakaTodayStart();
  const todayEnd = getDhakaTodayEnd();

  const conditions: SQL[] = [
    eq(salesRecords.isActive, true),
    isNull(salesRecords.deletedAt),
    isNull(institutions.deletedAt),
  ];

  const scopeCond = await buildSalesScopeFilter(actor);
  if (scopeCond) {
    conditions.push(scopeCond);
  }

  if (filters.search) {
    const q = `%${filters.search}%`;
    const c = or(
      ilike(institutions.eiin, q),
      ilike(institutions.name, q),
      ilike(institutions.nameBn, q)
    );
    if (c) conditions.push(c);
  }

  if (filters.instituteType) {
    conditions.push(eq(institutions.instituteType, filters.instituteType));
  }
  if (filters.division) {
    conditions.push(ilike(institutions.division, filters.division));
  }
  if (filters.district) {
    conditions.push(ilike(institutions.district, filters.district));
  }
  if (filters.thana) {
    conditions.push(ilike(institutions.thana, `%${filters.thana}%`));
  }
  if (filters.priority === "UNSET") {
    conditions.push(isNull(institutions.priority));
  } else if (filters.priority) {
    conditions.push(eq(institutions.priority, filters.priority));
  }
  if (filters.stage) {
    conditions.push(eq(salesRecords.currentStage, filters.stage));
  }
  if (filters.saleStatus) {
    conditions.push(eq(salesRecords.saleStatus, filters.saleStatus));
  }

  if (filters.assignedTo === "me") {
    conditions.push(eq(salesRecords.assignedToUserId, actor.id));
  } else if (filters.assignedTo === "unassigned") {
    conditions.push(isNull(salesRecords.assignedToUserId));
  } else if (
    filters.assignedTo &&
    z.string().uuid().safeParse(filters.assignedTo).success
  ) {
    if (hasGlobalSalesVisibility(actor) || filters.assignedTo === actor.id) {
      conditions.push(eq(salesRecords.assignedToUserId, filters.assignedTo));
    }
  }

  if (filters.contactMethod) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM followup_activities fa WHERE fa.sales_record_id = ${salesRecords.id} AND fa.contact_method = ${filters.contactMethod})`
    );
  }

  if (filters.followUpBucket === "today") {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM action_plans ap WHERE ap.sales_record_id = ${salesRecords.id} AND ap.task_status = 'PENDING' AND ap.deleted_at IS NULL AND ap.due_date >= ${todayStart} AND ap.due_date < ${todayEnd})`
    );
  } else if (filters.followUpBucket === "overdue") {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM action_plans ap WHERE ap.sales_record_id = ${salesRecords.id} AND ap.task_status = 'PENDING' AND ap.deleted_at IS NULL AND ap.due_date < ${todayStart})`
    );
  } else if (filters.followUpBucket === "upcoming") {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM action_plans ap WHERE ap.sales_record_id = ${salesRecords.id} AND ap.task_status = 'PENDING' AND ap.deleted_at IS NULL AND ap.due_date >= ${todayEnd})`
    );
  } else if (filters.followUpDate) {
    const win = parseDhakaDayWindow(filters.followUpDate);
    if (win) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM action_plans ap WHERE ap.sales_record_id = ${salesRecords.id} AND ap.task_status = 'PENDING' AND ap.deleted_at IS NULL AND ap.due_date >= ${win.start} AND ap.due_date < ${win.end})`
      );
    }
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.pageSize;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(salesRecords)
      .innerJoin(institutions, eq(institutions.id, salesRecords.institutionId))
      .where(whereClause),
    db
      .select({
        id: salesRecords.id,
        institutionId: salesRecords.institutionId,
        eiin: institutions.eiin,
        institutionName: institutions.name,
        institutionNameBn: institutions.nameBn,
        instituteType: institutions.instituteType,
        division: institutions.division,
        district: institutions.district,
        thana: institutions.thana,
        priority: institutions.priority,
        currentStage: salesRecords.currentStage,
        saleStatus: salesRecords.saleStatus,
        completionMode: salesRecords.completionMode,
        finalSaleAmountPaisa: salesRecords.finalSaleAmountPaisa,
        lostReason: salesRecords.lostReason,
        lastContactedAt: salesRecords.lastContactedAt,
        nextFollowUpAt: salesRecords.nextFollowUpAt,
        wonAt: salesRecords.wonAt,
        version: salesRecords.version,
        assignedToUserId: salesRecords.assignedToUserId,
        assignedToName: users.name,
        assignedTeamId: salesRecords.assignedTeamId,
        assignedTeamName: teams.name,
        updatedAt: salesRecords.updatedAt,
      })
      .from(salesRecords)
      .innerJoin(institutions, eq(institutions.id, salesRecords.institutionId))
      .leftJoin(users, eq(users.id, salesRecords.assignedToUserId))
      .leftJoin(teams, eq(teams.id, salesRecords.assignedTeamId))
      .where(whereClause)
      .orderBy(desc(salesRecords.updatedAt))
      .limit(filters.pageSize)
      .offset(offset),
  ]);

  const dealIds = rows.map((r) => r.id);
  const activePlansByDeal = new Map<
    string,
    { id: string; dueDate: Date; title: string; derivedStatus: string }
  >();
  const completedContactsByDealStage = new Map<string, number>();

  if (dealIds.length > 0) {
    const [plansRows, completedContactRows] = await Promise.all([
      db
        .select({
          id: actionPlans.id,
          salesRecordId: actionPlans.salesRecordId,
          dueDate: actionPlans.dueDate,
          title: actionPlans.title,
          taskStatus: actionPlans.taskStatus,
        })
        .from(actionPlans)
        .where(
          and(
            inArray(actionPlans.salesRecordId, dealIds),
            eq(actionPlans.taskStatus, "PENDING"),
            isNull(actionPlans.deletedAt)
          )
        ),
      db
        .select({
          salesRecordId: followupActivities.salesRecordId,
          stage: followupActivities.stage,
          count: sql<number>`count(*)::int`,
        })
        .from(followupActivities)
        .where(
          and(
            inArray(followupActivities.salesRecordId, dealIds),
            eq(followupActivities.isContactCompleted, true)
          )
        )
        .groupBy(followupActivities.salesRecordId, followupActivities.stage),
    ]);

    for (const p of plansRows) {
      if (p.salesRecordId) {
        activePlansByDeal.set(p.salesRecordId, {
          id: p.id,
          dueDate: p.dueDate,
          title: p.title,
          derivedStatus: deriveTaskStatus(p.taskStatus, p.dueDate, todayStart),
        });
      }
    }
    for (const cc of completedContactRows) {
      completedContactsByDealStage.set(
        `${cc.salesRecordId}:${cc.stage}`,
        cc.count
      );
    }
  }

  const totalCount = countRows[0]?.count ?? 0;

  return {
    items: rows.map((r) => ({
      ...r,
      activePlan: activePlansByDeal.get(r.id) ?? null,
      completedContactsInStage:
        completedContactsByDealStage.get(`${r.id}:${r.currentStage}`) ?? 0,
    })),
    totalCount,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / filters.pageSize)),
  };
}

export async function getSalesDashboardMetrics(
  actor: AuthenticatedUser,
  scopeAssigneeId?: string
) {
  assertPermission(actor, "sales.view");
  const db = getDb();
  const todayStart = getDhakaTodayStart();
  const todayEnd = getDhakaTodayEnd();

  const dealScope = await buildSalesScopeFilter(actor);
  const dealConditions: SQL[] = [
    eq(salesRecords.isActive, true),
    isNull(salesRecords.deletedAt),
  ];
  if (dealScope) dealConditions.push(dealScope);

  if (scopeAssigneeId && hasGlobalSalesVisibility(actor)) {
    dealConditions.push(eq(salesRecords.assignedToUserId, scopeAssigneeId));
  }

  const planConditions: SQL[] = [
    eq(actionPlans.taskStatus, "PENDING"),
    isNull(actionPlans.deletedAt),
  ];
  if (!hasGlobalSalesVisibility(actor)) {
    planConditions.push(eq(actionPlans.assignedToUserId, actor.id));
  } else if (scopeAssigneeId) {
    planConditions.push(eq(actionPlans.assignedToUserId, scopeAssigneeId));
  }

  const [dealStatsRows, planStatsRows, salespersonRows] = await Promise.all([
    db
      .select({
        pendingVisits: sql<number>`count(*) FILTER (WHERE ${salesRecords.currentStage} = 'PROPOSAL_VISIT' AND ${salesRecords.saleStatus} NOT IN ('WON', 'LOST'))::int`,
        awaitingDecisions: sql<number>`count(*) FILTER (WHERE (${salesRecords.currentStage} = 'FIRST_FOLLOW_UP' OR ${salesRecords.saleStatus} = 'AWAITING_DECISION') AND ${salesRecords.saleStatus} NOT IN ('WON', 'LOST'))::int`,
        finalizationPending: sql<number>`count(*) FILTER (WHERE ${salesRecords.currentStage} = 'SECOND_FOLLOW_UP' AND ${salesRecords.saleStatus} NOT IN ('WON', 'LOST'))::int`,
        voucherSubmissionPending: sql<number>`count(*) FILTER (WHERE ${salesRecords.currentStage} = 'THIRD_FOLLOW_UP' AND ${salesRecords.saleStatus} NOT IN ('WON', 'LOST', 'VOUCHER_SUBMITTED', 'PARTIALLY_PAID'))::int`,
        successfulSales: sql<number>`count(*) FILTER (WHERE ${salesRecords.saleStatus} = 'WON')::int`,
        wonRevenuePaisa: sql<number>`coalesce(sum(${salesRecords.finalSaleAmountPaisa}) FILTER (WHERE ${salesRecords.saleStatus} = 'WON'), 0)::bigint`,
        lostOpportunities: sql<number>`count(*) FILTER (WHERE ${salesRecords.saleStatus} = 'LOST')::int`,
        totalActiveDeals: sql<number>`count(*)::int`,
      })
      .from(salesRecords)
      .where(and(...dealConditions)),
    db
      .select({
        todaysFollowups: sql<number>`count(*) FILTER (WHERE ${actionPlans.dueDate} >= ${todayStart} AND ${actionPlans.dueDate} < ${todayEnd})::int`,
        overdueFollowups: sql<number>`count(*) FILTER (WHERE ${actionPlans.dueDate} < ${todayStart})::int`,
        upcomingFollowups: sql<number>`count(*) FILTER (WHERE ${actionPlans.dueDate} >= ${todayEnd})::int`,
      })
      .from(actionPlans)
      .where(and(...planConditions)),
    hasGlobalSalesVisibility(actor)
      ? db
          .select({
            userId: users.id,
            userName: users.name,
            totalDeals: sql<number>`count(${salesRecords.id})::int`,
            wonDeals: sql<number>`count(${salesRecords.id}) FILTER (WHERE ${salesRecords.saleStatus} = 'WON')::int`,
            lostDeals: sql<number>`count(${salesRecords.id}) FILTER (WHERE ${salesRecords.saleStatus} = 'LOST')::int`,
            wonRevenuePaisa: sql<number>`coalesce(sum(${salesRecords.finalSaleAmountPaisa}) FILTER (WHERE ${salesRecords.saleStatus} = 'WON'), 0)::bigint`,
          })
          .from(users)
          .leftJoin(
            salesRecords,
            and(
              eq(salesRecords.assignedToUserId, users.id),
              eq(salesRecords.isActive, true),
              isNull(salesRecords.deletedAt)
            )
          )
          .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
          .groupBy(users.id, users.name)
          .orderBy(desc(sql`count(${salesRecords.id}) FILTER (WHERE ${salesRecords.saleStatus} = 'WON')`))
          .limit(20)
      : Promise.resolve([]),
  ]);

  const d = dealStatsRows[0];
  const p = planStatsRows[0];

  return {
    metrics: {
      todaysFollowups: p?.todaysFollowups ?? 0,
      overdueFollowups: p?.overdueFollowups ?? 0,
      upcomingFollowups: p?.upcomingFollowups ?? 0,
      pendingVisits: d?.pendingVisits ?? 0,
      awaitingDecisions: d?.awaitingDecisions ?? 0,
      finalizationPending: d?.finalizationPending ?? 0,
      voucherSubmissionPending: d?.voucherSubmissionPending ?? 0,
      successfulSales: d?.successfulSales ?? 0,
      wonRevenuePaisa: Number(d?.wonRevenuePaisa ?? 0),
      lostOpportunities: d?.lostOpportunities ?? 0,
      totalActiveDeals: d?.totalActiveDeals ?? 0,
    },
    salespersonPerformance: salespersonRows.map((row) => ({
      ...row,
      wonRevenuePaisa: Number(row.wonRevenuePaisa),
      conversionPercent:
        row.totalDeals > 0
          ? Math.round((row.wonDeals / row.totalDeals) * 100)
          : 0,
    })),
  };
}

export async function getSalesRecordDetail(
  actor: AuthenticatedUser,
  salesRecordId: string
) {
  assertPermission(actor, "sales.view");
  const db = getDb();

  const [dealRow] = await db
    .select({
      deal: salesRecords,
      institution: institutions,
      assignedToName: users.name,
      assignedToEmail: users.email,
      assignedTeamName: teams.name,
    })
    .from(salesRecords)
    .innerJoin(institutions, eq(institutions.id, salesRecords.institutionId))
    .leftJoin(users, eq(users.id, salesRecords.assignedToUserId))
    .leftJoin(teams, eq(teams.id, salesRecords.assignedTeamId))
    .where(and(eq(salesRecords.id, salesRecordId), isNull(salesRecords.deletedAt)))
    .limit(1);

  if (!dealRow) {
    throw new NotFoundError("Sales record not found");
  }

  await assertCanAccessSalesDeal(actor, dealRow.deal);

  const todayStart = getDhakaTodayStart();
  const canInspectAdminNotes =
    hasRole(actor, "super_admin") ||
    hasRole(actor, "admin") ||
    hasRole(actor, "sales_manager");

  const [
    contactsList,
    activitiesList,
    plansList,
    stageHistoryList,
    vouchersList,
    paymentsList,
  ] = await Promise.all([
    db
      .select()
      .from(institutionContacts)
      .where(
        and(
          eq(institutionContacts.institutionId, dealRow.institution.id),
          isNull(institutionContacts.deletedAt)
        )
      )
      .orderBy(desc(institutionContacts.isPrimary), desc(institutionContacts.createdAt)),
    db
      .select({
        activity: followupActivities,
        performedByName: users.name,
        contactFullName: institutionContacts.fullName,
      })
      .from(followupActivities)
      .leftJoin(users, eq(users.id, followupActivities.performedByUserId))
      .leftJoin(
        institutionContacts,
        eq(institutionContacts.id, followupActivities.contactId)
      )
      .where(eq(followupActivities.salesRecordId, salesRecordId))
      .orderBy(desc(followupActivities.activityAt)),
    db
      .select({
        plan: actionPlans,
        assigneeName: users.name,
      })
      .from(actionPlans)
      .leftJoin(users, eq(users.id, actionPlans.assignedToUserId))
      .where(
        and(
          eq(actionPlans.salesRecordId, salesRecordId),
          isNull(actionPlans.deletedAt)
        )
      )
      .orderBy(desc(actionPlans.createdAt)),
    db
      .select({
        history: salesStageHistory,
        changedByName: users.name,
      })
      .from(salesStageHistory)
      .leftJoin(users, eq(users.id, salesStageHistory.changedByUserId))
      .where(eq(salesStageHistory.salesRecordId, salesRecordId))
      .orderBy(desc(salesStageHistory.createdAt)),
    db
      .select()
      .from(vouchers)
      .where(eq(vouchers.salesRecordId, salesRecordId))
      .orderBy(desc(vouchers.createdAt)),
    db
      .select()
      .from(voucherPayments)
      .where(eq(voucherPayments.institutionId, dealRow.institution.id))
      .orderBy(desc(voucherPayments.paidAt)),
  ]);

  const completedStages = activitiesList
    .filter((a) => a.activity.isContactCompleted)
    .map((a) => a.activity.stage);

  return {
    deal: dealRow.deal,
    institution: {
      ...dealRow.institution,
      crmNotes: canInspectAdminNotes ? dealRow.institution.crmNotes : null,
    },
    assignedToName: dealRow.assignedToName,
    assignedToEmail: dealRow.assignedToEmail,
    assignedTeamName: dealRow.assignedTeamName,
    contacts: contactsList,
    activities: activitiesList.map((row) => ({
      ...row.activity,
      performedByName: row.performedByName ?? "System",
      resolvedContactName:
        row.contactFullName ?? row.activity.contactPersonName ?? null,
    })),
    actionPlans: plansList.map((row) => ({
      ...row.plan,
      assigneeName: row.assigneeName ?? "Unknown",
      derivedStatus: deriveTaskStatus(row.plan.taskStatus, row.plan.dueDate, todayStart),
    })),
    stageHistory: stageHistoryList.map((row) => ({
      ...row.history,
      changedByName: row.changedByName ?? "System",
    })),
    vouchers: vouchersList,
    payments: paymentsList,
    completedContactCountInCurrentStage: completedStages.filter(
      (s) => s === dealRow.deal.currentStage
    ).length,
  };
}

export async function transitionSalesStage(
  actor: AuthenticatedUser,
  salesRecordId: string,
  rawInput: unknown
) {
  assertPermission(actor, "sales.manage");
  const parsed = transitionStageSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid stage transition payload"
    );
  }

  const input = parsed.data;
  const db = getDb();

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(
        and(eq(salesRecords.id, salesRecordId), isNull(salesRecords.deletedAt))
      )
      .for("update")
      .limit(1);

    if (!deal || !deal.isActive) {
      throw new NotFoundError("Active sales record not found");
    }

    await assertCanAccessSalesDeal(actor, deal);

    if (deal.version !== input.expectedVersion) {
      throw new ConflictError(
        "Sales record was modified concurrently by another user. Refresh the board and retry."
      );
    }

    if (deal.saleStatus === "WON" || deal.saleStatus === "LOST") {
      throw new ValidationError(
        `Cannot change pipeline stage while deal is ${deal.saleStatus}`
      );
    }

    const ruleCheck = validateStageTransitionRule(
      deal.currentStage,
      input.targetStage
    );
    if (!ruleCheck.allowed) {
      throw new ValidationError(
        ruleCheck.error ?? "Invalid stage transition"
      );
    }

    if (ruleCheck.direction === "forward") {
      // Forward advancement requires at least one completed contact attempt in current stage
      const [completedContact] = await tx
        .select({ id: followupActivities.id })
        .from(followupActivities)
        .where(
          and(
            eq(followupActivities.salesRecordId, deal.id),
            eq(followupActivities.stage, deal.currentStage),
            eq(followupActivities.isContactCompleted, true)
          )
        )
        .limit(1);

      if (!completedContact) {
        throw new ValidationError(
          `At least one successful completed contact in ${SALES_STAGE_META[deal.currentStage].labelEn} is required before advancing.`
        );
      }
    } else {
      // Backward step requires mandatory reason; block stepping back from Stage 4 if approved/paid voucher exists
      if (!input.reason || input.reason.trim().length < 5) {
        throw new ValidationError(
          "A reason (min 5 characters) is required when moving a deal backward"
        );
      }
      if (deal.currentStage === "THIRD_FOLLOW_UP") {
        const [lockedVoucher] = await tx
          .select({ id: vouchers.id })
          .from(vouchers)
          .where(
            and(
              eq(vouchers.salesRecordId, deal.id),
              eq(vouchers.approvalStatus, "APPROVED")
            )
          )
          .limit(1);
        if (lockedVoucher) {
          throw new ValidationError(
            "Cannot move back from Stage 4 after a voucher is APPROVED"
          );
        }
      }
    }

    const nextStatus =
      input.nextStatus ??
      (deal.saleStatus === "NEW_LEAD" || ruleCheck.direction === "forward"
        ? DEFAULT_STAGE_STATUS[input.targetStage]
        : deal.saleStatus);

    const [updated] = await tx
      .update(salesRecords)
      .set({
        currentStage: input.targetStage,
        saleStatus: nextStatus,
        version: deal.version + 1,
      })
      .where(
        and(
          eq(salesRecords.id, deal.id),
          eq(salesRecords.version, deal.version)
        )
      )
      .returning();

    if (!updated) {
      throw new ConflictError("Concurrent update conflict");
    }

    await tx.insert(salesStageHistory).values({
      salesRecordId: deal.id,
      institutionId: deal.institutionId,
      fromStage: deal.currentStage,
      toStage: input.targetStage,
      fromStatus: deal.saleStatus,
      toStatus: nextStatus,
      changedByUserId: actor.id,
      reason:
        input.reason?.trim() ||
        `Stage ${ruleCheck.direction} via pipeline`,
    });

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "SALES_STAGE_CHANGED",
        entityType: "sales_record",
        entityId: deal.id,
        beforeData: {
          currentStage: deal.currentStage,
          saleStatus: deal.saleStatus,
          version: deal.version,
        },
        afterData: {
          currentStage: updated.currentStage,
          saleStatus: updated.saleStatus,
          version: updated.version,
        },
        metadata: {
          direction: ruleCheck.direction,
          reason: input.reason ?? null,
        },
      },
      tx
    );

    if (
      ruleCheck.direction === "forward" &&
      deal.assignedToUserId &&
      deal.assignedToUserId !== actor.id
    ) {
      await emitNotification(
        {
          userId: deal.assignedToUserId,
          institutionId: deal.institutionId,
          type: "STAGE_ADVANCED",
          titleEn: `Pipeline stage advanced to ${SALES_STAGE_META[input.targetStage].labelEn}`,
          titleBn: `পাইপলাইন ধাপ উন্নীত হয়েছে: ${SALES_STAGE_META[input.targetStage].labelBn}`,
          bodyEn: `${actor.name} moved your deal to ${SALES_STAGE_META[input.targetStage].labelEn}.`,
          bodyBn: `${actor.name} আপনার ডিলটি ${SALES_STAGE_META[input.targetStage].labelBn} ধাপে এগিয়েছেন।`,
          actionUrl: `/sales/${deal.id}`,
        },
        tx
      );
    }

    return updated;
  });
}

export async function updateSalesStatus(
  actor: AuthenticatedUser,
  salesRecordId: string,
  rawInput: unknown
) {
  assertPermission(actor, "sales.manage");
  const parsed = updateSaleStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid status update payload"
    );
  }

  const input = parsed.data;
  const db = getDb();

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(
        and(eq(salesRecords.id, salesRecordId), isNull(salesRecords.deletedAt))
      )
      .for("update")
      .limit(1);

    if (!deal || !deal.isActive) {
      throw new NotFoundError("Sales record not found");
    }

    await assertCanAccessSalesDeal(actor, deal);

    if (deal.version !== input.expectedVersion) {
      throw new ConflictError("Concurrent update conflict. Refresh and retry.");
    }

    if (deal.saleStatus === input.targetStatus) {
      return deal;
    }

    if (deal.saleStatus === "LOST") {
      const canReopen =
        hasRole(actor, "super_admin") ||
        hasRole(actor, "admin") ||
        hasRole(actor, "sales_manager");
      if (!canReopen) {
        throw new ForbiddenError(
          "Only Sales Manager, Admin, or Super Admin can reopen a Lost opportunity"
        );
      }
      if (!input.reason || input.reason.trim().length < 5) {
        throw new ValidationError(
          "Reopening a lost opportunity requires an audit reason"
        );
      }
    }

    const allowedTargets = ALLOWED_MANUAL_STATUS_TRANSITIONS[deal.saleStatus];
    if (!allowedTargets.includes(input.targetStatus)) {
      throw new ValidationError(
        `Transition from ${deal.saleStatus} to ${input.targetStatus} is not permitted`
      );
    }

    if (input.targetStatus === "LOST") {
      if (!input.reason || input.reason.trim().length < 5) {
        throw new ValidationError(
          "Marking an opportunity as Lost requires a clear reason (min 5 characters)"
        );
      }
      const [paidOrApprovedVoucher] = await tx
        .select({ id: vouchers.id })
        .from(vouchers)
        .where(
          and(
            eq(vouchers.salesRecordId, deal.id),
            or(
              eq(vouchers.approvalStatus, "APPROVED"),
              sql`${vouchers.paidAmountPaisa} > 0`
            )
          )
        )
        .limit(1);
      if (paidOrApprovedVoucher) {
        throw new ValidationError(
          "Cannot mark a deal Lost while an approved or paid voucher exists"
        );
      }
    }

    const now = new Date();
    const [updated] = await tx
      .update(salesRecords)
      .set({
        saleStatus: input.targetStatus,
        previousSaleStatus:
          input.targetStatus === "ON_HOLD"
            ? deal.saleStatus
            : deal.saleStatus === "ON_HOLD"
              ? null
              : deal.previousSaleStatus,
        holdReason:
          input.targetStatus === "ON_HOLD"
            ? input.reason?.trim() || "Placed on hold"
            : null,
        lostReason:
          input.targetStatus === "LOST"
            ? input.reason?.trim() ?? null
            : deal.saleStatus === "LOST"
              ? null
              : deal.lostReason,
        version: deal.version + 1,
      })
      .where(
        and(
          eq(salesRecords.id, deal.id),
          eq(salesRecords.version, deal.version)
        )
      )
      .returning();

    if (!updated) {
      throw new ConflictError("Concurrent update conflict");
    }

    if (input.targetStatus === "LOST") {
      await tx
        .update(actionPlans)
        .set({
          taskStatus: "CANCELLED",
          cancelledAt: now,
          cancelReason: `Deal marked Lost: ${input.reason?.trim() ?? ""}`,
        })
        .where(
          and(
            eq(actionPlans.salesRecordId, deal.id),
            eq(actionPlans.taskStatus, "PENDING"),
            isNull(actionPlans.deletedAt)
          )
        );
    }

    await tx.insert(salesStageHistory).values({
      salesRecordId: deal.id,
      institutionId: deal.institutionId,
      fromStage: deal.currentStage,
      toStage: deal.currentStage,
      fromStatus: deal.saleStatus,
      toStatus: input.targetStatus,
      changedByUserId: actor.id,
      reason: input.reason?.trim() || `Status changed to ${input.targetStatus}`,
    });

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action:
          input.targetStatus === "LOST"
            ? "OPPORTUNITY_LOST"
            : "SALE_STATUS_CHANGED",
        entityType: "sales_record",
        entityId: deal.id,
        beforeData: { saleStatus: deal.saleStatus },
        afterData: {
          saleStatus: updated.saleStatus,
          lostReason: updated.lostReason,
          holdReason: updated.holdReason,
        },
        metadata: { reason: input.reason ?? null },
      },
      tx
    );

    if (
      input.targetStatus === "LOST" &&
      deal.assignedToUserId &&
      deal.assignedToUserId !== actor.id
    ) {
      await emitNotification(
        {
          userId: deal.assignedToUserId,
          institutionId: deal.institutionId,
          type: "SALE_LOST",
          titleEn: "Sales opportunity marked Lost",
          titleBn: "বিক্রয় সুযোগ বাতিল (Lost) হিসেবে চিহ্নিত হয়েছে",
          bodyEn: `${actor.name} marked deal ${deal.id} Lost. Reason: ${input.reason}`,
          bodyBn: `${actor.name} একটি ডিল Lost চিহ্নিত করেছেন। কারণ: ${input.reason}`,
          actionUrl: `/sales/${deal.id}`,
        },
        tx
      );
    }

    return updated;
  });
}

export async function reassignSalesDeal(
  actor: AuthenticatedUser,
  salesRecordId: string,
  rawInput: unknown
) {
  if (!canReassignSalesDeals(actor)) {
    throw new ForbiddenError("Missing permission to reassign sales records");
  }
  const parsed = reassignDealSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid reassignment payload"
    );
  }

  const input = parsed.data;
  const db = getDb();

  if (input.assignedToUserId) {
    const [targetUser] = await db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(
        and(eq(users.id, input.assignedToUserId), isNull(users.deletedAt))
      )
      .limit(1);
    if (!targetUser || !targetUser.isActive) {
      throw new ValidationError("Target salesperson must be an active user");
    }
  }

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(
        and(eq(salesRecords.id, salesRecordId), isNull(salesRecords.deletedAt))
      )
      .for("update")
      .limit(1);

    if (!deal || !deal.isActive) {
      throw new NotFoundError("Sales record not found");
    }

    const [inst] = await tx
      .select({ name: institutions.name, nameBn: institutions.nameBn, eiin: institutions.eiin })
      .from(institutions)
      .where(eq(institutions.id, deal.institutionId))
      .limit(1);

    const [updated] = await tx
      .update(salesRecords)
      .set({
        assignedToUserId: input.assignedToUserId,
        assignedTeamId: input.assignedTeamId ?? null,
        version: deal.version + 1,
      })
      .where(eq(salesRecords.id, deal.id))
      .returning();

    if (input.syncInstitution) {
      await tx
        .update(institutions)
        .set({
          assignedToUserId: input.assignedToUserId,
          assignedTeamId: input.assignedTeamId ?? null,
        })
        .where(eq(institutions.id, deal.institutionId));
    }

    if (input.syncPendingFollowups && input.assignedToUserId) {
      await tx
        .update(actionPlans)
        .set({
          assignedToUserId: input.assignedToUserId,
          assignedByUserId: actor.id,
        })
        .where(
          and(
            eq(actionPlans.salesRecordId, deal.id),
            eq(actionPlans.taskStatus, "PENDING"),
            isNull(actionPlans.deletedAt)
          )
        );
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "DEAL_REASSIGNED",
        entityType: "sales_record",
        entityId: deal.id,
        beforeData: {
          assignedToUserId: deal.assignedToUserId,
          assignedTeamId: deal.assignedTeamId,
        },
        afterData: {
          assignedToUserId: input.assignedToUserId,
          assignedTeamId: input.assignedTeamId ?? null,
        },
        metadata: { reason: input.reason ?? null },
      },
      tx
    );

    if (
      input.assignedToUserId &&
      input.assignedToUserId !== deal.assignedToUserId
    ) {
      await emitNotification(
        {
          userId: input.assignedToUserId,
          institutionId: deal.institutionId,
          type: "INSTITUTION_REASSIGNED",
          titleEn: `Deal assigned: ${inst?.name ?? "Institution"}`,
          titleBn: `ডিল নির্ধারিত: ${inst?.nameBn ?? inst?.name ?? "প্রতিষ্ঠান"}`,
          bodyEn: `${actor.name} assigned EIIN ${inst?.eiin ?? ""} sales deal to you.`,
          bodyBn: `${actor.name} EIIN ${inst?.eiin ?? ""}-এর বিক্রয় ডিল আপনাকে দায়িত্ব দিয়েছেন।`,
          actionUrl: `/sales/${deal.id}`,
        },
        tx
      );
    }

    return updated;
  });
}

export async function completeSaleManually(
  actor: AuthenticatedUser,
  salesRecordId: string,
  rawInput: unknown
) {
  assertPermission(actor, "sales.complete_manual");
  const parsed = manualCompleteSaleSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid manual sale completion payload"
    );
  }

  const input = parsed.data;
  const amountPaisa = bdtToPaisa(input.finalSaleAmountBdt);
  if (amountPaisa <= 0) {
    throw new ValidationError("Final sale amount must be positive");
  }

  const db = getDb();

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(
        and(eq(salesRecords.id, salesRecordId), isNull(salesRecords.deletedAt))
      )
      .for("update")
      .limit(1);

    if (!deal || !deal.isActive) {
      throw new NotFoundError("Sales record not found");
    }

    if (deal.version !== input.expectedVersion) {
      throw new ConflictError("Concurrent update conflict. Refresh and retry.");
    }

    if (deal.saleStatus === "WON") {
      throw new ConflictError("Sale is already marked WON");
    }

    if (deal.saleStatus === "LOST") {
      throw new ValidationError("Reopen a LOST deal before completing the sale");
    }

    if (STAGE_INDEX[deal.currentStage] < STAGE_INDEX.SECOND_FOLLOW_UP) {
      throw new ValidationError(
        "Manual sale completion requires at least Second Follow-up (Finalization) or Third Follow-up stage"
      );
    }

    const now = new Date();
    const [updated] = await tx
      .update(salesRecords)
      .set({
        saleStatus: "WON",
        completionMode: "MANUAL",
        closedByUserId: actor.id,
        finalSaleAmountPaisa: amountPaisa,
        wonAt: now,
        version: deal.version + 1,
      })
      .where(
        and(
          eq(salesRecords.id, deal.id),
          eq(salesRecords.version, deal.version)
        )
      )
      .returning();

    if (!updated) {
      throw new ConflictError("Concurrent update conflict");
    }

    await tx
      .update(actionPlans)
      .set({
        taskStatus: "CANCELLED",
        cancelledAt: now,
        cancelReason: "Closed automatically upon manual sale completion",
      })
      .where(
        and(
          eq(actionPlans.salesRecordId, deal.id),
          eq(actionPlans.taskStatus, "PENDING"),
          isNull(actionPlans.deletedAt)
        )
      );

    await tx.insert(salesStageHistory).values({
      salesRecordId: deal.id,
      institutionId: deal.institutionId,
      fromStage: deal.currentStage,
      toStage: deal.currentStage,
      fromStatus: deal.saleStatus,
      toStatus: "WON",
      changedByUserId: actor.id,
      reason: input.reason,
    });

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "SALE_COMPLETED_MANUAL",
        entityType: "sales_record",
        entityId: deal.id,
        beforeData: { saleStatus: deal.saleStatus, currentStage: deal.currentStage },
        afterData: {
          saleStatus: "WON",
          completionMode: "MANUAL",
          finalSaleAmountPaisa: amountPaisa,
        },
        metadata: { reason: input.reason },
      },
      tx
    );

    if (deal.assignedToUserId) {
      await emitNotification(
        {
          userId: deal.assignedToUserId,
          institutionId: deal.institutionId,
          type: "SALE_WON",
          titleEn: "Sale marked WON (Manual Completion)",
          titleBn: "বিক্রয় সম্পন্ন (Manual WON) হয়েছে",
          bodyEn: `${actor.name} finalized sale #${deal.id.slice(0, 8)} manually.`,
          bodyBn: `${actor.name} বিক্রয় ডিল #${deal.id.slice(0, 8)} ম্যানুয়ালি সম্পন্ন করেছেন।`,
          actionUrl: `/sales/${deal.id}`,
        },
        tx
      );
    }

    return updated;
  });
}
