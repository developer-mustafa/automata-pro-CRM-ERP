export type RawExcelPrimitive = string | number | boolean | null;

export type RawExcelRowMap = Record<string, RawExcelPrimitive>;

export type NormalizedInstituteType =
  | "MADRASHA"
  | "SCHOOL"
  | "COLLEGE"
  | "SCHOOL_AND_COLLEGE"
  | "OTHER";

export type NormalizedMpoStatus =
  | "YES"
  | "NO"
  | "NOT_APPLICABLE"
  | "UNKNOWN";

export interface NormalizedInstitutionRecord {
  eiin: string;
  name: string;
  instituteType: NormalizedInstituteType;
  rawInstituteType: string;
  educationLevel: string;
  division: string;
  district: string;
  thana: string;
  postOffice: string | null;
  officialEmail: string | null;
  isGenericBanbeisEmail: boolean;
  managementType: string | null;
  isMpo: NormalizedMpoStatus;
  coEdStatus: string | null;
  geographicalPosition: string | null;
  areaStatus: string | null;
  banbeisSurveyYear: number | null;
}

export type StagingValidationStatus =
  | "VALID"
  | "INVALID"
  | "DUPLICATE_IN_FILE";

export interface ParsedImportRow {
  rowNumber: number;
  eiin: string | null;
  status: StagingValidationStatus;
  errors: string[];
  warnings: string[];
  normalizedData: NormalizedInstitutionRecord | null;
  rawData: RawExcelRowMap;
  rowChecksum: string;
}

export interface ParsedExcelPreview {
  fileName: string;
  fileSizeBytes: number;
  fileChecksum: string;
  sheetName: string;
  sourceBanner: string | null;
  detectedHeaderRow: number; // 1-based Excel row number
  headers: string[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateInFileRows: number;
  rows: ParsedImportRow[];
}
