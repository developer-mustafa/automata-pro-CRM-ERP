import { and, desc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { actionPlans, institutions, notifications, users } from "@/db/schema";
import { NotFoundError } from "@/lib/auth/errors";
import type { AuthenticatedUser } from "@/lib/auth/guards";
import { getDhakaTodayEnd, getDhakaTodayStart } from "@/lib/constants";

export type DbTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export type NotificationType =
  | "FOLLOWUP_DUE_TODAY"
  | "OVERDUE_FOLLOWUP"
  | "UPCOMING_VISIT"
  | "INSTITUTION_REASSIGNED"
  | "STAGE_ADVANCED"
  | "VOUCHER_SUBMITTED"
  | "TASK_ASSIGNED"
  | "VOUCHER_APPROVAL"
  | "PAYMENT_RECORDED"
  | "SALE_WON"
  | "SALE_LOST"
  | "IMPORT_COMPLETED"
  | "SYSTEM";

export async function emitNotification(
  input: {
    userId: string;
    institutionId?: string | null;
    type: NotificationType;
    titleEn: string;
    titleBn: string;
    bodyEn: string;
    bodyBn: string;
    actionUrl?: string | null;
  },
  tx?: DbTx
) {
  const executor = tx ?? getDb();
  const [created] = await executor
    .insert(notifications)
    .values({
      userId: input.userId,
      institutionId: input.institutionId ?? null,
      type: input.type,
      titleEn: input.titleEn,
      titleBn: input.titleBn,
      bodyEn: input.bodyEn,
      bodyBn: input.bodyBn,
      actionUrl: input.actionUrl ?? null,
    })
    .returning();

  return created;
}

export async function listUserNotifications(
  actor: AuthenticatedUser,
  options?: { unreadOnly?: boolean; limit?: number }
) {
  const db = getDb();
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);

  const conditions = [
    eq(notifications.userId, actor.id),
    isNull(notifications.deletedAt),
  ];
  if (options?.unreadOnly) {
    conditions.push(eq(notifications.isRead, false));
  }

  const items = await db
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);

  const unreadCount = items.filter((n) => !n.isRead).length;
  return { items, unreadCount };
}

export async function markNotificationRead(
  actor: AuthenticatedUser,
  notificationId: string
) {
  const db = getDb();
  const [updated] = await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, actor.id),
        isNull(notifications.deletedAt)
      )
    )
    .returning();

  if (!updated) {
    throw new NotFoundError("Notification not found");
  }
  return updated;
}

export async function markAllNotificationsRead(actor: AuthenticatedUser) {
  const db = getDb();
  await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, actor.id),
        eq(notifications.isRead, false),
        isNull(notifications.deletedAt)
      )
    );
  return { ok: true };
}

/**
 * Scans scheduled PENDING action plans against Asia/Dhaka boundaries and emits
 * deduplicated FOLLOWUP_DUE_TODAY, OVERDUE_FOLLOWUP, and UPCOMING_VISIT notifications.
 */
