import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  importBatches,
  importErrors,
  importStagingRows,
  institutions,
  institutionSourceRecords,
  notifications,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  parseBanbeisExcelBuffer,
  type NormalizedInstitutionRecord,
  type RawExcelRowMap,
} from "@/lib/import";

const BATCH_CHUNK_SIZE = 2000;

function computeChecksum(rawData: RawExcelRowMap): string {
  const sortedKeys = Object.keys(rawData).sort();
  const canonical: RawExcelRowMap = {};
  for (const key of sortedKeys) {
    canonical[key] = rawData[key] ?? null;
  }
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export async function previewAndStageExcelBatch(
  actorUserId: string | null,
  input: {
    fileName: string;
    buffer: Buffer;
    archiveFile?: (key: string, body: Buffer) => Promise<void>;
  }
) {
  if (!input.fileName.toLowerCase().endsWith(".xlsx")) {
    throw new ValidationError("Only .xlsx Excel files are supported");
  }
  if (input.buffer.byteLength === 0) {
    throw new ValidationError("Uploaded Excel file is empty");
  }

  const parsed = await parseBanbeisExcelBuffer({
    fileName: input.fileName,
    buffer: input.buffer,
  });

  if (parsed.totalRows === 0) {
    throw new ValidationError("No data rows found in the uploaded Excel sheet");
  }

  let storageKey: string | null = null;
  if (input.archiveFile) {
    try {
      const candidateKey = `imports/${Date.now()}-${parsed.fileChecksum.slice(0, 12)}-${sanitizeFilename(input.fileName)}`;
      await input.archiveFile(candidateKey, input.buffer);
      storageKey = candidateKey;
    } catch (err) {
      console.warn("[Import] Storage archive skipped:", err);
    }
  }

  const db = getDb();

  const errorEntries: Array<{
    rowNumber: number;
    eiin: string | null;
    severity: "ERROR" | "WARNING";
    errorCode: string;
    message: string;
    rawRowData: RawExcelRowMap;
  }> = [];

  for (const row of parsed.rows) {
    for (const errMsg of row.errors) {
      errorEntries.push({
        rowNumber: row.rowNumber,
        eiin: row.eiin,
        severity: "ERROR",
        errorCode:
          row.status === "DUPLICATE_IN_FILE"
            ? "DUPLICATE_EIIN_IN_FILE"
            : "ROW_VALIDATION_ERROR",
        message: errMsg,
        rawRowData: row.rawData,
      });
    }
    for (const warnMsg of row.warnings) {
      errorEntries.push({
        rowNumber: row.rowNumber,
        eiin: row.eiin,
        severity: "WARNING",
        errorCode: "ROW_NORMALIZATION_WARNING",
        message: warnMsg,
        rawRowData: row.rawData,
      });
    }
  }

  const warningRowsCount = parsed.rows.filter(
    (r) => r.warnings.length > 0
  ).length;

  const [batch] = await db
    .insert(importBatches)
    .values({
      fileName: parsed.fileName,
      fileSizeBytes: parsed.fileSizeBytes,
      fileChecksum: parsed.fileChecksum,
      storageKey,
      sourceSheetName: parsed.sheetName,
      sourceBanner: parsed.sourceBanner,
      detectedHeaderRow: parsed.detectedHeaderRow,
      status: "STAGED",
      totalRows: parsed.totalRows,
      validRows: parsed.validRows,
      invalidRows: parsed.invalidRows,
      duplicateInFileRows: parsed.duplicateInFileRows,
      warningRows: warningRowsCount,
      uploadedByUserId: actorUserId,
    })
    .returning();

  if (!batch) {
    throw new Error("Failed to create import batch record");
  }

  for (let i = 0; i < parsed.rows.length; i += BATCH_CHUNK_SIZE) {
    const chunk = parsed.rows.slice(i, i + BATCH_CHUNK_SIZE);
    await db.insert(importStagingRows).values(
      chunk.map((r) => ({
        batchId: batch.id,
        rowNumber: r.rowNumber,
        eiin: r.eiin,
        validationStatus: r.status,
        validationErrors:
          r.errors.length > 0 || r.warnings.length > 0
            ? [...r.errors, ...r.warnings]
            : null,
        normalizedData: r.normalizedData
          ? {
              ...r.normalizedData,
              rowChecksum: r.rowChecksum,
              rawHeaders: parsed.headers,
            }
          : null,
        rawData: r.rawData,
      }))
    );
  }

  for (let i = 0; i < errorEntries.length; i += BATCH_CHUNK_SIZE) {
    const chunk = errorEntries.slice(i, i + BATCH_CHUNK_SIZE);
    await db.insert(importErrors).values(
      chunk.map((e) => ({
        batchId: batch.id,
        rowNumber: e.rowNumber,
        eiin: e.eiin,
        severity: e.severity,
        errorCode: e.errorCode,
        message: e.message,
        rawRowData: e.rawRowData,
      }))
    );
  }

  await recordAuditLog({
    actorUserId,
    action: "IMPORT_BATCH_STAGED",
    entityType: "import_batch",
    entityId: batch.id,
    afterData: {
      fileName: batch.fileName,
      totalRows: batch.totalRows,
      validRows: batch.validRows,
      invalidRows: batch.invalidRows,
      duplicateInFileRows: batch.duplicateInFileRows,
      warningRows: batch.warningRows,
    },
  });

  return {
    batch,
    previewRows: parsed.rows.slice(0, 25),
    errorsSample: errorEntries.slice(0, 100),
  };
}

export async function applyImportBatch(
  actorUserId: string | null,
  batchId: string
) {
  const db = getDb();

  const [batch] = await db
    .select()
    .from(importBatches)
    .where(eq(importBatches.id, batchId))
    .limit(1);

  if (!batch) {
    throw new NotFoundError("Import batch not found");
  }

  if (batch.status === "PROCESSING") {
    throw new ConflictError("Import batch is currently processing");
  }

  if (
    batch.status === "COMPLETED" ||
    batch.status === "COMPLETED_WITH_ERRORS"
  ) {
    return batch;
  }

  const startedAt = new Date();
  await db
    .update(importBatches)
    .set({ status: "PROCESSING", startedAt })
    .where(eq(importBatches.id, batch.id));

  let insertedCount = 0;
  let updatedCount = 0;

  try {
    const validStagingRows = await db
      .select()
      .from(importStagingRows)
      .where(
        and(
          eq(importStagingRows.batchId, batch.id),
          eq(importStagingRows.validationStatus, "VALID")
        )
      )
      .orderBy(importStagingRows.rowNumber);

    for (let i = 0; i < validStagingRows.length; i += BATCH_CHUNK_SIZE) {
      const chunk = validStagingRows.slice(i, i + BATCH_CHUNK_SIZE);

      const prepared = chunk
        .map((row) => {
          const norm = row.normalizedData as
            | (NormalizedInstitutionRecord & {
                rowChecksum?: string;
                rawHeaders?: string[];
              })
            | null;
          if (!norm) return null;
          return {
            stagingId: row.id,
            rowNumber: row.rowNumber,
            rawData: row.rawData,
            norm,
            rowChecksum: norm.rowChecksum ?? computeChecksum(row.rawData),
            rawHeaders: norm.rawHeaders ?? Object.keys(row.rawData),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (prepared.length === 0) continue;

      await db.transaction(async (tx) => {
        const eiinList = prepared.map((p) => p.norm.eiin);
        const existingRows = await tx
          .select({ eiin: institutions.eiin })
          .from(institutions)
          .where(inArray(institutions.eiin, eiinList));
        const existingSet = new Set(existingRows.map((r) => r.eiin));

        const now = new Date();
        // Upsert ONLY BANBEIS directory metadata; NEVER touch priority, assignees, notes, or deletedAt
        const upserted = await tx
          .insert(institutions)
          .values(
            prepared.map((p) => ({
              eiin: p.norm.eiin,
              name: p.norm.name,
              instituteType: p.norm.instituteType,
              rawInstituteType: p.norm.rawInstituteType,
              educationLevel: p.norm.educationLevel,
              division: p.norm.division,
              district: p.norm.district,
              thana: p.norm.thana,
              postOffice: p.norm.postOffice,
              officialEmail: p.norm.officialEmail,
              managementType: p.norm.managementType,
              isMpo: p.norm.isMpo,
              coEdStatus: p.norm.coEdStatus,
              geographicalPosition: p.norm.geographicalPosition,
              areaStatus: p.norm.areaStatus,
              banbeisSurveyYear: p.norm.banbeisSurveyYear,
            }))
          )
          .onConflictDoUpdate({
            target: institutions.eiin,
            set: {
              name: sql`excluded.name`,
              instituteType: sql`excluded.institute_type`,
              rawInstituteType: sql`excluded.raw_institute_type`,
              educationLevel: sql`excluded.education_level`,
              division: sql`excluded.division`,
              district: sql`excluded.district`,
              thana: sql`excluded.thana`,
              postOffice: sql`excluded.post_office`,
              officialEmail: sql`excluded.official_email`,
              managementType: sql`excluded.management_type`,
              isMpo: sql`excluded.is_mpo`,
              coEdStatus: sql`excluded.co_ed_status`,
              geographicalPosition: sql`excluded.geographical_position`,
              areaStatus: sql`excluded.area_status`,
              banbeisSurveyYear: sql`excluded.banbeis_survey_year`,
              updatedAt: now,
            },
          })
          .returning({ id: institutions.id, eiin: institutions.eiin });

        const instIdByEiin = new Map(upserted.map((u) => [u.eiin, u.id]));

        for (const item of prepared) {
          if (existingSet.has(item.norm.eiin)) {
            updatedCount += 1;
          } else {
            insertedCount += 1;
          }
        }

        const sourceRows = prepared
          .map((item) => {
            const instId = instIdByEiin.get(item.norm.eiin);
            if (!instId) return null;
            return {
              institutionId: instId,
              eiin: item.norm.eiin,
              importBatchId: batch.id,
              sourceFileName: batch.fileName,
              sourceSheetName: batch.sourceSheetName,
              sourceBanner: batch.sourceBanner,
              sourceRowNumber: item.rowNumber,
              sourceSurveyYear: item.norm.banbeisSurveyYear,
              rawHeaders: item.rawHeaders,
              rawRowData: item.rawData,
              rowChecksum: item.rowChecksum,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        if (sourceRows.length > 0) {
          await tx
            .insert(institutionSourceRecords)
            .values(sourceRows)
            .onConflictDoNothing({
              target: [
                institutionSourceRecords.institutionId,
                institutionSourceRecords.importBatchId,
              ],
            });
        }

        await tx
          .update(importStagingRows)
          .set({ validationStatus: "APPLIED" })
          .where(
            inArray(
              importStagingRows.id,
              prepared.map((p) => p.stagingId)
            )
          );
      });
    }

    const skippedCount = batch.invalidRows + batch.duplicateInFileRows;
    const finalStatus =
      skippedCount > 0 || batch.warningRows > 0
        ? "COMPLETED_WITH_ERRORS"
        : "COMPLETED";

    const [completed] = await db
      .update(importBatches)
      .set({
        status: finalStatus,
        insertedCount,
        updatedCount,
        skippedCount,
        completedAt: new Date(),
      })
      .where(eq(importBatches.id, batch.id))
      .returning();

    await recordAuditLog({
      actorUserId,
      action: "IMPORT_BATCH_APPLIED",
      entityType: "import_batch",
      entityId: batch.id,
      afterData: {
        status: finalStatus,
        insertedCount,
        updatedCount,
        skippedCount,
      },
    });

    if (actorUserId) {
      await db.insert(notifications).values({
        userId: actorUserId,
        type: "IMPORT_COMPLETED",
        titleEn: `Excel import completed (${batch.fileName})`,
        titleBn: `এক্সেল ইমপোর্ট সম্পন্ন (${batch.fileName})`,
        bodyEn: `Inserted ${insertedCount}, updated ${updatedCount}, skipped ${skippedCount}.`,
        bodyBn: `নতুন যোগ ${insertedCount}, হালনাগাদ ${updatedCount}, বাদ ${skippedCount}।`,
        actionUrl: `/imports`,
      });
    }

    return completed ?? batch;
  } catch (error) {
    await db
      .update(importBatches)
      .set({
        status: "FAILED",
        completedAt: new Date(),
      })
      .where(eq(importBatches.id, batch.id));

    throw error;
  }
}

export async function listImportBatches(limit = 30) {
  const db = getDb();
  return db
    .select()
    .from(importBatches)
    .orderBy(desc(importBatches.createdAt))
    .limit(limit);
}

export async function getImportBatchDetail(batchId: string) {
  const db = getDb();
  const [batch] = await db
    .select()
    .from(importBatches)
    .where(eq(importBatches.id, batchId))
    .limit(1);

  if (!batch) {
    throw new NotFoundError("Import batch not found");
  }

  const [errors, sampleRows] = await Promise.all([
    db
      .select()
      .from(importErrors)
      .where(eq(importErrors.batchId, batchId))
      .orderBy(importErrors.rowNumber)
      .limit(200),
    db
      .select()
      .from(importStagingRows)
      .where(eq(importStagingRows.batchId, batchId))
      .orderBy(importStagingRows.rowNumber)
      .limit(50),
  ]);

  return { batch, errors, sampleRows };
}
