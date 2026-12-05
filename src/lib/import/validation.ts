import { z } from "zod";
import type {
  NormalizedInstituteType,
  NormalizedInstitutionRecord,
  NormalizedMpoStatus,
  RawExcelPrimitive,
  RawExcelRowMap,
} from "./types";

export const REQUIRED_BANBEIS_COLUMNS = [
  "DIVISION_NAME",
  "DISTRICT_NAME",
  "THANA_NAME",
  "INSTITUTE_TYPE_NAME",
  "EDUCATION_LEVEL_NAME",
  "EIIN_NO",
  "INSTITUTE_NAME",
] as const;

export const KNOWN_BANBEIS_COLUMNS = [
  "BANBEIS_SURVEY_YEAR",
  ...REQUIRED_BANBEIS_COLUMNS,
  "POST_OFFICE_NAME",
  "EMAIL",
  "MANAGEMENT_NAME",
  "IS_MPO",
  "INSTITUTE_FOR_WHOM",
  "GEOGRAPHICAL_POSITION_NAME",
  "AREA_STATUS_NAME",
] as const;

const PLACEHOLDER_STRINGS = new Set(["none", "null", "n/a", "na", "-"]);
const GENERIC_BANBEIS_EMAILS = new Set(["info@banbeis.gov.bd"]);

const emailValidator = z.string().email();

export function cleanRequiredText(value: RawExcelPrimitive | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value).replace(/\s+/g, " ").trim();
}

export function cleanNullableBanbeisText(
  value: RawExcelPrimitive | undefined
): string | null {
  const cleaned = cleanRequiredText(value);
  if (!cleaned) {
    return null;
  }
  if (PLACEHOLDER_STRINGS.has(cleaned.toLowerCase())) {
    return null;
  }
  return cleaned;
}

export const eiinSchema = z
  .string()
  .trim()
  .min(4, "EIIN must be at least 4 digits")
  .max(20, "EIIN must not exceed 20 characters")
  .regex(/^\d+$/, "EIIN must contain only ASCII digits stored as string");

export function normalizeEiinValue(value: RawExcelPrimitive | undefined): {
  eiin: string | null;
  error: string | null;
} {
  if (value === null || value === undefined) {
    return { eiin: null, error: "EIIN_NO is missing" };
  }

  let rawStr: string;
  if (typeof value === "number") {
    if (!Number.isInteger(value)) {
      return { eiin: null, error: `EIIN_NO must be an integer string, got ${value}` };
    }
    rawStr = String(value);
  } else if (typeof value === "boolean") {
    return { eiin: null, error: "EIIN_NO cannot be a boolean" };
  } else {
    rawStr = value.trim();
  }

  const parsed = eiinSchema.safeParse(rawStr);
  if (!parsed.success) {
    return {
      eiin: rawStr || null,
      error: parsed.error.issues[0]?.message ?? "Invalid EIIN_NO",
    };
  }

  return { eiin: parsed.data, error: null };
}

export function mapInstituteType(rawType: string): NormalizedInstituteType {
  const upper = rawType.trim().toUpperCase();
  if (upper === "MADRASHA" || upper === "MADRASA") {
    return "MADRASHA";
  }
  if (upper === "SCHOOL") {
    return "SCHOOL";
  }
  if (upper === "COLLEGE") {
    return "COLLEGE";
  }
  if (upper === "SCHOOL & COLLEGE" || upper === "SCHOOL AND COLLEGE") {
    return "SCHOOL_AND_COLLEGE";
  }
  return "OTHER";
}

export function mapMpoStatus(rawMpo: string | null): NormalizedMpoStatus {
  if (!rawMpo) {
    return "UNKNOWN";
  }
  const upper = rawMpo.trim().toUpperCase();
  if (upper === "YES") return "YES";
  if (upper === "NO") return "NO";
  if (upper === "NOT_APPLICABLE") return "NOT_APPLICABLE";
  return "UNKNOWN";
}

export function extractSurveyYear(
  rawYear: RawExcelPrimitive | undefined,
  sourceBanner: string | null
): number | null {
  if (rawYear !== null && rawYear !== undefined) {
    const num = Number(String(rawYear).trim());
    if (Number.isInteger(num) && num >= 1990 && num <= 2100) {
      return num;
    }
  }
  if (sourceBanner) {
    const match = sourceBanner.match(/\b(20\d{2}|19\d{2})\b/);
    if (match?.[1]) {
      return Number(match[1]);
    }
  }
  return null;
}

