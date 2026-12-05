import "dotenv/config";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, getPool } from "@/db";
import { roles, userRoles, users } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { recordAuditLog } from "@/lib/auth/audit";
import { hashPassword, strongPasswordSchema } from "@/lib/auth/password";

/**
 * Creates or updates the initial Super Admin user from environment variables
 * (`BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME`).
 * Never hardcodes credentials in source code.
 */
async function main() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || "Super Administrator";

  if (!email || !password) {
    console.error(
      "Usage: set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD in environment before running auth:bootstrap."
    );
    process.exit(1);
  }

  const passCheck = strongPasswordSchema.safeParse(password);
  if (!passCheck.success) {
    console.error(
      "BOOTSTRAP_ADMIN_PASSWORD failed strength policy:",
      passCheck.error.issues.map((i) => i.message).join("; ")
    );
    process.exit(1);
  }

  await seedDatabase();
  const db = getDb();
  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    const [superAdminRole] = await tx
      .select()
      .from(roles)
      .where(eq(roles.slug, "super_admin"))
      .limit(1);

    if (!superAdminRole) {
      throw new Error("super_admin role missing after seed");
    }

    const [existing] = await tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)))
      .limit(1);

    let userId: string;
    if (existing) {
      await tx
        .update(users)
        .set({
          name,
          passwordHash,
          isActive: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        })
        .where(eq(users.id, existing.id));
      userId = existing.id;
    } else {
      const [inserted] = await tx
        .insert(users)
        .values({
          name,
          email,
          passwordHash,
          isActive: true,
          preferredLocale: "en",
        })
        .returning({ id: users.id });
      userId = inserted!.id;
    }

    await tx
      .insert(userRoles)
      .values({ userId, roleId: superAdminRole.id })
      .onConflictDoNothing();

    await recordAuditLog(
      {
        actorUserId: userId,
        action: "AUTH_SUPER_ADMIN_BOOTSTRAPPED",
        entityType: "user",
        entityId: userId,
        afterData: { email, role: "super_admin" },
      },
      tx
    );

    console.log(`Bootstrapped super_admin user (${email}) with id ${userId}`);
  });

  await getPool().end();
}

main().catch(async (err) => {
  console.error("Bootstrap failed:", err);
  await getPool().end().catch(() => undefined);
  process.exit(1);
});
