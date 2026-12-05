# Automata Pro CRM — Excel Import Mapping & Pipeline Specification

## 1. Inspected Source Datasets (`data for your analyze/`)

| Dataset File | Sheet | Header Row | Banner Row | Columns | Data Rows | Unique EIINs | `INSTITUTE_TYPE_NAME` Values |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `মাদ্রাসা পুরো বাংলাদেশ.xlsx` | `Result 1` | Row 1 | None | 15 | **9,259** | 9,259 | `MADRASHA` |
| `স্কুল এন্ড কলেজ পুরো বাংলাদেশ.xlsx` | `Result 1` | Row 2 | Row 1: `"School & College; College data\nBased on Esurvey: 2024"` | 14 | **4,876** | 4,876 | `COLLEGE`, `SCHOOL & COLLEGE` |
| `স্কুল পুরো বাংলাদেশ.xlsx` | `Result 1` | Row 2 | Row 1: `"School Data\nbased on Esurvey: 2024"` | 14 | **19,718** | 19,718 | `SCHOOL` |

- **Cross-file overlap**: **0** overlapping EIINs (`14,135` Madrasa + School & College; `33,853` total across all 3 files).
- **Encoding**: UTF-8 (supports Bangla Unicode filenames, institution names, and contact notes).

---

## 2. Dynamic Header Detection & Structure Handling

1. Stream workbook via `ExcelJS.stream.xlsx.WorkbookReader`.
2. Scan top 10 non-empty rows for a cell equal to `EIIN_NO` (case-insensitive, trimmed).
3. Rows above the header row are concatenated into `source_banner` (preserving `"Based on Esurvey: 2024"`).
4. Supported column variants:
   - **15-column Madrasa layout**: includes explicit `BANBEIS_SURVEY_YEAR` column.
   - **14-column School / School & College layout**: omits `BANBEIS_SURVEY_YEAR`; survey year (`2024`) is parsed from `source_banner`.
   - **Optional future contact/location columns** (if present in future vendor exports): `PHONE`, `MOBILE`, `WHATSAPP`, `LATITUDE`, `LONGITUDE`, `INSTITUTE_NAME_BN` — mapped strictly when non-empty and valid, never fabricated when absent.

---

## 3. Column-by-Column Field Mapping

