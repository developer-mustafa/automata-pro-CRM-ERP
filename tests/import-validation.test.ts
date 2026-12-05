import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  extractSurveyYear,
  normalizeEiinValue,
  parseBanbeisExcelBuffer,
  validateAndNormalizeRow,
  validateHeaders,
} from "@/lib/import";

const DATA_DIR = path.resolve(process.cwd(), "data for your analyze");

describe("Import validation & normalization unit tests", () => {
  it("enforces EIIN as a strictly numeric string and preserves leading zeros", () => {
    expect(normalizeEiinValue("012345")).toEqual({
      eiin: "012345",
      error: null,
    });
    expect(normalizeEiinValue(100108)).toEqual({
      eiin: "100108",
      error: null,
    });
    expect(normalizeEiinValue(100108.5).error).toBeTruthy();
    expect(normalizeEiinValue("ABC123").error).toBeTruthy();
    expect(normalizeEiinValue("").error).toBeTruthy();
    expect(normalizeEiinValue(null).error).toBeTruthy();
  });

  it("normalizes BANBEIS 'None' placeholders to null while validating required fields", () => {
    const result = validateAndNormalizeRow(
      {
        BANBEIS_SURVEY_YEAR: 2024,
        DIVISION_NAME: "Barishal",
        DISTRICT_NAME: "Barguna",
        THANA_NAME: "Amtali",
        INSTITUTE_TYPE_NAME: "MADRASHA",
        EDUCATION_LEVEL_NAME: "Alim",
        EIIN_NO: "100108",
        INSTITUTE_NAME: "  CHAWRA  NESARIA   SENIOR ALIM MADRASAH  ",
        POST_OFFICE_NAME: "None",
        EMAIL: "INFO@BANBEIS.GOV.BD",
        MANAGEMENT_NAME: "None",
        IS_MPO: "YES",
        INSTITUTE_FOR_WHOM: "CO-EDUCATION",
        GEOGRAPHICAL_POSITION_NAME: "PLAIN LAND",
        AREA_STATUS_NAME: "None",
      },
      null
    );

    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.normalizedData).toEqual({
      eiin: "100108",
      name: "CHAWRA NESARIA SENIOR ALIM MADRASAH",
      instituteType: "MADRASHA",
      rawInstituteType: "MADRASHA",
      educationLevel: "Alim",
      division: "Barishal",
      district: "Barguna",
      thana: "Amtali",
      postOffice: null,
      officialEmail: "info@banbeis.gov.bd",
      isGenericBanbeisEmail: true,
      managementType: null,
      isMpo: "YES",
      coEdStatus: "CO-EDUCATION",
      geographicalPosition: "PLAIN LAND",
      areaStatus: null,
      banbeisSurveyYear: 2024,
    });
  });

  it("extracts survey year from banner text when column is absent", () => {
    expect(
      extractSurveyYear(
        undefined,
        "School & College; College data\nBased on Esurvey: 2024"
      )
    ).toBe(2024);
    expect(extractSurveyYear("2025", "Based on Esurvey: 2024")).toBe(2025);
    expect(extractSurveyYear(null, null)).toBeNull();
  });

  it("rejects missing required headers and degrades malformed BANBEIS emails safely with a warning", () => {
    const headerCheck = validateHeaders(["DIVISION_NAME", "EIIN_NO"]);
    expect(headerCheck.isValid).toBe(false);
    expect(headerCheck.missingRequired).toContain("INSTITUTE_NAME");

    const degradedRow = validateAndNormalizeRow(
      {
        DIVISION_NAME: "Dhaka",
        DISTRICT_NAME: "Dhaka",
        THANA_NAME: "Dhanmondi",
        INSTITUTE_TYPE_NAME: "SCHOOL",
        EDUCATION_LEVEL_NAME: "Secondary",
        EIIN_NO: "108123",
        INSTITUTE_NAME: "Test High School",
        EMAIL: "not-a-valid-email",
      },
      null
    );
    expect(degradedRow.errors).toEqual([]);
    expect(degradedRow.normalizedData?.officialEmail).toBeNull();
    expect(degradedRow.warnings.some((w) => w.includes("Malformed source EMAIL"))).toBe(true);

    const strictRow = validateAndNormalizeRow(
      {
        DIVISION_NAME: "Dhaka",
        DISTRICT_NAME: "Dhaka",
        THANA_NAME: "Dhanmondi",
        INSTITUTE_TYPE_NAME: "SCHOOL",
        EDUCATION_LEVEL_NAME: "Secondary",
        EIIN_NO: "108123",
        INSTITUTE_NAME: "Test High School",
        EMAIL: "not-a-valid-email",
      },
      null,
      { strictEmail: true }
    );
    expect(strictRow.normalizedData).toBeNull();
    expect(strictRow.errors.some((e) => e.includes("Invalid EMAIL"))).toBe(true);
  });

  it("detects banner headers, invalid rows, and in-file duplicate EIINs from ExcelJS buffers", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Result 1");
    ws.addRow(["Test Banner\nBased on Esurvey: 2024"]);
    ws.addRow([
      "DIVISION_NAME",
      "DISTRICT_NAME",
      "THANA_NAME",
      "INSTITUTE_TYPE_NAME",
      "EDUCATION_LEVEL_NAME",
      "EIIN_NO",
      "INSTITUTE_NAME",
      "EMAIL",
    ]);
    ws.addRow([
      "Dhaka",
      "Dhaka",
      "Mirpur",
      "SCHOOL & COLLEGE",
      "Higher Secondary",
      "012345",
      "Alpha Model School & College",
      "alpha@example.edu.bd",
    ]);
    // Duplicate EIIN within same file
    ws.addRow([
      "Dhaka",
      "Dhaka",
      "Mirpur",
      "SCHOOL & COLLEGE",
      "Higher Secondary",
      "012345",
      "Alpha Duplicate Row",
      "dup@example.edu.bd",
    ]);
    // Invalid row (bad EIIN + missing name)
    ws.addRow([
      "Dhaka",
      "Dhaka",
      "Mirpur",
      "COLLEGE",
      "Degree (Pass)",
      "BAD-EIIN",
      "",
      "bad@example.edu.bd",
    ]);

    const rawBytes = await wb.xlsx.writeBuffer();
    const buffer = Buffer.from(rawBytes);

    const preview = await parseBanbeisExcelBuffer({
      fileName: "synthetic-test.xlsx",
      buffer,
    });

    expect(preview.detectedHeaderRow).toBe(2);
    expect(preview.sourceBanner).toContain("2024");
    expect(preview.totalRows).toBe(3);
    expect(preview.validRows).toBe(1);
    expect(preview.duplicateInFileRows).toBe(1);
    expect(preview.invalidRows).toBe(1);
    expect(preview.rows[0]?.normalizedData?.eiin).toBe("012345");
    expect(preview.rows[0]?.normalizedData?.instituteType).toBe(
      "SCHOOL_AND_COLLEGE"
    );
    expect(preview.rows[1]?.status).toBe("DUPLICATE_IN_FILE");
    expect(preview.rows[2]?.status).toBe("INVALID");
  });
});

