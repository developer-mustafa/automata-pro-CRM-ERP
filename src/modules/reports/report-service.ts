import ExcelJS from "exceljs";
import { recordAuditLog } from "@/lib/auth/audit";
import { assertPermission, type AuthenticatedUser } from "@/lib/auth/guards";
import {
  CONTACT_METHOD_META,
  formatDhakaDateTime,
  getBanbeisLabel,
  getDivisionLabel,
  getInstituteTypeLabel,
  getMpoLabel,
  PRIORITY_CONFIG,
  SALES_STAGE_META,
  SALE_STATUS_META,
  TASK_STATUS_CONFIG,
} from "@/lib/constants";
import { listFollowups } from "@/modules/followups/followup-service";
import {
  getInstitutionDirectoryStats,
  listInstitutions,
} from "@/modules/institutions/institution-service";
import { listSalesPipeline } from "@/modules/sales/sales-service";
import { listVouchers } from "@/modules/vouchers/voucher-service";

export async function generateSalesPipelineExcelBuffer(
  actor: AuthenticatedUser,
  filters: Record<string, string | undefined>
): Promise<Buffer> {
  assertPermission(actor, "reports.view");
  const data = await listSalesPipeline(actor, {
    ...filters,
    page: 1,
    pageSize: 100,
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sales Pipeline");

  sheet.columns = [
    { header: "EIIN", key: "eiin", width: 12 },
    { header: "Institution", key: "institutionName", width: 34 },
    { header: "Type", key: "instituteType", width: 20 },
    { header: "District", key: "district", width: 16 },
    { header: "Thana", key: "thana", width: 18 },
    { header: "Priority", key: "priority", width: 22 },
    { header: "Pipeline Stage", key: "stage", width: 30 },
    { header: "Sales Status", key: "saleStatus", width: 20 },
    { header: "Assigned Salesperson", key: "assignedTo", width: 24 },
    { header: "Last Contacted (BDT)", key: "lastContacted", width: 22 },
    { header: "Next Follow-up (BDT)", key: "nextFollowUp", width: 22 },
    { header: "Won Amount (BDT)", key: "wonAmountBdt", width: 16 },
  ];

  for (const row of data.items) {
    sheet.addRow({
      eiin: row.eiin,
      institutionName: row.institutionName,
      instituteType: row.instituteType,
      district: row.district,
      thana: row.thana,
      priority: row.priority ? PRIORITY_CONFIG[row.priority].labelEn : "Unset",
      stage: SALES_STAGE_META[row.currentStage].labelEn,
      saleStatus: SALE_STATUS_META[row.saleStatus].labelEn,
      assignedTo: row.assignedToName ?? "Unassigned",
      lastContacted: formatDhakaDateTime(row.lastContactedAt, "en"),
      nextFollowUp: formatDhakaDateTime(row.nextFollowUpAt, "en"),
      wonAmountBdt: row.finalSaleAmountPaisa ? row.finalSaleAmountPaisa / 100 : "",
    });
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REPORT_EXPORTED_SALES_XLSX",
    entityType: "report",
    entityId: "sales_pipeline",
    metadata: { rowCount: data.items.length },
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateFollowupsExcelBuffer(
  actor: AuthenticatedUser,
  filters: Record<string, string | undefined>
): Promise<Buffer> {
  assertPermission(actor, "reports.view");
  const data = await listFollowups(actor, {
    ...filters,
    page: 1,
    pageSize: 100,
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Follow-ups");

  sheet.columns = [
    { header: "EIIN", key: "eiin", width: 12 },
    { header: "Institution", key: "institutionName", width: 32 },
    { header: "District / Thana", key: "location", width: 24 },
    { header: "Priority", key: "priority", width: 20 },
    { header: "Stage", key: "stage", width: 28 },
    { header: "Task Title", key: "title", width: 30 },
    { header: "Status (Derived)", key: "derivedStatus", width: 18 },
    { header: "Assigned To", key: "assigneeName", width: 22 },
    { header: "Due Date (BDT)", key: "dueDate", width: 22 },
  ];

  for (const row of data.items) {
    sheet.addRow({
      eiin: row.eiin,
      institutionName: row.institutionName,
      location: `${row.district} / ${row.thana}`,
      priority: row.priority ? PRIORITY_CONFIG[row.priority].labelEn : "Unset",
      stage: SALES_STAGE_META[row.stage].labelEn,
      title: row.title,
      derivedStatus: TASK_STATUS_CONFIG[row.derivedStatus].labelEn,
      assigneeName: row.assigneeName ?? "Unknown",
      dueDate: formatDhakaDateTime(row.dueDate, "en"),
    });
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REPORT_EXPORTED_FOLLOWUPS_XLSX",
    entityType: "report",
    entityId: "followups",
    metadata: { rowCount: data.items.length },
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateVouchersExcelBuffer(
  actor: AuthenticatedUser
): Promise<Buffer> {
  assertPermission(actor, "reports.view");
  assertPermission(actor, "vouchers.view");
  const result = await listVouchers(actor, { page: 1, pageSize: 100 });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Vouchers & Collections");

  sheet.columns = [
    { header: "Voucher #", key: "voucherNumber", width: 22 },
    { header: "EIIN", key: "eiin", width: 12 },
    { header: "Institution", key: "institutionName", width: 32 },
    { header: "Approval Status", key: "approvalStatus", width: 18 },
    { header: "Payment Status", key: "paymentStatus", width: 16 },
    { header: "Gross (BDT)", key: "gross", width: 14 },
    { header: "Discount (BDT)", key: "discount", width: 14 },
    { header: "Net (BDT)", key: "net", width: 14 },
    { header: "Paid (BDT)", key: "paid", width: 14 },
    { header: "Sale Status", key: "saleStatus", width: 18 },
  ];

  for (const row of result.items) {
    sheet.addRow({
      voucherNumber: row.voucherNumber,
      eiin: row.eiin,
      institutionName: row.institutionName,
      approvalStatus: row.approvalStatus,
      paymentStatus: row.paymentStatus,
      gross: row.grossAmountPaisa / 100,
      discount: row.discountAmountPaisa / 100,
      net: row.netAmountPaisa / 100,
      paid: row.paidAmountPaisa / 100,
      saleStatus: SALE_STATUS_META[row.dealStatus].labelEn,
    });
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REPORT_EXPORTED_VOUCHERS_XLSX",
    entityType: "report",
    entityId: "vouchers",
    metadata: { rowCount: result.items.length },
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateInstitutionsExcelBuffer(
  actor: AuthenticatedUser,
  filters: Record<string, string | undefined>
): Promise<Buffer> {
  assertPermission(actor, "reports.view");
  assertPermission(actor, "institutions.view");

  const [stats, sample] = await Promise.all([
    getInstitutionDirectoryStats(),
    listInstitutions(actor, { ...filters, page: 1, pageSize: 100 }),
  ]);

  const workbook = new ExcelJS.Workbook();
  const summarySheet = workbook.addWorksheet("BANBEIS Summary");
  summarySheet.columns = [
    { header: "Category", key: "category", width: 22 },
    { header: "Key", key: "key", width: 30 },
    { header: "Bangla Label", key: "bn", width: 32 },
    { header: "Institutions Count", key: "count", width: 20 },
  ];

  summarySheet.addRow({
    category: "Overview",
    key: "Total Institutions",
    bn: "মোট শিক্ষা প্রতিষ্ঠান",
    count: stats.totalInstitutions,
  });
  for (const row of stats.byType) {
    summarySheet.addRow({
      category: "Institute Type",
      key: row.instituteType,
      bn: getInstituteTypeLabel(row.instituteType, "bn"),
      count: row.count,
    });
  }
  for (const row of stats.byDivision) {
    summarySheet.addRow({
      category: "Division",
      key: row.division,
      bn: getDivisionLabel(row.division, "bn"),
      count: row.count,
    });
  }
  for (const row of stats.byMpo) {
    summarySheet.addRow({
      category: "MPO Status",
      key: row.isMpo,
      bn: getMpoLabel(row.isMpo, "bn"),
      count: row.count,
    });
  }

  const listSheet = workbook.addWorksheet("Institutions Sample");
  listSheet.columns = [
    { header: "EIIN", key: "eiin", width: 12 },
    { header: "Institution Name", key: "name", width: 36 },
    { header: "Type", key: "type", width: 20 },
    { header: "Level", key: "level", width: 22 },
    { header: "Division", key: "division", width: 16 },
    { header: "District", key: "district", width: 18 },
    { header: "Thana", key: "thana", width: 20 },
    { header: "MPO", key: "mpo", width: 16 },
    { header: "Management", key: "management", width: 20 },
    { header: "Email", key: "email", width: 28 },
  ];

  for (const row of sample.items) {
    listSheet.addRow({
      eiin: row.eiin,
      name: row.name,
      type: getInstituteTypeLabel(row.instituteType, "en"),
      level: row.educationLevel,
      division: row.division,
      district: row.district,
      thana: row.thana,
      mpo: getMpoLabel(row.isMpo, "en"),
      management: getBanbeisLabel(row.managementType, "en"),
      email: row.officialEmail ?? "",
    });
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REPORT_EXPORTED_INSTITUTIONS_XLSX",
    entityType: "report",
    entityId: "institutions",
    metadata: {
      totalInstitutions: stats.totalInstitutions,
      exportedSampleRows: sample.items.length,
    },
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export { CONTACT_METHOD_META };
