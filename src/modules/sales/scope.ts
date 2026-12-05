import { and, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { salesRecords, teamMembers, teams } from "@/db/schema";
import { ForbiddenError } from "@/lib/auth/errors";
import { hasRole, type AuthenticatedUser } from "@/lib/auth/guards";

/**
 * Actors holding governance, management, finance, or global viewer roles can view
 * across teams. Sales Executives are scoped strictly to deals assigned to them
 * directly or belonging to a team they lead/belong to.
 */
export function hasGlobalSalesVisibility(actor: AuthenticatedUser): boolean {
  return (
    hasRole(actor, "super_admin") ||
    hasRole(actor, "admin") ||
    hasRole(actor, "sales_manager") ||
    hasRole(actor, "finance") ||
    hasRole(actor, "viewer")
  );
}

export function canReassignSalesDeals(actor: AuthenticatedUser): boolean {
  return (
    actor.permissions.includes("institutions.assign") ||
    hasRole(actor, "super_admin") ||
    hasRole(actor, "admin") ||
    hasRole(actor, "sales_manager")
  );
}

export async function getActorTeamIds(userId: string): Promise<string[]> {
  const db = getDb();
  const [memberRows, ledRows] = await Promise.all([
    db
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.userId, userId), isNull(teams.deletedAt))),
    db
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.leadUserId, userId), isNull(teams.deletedAt))),
  ]);

  return [...new Set([...memberRows.map((r) => r.teamId), ...ledRows.map((r) => r.id)])];
}

export async function buildSalesScopeFilter(
  actor: AuthenticatedUser
): Promise<SQL | undefined> {
  if (hasGlobalSalesVisibility(actor)) {
    return undefined;
  }

  const teamIds = await getActorTeamIds(actor.id);
  if (teamIds.length === 0) {
    return eq(salesRecords.assignedToUserId, actor.id);
  }

  return or(
    eq(salesRecords.assignedToUserId, actor.id),
    inArray(salesRecords.assignedTeamId, teamIds)
  );
}

export async function assertCanAccessSalesDeal(
  actor: AuthenticatedUser,
  deal: { assignedToUserId: string | null; assignedTeamId: string | null }
): Promise<void> {
  if (hasGlobalSalesVisibility(actor)) {
    return;
  }

  if (deal.assignedToUserId === actor.id) {
    return;
  }

  if (deal.assignedTeamId) {
    const teamIds = await getActorTeamIds(actor.id);
    if (teamIds.includes(deal.assignedTeamId)) {
      return;
    }
  }

  throw new ForbiddenError(
    "You are not assigned to this institution's sales record or team"
  );
}
