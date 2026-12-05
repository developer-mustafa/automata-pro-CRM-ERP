import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  instituteTypeEnum,
  locationSourceEnum,
  mpoStatusEnum,
  priorityLevelEnum,
} from "./enums";
import { teams, users } from "./users";

export const institutions = pgTable(
  "institutions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /**
     * EIIN must remain strictly unique and stored as a string to preserve leading zeros
     * and prevent numeric coercion across imports and queries.
     */
    eiin: varchar("eiin", { length: 20 }).notNull().unique(),
    name: text("name").notNull(),
    nameBn: text("name_bn"),
    instituteType: instituteTypeEnum("institute_type").notNull(),
    rawInstituteType: text("raw_institute_type").notNull(),
    educationLevel: text("education_level").notNull(),
    division: text("division").notNull(),
    district: text("district").notNull(),
    thana: text("thana").notNull(),
    postOffice: text("post_office"),
    officialEmail: text("official_email"),
    managementType: text("management_type"),
    isMpo: mpoStatusEnum("is_mpo").default("UNKNOWN").notNull(),
    coEdStatus: text("co_ed_status"),
    geographicalPosition: text("geographical_position"),
    areaStatus: text("area_status"),
    banbeisSurveyYear: integer("banbeis_survey_year"),

    // CRM-owned fields — NEVER overwritten during Excel imports
    priority: priorityLevelEnum("priority"),
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedTeamId: uuid("assigned_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    crmNotes: text("crm_notes"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "institutions_eiin_digits_chk",
      sql`${table.eiin} ~ '^[0-9]{4,20}$'`
    ),
    index("institutions_eiin_trgm_idx").using(
      "gin",
      table.eiin.op("gin_trgm_ops")
    ),
    index("institutions_name_trgm_idx").using(
      "gin",
      table.name.op("gin_trgm_ops")
    ),
    index("institutions_name_bn_trgm_idx")
      .using("gin", table.nameBn.op("gin_trgm_ops"))
      .where(sql`${table.nameBn} IS NOT NULL`),
    index("institutions_geo_active_idx")
      .on(table.division, table.district, table.thana)
      .where(sql`${table.deletedAt} IS NULL`),
    index("institutions_type_level_idx")
      .on(table.instituteType, table.educationLevel)
      .where(sql`${table.deletedAt} IS NULL`),
    index("institutions_priority_idx")
      .on(table.priority)
      .where(sql`${table.deletedAt} IS NULL`),
    index("institutions_assignee_idx")
      .on(table.assignedToUserId, table.assignedTeamId)
      .where(sql`${table.deletedAt} IS NULL`),
  ]
);

export const institutionContacts = pgTable(
  "institution_contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    designation: text("designation"),
    /** Verbatim phone/WhatsApp strings preserved alongside normalized E.164 values; never fabricated. */
    rawPhone: varchar("raw_phone", { length: 40 }),
    normalizedPhone: varchar("normalized_phone", { length: 20 }),
    rawWhatsapp: varchar("raw_whatsapp", { length: 40 }),
    normalizedWhatsapp: varchar("normalized_whatsapp", { length: 20 }),
    email: text("email"),
    isPrimary: boolean("is_primary").default(false).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("institution_contacts_primary_uidx")
      .on(table.institutionId)
      .where(sql`${table.isPrimary} = true AND ${table.deletedAt} IS NULL`),
    index("institution_contacts_inst_idx").on(
      table.institutionId,
      table.isActive
    ),
    index("institution_contacts_norm_phone_idx")
      .on(table.normalizedPhone)
      .where(sql`${table.deletedAt} IS NULL`),
  ]
);

export const institutionLocations = pgTable(
  "institution_locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "cascade" }),
    /** Coordinates are nullable and stored only when explicitly verified (never synthetic). */
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    verifiedMapUrl: text("verified_map_url"),
    addressLine: text("address_line"),
    source: locationSourceEnum("source").default("USER_VERIFIED").notNull(),
    isPrimary: boolean("is_primary").default(true).notNull(),
    verifiedByUserId: uuid("verified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "inst_locations_lat_range_chk",
      sql`${table.latitude} IS NULL OR (${table.latitude} >= -90.0 AND ${table.latitude} <= 90.0)`
    ),
    check(
      "inst_locations_lng_range_chk",
      sql`${table.longitude} IS NULL OR (${table.longitude} >= -180.0 AND ${table.longitude} <= 180.0)`
    ),
    uniqueIndex("inst_locations_primary_uidx")
      .on(table.institutionId)
      .where(sql`${table.isPrimary} = true AND ${table.deletedAt} IS NULL`),
    index("inst_locations_inst_idx").on(table.institutionId),
  ]
);
