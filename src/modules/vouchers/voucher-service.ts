import crypto from "node:crypto";
import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  actionPlans,
  institutions,
  saleCompletionRules,
  salesRecords,
  salesStageHistory,
  users,
  voucherPayments,
  vouchers,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import { assertPermission, type AuthenticatedUser } from "@/lib/auth/guards";
import { bdtToPaisa } from "@/lib/money";
import { emitNotification } from "@/modules/notifications/notification-service";
import {
  assertCanAccessSalesDeal,
  buildSalesScopeFilter,
} from "@/modules/sales/scope";

export const createVoucherSchema = z.object({
  salesRecordId: z.string().uuid(),
  grossAmountBdt: z.coerce.number().positive(),
  discountAmountBdt: z.coerce.number().min(0).default(0),
  attachmentKey: z.string().trim().max(400).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  submitForApproval: z.boolean().default(true),
});

export const voucherDecisionSchema = z.object({
  decision: z.enum(["SUBMIT", "APPROVE", "REJECT", "VOID"]),
  reason: z.string().trim().max(600).optional().nullable(),
});

export const recordPaymentSchema = z.object({
  amountBdt: z.coerce.number().positive(),
  paymentMethod: z.enum([
    "CASH",
    "BANK_TRANSFER",
    "BKASH",
    "NAGAD",
    "CHEQUE",
    "OTHER",
  ]),
  transactionRef: z.string().trim().max(120).optional().nullable(),
  attachmentKey: z.string().trim().max(400).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  paidAt: z.string().datetime().optional(),
});