export async function scanAndEmitFollowupNotifications(
  referenceNow: Date = new Date()
) {
  const db = getDb();
  const todayStart = getDhakaTodayStart(referenceNow);
  const todayEnd = getDhakaTodayEnd(referenceNow);
  const upcoming48h = new Date(todayEnd.getTime() + 48 * 60 * 60 * 1000);

  const [overdueRows, dueTodayRows, upcomingVisitRows] = await Promise.all([
    db
      .select({
        plan: actionPlans,
        instName: institutions.name,
        instNameBn: institutions.nameBn,
        eiin: institutions.eiin,
        assigneeActive: users.isActive,
      })
      .from(actionPlans)
      .innerJoin(institutions, eq(institutions.id, actionPlans.institutionId))
      .innerJoin(users, eq(users.id, actionPlans.assignedToUserId))
      .where(
        and(
          eq(actionPlans.taskStatus, "PENDING"),
          isNull(actionPlans.deletedAt),
          isNull(actionPlans.overdueNotifiedAt),
          lt(actionPlans.dueDate, todayStart)
        )
      )
      .limit(200),
    db
      .select({
        plan: actionPlans,
        instName: institutions.name,
        instNameBn: institutions.nameBn,
        eiin: institutions.eiin,
        assigneeActive: users.isActive,
      })
      .from(actionPlans)
      .innerJoin(institutions, eq(institutions.id, actionPlans.institutionId))
      .innerJoin(users, eq(users.id, actionPlans.assignedToUserId))
      .where(
        and(
          eq(actionPlans.taskStatus, "PENDING"),
          isNull(actionPlans.deletedAt),
          isNull(actionPlans.dueTodayNotifiedAt),
          gte(actionPlans.dueDate, todayStart),
          lt(actionPlans.dueDate, todayEnd)
        )
      )
      .limit(200),
    db
      .select({
        plan: actionPlans,
        instName: institutions.name,
        instNameBn: institutions.nameBn,
        eiin: institutions.eiin,
        assigneeActive: users.isActive,
      })
      .from(actionPlans)
      .innerJoin(institutions, eq(institutions.id, actionPlans.institutionId))
      .innerJoin(users, eq(users.id, actionPlans.assignedToUserId))
      .where(
        and(
          eq(actionPlans.taskStatus, "PENDING"),
          eq(actionPlans.stage, "PROPOSAL_VISIT"),
          isNull(actionPlans.deletedAt),
          isNull(actionPlans.upcomingNotifiedAt),
          gte(actionPlans.dueDate, todayEnd),
          lte(actionPlans.dueDate, upcoming48h)
        )
      )
      .limit(200),
  ]);

  let overdueSent = 0;
  let dueTodaySent = 0;
  let upcomingVisitSent = 0;
  const now = new Date();

  await db.transaction(async (tx) => {
    for (const row of overdueRows) {
      if (!row.assigneeActive) continue;
      await emitNotification(
        {
          userId: row.plan.assignedToUserId,
          institutionId: row.plan.institutionId,
          type: "OVERDUE_FOLLOWUP",
          titleEn: `Overdue follow-up: ${row.instName} (EIIN ${row.eiin})`,
          titleBn: `মেয়াদোত্তীর্ণ ফলো-আপ: ${row.instNameBn ?? row.instName} (EIIN ${row.eiin})`,
          bodyEn: `Task "${row.plan.title}" is overdue. Complete a contact attempt or reschedule with reason.`,
          bodyBn: `"${row.plan.title}" কাজের সময়সীমা অতিক্রান্ত হয়েছে। যোগাযোগ করুন অথবা কারণসহ পুনঃনির্ধারণ করুন।`,
          actionUrl: row.plan.salesRecordId
            ? `/sales/${row.plan.salesRecordId}`
            : `/followups`,
        },
        tx
      );
      await tx
        .update(actionPlans)
        .set({ overdueNotifiedAt: now })
        .where(eq(actionPlans.id, row.plan.id));
      overdueSent += 1;
    }

    for (const row of dueTodayRows) {
      if (!row.assigneeActive) continue;
      await emitNotification(
        {
          userId: row.plan.assignedToUserId,
          institutionId: row.plan.institutionId,
          type: "FOLLOWUP_DUE_TODAY",
          titleEn: `Follow-up due today: ${row.instName} (EIIN ${row.eiin})`,
          titleBn: `আজকের নির্ধারিত ফলো-আপ: ${row.instNameBn ?? row.instName} (EIIN ${row.eiin})`,
          bodyEn: `Scheduled task: "${row.plan.title}".`,
          bodyBn: `নির্ধারিত কাজ: "${row.plan.title}"।`,
          actionUrl: row.plan.salesRecordId
            ? `/sales/${row.plan.salesRecordId}`
            : `/followups`,
        },
        tx
      );
      await tx
        .update(actionPlans)
        .set({ dueTodayNotifiedAt: now })
        .where(eq(actionPlans.id, row.plan.id));
      dueTodaySent += 1;
    }

    for (const row of upcomingVisitRows) {
      if (!row.assigneeActive) continue;
      await emitNotification(
        {
          userId: row.plan.assignedToUserId,
          institutionId: row.plan.institutionId,
          type: "UPCOMING_VISIT",
          titleEn: `Upcoming proposal visit: ${row.instName} (EIIN ${row.eiin})`,
          titleBn: `আসন্ন প্রস্তাবনা পরিদর্শন: ${row.instNameBn ?? row.instName} (EIIN ${row.eiin})`,
          bodyEn: `Upcoming visit scheduled: "${row.plan.title}".`,
          bodyBn: `আসন্ন পরিদর্শন সূচি: "${row.plan.title}"।`,
          actionUrl: row.plan.salesRecordId
            ? `/sales/${row.plan.salesRecordId}`
            : `/followups`,
        },
        tx
      );
      await tx
        .update(actionPlans)
        .set({ upcomingNotifiedAt: now })
        .where(eq(actionPlans.id, row.plan.id));
      upcomingVisitSent += 1;
    }
  });

  return { overdueSent, dueTodaySent, upcomingVisitSent };
}
