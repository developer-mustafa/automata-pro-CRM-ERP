import { and, asc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { teams, users } from "@/db/schema";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAuth();
    const db = getDb();

    const [activeUsers, activeTeams] = await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
        })
        .from(users)
        .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
        .orderBy(asc(users.name)),
      db
        .select({
          id: teams.id,
          name: teams.name,
        })
        .from(teams)
        .where(and(eq(teams.isActive, true), isNull(teams.deletedAt)))
        .orderBy(asc(teams.name)),
    ]);

    return NextResponse.json({ users: activeUsers, teams: activeTeams });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