export const listVouchersFiltersSchema = z.object({
  approvalStatus: z
    .enum(["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "VOID"])
    .optional(),
  paymentStatus: z.enum(["UNPAID", "PARTIALLY_PAID", "FULLY_PAID"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

function generateVoucherNumber(): string {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `VCH-${ymd}-${suffix}`;
}

export async function createVoucher(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  assertPermission(actor, "vouchers.create");
  const parsed = createVoucherSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid voucher payload"
    );
  }

  const input = parsed.data;
  const grossPaisa = bdtToPaisa(input.grossAmountBdt);
  const discountPaisa = bdtToPaisa(input.discountAmountBdt);

  if (grossPaisa <= 0 || discountPaisa < 0 || discountPaisa >= grossPaisa) {
    throw new ValidationError(
      "Discount must be >= 0 and strictly less than gross amount"
    );
  }
  const netPaisa = grossPaisa - discountPaisa;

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

    if (deal.saleStatus === "LOST" || deal.saleStatus === "WON") {
      throw new ValidationError(
        `Cannot create voucher for a deal already marked ${deal.saleStatus}`
      );
    }

    const [existingActive] = await tx
      .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
      .from(vouchers)
      .where(
        and(
          eq(vouchers.salesRecordId, deal.id),
          sql`${vouchers.approvalStatus} IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED')`
        )
      )
      .limit(1);

    if (existingActive) {
      throw new ConflictError(
        `Active voucher ${existingActive.voucherNumber} already exists for this deal`
      );
    }

    const now = new Date();
    const approvalStatus = input.submitForApproval ? "PENDING_APPROVAL" : "DRAFT";

    const [created] = await tx
      .insert(vouchers)
      .values({
        voucherNumber: generateVoucherNumber(),
        institutionId: deal.institutionId,
        salesRecordId: deal.id,
        createdByUserId: actor.id,
        approvalStatus,
        paymentStatus: "UNPAID",
        grossAmountPaisa: grossPaisa,
        discountAmountPaisa: discountPaisa,
        netAmountPaisa: netPaisa,
        paidAmountPaisa: 0,
        attachmentKey: input.attachmentKey?.trim() || null,
        notes: input.notes?.trim() || null,
        submittedAt: input.submitForApproval ? now : null,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create voucher");
    }

    if (input.submitForApproval && deal.currentStage === "THIRD_FOLLOW_UP") {
      await tx
        .update(salesRecords)
        .set({
          saleStatus: "VOUCHER_SUBMITTED",
          version: deal.version + 1,
        })
        .where(eq(salesRecords.id, deal.id));

      await tx.insert(salesStageHistory).values({
        salesRecordId: deal.id,
        institutionId: deal.institutionId,
        fromStage: deal.currentStage,
        toStage: deal.currentStage,
        fromStatus: deal.saleStatus,
        toStatus: "VOUCHER_SUBMITTED",
        changedByUserId: actor.id,
        reason: `Voucher ${created.voucherNumber} submitted for approval`,
      });
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "VOUCHER_CREATED",
        entityType: "voucher",
        entityId: created.id,
        afterData: {
          voucherNumber: created.voucherNumber,
          salesRecordId: deal.id,
          approvalStatus: created.approvalStatus,
          netAmountPaisa: created.netAmountPaisa,
        },
      },
      tx
    );

    if (input.submitForApproval && deal.assignedToUserId && deal.assignedToUserId !== actor.id) {
      await emitNotification(
        {
          userId: deal.assignedToUserId,
          institutionId: deal.institutionId,
          type: "VOUCHER_SUBMITTED",
          titleEn: `Voucher submitted: ${created.voucherNumber}`,
          titleBn: `ভাউচার জমা হয়েছে: ${created.voucherNumber}`,
          bodyEn: `${actor.name} submitted voucher ${created.voucherNumber} for approval.`,
          bodyBn: `${actor.name} অনুমোদনের জন্য ভাউচার ${created.voucherNumber} জমা দিয়েছেন।`,
          actionUrl: `/vouchers/${created.id}`,
        },
        tx
      );
    }

    return created;
  });
}

export async function decideVoucher(
  actor: AuthenticatedUser,
  voucherId: string,
  rawInput: unknown
) {
  const parsed = voucherDecisionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid voucher decision"
    );
  }

  const input = parsed.data;
  if (input.decision === "SUBMIT") {
    assertPermission(actor, "vouchers.create");
  } else {
    assertPermission(actor, "payments.approve");
  }

  if (
    (input.decision === "REJECT" || input.decision === "VOID") &&
    (!input.reason || input.reason.trim().length < 5)
  ) {
    throw new ValidationError(
      "Rejecting or voiding a voucher requires a reason (min 5 characters)"
    );
  }

  const db = getDb();

  return db.transaction(async (tx) => {
    const [voucher] = await tx
      .select()
      .from(vouchers)
      .where(eq(vouchers.id, voucherId))
      .for("update")
      .limit(1);

    if (!voucher) {
      throw new NotFoundError("Voucher not found");
    }

    const now = new Date();
    let updatedVoucher = voucher;

    if (input.decision === "SUBMIT") {
      if (voucher.approvalStatus !== "DRAFT") {
        throw new ValidationError("Only DRAFT vouchers can be submitted");
      }
      const [row] = await tx
        .update(vouchers)
        .set({ approvalStatus: "PENDING_APPROVAL", submittedAt: now })
        .where(eq(vouchers.id, voucher.id))
        .returning();
      if (row) updatedVoucher = row;
    } else if (input.decision === "APPROVE") {
      if (
        voucher.approvalStatus !== "PENDING_APPROVAL" &&
        voucher.approvalStatus !== "DRAFT"
      ) {
        throw new ValidationError(
          `Cannot approve voucher in status ${voucher.approvalStatus}`
        );
      }
      const [row] = await tx
        .update(vouchers)
        .set({
          approvalStatus: "APPROVED",
          approvedByUserId: actor.id,
          approvedAt: now,
          submittedAt: voucher.submittedAt ?? now,
        })
        .where(eq(vouchers.id, voucher.id))
        .returning();
      if (row) updatedVoucher = row;

      const [deal] = await tx
        .select()
        .from(salesRecords)
        .where(eq(salesRecords.id, voucher.salesRecordId))
        .for("update")
        .limit(1);

      if (
        deal &&
        deal.saleStatus !== "WON" &&
        deal.saleStatus !== "LOST" &&
        deal.saleStatus !== "PARTIALLY_PAID"
      ) {
        await tx
          .update(salesRecords)
          .set({ saleStatus: "VOUCHER_SUBMITTED", version: deal.version + 1 })
          .where(eq(salesRecords.id, deal.id));
      }

      if (voucher.createdByUserId !== actor.id) {
        await emitNotification(
          {
            userId: voucher.createdByUserId,
            institutionId: voucher.institutionId,
            type: "VOUCHER_APPROVAL",
            titleEn: `Voucher approved: ${voucher.voucherNumber}`,
            titleBn: `ভাউচার অনুমোদিত: ${voucher.voucherNumber}`,
            bodyEn: `${actor.name} approved voucher ${voucher.voucherNumber}.`,
            bodyBn: `${actor.name} ভাউচার ${voucher.voucherNumber} অনুমোদন করেছেন।`,
            actionUrl: `/vouchers/${voucher.id}`,
          },
          tx
        );
      }
    } else if (input.decision === "REJECT") {
      if (
        voucher.approvalStatus !== "PENDING_APPROVAL" &&
        voucher.approvalStatus !== "DRAFT"
      ) {
        throw new ValidationError(
          `Cannot reject voucher in status ${voucher.approvalStatus}`
        );
      }
      const [row] = await tx
        .update(vouchers)
        .set({
          approvalStatus: "REJECTED",
          rejectedAt: now,
          rejectionReason: input.reason?.trim() ?? null,
        })
        .where(eq(vouchers.id, voucher.id))
        .returning();
      if (row) updatedVoucher = row;
    } else if (input.decision === "VOID") {
      if (voucher.paidAmountPaisa > 0) {
        throw new ValidationError(
          "Cannot void a voucher that already has recorded payments"
        );
      }
      const [row] = await tx
        .update(vouchers)
        .set({
          approvalStatus: "VOID",
          rejectionReason: input.reason?.trim() ?? null,
        })
        .where(eq(vouchers.id, voucher.id))
        .returning();
      if (row) updatedVoucher = row;
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: `VOUCHER_${input.decision}`,
        entityType: "voucher",
        entityId: voucher.id,
        beforeData: { approvalStatus: voucher.approvalStatus },
        afterData: { approvalStatus: updatedVoucher.approvalStatus },
        metadata: { reason: input.reason ?? null },
      },
      tx
    );

    return updatedVoucher;
  });
}

