import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import type {
  ParsedExcelPreview,
  ParsedImportRow,
  RawExcelPrimitive,
  RawExcelRowMap,
} from "./types";
import { validateAndNormalizeRow, validateHeaders } from "./validation";

function extractCellPrimitive(value: ExcelJS.CellValue): RawExcelPrimitive {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text;
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text ?? "").join("");
    }
    if ("result" in value && value.result !== undefined) {
      return extractCellPrimitive(value.result as ExcelJS.CellValue);
    }
    if ("hyperlink" in value && typeof value.hyperlink === "string") {
      return value.hyperlink.replace(/^mailto:/i, "");
    }
  }
  return String(value);
}

function rowToArray(rowValues: ExcelJS.CellValue[] | { [key: string]: ExcelJS.CellValue }): RawExcelPrimitive[] {
  if (Array.isArray(rowValues)) {
    // ExcelJS row.values is 1-indexed (index 0 is undefined)
    return rowValues.slice(1).map((v) => extractCellPrimitive(v));
  }
  const indices = Object.keys(rowValues)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1);
  const maxCol = indices.length > 0 ? Math.max(...indices) : 0;
  const result: RawExcelPrimitive[] = [];
  for (let col = 1; col <= maxCol; col++) {
    result.push(extractCellPrimitive(rowValues[col]));
  }
  return result;
}

function isRowEmpty(cells: RawExcelPrimitive[]): boolean {
  return cells.every(
    (c) => c === null || c === undefined || String(c).trim() === ""
  );
}

function computeRowChecksum(rawData: RawExcelRowMap): string {
  const sortedKeys = Object.keys(rawData).sort();
  const canonical: RawExcelRowMap = {};
  for (const key of sortedKeys) {
    canonical[key] = rawData[key] ?? null;
  }
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export interface ParseExcelOptions {
  fileName: string;
  buffer: Buffer;
  maxHeaderScanRows?: number;
}

/**
 * Streams and parses an uploaded BANBEIS Excel (.xlsx) buffer using ExcelJS.
 * Automatically detects the header row containing `EIIN_NO` (handling banner rows),
 * preserves verbatim raw fields, detects in-file EIIN duplicates, and validates every row with Zod.
 */
export async function parseBanbeisExcelBuffer(
  options: ParseExcelOptions
): Promise<ParsedExcelPreview> {
  const { fileName, buffer, maxHeaderScanRows = 10 } = options;
  const fileChecksum = createHash("sha256").update(buffer).digest("hex");

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(
    Readable.from(buffer),
    {
      entries: "emit",
      sharedStrings: "cache",
      hyperlinks: "ignore",
      styles: "ignore",
      worksheets: "emit",
    }
  );

  let sheetName = "Sheet1";
  let detectedHeaderRow = -1;
  const preHeaderLines: string[] = [];
  let headers: string[] = [];
  const rows: ParsedImportRow[] = [];
  const seenEiins = new Set<string>();

  let totalRows = 0;
  let validRows = 0;
  let invalidRows = 0;
  let duplicateInFileRows = 0;
  let processedFirstSheet = false;

  for await (const worksheetReader of reader) {
    if (processedFirstSheet) {
      break;
    }
    processedFirstSheet = true;
    sheetName =
      (worksheetReader as unknown as { name?: string }).name || "Result 1";

    let currentRowNumber = 0;

    for await (const row of worksheetReader) {
      currentRowNumber += 1;
      const cells = rowToArray(row.values);

      if (isRowEmpty(cells)) {
        continue;
      }

      if (detectedHeaderRow === -1) {
        const hasEiinHeader = cells.some(
          (cell) =>
            typeof cell === "string" && cell.trim().toUpperCase() === "EIIN_NO"
        );

        if (hasEiinHeader) {
          detectedHeaderRow = currentRowNumber;
          headers = cells.map((cell, idx) =>
            cell !== null && String(cell).trim() !== ""
              ? String(cell).trim()
              : `COLUMN_${idx + 1}`
          );

          const headerCheck = validateHeaders(headers);
          if (!headerCheck.isValid) {
            throw new Error(
              `Missing required columns in ${fileName}: ${headerCheck.missingRequired.join(", ")}`
            );
          }
          continue;
        }

        if (currentRowNumber <= maxHeaderScanRows) {
          const nonEmptyParts = cells
            .filter((c) => c !== null && String(c).trim() !== "")
            .map((c) => String(c).trim());
          if (nonEmptyParts.length > 0) {
            preHeaderLines.push(nonEmptyParts.join(" | "));
          }
          continue;
        }

        throw new Error(
          `Could not detect EIIN_NO header row within the first ${maxHeaderScanRows} rows of ${fileName}`
        );
      }

      // Data row
      const sourceBanner =
        preHeaderLines.length > 0 ? preHeaderLines.join("\n") : null;

      const rawData: RawExcelRowMap = {};
      for (let i = 0; i < headers.length; i++) {
        const header = headers[i]!;
        rawData[header] = i < cells.length ? (cells[i] ?? null) : null;
      }

      const rowChecksum = computeRowChecksum(rawData);
      const validation = validateAndNormalizeRow(rawData, sourceBanner);
      totalRows += 1;

      if (validation.errors.length > 0 || !validation.normalizedData) {
        invalidRows += 1;
        rows.push({
          rowNumber: currentRowNumber,
          eiin: validation.eiin,
          status: "INVALID",
          errors: validation.errors,
          warnings: validation.warnings,
          normalizedData: null,
          rawData,
          rowChecksum,
        });
        continue;
      }

      if (seenEiins.has(validation.normalizedData.eiin)) {
        duplicateInFileRows += 1;
        rows.push({
          rowNumber: currentRowNumber,
          eiin: validation.normalizedData.eiin,
          status: "DUPLICATE_IN_FILE",
          errors: [
            `Duplicate EIIN ${validation.normalizedData.eiin} encountered within file`,
          ],
          warnings: validation.warnings,
          normalizedData: validation.normalizedData,
          rawData,
          rowChecksum,
        });
        continue;
      }

      seenEiins.add(validation.normalizedData.eiin);
      validRows += 1;
      rows.push({
        rowNumber: currentRowNumber,
        eiin: validation.normalizedData.eiin,
        status: "VALID",
        errors: [],
        warnings: validation.warnings,
        normalizedData: validation.normalizedData,
        rawData,
        rowChecksum,
      });
    }
  }

  if (detectedHeaderRow === -1) {
    throw new Error(`No EIIN_NO header row found in ${fileName}`);
  }

  const sourceBanner =
    preHeaderLines.length > 0 ? preHeaderLines.join("\n") : null;

  return {
    fileName,
    fileSizeBytes: buffer.byteLength,
    fileChecksum,
    sheetName,
    sourceBanner,
    detectedHeaderRow,
    headers,
    totalRows,
    validRows,
    invalidRows,
    duplicateInFileRows,
    rows,
  };
}
