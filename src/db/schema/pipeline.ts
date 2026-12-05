import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  contactMethodEnum,
  contactOutcomeEnum,
  saleCompletionModeEnum,
  saleStatusEnum,
  salesStageEnum,
  taskStatusEnum,
} from "./enums";
import { institutionContacts, institutions } from "./institutions";
import { teams, users } from "./users";

export const saleCompletionRules = pgTable(
  "sale_completion_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ruleName: varchar("rule_name", { length: 120 }).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    requireApprovedVoucher: boolean("require_approved_voucher")
      .default(true)
      .notNull(),
    requireFullPayment: boolean("require_full_payment").default(true).notNull(),
    minimumPaymentPercent: integer("minimum_payment_percent")
      .default(100)
      .notNull(),
    requireThirdFollowUpStage: boolean("require_third_follow_up_stage")
      .default(true)
      .notNull(),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "sale_rules_min_pct_chk",
      sql`${table.minimumPaymentPercent} >= 1 AND ${table.minimumPaymentPercent} <= 100`
    ),
    uniqueIndex("sale_rules_one_active_uidx")
      .on(table.isActive)
      .where(sql`${table.isActive} = true`),
  ]
);

export const salesRecords = pgTable(
  "sales_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedTeamId: uuid("assigned_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    currentStage: salesStageEnum("current_stage")
      .default("PROPOSAL_VISIT")
      .notNull(),
    saleStatus: saleStatusEnum("sale_status").default("NEW_LEAD").notNull(),
    previousSaleStatus: saleStatusEnum("previous_sale_status"),
    holdReason: text("hold_reason"),
    version: integer("version").default(1).notNull(),
    completionMode: saleCompletionModeEnum("completion_mode"),
    ruleId: uuid("rule_id").references(() => saleCompletionRules.id, {
      onDelete: "set null",
    }),
    closedByUserId: uuid("closed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    finalSaleAmountPaisa: bigint("final_sale_amount_paisa", { mode: "number" }),
    lostReason: text("lost_reason"),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    wonAt: timestamp("won_at", { withTimezone: true }),
    notes: text("notes"),
    isActive: boolean("is_active").default(true).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "sales_records_final_amt_positive_chk",
      sql`${table.finalSaleAmountPaisa} IS NULL OR ${table.finalSaleAmountPaisa} > 0`
    ),
    check(
      "sales_records_won_consistency_chk",
      sql`${table.saleStatus} <> 'WON' OR (${table.wonAt} IS NOT NULL AND ${table.completionMode} IS NOT NULL)`
    ),
    uniqueIndex("sales_records_active_inst_uidx")
      .on(table.institutionId)
      .where(sql`${table.isActive} = true AND ${table.deletedAt} IS NULL`),
    index("sales_records_stage_status_idx")
      .on(table.currentStage, table.saleStatus, table.nextFollowUpAt)
      .where(sql`${table.isActive} = true AND ${table.deletedAt} IS NULL`),
    index("sales_records_assignee_idx")
      .on(table.assignedToUserId, table.saleStatus, table.currentStage)
      .where(sql`${table.isActive} = true AND ${table.deletedAt} IS NULL`),
  ]
);