export async function recordVoucherPayment(
  actor: AuthenticatedUser,
  voucherId: string,
  rawInput: unknown
) {
  assertPermission(actor, "payments.record");
  const parsed = recordPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid payment payload"
    );
  }

  const input = parsed.data;
  const amountPaisa = bdtToPaisa(input.amountBdt);
  if (amountPaisa <= 0) {
    throw new ValidationError("Payment amount must be greater than zero");
  }

  const idempotencyKey =
    input.idempotencyKey ?? `pay-${crypto.randomUUID()}`;
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existingPayment] = await tx
      .select()
      .from(voucherPayments)
      .where(eq(voucherPayments.idempotencyKey, idempotencyKey))
      .limit(1);

    if (existingPayment) {
      const [voucherRow] = await tx
        .select()
        .from(vouchers)
        .where(eq(vouchers.id, existingPayment.voucherId))
        .limit(1);
      return {
        payment: existingPayment,
        voucher: voucherRow,
        autoCompletedSale: false,
        idempotentReplay: true,
      };
    }

    const [voucher] = await tx
      .select()
      .from(vouchers)
      .where(eq(vouchers.id, voucherId))
      .for("update")
      .limit(1);

    if (!voucher) {
      throw new NotFoundError("Voucher not found");
    }

    if (voucher.approvalStatus !== "APPROVED") {
      throw new ValidationError(
        "Payments can only be recorded against an APPROVED voucher"
      );
    }

    const newPaid = voucher.paidAmountPaisa + amountPaisa;
    if (newPaid > voucher.netAmountPaisa) {
      throw new ValidationError(
        "Payment amount exceeds remaining unpaid balance on voucher"
      );
    }

    // Strict financial invariant: partially paid can NEVER be marked FULLY_PAID
    const nextPaymentStatus =
      newPaid === voucher.netAmountPaisa ? "FULLY_PAID" : "PARTIALLY_PAID";

    const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();

    const [payment] = await tx
      .insert(voucherPayments)
      .values({
        voucherId: voucher.id,
        institutionId: voucher.institutionId,
        recordedByUserId: actor.id,
        amountPaisa,
        paymentMethod: input.paymentMethod,
        paymentReference: input.transactionRef?.trim() || null,
        idempotencyKey,
        receiptKey: input.attachmentKey?.trim() || null,
        notes: input.notes?.trim() || null,
        paidAt,
      })
      .returning();

    if (!payment) {
      throw new Error("Failed to insert voucher payment");
    }

    const [updatedVoucher] = await tx
      .update(vouchers)
      .set({
        paidAmountPaisa: newPaid,
        paymentStatus: nextPaymentStatus,
      })
      .where(eq(vouchers.id, voucher.id))
      .returning();

    const [deal] = await tx
      .select()
      .from(salesRecords)
      .where(eq(salesRecords.id, voucher.salesRecordId))
      .for("update")
      .limit(1);

    const [activeRule] = await tx
      .select()
      .from(saleCompletionRules)
      .where(eq(saleCompletionRules.isActive, true))
      .limit(1);

    let autoCompletedSale = false;

    if (deal && deal.saleStatus !== "WON" && deal.saleStatus !== "LOST") {
      const paymentPercent = Math.floor(
        (newPaid * 100) / voucher.netAmountPaisa
      );
      const passesApproval =
        !activeRule?.requireApprovedVoucher ||
        voucher.approvalStatus === "APPROVED";
      const passesStage =
        !activeRule?.requireThirdFollowUpStage ||
        deal.currentStage === "THIRD_FOLLOW_UP";
      const passesFull =
        !activeRule?.requireFullPayment ||
        newPaid === voucher.netAmountPaisa;
      const passesMinPct =
        !activeRule || paymentPercent >= activeRule.minimumPaymentPercent;

      const satisfiesAutoRule =
        Boolean(activeRule) &&
        passesApproval &&
        passesStage &&
        passesFull &&
        passesMinPct;

      if (satisfiesAutoRule) {
        autoCompletedSale = true;
        const now = new Date();
        await tx
          .update(salesRecords)
          .set({
            saleStatus: "WON",
            completionMode: "AUTO",
            ruleId: activeRule?.id ?? deal.ruleId,
            closedByUserId: actor.id,
            finalSaleAmountPaisa: newPaid,
            wonAt: now,
            version: deal.version + 1,
          })
          .where(eq(salesRecords.id, deal.id));

        await tx
          .update(actionPlans)
          .set({
            taskStatus: "CANCELLED",
            cancelledAt: now,
            cancelReason: "Closed automatically upon verified full payment",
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
          reason: `Automatic sale completion after voucher ${voucher.voucherNumber} full payment`,
        });

        await recordAuditLog(
          {
            actorUserId: actor.id,
            action: "SALE_COMPLETED_AUTO",
            entityType: "sales_record",
            entityId: deal.id,
            afterData: {
              saleStatus: "WON",
              completionMode: "AUTO",
              finalSaleAmountPaisa: newPaid,
              voucherId: voucher.id,
            },
          },
          tx
        );

        if (deal.assignedToUserId) {
          await emitNotification(
            {
              userId: deal.assignedToUserId,
              institutionId: deal.institutionId,
              type: "SALE_WON",
              titleEn: `Sale Completed (AUTO WON): ${voucher.voucherNumber}`,
              titleBn: `বিক্রয় স্বয়ংক্রিয়ভাবে সম্পন্ন (WON): ${voucher.voucherNumber}`,
              bodyEn: `Full payment received and all completion rules satisfied.`,
              bodyBn: `সম্পূর্ণ পেমেন্ট গৃহীত হয়েছে এবং বিক্রয় স্বয়ংক্রিয়ভাবে সম্পন্ন হয়েছে।`,
              actionUrl: `/sales/${deal.id}`,
            },
            tx
          );
        }
      } else if (nextPaymentStatus === "PARTIALLY_PAID") {
        await tx
          .update(salesRecords)
          .set({
            saleStatus: "PARTIALLY_PAID",
            version: deal.version + 1,
          })
          .where(eq(salesRecords.id, deal.id));
      }
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "PAYMENT_RECORDED",
        entityType: "voucher_payment",
        entityId: payment.id,
        afterData: {
          voucherId: voucher.id,
          amountPaisa,
          newPaidPaisa: newPaid,
          paymentStatus: nextPaymentStatus,
          autoCompletedSale,
        },
      },
      tx
    );

    if (deal?.assignedToUserId && !autoCompletedSale) {
      await emitNotification(
        {
          userId: deal.assignedToUserId,
          institutionId: voucher.institutionId,
          type: "PAYMENT_RECORDED",
          titleEn: `Payment recorded on ${voucher.voucherNumber}`,
          titleBn: `ভাউচার ${voucher.voucherNumber}-এ পেমেন্ট গৃহীত`,
          bodyEn: `Payment status is now ${nextPaymentStatus}.`,
          bodyBn: `বর্তমান পেমেন্ট অবস্থা: ${nextPaymentStatus}।`,
          actionUrl: `/vouchers/${voucher.id}`,
        },
        tx
      );
    }

    return {
      payment,
      voucher: updatedVoucher,
      autoCompletedSale,
      idempotentReplay: false,
    };
  });
}

