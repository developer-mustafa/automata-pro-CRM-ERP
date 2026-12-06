import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  actionPlans,
  followupActivities,
  institutionContacts,
  institutionLocations,
  institutionSourceRecords,
  institutions,
  notifications,
  salesRecords,
  salesStageHistory,
  teams,
  users,
  voucherPayments,
  vouchers,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/auth/errors";
import { assertPermission, type AuthenticatedUser } from "@/lib/auth/guards";
import { deriveTaskStatus, getDhakaTodayStart } from "@/lib/constants";
import { buildInstitutionMapLink } from "./location-service";

const GEO_CACHE_TTL_MS = 5 * 60_000;
const STATS_CACHE_TTL_MS = 60_000;
const geoOptionsCache = new Map<
  string,
  {
    expiresAt: number;
    value: { divisions: string[]; districts: string[]; thanas: string[] };
  }
>();
let directoryStatsCache: {
  expiresAt: number;
  value: InstitutionDirectoryStats;
} | null = null;

function isReadCacheEnabled(): boolean {
  return process.env.NODE_ENV !== "test" && !process.env.VITEST;
}

export function invalidateInstitutionCaches(): void {
  geoOptionsCache.clear();
  directoryStatsCache = null;
}

async function getCachedGeoOptions(params: {
  division?: string;
  district?: string;
}) {
  const cacheKey = `${(params.division ?? "").toLowerCase()}::${(params.district ?? "").toLowerCase()}`;
  if (isReadCacheEnabled()) {
    const cached = geoOptionsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const db = getDb();
  const [divisions, districts, thanas] = await Promise.all([
    db
      .selectDistinct({ division: institutions.division })
      .from(institutions)
      .where(isNull(institutions.deletedAt))
      .orderBy(asc(institutions.division)),
    db
      .selectDistinct({ district: institutions.district })
      .from(institutions)
      .where(
        and(
          isNull(institutions.deletedAt),
          params.division ? ilike(institutions.division, params.division) : undefined
        )
      )
      .orderBy(asc(institutions.district)),
    db
      .selectDistinct({ thana: institutions.thana })
      .from(institutions)
      .where(
        and(
          isNull(institutions.deletedAt),
          params.division ? ilike(institutions.division, params.division) : undefined,
          params.district ? ilike(institutions.district, params.district) : undefined
        )
      )
      .orderBy(asc(institutions.thana)),
  ]);

  const value = {
    divisions: divisions.map((d) => d.division),
    districts: districts.map((d) => d.district),
    thanas: thanas.map((t) => t.thana),
  };

  if (isReadCacheEnabled()) {
    if (geoOptionsCache.size > 120) {
      geoOptionsCache.clear();
    }
    geoOptionsCache.set(cacheKey, {
      expiresAt: Date.now() + GEO_CACHE_TTL_MS,
      value,
    });
  }

  return value;
}

export const institutionFiltersSchema = z.object({
  search: z.string().trim().optional(),
  instituteType: z
    .enum(["MADRASHA", "SCHOOL", "COLLEGE", "SCHOOL_AND_COLLEGE", "OTHER"])
    .optional(),
  division: z.string().trim().optional(),
  district: z.string().trim().optional(),
  thana: z.string().trim().optional(),
  isMpo: z.enum(["YES", "NO", "NOT_APPLICABLE", "UNKNOWN"]).optional(),
  managementType: z.string().trim().optional(),
  educationLevel: z.string().trim().optional(),
  priority: z.enum(["VERY_IMPORTANT", "MEDIUM", "LOW", "UNSET"]).optional(),
  assignedTo: z.string().trim().optional(), // UUID | "unassigned" | "me"
  hasDeal: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const createInstitutionSchema = z.object({
  eiin: z
    .string()
    .trim()
    .regex(/^[0-9]{4,20}$/, "EIIN must contain 4 to 20 digits"),
  name: z.string().trim().min(2).max(250),
  nameBn: z.string().trim().max(250).optional().nullable(),
  instituteType: z.enum([
    "MADRASHA",
    "SCHOOL",
    "COLLEGE",
    "SCHOOL_AND_COLLEGE",
    "OTHER",
  ]),
  educationLevel: z.string().trim().min(1).max(120),
  division: z.string().trim().min(1).max(80),
  district: z.string().trim().min(1).max(80),
  thana: z.string().trim().min(1).max(100),
  postOffice: z.string().trim().max(120).optional().nullable(),
  officialEmail: z.union([z.string().trim().email().max(255), z.literal("")]).optional().nullable(),
  managementType: z.string().trim().max(120).optional().nullable(),
  isMpo: z.enum(["YES", "NO", "NOT_APPLICABLE", "UNKNOWN"]).default("UNKNOWN"),
  priority: z.enum(["VERY_IMPORTANT", "MEDIUM", "LOW"]).optional().nullable(),
  crmNotes: z.string().trim().max(2000).optional().nullable(),
});

export const updateInstitutionCrmSchema = z.object({
  nameBn: z.string().trim().max(250).optional().nullable(),
  priority: z.enum(["VERY_IMPORTANT", "MEDIUM", "LOW"]).optional().nullable(),
  crmNotes: z.string().trim().max(4000).optional().nullable(),
});

export const assignInstitutionSchema = z.object({
  assignedToUserId: z.string().uuid().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  syncActiveDeal: z.boolean().default(true),
  reason: z.string().trim().max(300).optional(),
});

export async function listInstitutions(
  actor: AuthenticatedUser,
  rawFilters: unknown
) {
  assertPermission(actor, "institutions.view");

  const parsed = institutionFiltersSchema.safeParse(rawFilters);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid institution filter parameters"
    );
  }

  const filters = parsed.data;
  const db = getDb();
  const geoOptions = await getCachedGeoOptions({
    division: filters.division,
    district: filters.district,
  });

  const conditions: SQL[] = [isNull(institutions.deletedAt)];

  if (filters.search) {
    const q = `%${filters.search}%`;
    const searchCond = or(
      ilike(institutions.eiin, q),
      ilike(institutions.name, q),
      ilike(institutions.nameBn, q)
    );
    if (searchCond) conditions.push(searchCond);
  }

  if (filters.instituteType) {
    conditions.push(eq(institutions.instituteType, filters.instituteType));
  }
  if (filters.division) {
    const exactDiv = geoOptions.divisions.find(
      (d) => d.toLowerCase() === filters.division!.toLowerCase()
    );
    conditions.push(
      exactDiv
        ? eq(institutions.division, exactDiv)
        : ilike(institutions.division, filters.division)
    );
  }
  if (filters.district) {
    const exactDist = geoOptions.districts.find(
      (d) => d.toLowerCase() === filters.district!.toLowerCase()
    );
    conditions.push(
      exactDist
        ? eq(institutions.district, exactDist)
        : ilike(institutions.district, filters.district)
    );
  }
  if (filters.thana) {
    const exactThana = geoOptions.thanas.find(
      (t) => t.toLowerCase() === filters.thana!.toLowerCase()
    );
    conditions.push(
      exactThana
        ? eq(institutions.thana, exactThana)
        : ilike(institutions.thana, `%${filters.thana}%`)
    );
  }
  if (filters.isMpo) {
    conditions.push(eq(institutions.isMpo, filters.isMpo));
  }
  if (filters.managementType) {
    conditions.push(ilike(institutions.managementType, filters.managementType));
  }
  if (filters.educationLevel) {
    conditions.push(ilike(institutions.educationLevel, filters.educationLevel));
  }
  if (filters.priority === "UNSET") {
    conditions.push(isNull(institutions.priority));
  } else if (filters.priority) {
    conditions.push(eq(institutions.priority, filters.priority));
  }

  if (filters.assignedTo === "unassigned") {
    conditions.push(isNull(institutions.assignedToUserId));
  } else if (filters.assignedTo === "me") {
    conditions.push(eq(institutions.assignedToUserId, actor.id));
  } else if (
    filters.assignedTo &&
    z.string().uuid().safeParse(filters.assignedTo).success
  ) {
    conditions.push(eq(institutions.assignedToUserId, filters.assignedTo));
  }

  if (filters.hasDeal === "true") {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM sales_records sr WHERE sr.institution_id = ${institutions.id} AND sr.is_active = true AND sr.deleted_at IS NULL)`
    );
  } else if (filters.hasDeal === "false") {
    conditions.push(
      sql`NOT EXISTS (SELECT 1 FROM sales_records sr WHERE sr.institution_id = ${institutions.id} AND sr.is_active = true AND sr.deleted_at IS NULL)`
    );
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.pageSize;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(institutions)
      .where(whereClause),
    db
      .select({
        id: institutions.id,
        eiin: institutions.eiin,
        name: institutions.name,
        nameBn: institutions.nameBn,
        instituteType: institutions.instituteType,
        educationLevel: institutions.educationLevel,
        division: institutions.division,
        district: institutions.district,
        thana: institutions.thana,
        officialEmail: institutions.officialEmail,
        managementType: institutions.managementType,
        isMpo: institutions.isMpo,
        areaStatus: institutions.areaStatus,
        priority: institutions.priority,
        assignedToUserId: institutions.assignedToUserId,
        assignedToName: users.name,
        assignedTeamId: institutions.assignedTeamId,
        assignedTeamName: teams.name,
        activeDealId: salesRecords.id,
        currentStage: salesRecords.currentStage,
        saleStatus: salesRecords.saleStatus,
        lastContactedAt: salesRecords.lastContactedAt,
        nextFollowUpAt: salesRecords.nextFollowUpAt,
      })
      .from(institutions)
      .leftJoin(users, eq(users.id, institutions.assignedToUserId))
      .leftJoin(teams, eq(teams.id, institutions.assignedTeamId))
      .leftJoin(
        salesRecords,
        and(
          eq(salesRecords.institutionId, institutions.id),
          eq(salesRecords.isActive, true),
          isNull(salesRecords.deletedAt)
        )
      )
      .where(whereClause)
      .orderBy(asc(institutions.name), asc(institutions.eiin))
      .limit(filters.pageSize)
      .offset(offset),
  ]);

  const totalCount = countRows[0]?.count ?? 0;
  const instIds = rows.map((r) => r.id);

  const primaryContactsMap = new Map<
    string,
    { fullName: string; rawPhone: string | null; rawWhatsapp: string | null }
  >();
  const primaryLocMap = new Map<
    string,
    { latitude: number | null; longitude: number | null; verifiedMapUrl: string | null }
  >();

  if (instIds.length > 0) {
    const [contactRows, locRows] = await Promise.all([
      db
        .select({
          institutionId: institutionContacts.institutionId,
          fullName: institutionContacts.fullName,
          rawPhone: institutionContacts.normalizedPhone,
          rawWhatsapp: institutionContacts.normalizedWhatsapp,
          fallbackPhone: institutionContacts.rawPhone,
          fallbackWhatsapp: institutionContacts.rawWhatsapp,
          isPrimary: institutionContacts.isPrimary,
        })
        .from(institutionContacts)
        .where(
          and(
            inArray(institutionContacts.institutionId, instIds),
            isNull(institutionContacts.deletedAt)
          )
        )
        .orderBy(desc(institutionContacts.isPrimary)),
      db
        .select({
          institutionId: institutionLocations.institutionId,
          latitude: institutionLocations.latitude,
          longitude: institutionLocations.longitude,
          verifiedMapUrl: institutionLocations.verifiedMapUrl,
        })
        .from(institutionLocations)
        .where(
          and(
            inArray(institutionLocations.institutionId, instIds),
            eq(institutionLocations.isPrimary, true),
            isNull(institutionLocations.deletedAt)
          )
        ),
    ]);

    for (const c of contactRows) {
      if (!primaryContactsMap.has(c.institutionId)) {
        primaryContactsMap.set(c.institutionId, {
          fullName: c.fullName,
          rawPhone: c.rawPhone ?? c.fallbackPhone,
          rawWhatsapp: c.rawWhatsapp ?? c.fallbackWhatsapp,
        });
      }
    }
    for (const l of locRows) {
      primaryLocMap.set(l.institutionId, l);
    }
  }

  return {
    items: rows.map((r) => {
      const contact = primaryContactsMap.get(r.id) ?? null;
      const loc = primaryLocMap.get(r.id) ?? null;
      return {
        ...r,
        primaryContact: contact,
        mapUrl: buildInstitutionMapLink({
          name: r.name,
          thana: r.thana,
          district: r.district,
          latitude: loc?.latitude,
          longitude: loc?.longitude,
          verifiedMapUrl: loc?.verifiedMapUrl,
        }),
      };
    }),
    totalCount,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / filters.pageSize)),
    divisions: geoOptions.divisions,
    districts: geoOptions.districts,
    thanas: geoOptions.thanas,
  };
}

export async function getInstitutionGeoOptions(
  actor: AuthenticatedUser,
  params: { division?: string; district?: string }
) {
  assertPermission(actor, "institutions.view");
  return getCachedGeoOptions(params);
}

export interface InstitutionDirectoryStats {
  totalInstitutions: number;
  totalDistricts: number;
  totalThanas: number;
  byType: Array<{ instituteType: string; count: number }>;
  byDivision: Array<{ division: string; count: number }>;
  byMpo: Array<{ isMpo: string; count: number }>;
  byAreaStatus: Array<{ areaStatus: string; count: number }>;
  byManagement: Array<{ managementType: string; count: number }>;
  crmSummary: {
    activeDeals: number;
    wonDeals: number;
    pendingFollowups: number;
    totalVouchers: number;
  };
}

export async function getInstitutionDirectoryStats(): Promise<InstitutionDirectoryStats> {
  if (
    isReadCacheEnabled() &&
    directoryStatsCache &&
    directoryStatsCache.expiresAt > Date.now()
  ) {
    return directoryStatsCache.value;
  }

  const db = getDb();

  const [
    totalsRows,
    byTypeRows,
    byDivisionRows,
    byMpoRows,
    byAreaRows,
    byMgmtRows,
    crmRows,
  ] = await Promise.all([
    db
      .select({
        totalInstitutions: sql<number>`count(*)::int`,
        totalDistricts: sql<number>`count(distinct ${institutions.district})::int`,
        totalThanas: sql<number>`count(distinct ${institutions.thana})::int`,
      })
      .from(institutions)
      .where(isNull(institutions.deletedAt)),
    db
      .select({
        instituteType: institutions.instituteType,
        count: sql<number>`count(*)::int`,
      })
      .from(institutions)
      .where(isNull(institutions.deletedAt))
      .groupBy(institutions.instituteType)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        division: institutions.division,
        count: sql<number>`count(*)::int`,
      })
      .from(institutions)
      .where(isNull(institutions.deletedAt))
      .groupBy(institutions.division)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        isMpo: institutions.isMpo,
        count: sql<number>`count(*)::int`,
      })
      .from(institutions)
      .where(isNull(institutions.deletedAt))
      .groupBy(institutions.isMpo)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        areaStatus: sql<string>`coalesce(${institutions.areaStatus}, 'OTHER')`,
        count: sql<number>`count(*)::int`,
      })
      .from(institutions)
      .where(isNull(institutions.deletedAt))
      .groupBy(sql`coalesce(${institutions.areaStatus}, 'OTHER')`)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        managementType: sql<string>`coalesce(${institutions.managementType}, 'OTHER')`,
        count: sql<number>`count(*)::int`,
      })
      .from(institutions)
      .where(isNull(institutions.deletedAt))
      .groupBy(sql`coalesce(${institutions.managementType}, 'OTHER')`)
      .orderBy(desc(sql`count(*)`)),
    db.execute<{
      active_deals: number;
      won_deals: number;
      pending_followups: number;
      total_vouchers: number;
    }>(sql`
      SELECT
        (SELECT count(*)::int FROM sales_records WHERE is_active = true AND deleted_at IS NULL) AS active_deals,
        (SELECT count(*)::int FROM sales_records WHERE sale_status = 'WON' AND deleted_at IS NULL) AS won_deals,
        (SELECT count(*)::int FROM action_plans WHERE task_status = 'PENDING' AND deleted_at IS NULL) AS pending_followups,
        (SELECT count(*)::int FROM vouchers WHERE approval_status <> 'VOID') AS total_vouchers
    `),
  ]);

  const totals = totalsRows[0];
  const crm = crmRows.rows[0];

  const result: InstitutionDirectoryStats = {
    totalInstitutions: totals?.totalInstitutions ?? 0,
    totalDistricts: totals?.totalDistricts ?? 0,
    totalThanas: totals?.totalThanas ?? 0,
    byType: byTypeRows,
    byDivision: byDivisionRows,
    byMpo: byMpoRows,
    byAreaStatus: byAreaRows,
    byManagement: byMgmtRows,
    crmSummary: {
      activeDeals: crm?.active_deals ?? 0,
      wonDeals: crm?.won_deals ?? 0,
      pendingFollowups: crm?.pending_followups ?? 0,
      totalVouchers: crm?.total_vouchers ?? 0,
    },
  };

  if (isReadCacheEnabled()) {
    directoryStatsCache = {
      expiresAt: Date.now() + STATS_CACHE_TTL_MS,
      value: result,
    };
  }

  return result;
}

export async function getInstitutionDetail(
  actor: AuthenticatedUser,
  institutionId: string
) {
  assertPermission(actor, "institutions.view");

  const db = getDb();
  const [instRow] = await db
    .select({
      institution: institutions,
      assignedToName: users.name,
      assignedToEmail: users.email,
      assignedTeamName: teams.name,
    })
    .from(institutions)
    .leftJoin(users, eq(users.id, institutions.assignedToUserId))
    .leftJoin(teams, eq(teams.id, institutions.assignedTeamId))
    .where(
      and(eq(institutions.id, institutionId), isNull(institutions.deletedAt))
    )
    .limit(1);

  if (!instRow) {
    throw new NotFoundError("Institution not found");
  }

  const cutoff = getDhakaTodayStart();

  const [
    contactsList,
    locationsList,
    sourceHistory,
    salesList,
    activitiesList,
    plansList,
    stageHistoryList,
    vouchersList,
    paymentsList,
  ] = await Promise.all([
    db
      .select()
      .from(institutionContacts)
      .where(
        and(
          eq(institutionContacts.institutionId, institutionId),
          isNull(institutionContacts.deletedAt)
        )
      )
      .orderBy(desc(institutionContacts.isPrimary), desc(institutionContacts.createdAt)),
    db
      .select()
      .from(institutionLocations)
      .where(
        and(
          eq(institutionLocations.institutionId, institutionId),
          isNull(institutionLocations.deletedAt)
        )
      )
      .orderBy(desc(institutionLocations.isPrimary)),
    db
      .select()
      .from(institutionSourceRecords)
      .where(eq(institutionSourceRecords.institutionId, institutionId))
      .orderBy(desc(institutionSourceRecords.importedAt))
      .limit(5),
    db
      .select({
        deal: salesRecords,
        ownerName: users.name,
      })
      .from(salesRecords)
      .leftJoin(users, eq(users.id, salesRecords.assignedToUserId))
      .where(
        and(
          eq(salesRecords.institutionId, institutionId),
          isNull(salesRecords.deletedAt)
        )
      )
      .orderBy(desc(salesRecords.isActive), desc(salesRecords.createdAt)),
    db
      .select({
        activity: followupActivities,
        performedByName: users.name,
        contactFullName: institutionContacts.fullName,
      })
      .from(followupActivities)
      .leftJoin(users, eq(users.id, followupActivities.performedByUserId))
      .leftJoin(
        institutionContacts,
        eq(institutionContacts.id, followupActivities.contactId)
      )
      .where(eq(followupActivities.institutionId, institutionId))
      .orderBy(desc(followupActivities.activityAt))
      .limit(100),
    db
      .select({
        plan: actionPlans,
        assigneeName: users.name,
      })
      .from(actionPlans)
      .leftJoin(users, eq(users.id, actionPlans.assignedToUserId))
      .where(
        and(
          eq(actionPlans.institutionId, institutionId),
          isNull(actionPlans.deletedAt)
        )
      )
      .orderBy(asc(actionPlans.dueDate))
      .limit(50),
    db
      .select({
        history: salesStageHistory,
        changedByName: users.name,
      })
      .from(salesStageHistory)
      .leftJoin(users, eq(users.id, salesStageHistory.changedByUserId))
      .where(eq(salesStageHistory.institutionId, institutionId))
      .orderBy(desc(salesStageHistory.createdAt))
      .limit(50),
    db
      .select()
      .from(vouchers)
      .where(eq(vouchers.institutionId, institutionId))
      .orderBy(desc(vouchers.createdAt)),
    db
      .select()
      .from(voucherPayments)
      .where(eq(voucherPayments.institutionId, institutionId))
      .orderBy(desc(voucherPayments.paidAt)),
  ]);

  const primaryLoc = locationsList[0] ?? null;

  return {
    institution: {
      ...instRow.institution,
      assignedToName: instRow.assignedToName,
      assignedToEmail: instRow.assignedToEmail,
      assignedTeamName: instRow.assignedTeamName,
      mapUrl: buildInstitutionMapLink({
        name: instRow.institution.name,
        thana: instRow.institution.thana,
        district: instRow.institution.district,
        latitude: primaryLoc?.latitude,
        longitude: primaryLoc?.longitude,
        verifiedMapUrl: primaryLoc?.verifiedMapUrl,
      }),
    },
    contacts: contactsList,
    locations: locationsList,
    sourceRecords: sourceHistory,
    activeDeal: salesList.find((s) => s.deal.isActive) ?? null,
    salesHistory: salesList,
    activities: activitiesList.map((row) => ({
      ...row.activity,
      performedByName: row.performedByName ?? "System",
      resolvedContactName:
        row.contactFullName ?? row.activity.contactPersonName ?? null,
    })),
    actionPlans: plansList.map((row) => ({
      ...row.plan,
      assigneeName: row.assigneeName ?? "Unknown",
      derivedStatus: deriveTaskStatus(row.plan.taskStatus, row.plan.dueDate, cutoff),
    })),
    stageHistory: stageHistoryList.map((row) => ({
      ...row.history,
      changedByName: row.changedByName ?? "System",
    })),
    vouchers: vouchersList,
    payments: paymentsList,
  };
}

export async function createManualInstitution(
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  assertPermission(actor, "institutions.create");
  const parsed = createInstitutionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid institution payload"
    );
  }

  const data = parsed.data;
  const db = getDb();

  const [existing] = await db
    .select({ id: institutions.id })
    .from(institutions)
    .where(eq(institutions.eiin, data.eiin))
    .limit(1);

  if (existing) {
    throw new ConflictError(`Institution with EIIN ${data.eiin} already exists`);
  }

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(institutions)
      .values({
        eiin: data.eiin,
        name: data.name,
        nameBn: data.nameBn?.trim() || null,
        instituteType: data.instituteType,
        rawInstituteType: data.instituteType,
        educationLevel: data.educationLevel,
        division: data.division,
        district: data.district,
        thana: data.thana,
        postOffice: data.postOffice?.trim() || null,
        officialEmail: data.officialEmail?.trim() || null,
        managementType: data.managementType?.trim() || null,
        isMpo: data.isMpo,
        priority: data.priority ?? null,
        crmNotes: data.crmNotes?.trim() || null,
      })
      .returning();

    if (!row) {
      throw new Error("Failed to create institution");
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "INSTITUTION_CREATED_MANUAL",
        entityType: "institution",
        entityId: row.id,
        afterData: { eiin: row.eiin, name: row.name },
      },
      tx
    );

    return row;
  });

  invalidateInstitutionCaches();
  return created;
}

export async function updateInstitutionCrmMeta(
  actor: AuthenticatedUser,
  institutionId: string,
  rawInput: unknown
) {
  assertPermission(actor, "institutions.update");
  const parsed = updateInstitutionCrmSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid CRM metadata payload"
    );
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(institutions)
    .where(
      and(eq(institutions.id, institutionId), isNull(institutions.deletedAt))
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Institution not found");
  }

  const data = parsed.data;
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(institutions)
      .set({
        nameBn:
          data.nameBn !== undefined
            ? data.nameBn?.trim() || null
            : existing.nameBn,
        priority:
          data.priority !== undefined ? data.priority : existing.priority,
        crmNotes:
          data.crmNotes !== undefined
            ? data.crmNotes?.trim() || null
            : existing.crmNotes,
      })
      .where(eq(institutions.id, institutionId))
      .returning();

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "INSTITUTION_CRM_UPDATED",
        entityType: "institution",
        entityId: institutionId,
        beforeData: {
          priority: existing.priority,
          nameBn: existing.nameBn,
          crmNotes: existing.crmNotes,
        },
        afterData: updated
          ? {
              priority: updated.priority,
              nameBn: updated.nameBn,
              crmNotes: updated.crmNotes,
            }
          : null,
      },
      tx
    );

    return updated;
  });
}

export async function assignInstitution(
  actor: AuthenticatedUser,
  institutionId: string,
  rawInput: unknown
) {
  assertPermission(actor, "institutions.assign");
  const parsed = assignInstitutionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid assignment payload"
    );
  }

  const data = parsed.data;
  const db = getDb();

  const [existing] = await db
    .select()
    .from(institutions)
    .where(
      and(eq(institutions.id, institutionId), isNull(institutions.deletedAt))
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Institution not found");
  }

  let targetUserName: string | null = null;
  if (data.assignedToUserId) {
    const [targetUser] = await db
      .select({ id: users.id, name: users.name, isActive: users.isActive })
      .from(users)
      .where(
        and(eq(users.id, data.assignedToUserId), isNull(users.deletedAt))
      )
      .limit(1);

    if (!targetUser || !targetUser.isActive) {
      throw new ValidationError("Assigned salesperson must be an active user");
    }
    targetUserName = targetUser.name;
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(institutions)
      .set({
        assignedToUserId: data.assignedToUserId,
        assignedTeamId: data.assignedTeamId ?? null,
      })
      .where(eq(institutions.id, institutionId))
      .returning();

    if (data.syncActiveDeal) {
      await tx
        .update(salesRecords)
        .set({
          assignedToUserId: data.assignedToUserId,
          assignedTeamId: data.assignedTeamId ?? null,
        })
        .where(
          and(
            eq(salesRecords.institutionId, institutionId),
            eq(salesRecords.isActive, true),
            isNull(salesRecords.deletedAt)
          )
        );
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action:
          existing.assignedToUserId &&
          existing.assignedToUserId !== data.assignedToUserId
            ? "INSTITUTION_REASSIGNED"
            : "INSTITUTION_ASSIGNED",
        entityType: "institution",
        entityId: institutionId,
        beforeData: {
          assignedToUserId: existing.assignedToUserId,
          assignedTeamId: existing.assignedTeamId,
        },
        afterData: {
          assignedToUserId: data.assignedToUserId,
          assignedTeamId: data.assignedTeamId ?? null,
        },
        metadata: {
          reason: data.reason ?? null,
          targetUserName,
        },
      },
      tx
    );

    if (data.assignedToUserId && data.assignedToUserId !== existing.assignedToUserId) {
      await tx.insert(notifications).values({
        userId: data.assignedToUserId,
        institutionId,
        type: "INSTITUTION_REASSIGNED",
        titleEn: `Institution assigned: ${existing.name}`,
        titleBn: `প্রতিষ্ঠান নির্ধারিত হয়েছে: ${existing.nameBn ?? existing.name}`,
        bodyEn: `EIIN ${existing.eiin} (${existing.thana}, ${existing.district}) has been assigned to you by ${actor.name}.`,
        bodyBn: `EIIN ${existing.eiin} (${existing.thana}, ${existing.district}) আপনার দায়িত্বে অর্পণ করেছেন ${actor.name}।`,
        actionUrl: `/institutions/${institutionId}`,
      });
    }

    return updated;
  });
}
