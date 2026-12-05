import { pgEnum } from "drizzle-orm/pg-core";

export const localeCodeEnum = pgEnum("locale_code", ["en", "bn"]);

export const instituteTypeEnum = pgEnum("institute_type", [
  "MADRASHA",
  "SCHOOL",
  "COLLEGE",
  "SCHOOL_AND_COLLEGE",
  "OTHER",
]);

export const mpoStatusEnum = pgEnum("mpo_status", [
  "YES",
  "NO",
  "NOT_APPLICABLE",
  "UNKNOWN",
]);

export const priorityLevelEnum = pgEnum("priority_level", [
  "VERY_IMPORTANT",
  "MEDIUM",
  "LOW",
]);

export const salesStageEnum = pgEnum("sales_stage", [
  "PROPOSAL_VISIT",
  "FIRST_FOLLOW_UP",
  "SECOND_FOLLOW_UP",
  "THIRD_FOLLOW_UP",
]);

export const saleStatusEnum = pgEnum("sale_status", [
  "NEW_LEAD",
  "IN_PROGRESS",
  "AWAITING_DECISION",
  "INTERESTED",
  "NEGOTIATION",
  "VOUCHER_SUBMITTED",
  "PARTIALLY_PAID",
  "WON",
  "LOST",
  "ON_HOLD",
]);

export const saleCompletionModeEnum = pgEnum("sale_completion_mode", [
  "MANUAL",
  "AUTO",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "PENDING",
  "COMPLETED",
  "CANCELLED",
]);

export const contactMethodEnum = pgEnum("contact_method", [
  "IN_PERSON_VISIT",
  "PHONE",
  "WHATSAPP",
  "SMS",
  "EMAIL",
  "ONLINE_MEETING",
  "OTHER",
]);

export const contactOutcomeEnum = pgEnum("contact_outcome", [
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

export const locationSourceEnum = pgEnum("location_source", [
  "USER_VERIFIED",
  "GOOGLE_MAPS_PIN",
  "FIELD_VISIT_GPS",
  "IMPORTED_DATASET",
]);

export const importBatchStatusEnum = pgEnum("import_batch_status", [
  "PREVIEWED",
  "STAGED",
  "PROCESSING",
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
]);

export const importRowStatusEnum = pgEnum("import_row_status", [
  "VALID",
  "INVALID",
  "DUPLICATE_IN_FILE",
  "APPLIED",
  "SKIPPED",
]);

export const importSeverityEnum = pgEnum("import_severity", [
  "ERROR",
  "WARNING",
]);

export const voucherApprovalStatusEnum = pgEnum("voucher_approval_status", [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "VOID",
]);

export const voucherPaymentStatusEnum = pgEnum("voucher_payment_status", [
  "UNPAID",
  "PARTIALLY_PAID",
  "FULLY_PAID",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "CASH",
  "BANK_TRANSFER",
  "BKASH",
  "NAGAD",
  "CHEQUE",
  "OTHER",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "FOLLOWUP_DUE_TODAY",
  "OVERDUE_FOLLOWUP",
  "UPCOMING_VISIT",
  "INSTITUTION_REASSIGNED",
  "STAGE_ADVANCED",
  "VOUCHER_SUBMITTED",
  "TASK_ASSIGNED",
  "VOUCHER_APPROVAL",
  "PAYMENT_RECORDED",
  "SALE_WON",
  "SALE_LOST",
  "IMPORT_COMPLETED",
  "SYSTEM",
]);