export async function listVouchers(
  actor: AuthenticatedUser,
  rawFilters: unknown
) {
  assertPermission(actor, "vouchers.view");
  const parsed = listVouchersFiltersSchema.safeParse(rawFilters);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid voucher filters"
    );
  }

  const filters = parsed.data;
  const db = getDb();

  const conditions: SQL[] = [];
  const scopeCond = await buildSalesScopeFilter(actor);
  if (scopeCond) conditions.push(scopeCond);

  if (filters.approvalStatus) {
    conditions.push(eq(vouchers.approvalStatus, filters.approvalStatus));
  }
  if (filters.paymentStatus) {
    conditions.push(eq(vouchers.paymentStatus, filters.paymentStatus));
  }
  if (filters.search) {
    const q = `%${filters.search}%`;
    conditions.push(
      sql`(${vouchers.voucherNumber} ILIKE ${q} OR ${institutions.eiin} ILIKE ${q} OR ${institutions.name} ILIKE ${q})`
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (filters.page - 1) * filters.pageSize;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(vouchers)
      .innerJoin(institutions, eq(institutions.id, vouchers.institutionId))
      .innerJoin(salesRecords, eq(salesRecords.id, vouchers.salesRecordId))
      .where(whereClause),
    db
      .select({
        id: vouchers.id,
        voucherNumber: vouchers.voucherNumber,
        institutionId: vouchers.institutionId,
        eiin: institutions.eiin,
        institutionName: institutions.name,
        salesRecordId: vouchers.salesRecordId,
        dealStage: salesRecords.currentStage,
        dealStatus: salesRecords.saleStatus,
        approvalStatus: vouchers.approvalStatus,
        paymentStatus: vouchers.paymentStatus,
        grossAmountPaisa: vouchers.grossAmountPaisa,
        discountAmountPaisa: vouchers.discountAmountPaisa,
        netAmountPaisa: vouchers.netAmountPaisa,
        paidAmountPaisa: vouchers.paidAmountPaisa,
        attachmentKey: vouchers.attachmentKey,
        notes: vouchers.notes,
        createdByName: users.name,
        createdAt: vouchers.createdAt,
      })
      .from(vouchers)
      .innerJoin(institutions, eq(institutions.id, vouchers.institutionId))
      .innerJoin(salesRecords, eq(salesRecords.id, vouchers.salesRecordId))
      .leftJoin(users, eq(users.id, vouchers.createdByUserId))
      .where(whereClause)
      .orderBy(desc(vouchers.createdAt))
      .limit(filters.pageSize)
      .offset(offset),
  ]);

  const totalCount = countRows[0]?.count ?? 0;

  return {
    items: rows,
    totalCount,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / filters.pageSize)),
  };
}