describe("Real BANBEIS Excel files validation (all 33,853 records)", () => {
  it("parses and validates all three real Excel files with zero invalid rows and zero EIIN overlaps", async () => {
    const madrasaBuf = await readFile(
      path.join(DATA_DIR, "মাদ্রাসা পুরো বাংলাদেশ.xlsx")
    );
    const schoolCollegeBuf = await readFile(
      path.join(DATA_DIR, "স্কুল এন্ড কলেজ পুরো বাংলাদেশ.xlsx")
    );
    const schoolBuf = await readFile(
      path.join(DATA_DIR, "স্কুল পুরো বাংলাদেশ.xlsx")
    );

    const [madrasa, schoolCollege, school] = await Promise.all([
      parseBanbeisExcelBuffer({
        fileName: "মাদ্রাসা পুরো বাংলাদেশ.xlsx",
        buffer: madrasaBuf,
      }),
      parseBanbeisExcelBuffer({
        fileName: "স্কুল এন্ড কলেজ পুরো বাংলাদেশ.xlsx",
        buffer: schoolCollegeBuf,
      }),
      parseBanbeisExcelBuffer({
        fileName: "স্কুল পুরো বাংলাদেশ.xlsx",
        buffer: schoolBuf,
      }),
    ]);

    // 1. Madrasa: 9,259 records
    expect(madrasa.detectedHeaderRow).toBe(1);
    expect(madrasa.totalRows).toBe(9259);
    expect(madrasa.validRows).toBe(9259);
    expect(madrasa.invalidRows).toBe(0);
    expect(madrasa.duplicateInFileRows).toBe(0);
    expect(madrasa.rows[0]?.normalizedData?.instituteType).toBe("MADRASHA");
    expect(madrasa.rows[0]?.normalizedData?.banbeisSurveyYear).toBe(2024);

    // 2. School & College: 4,876 records
    expect(schoolCollege.detectedHeaderRow).toBe(2);
    expect(schoolCollege.sourceBanner).toContain("2024");
    expect(schoolCollege.totalRows).toBe(4876);
    expect(schoolCollege.validRows).toBe(4876);
    expect(schoolCollege.invalidRows).toBe(0);
    expect(schoolCollege.duplicateInFileRows).toBe(0);
    expect(schoolCollege.rows[0]?.normalizedData?.banbeisSurveyYear).toBe(2024);

    // 3. School: 19,718 records
    expect(school.detectedHeaderRow).toBe(2);
    expect(school.sourceBanner).toContain("2024");
    expect(school.totalRows).toBe(19718);
    expect(school.validRows).toBe(19718);
    expect(school.invalidRows).toBe(0);
    expect(school.duplicateInFileRows).toBe(0);
    expect(school.rows[0]?.normalizedData?.instituteType).toBe("SCHOOL");

    // Verify malformed source emails are preserved raw while normalized officialEmail is nulled with warning
    const dirtyMadrasa = madrasa.rows.find((r) => r.eiin === "107227");
    expect(dirtyMadrasa?.status).toBe("VALID");
    expect(dirtyMadrasa?.rawData["EMAIL"]).toBe("https//bifmadrasah107227@gmail.com");
    expect(dirtyMadrasa?.normalizedData?.officialEmail).toBeNull();
    expect(dirtyMadrasa?.warnings.length).toBeGreaterThan(0);

    const dirtyCollege = schoolCollege.rows.find((r) => r.eiin === "135421");
    expect(dirtyCollege?.status).toBe("VALID");
    expect(dirtyCollege?.rawData["EMAIL"]).toBe("NALDANGAWOMEN`SCOLLEGE@GMAIL.COM");
    expect(dirtyCollege?.normalizedData?.officialEmail).toBeNull();

    // Verify 14,135 core count and 33,853 total unique EIINs
    const coreSet = new Set([
      ...madrasa.rows.map((r) => r.eiin!),
      ...schoolCollege.rows.map((r) => r.eiin!),
    ]);
    expect(coreSet.size).toBe(14135);

    const allSet = new Set([
      ...coreSet,
      ...school.rows.map((r) => r.eiin!),
    ]);
    expect(allSet.size).toBe(33853);
  }, 60_000);
});