export const normalizedInstitutionSchema = z.object({
  eiin: eiinSchema,
  name: z.string().min(2, "INSTITUTE_NAME is required").max(300),
  instituteType: z.enum([
    "MADRASHA",
    "SCHOOL",
    "COLLEGE",
    "SCHOOL_AND_COLLEGE",
    "OTHER",
  ]),
  rawInstituteType: z.string().min(1, "INSTITUTE_TYPE_NAME is required"),
  educationLevel: z.string().min(1, "EDUCATION_LEVEL_NAME is required"),
  division: z.string().min(1, "DIVISION_NAME is required"),
  district: z.string().min(1, "DISTRICT_NAME is required"),
  thana: z.string().min(1, "THANA_NAME is required"),
  postOffice: z.string().nullable(),
  officialEmail: z.string().email("Invalid EMAIL format").nullable(),
  isGenericBanbeisEmail: z.boolean(),
  managementType: z.string().nullable(),
  isMpo: z.enum(["YES", "NO", "NOT_APPLICABLE", "UNKNOWN"]),
  coEdStatus: z.string().nullable(),
  geographicalPosition: z.string().nullable(),
  areaStatus: z.string().nullable(),
  banbeisSurveyYear: z.number().int().min(1990).max(2100).nullable(),
});

export interface ValidateRowOptions {
  /** When true, invalid EMAIL values fail row validation instead of degrading to null + warning. */
  strictEmail?: boolean;
}

export function validateAndNormalizeRow(
  rawData: RawExcelRowMap,
  sourceBanner: string | null,
  options: ValidateRowOptions = {}
): {
  eiin: string | null;
  normalizedData: NormalizedInstitutionRecord | null;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  const { eiin, error: eiinError } = normalizeEiinValue(rawData["EIIN_NO"]);
  if (eiinError) {
    errors.push(eiinError);
  }

  const rawInstituteType = cleanRequiredText(rawData["INSTITUTE_TYPE_NAME"]);
  const name = cleanRequiredText(rawData["INSTITUTE_NAME"]);
  const educationLevel = cleanRequiredText(rawData["EDUCATION_LEVEL_NAME"]);
  const division = cleanRequiredText(rawData["DIVISION_NAME"]);
  const district = cleanRequiredText(rawData["DISTRICT_NAME"]);
  const thana = cleanRequiredText(rawData["THANA_NAME"]);

  if (!name) errors.push("INSTITUTE_NAME is missing");
  if (!rawInstituteType) errors.push("INSTITUTE_TYPE_NAME is missing");
  if (!educationLevel) errors.push("EDUCATION_LEVEL_NAME is missing");
  if (!division) errors.push("DIVISION_NAME is missing");
  if (!district) errors.push("DISTRICT_NAME is missing");
  if (!thana) errors.push("THANA_NAME is missing");

  const rawEmail = cleanNullableBanbeisText(rawData["EMAIL"]);
  let officialEmail: string | null = null;
  let isGenericBanbeisEmail = false;

  if (rawEmail) {
    const emailLower = rawEmail.toLowerCase();
    const emailCheck = emailValidator.safeParse(emailLower);
    if (!emailCheck.success) {
      if (options.strictEmail) {
        errors.push(`Invalid EMAIL: ${rawEmail}`);
      } else {
        warnings.push(
          `Malformed source EMAIL preserved in raw record only: ${rawEmail}`
        );
      }
    } else {
      officialEmail = emailCheck.data;
      if (GENERIC_BANBEIS_EMAILS.has(officialEmail)) {
        isGenericBanbeisEmail = true;
        warnings.push(`Placeholder BANBEIS email detected: ${rawEmail}`);
      }
    }
  }

  if (errors.length > 0 || !eiin) {
    return { eiin, normalizedData: null, errors, warnings };
  }

  const candidate: NormalizedInstitutionRecord = {
    eiin,
    name,
    instituteType: mapInstituteType(rawInstituteType),
    rawInstituteType,
    educationLevel,
    division,
    district,
    thana,
    postOffice: cleanNullableBanbeisText(rawData["POST_OFFICE_NAME"]),
    officialEmail,
    isGenericBanbeisEmail,
    managementType: cleanNullableBanbeisText(rawData["MANAGEMENT_NAME"]),
    isMpo: mapMpoStatus(cleanNullableBanbeisText(rawData["IS_MPO"])),
    coEdStatus: cleanNullableBanbeisText(rawData["INSTITUTE_FOR_WHOM"]),
    geographicalPosition: cleanNullableBanbeisText(
      rawData["GEOGRAPHICAL_POSITION_NAME"]
    ),
    areaStatus: cleanNullableBanbeisText(rawData["AREA_STATUS_NAME"]),
    banbeisSurveyYear: extractSurveyYear(
      rawData["BANBEIS_SURVEY_YEAR"],
      sourceBanner
    ),
  };

  const validated = normalizedInstitutionSchema.safeParse(candidate);
  if (!validated.success) {
    return {
      eiin,
      normalizedData: null,
      errors: validated.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`
      ),
      warnings,
    };
  }

  return {
    eiin,
    normalizedData: validated.data,
    errors: [],
    warnings,
  };
}

export function validateHeaders(headers: string[]): {
  isValid: boolean;
  missingRequired: string[];
} {
  const headerSet = new Set(headers.map((h) => h.trim().toUpperCase()));
  const missingRequired = REQUIRED_BANBEIS_COLUMNS.filter(
    (col) => !headerSet.has(col)
  );
  return {
    isValid: missingRequired.length === 0,
    missingRequired,
  };
}
