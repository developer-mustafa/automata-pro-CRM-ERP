import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  paymentMethodEnum,
  voucherApprovalStatusEnum,
  voucherPaymentStatusEnum,
} from "./enums";
import { institutions } from "./institutions";
import { salesRecords } from "./pipeline";
import { users } from "./users";

export const vouchers = pgTable(
  "vouchers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    voucherNumber: varchar("voucher_number", { length: 40 }).notNull().unique(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    salesRecordId: uuid("sales_record_id")
      .notNull()
      .references(() => salesRecords.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvalStatus: voucherApprovalStatusEnum("approval_status")
      .default("DRAFT")
      .notNull(),
    paymentStatus: voucherPaymentStatusEnum("payment_status")
      .default("UNPAID")
      .notNull(),
    /** Monetary fields stored in integer paisa (1 BDT = 100 paisa). */
    grossAmountPaisa: bigint("gross_amount_paisa", { mode: "number" }).notNull(),
    discountAmountPaisa: bigint("discount_amount_paisa", { mode: "number" })
      .default(0)
      .notNull(),
    netAmountPaisa: bigint("net_amount_paisa", { mode: "number" }).notNull(),
    paidAmountPaisa: bigint("paid_amount_paisa", { mode: "number" })
      .default(0)
      .notNull(),
    attachmentKey: text("attachment_key"),
    notes: text("notes"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("vouchers_gross_positive_chk", sql`${table.grossAmountPaisa} > 0`),
    check(
      "vouchers_discount_bounds_chk",
      sql`${table.discountAmountPaisa} >= 0 AND ${table.discountAmountPaisa} < ${table.grossAmountPaisa}`
    ),
    check(
      "vouchers_net_math_chk",
      sql`${table.netAmountPaisa} = ${table.grossAmountPaisa} - ${table.discountAmountPaisa} AND ${table.netAmountPaisa} > 0`
    ),
    check(
      "vouchers_paid_bounds_chk",
      sql`${table.paidAmountPaisa} >= 0 AND ${table.paidAmountPaisa} <= ${table.netAmountPaisa}`
    ),
    check(
      "vouchers_payment_status_consistency_chk",
      sql`(${table.paymentStatus} <> 'FULLY_PAID' OR ${table.paidAmountPaisa} = ${table.netAmountPaisa}) AND (${table.paymentStatus} <> 'UNPAID' OR ${table.paidAmountPaisa} = 0) AND (${table.paymentStatus} <> 'PARTIALLY_PAID' OR (${table.paidAmountPaisa} > 0 AND ${table.paidAmountPaisa} < ${table.netAmountPaisa}))`
    ),
    uniqueIndex("vouchers_one_active_per_deal_uidx")
      .on(table.salesRecordId)
      .where(
        sql`${table.approvalStatus} IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED')`
      ),
    index("vouchers_inst_status_idx").on(
      table.institutionId,
      table.approvalStatus,
      table.paymentStatus
    ),
    index("vouchers_status_created_idx").on(
      table.approvalStatus,
      table.paymentStatus,
      table.createdAt
    ),
  ]
);

export const voucherPayments = pgTable(
  "voucher_payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull().unique(),
    amountPaisa: bigint("amount_paisa", { mode: "number" }).notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    paymentReference: text("payment_reference"),
    receiptKey: text("receipt_key"),
    notes: text("notes"),
    recordedByUserId: uuid("recorded_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("voucher_payments_amount_positive_chk", sql`${table.amountPaisa} > 0`),
    index("voucher_payments_voucher_paid_idx").on(table.voucherId, table.paidAt),
    index("voucher_payments_inst_idx").on(table.institutionId),
  ]
);