export const actionPlans = pgTable(
  "action_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "cascade" }),
    salesRecordId: uuid("sales_record_id").references(() => salesRecords.id, {
      onDelete: "set null",
    }),
    assignedToUserId: uuid("assigned_to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    stage: salesStageEnum("stage").notNull(),
    /** Task status is strictly independent from institutions.priority; OVERDUE is derived from dueDate + PENDING. */
    taskStatus: taskStatusEnum("task_status").default("PENDING").notNull(),
    title: text("title").notNull(),
    notes: text("notes"),
    dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedByActivityId: uuid("completed_by_activity_id"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    dueTodayNotifiedAt: timestamp("due_today_notified_at", { withTimezone: true }),
    upcomingNotifiedAt: timestamp("upcoming_notified_at", { withTimezone: true }),
    overdueNotifiedAt: timestamp("overdue_notified_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "action_plans_completed_ts_chk",
      sql`(${table.taskStatus} = 'COMPLETED' AND ${table.completedAt} IS NOT NULL AND ${table.cancelledAt} IS NULL) OR (${table.taskStatus} = 'CANCELLED' AND ${table.cancelledAt} IS NOT NULL AND ${table.completedAt} IS NULL) OR (${table.taskStatus} = 'PENDING' AND ${table.completedAt} IS NULL AND ${table.cancelledAt} IS NULL)`
    ),
    uniqueIndex("action_plans_one_active_per_deal_uidx")
      .on(table.salesRecordId)
      .where(
        sql`${table.taskStatus} = 'PENDING' AND ${table.deletedAt} IS NULL AND ${table.salesRecordId} IS NOT NULL`
      ),
    index("action_plans_assignee_status_due_idx")
      .on(table.assignedToUserId, table.taskStatus, table.dueDate)
      .where(sql`${table.deletedAt} IS NULL`),
    index("action_plans_overdue_scan_idx")
      .on(table.dueDate)
      .where(sql`${table.taskStatus} = 'PENDING' AND ${table.deletedAt} IS NULL`),
    index("action_plans_inst_status_idx")
      .on(table.institutionId, table.taskStatus)
      .where(sql`${table.deletedAt} IS NULL`),
  ]
);

export const followupActivities = pgTable(
  "followup_activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    salesRecordId: uuid("sales_record_id")
      .notNull()
      .references(() => salesRecords.id, { onDelete: "restrict" }),
    contactId: uuid("contact_id").references(() => institutionContacts.id, {
      onDelete: "set null",
    }),
    actionPlanId: uuid("action_plan_id").references(() => actionPlans.id, {
      onDelete: "set null",
    }),
    performedByUserId: uuid("performed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    contactPersonName: text("contact_person_name"),
    stage: salesStageEnum("stage").notNull(),
    previousStage: salesStageEnum("previous_stage"),
    nextStage: salesStageEnum("next_stage"),
    contactMethod: contactMethodEnum("contact_method").notNull(),
    outcome: contactOutcomeEnum("outcome").notNull(),
    isContactAttempted: boolean("is_contact_attempted").default(true).notNull(),
    isContactCompleted: boolean("is_contact_completed").notNull(),
    stageCompleted: boolean("stage_completed").default(false).notNull(),
    discussionResult: text("discussion_result"),
    stageDetails: jsonb("stage_details").$type<Record<string, unknown> | null>(),
    notes: text("notes").notNull(),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    activityAt: timestamp("activity_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    /** Enforces that a failed contact attempt can NEVER complete a follow-up stage. */
    check(
      "followup_failed_contact_guardrail_chk",
      sql`NOT (${table.stageCompleted} = true AND ${table.isContactCompleted} = false)`
    ),
    index("followup_activities_inst_time_idx").on(
      table.institutionId,
      table.activityAt
    ),
    index("followup_activities_sales_time_idx").on(
      table.salesRecordId,
      table.activityAt
    ),
    index("followup_activities_user_time_idx").on(
      table.performedByUserId,
      table.activityAt
    ),
  ]
);

export const actionPlanReschedules = pgTable(
  "action_plan_reschedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actionPlanId: uuid("action_plan_id")
      .notNull()
      .references(() => actionPlans.id, { onDelete: "cascade" }),
    previousDueDate: timestamp("previous_due_date", {
      withTimezone: true,
    }).notNull(),
    newDueDate: timestamp("new_due_date", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    rescheduledByUserId: uuid("rescheduled_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("action_plan_reschedules_plan_idx").on(
      table.actionPlanId,
      table.createdAt
    ),
  ]
);

export const salesStageHistory = pgTable(
  "sales_stage_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    salesRecordId: uuid("sales_record_id")
      .notNull()
      .references(() => salesRecords.id, { onDelete: "cascade" }),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    fromStage: salesStageEnum("from_stage"),
    toStage: salesStageEnum("to_stage").notNull(),
    fromStatus: saleStatusEnum("from_status"),
    toStatus: saleStatusEnum("to_status").notNull(),
    changedByUserId: uuid("changed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: text("reason"),
    followupActivityId: uuid("followup_activity_id").references(
      () => followupActivities.id,
      { onDelete: "set null" }
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("sales_stage_history_deal_time_idx").on(
      table.salesRecordId,
      table.createdAt
    ),
    index("sales_stage_history_inst_time_idx").on(
      table.institutionId,
      table.createdAt
    ),
  ]
);