| Excel Header | Target Table & Column | Transformation & Validation Rule |
| :--- | :--- | :--- |
| `EIIN_NO` | `institutions.eiin` (`varchar(20)`) | Required. Coerce integer-only numeric cells to string without precision loss; reject floats/non-digits/empty; enforce `^[0-9]{4,20}$`. |
| `INSTITUTE_NAME` | `institutions.name` (`text`) | Required. Collapse repeated internal whitespace and trim (`GOVT. AMTALI  DEGREE  COLLEGE` -> `GOVT. AMTALI DEGREE COLLEGE`). Verbatim string preserved in `institution_source_records`. |
| *(Optional)* `INSTITUTE_NAME_BN` | `institutions.name_bn` (`text`) | Optional UTF-8 Bangla Unicode name. |
| `INSTITUTE_TYPE_NAME` | `institutions.institute_type` + `raw_institute_type` | Required. Map `MADRASHA` -> `MADRASHA`, `SCHOOL` -> `SCHOOL`, `COLLEGE` -> `COLLEGE`, `SCHOOL & COLLEGE` -> `SCHOOL_AND_COLLEGE`, else `OTHER`. Keep verbatim text in `raw_institute_type`. |
| `EDUCATION_LEVEL_NAME` | `institutions.education_level` | Required trimmed text (`Alim`, `Dakhil`, `Fazil`, `Fazil (Pass)`, `Kamil`, `Secondary`, `Junior Secondary`, `Govt. Primary (pre to Eight)`, `Higher Secondary`, `Degree (Pass)`, `Degree (Honors)`, `Masters`). |
| `DIVISION_NAME` | `institutions.division` | Required trimmed text (8 divisions). |
| `DISTRICT_NAME` | `institutions.district` | Required trimmed text (64 districts). |
| `THANA_NAME` | `institutions.thana` | Required trimmed text. |
| `POST_OFFICE_NAME` | `institutions.post_office` | Normalize `'None'` / `'null'` / `'-'` / `''` -> `NULL` (1,663 rows have `'None'`). |
| `EMAIL` | `institutions.official_email` | Validate email via Zod; if malformed (6 observed BANBEIS rows, e.g. `https//bifmadrasah107227@gmail.com`), set `official_email = NULL`, keep verbatim value in `institution_source_records`, and log a `WARNING` in `import_errors`. Flag `info@banbeis.gov.bd` warning. |
| `MANAGEMENT_NAME` | `institutions.management_type` | Normalize `'None'` -> `NULL`. |
| `IS_MPO` | `institutions.is_mpo` | Map `YES` / `NO` / `NOT_APPLICABLE` -> enum, else `UNKNOWN`. |
| `INSTITUTE_FOR_WHOM` | `institutions.co_ed_status` | Normalize `'None'` -> `NULL`. |
| `GEOGRAPHICAL_POSITION_NAME` | `institutions.geographical_position` | Normalize `'None'` -> `NULL`. |
| `AREA_STATUS_NAME` | `institutions.area_status` | Normalize `'None'` -> `NULL`. |
| `BANBEIS_SURVEY_YEAR` / Banner | `institutions.banbeis_survey_year` | Integer year (`2024`) from column or banner regex `\b(19|20)\d{2}\b`. |
| *(All headers & row cells)* | `institution_source_records` | Store `raw_headers`, `raw_row_data` (verbatim untouched Excel cells), `source_file_name`, `source_sheet_name`, `source_banner`, `source_row_number`, `row_checksum` (SHA-256). |

---

## 4. Phone Normalization Contract (For Contacts & Future Imports)

None of the three supplied BANBEIS files contain phone numbers; however, when contacts are added via CRM or future spreadsheets include `PHONE`/`MOBILE`:
1. **`raw_phone`** stores the exact user-entered or Excel cell value verbatim (`varchar(40)`).
2. **`normalized_phone`** converts Bangladeshi numbers cleanly to E.164 (`+8801XXXXXXXXX`):
   - Strip spaces, dashes, parentheses.
   - `01XXXXXXXXX` (11 digits) -> `+8801XXXXXXXXX`
   - `8801XXXXXXXXX` (13 digits) -> `+8801XXXXXXXXX`
   - `+8801XXXXXXXXX` -> `+8801XXXXXXXXX`
   - Reject obviously invalid formats in contact forms, or leave `normalized_phone = NULL` with `import_errors` warning on non-standard import strings while keeping `raw_phone`.

---

## 5. Safe Re-Import & Transaction Flow

1. **Upload & Preview (`PREVIEWED`)**: Parse `.xlsx`, compute `file_checksum`, populate `import_batches`, `import_staging_rows`, and `import_errors` (reporting invalid rows, in-file EIIN duplicates, and malformed-email warnings). Zero writes to `institutions`.
2. **Confirm & Apply (`PROCESSING` -> `COMPLETED` / `COMPLETED_WITH_ERRORS`)**:
   - Execute chunked `db.transaction` upserts (500 rows/chunk):
     - `INSERT INTO institutions (...) VALUES (...) ON CONFLICT (eiin) DO UPDATE SET ...` updating **ONLY** the 15 BANBEIS directory fields above.
     - Explicitly omit `priority`, `assigned_to_user_id`, `assigned_team_id`, `crm_notes`, `deleted_at`, and never touch `sales_records`, `institution_contacts`, `institution_locations`, `followup_activities`, `action_plans`, `vouchers`, or `voucher_payments`.
     - Insert into `institution_source_records` (`ON CONFLICT (institution_id, import_batch_id) DO NOTHING`).
   - Record batch completion and counters in `audit_logs`.