export async function getVoucherDetail(
  actor: AuthenticatedUser,
  voucherId: string
) {
  assertPermission(actor, "vouchers.view");
  const db = getDb();

  const [row] = await db
    .select({
      voucher: vouchers,
      institution: institutions,
      deal: salesRecords,
      createdByName: users.name,
    })
    .from(vouchers)
    .innerJoin(institutions, eq(institutions.id, vouchers.institutionId))
    .innerJoin(salesRecords, eq(salesRecords.id, vouchers.salesRecordId))
    .leftJoin(users, eq(users.id, vouchers.createdByUserId))
    .where(eq(vouchers.id, voucherId))
    .limit(1);

  if (!row) {
    throw new NotFoundError("Voucher not found");
  }

  await assertCanAccessSalesDeal(actor, row.deal);

  const payments = await db
    .select({
      payment: voucherPayments,
      recordedByName: users.name,
    })
    .from(voucherPayments)
    .leftJoin(users, eq(users.id, voucherPayments.recordedByUserId))
    .where(eq(voucherPayments.voucherId, voucherId))
    .orderBy(desc(voucherPayments.paidAt));

  return {
    voucher: row.voucher,
    institution: row.institution,
    deal: row.deal,
    createdByName: row.createdByName,
    payments: payments.map((p) => ({
      ...p.payment,
      recordedByName: p.recordedByName ?? "Unknown",
    })),
  };
}
