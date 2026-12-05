import {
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
  importBatchStatusEnum,
  importRowStatusEnum,
  importSeverityEnum,
} from "./enums";
import { institutions } from "./institutions";
import { users } from "./users";

export const importBatches = pgTable(
  "import_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fileName: text("file_name").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    fileChecksum: varchar("file_checksum", { length: 64 }).notNull(),
    storageKey: text("storage_key"),
    sourceSheetName: text("source_sheet_name").notNull(),
    sourceBanner: text("source_banner"),
    detectedHeaderRow: integer("detected_header_row").notNull(),
    status: importBatchStatusEnum("status").default("PREVIEWED").notNull(),
    totalRows: integer("total_rows").default(0).notNull(),
    validRows: integer("valid_rows").default(0).notNull(),
    invalidRows: integer("invalid_rows").default(0).notNull(),
    duplicateInFileRows: integer("duplicate_in_file_rows").default(0).notNull(),
    warningRows: integer("warning_rows").default(0).notNull(),
    insertedCount: integer("inserted_count").default(0).notNull(),
    updatedCount: integer("updated_count").default(0).notNull(),
    skippedCount: integer("skipped_count").default(0).notNull(),
    errorReportKey: text("error_report_key"),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("import_batches_status_created_idx").on(table.status, table.createdAt),
    index("import_batches_checksum_idx").on(table.fileChecksum),
  ]
);

export const importStagingRows = pgTable(
  "import_staging_rows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    eiin: varchar("eiin", { length: 20 }),
    validationStatus: importRowStatusEnum("validation_status").notNull(),
    validationErrors: jsonb("validation_errors").$type<string[]>(),
    normalizedData: jsonb("normalized_data").$type<Record<string, unknown>>(),
    rawData: jsonb("raw_data")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("import_staging_rows_batch_status_idx").on(
      table.batchId,
      table.validationStatus
    ),
    index("import_staging_rows_batch_row_idx").on(table.batchId, table.rowNumber),
  ]
);

export const importErrors = pgTable(
  "import_errors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    eiin: varchar("eiin", { length: 20 }),
    severity: importSeverityEnum("severity").default("ERROR").notNull(),
    errorCode: varchar("error_code", { length: 60 }).notNull(),
    message: text("message").notNull(),
    rawRowData: jsonb("raw_row_data").$type<
      Record<string, string | number | boolean | null>
    >(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("import_errors_batch_severity_idx").on(
      table.batchId,
      table.severity,
      table.rowNumber
    ),
    index("import_errors_eiin_idx").on(table.eiin),
  ]
);

export const institutionSourceRecords = pgTable(
  "institution_source_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "cascade" }),
    eiin: varchar("eiin", { length: 20 }).notNull(),
    importBatchId: uuid("import_batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    sourceFileName: text("source_file_name").notNull(),
    sourceSheetName: text("source_sheet_name").notNull(),
    sourceBanner: text("source_banner"),
    sourceRowNumber: integer("source_row_number").notNull(),
    sourceSurveyYear: integer("source_survey_year"),
    rawHeaders: jsonb("raw_headers").$type<string[]>().notNull(),
    rawRowData: jsonb("raw_row_data")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull(),
    rowChecksum: varchar("row_checksum", { length: 64 }).notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("inst_source_inst_batch_uidx").on(
      table.institutionId,
      table.importBatchId
    ),
    index("inst_source_eiin_idx").on(table.eiin),
    index("inst_source_batch_idx").on(table.importBatchId),
  ]
);
