import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import { verifyPassword } from "@/lib/auth/password";
import { checkRateLimit, consumeRateLimit, resetRateLimit } from "@/lib/auth/rate-limit";

export const credentialsSchema = z.object({
  email: z.string().trim().email().max(255).toLowerCase(),
  password: z.string().min(1).max(128),
});

export interface AuthenticatedCredentialPayload {
  id: string;
  name: string;
  email: string;
  image: string | null;
  sessionVersion: number;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export async function authenticateWithCredentials(input: {
  email: unknown;
  password: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<AuthenticatedCredentialPayload | null> {
  const parsed = credentialsSchema.safeParse({
    email: input.email,
    password: input.password,
  });

  if (!parsed.success) {
    return null;
  }

  const email = parsed.data.email;
  const ip = input.ipAddress?.trim() || "unknown";

  // Check IP & email rate limits without throwing uncaught errors inside Auth.js authorize
  const [ipCheck, emailCheck] = await Promise.all([
    checkRateLimit("login_ip", ip, 25, RATE_LIMIT_WINDOW_MS),
    checkRateLimit("login_email", email, 10, RATE_LIMIT_WINDOW_MS),
  ]);

  if (!ipCheck.allowed || !emailCheck.allowed) {
    await recordAuditLog({
      actorUserId: null,
      action: "AUTH_LOGIN_RATE_LIMITED",
      entityType: "auth",
      entityId: email,
      metadata: { ip, userAgent: input.userAgent ?? null },
    });
    return null;
  }

  const db = getDb();
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);

  if (!user) {
    await Promise.all([
      consumeRateLimit({
        scope: "login_ip",
        identifier: ip,
        maxAttempts: 25,
        windowMs: RATE_LIMIT_WINDOW_MS,
        blockDurationMs: LOCKOUT_DURATION_MS,
      }),
      consumeRateLimit({
        scope: "login_email",
        identifier: email,
        maxAttempts: 10,
        windowMs: RATE_LIMIT_WINDOW_MS,
        blockDurationMs: LOCKOUT_DURATION_MS,
      }),
      recordAuditLog({
        actorUserId: null,
        action: "AUTH_LOGIN_FAILURE",
        entityType: "user",
        entityId: email,
        metadata: { reason: "unknown_email", ip, userAgent: input.userAgent ?? null },
      }),
    ]);
    return null;
  }

  const now = new Date();
  if (!user.isActive) {
    await recordAuditLog({
      actorUserId: user.id,
      action: "AUTH_LOGIN_FAILURE",
      entityType: "user",
      entityId: user.id,
      metadata: { reason: "account_inactive", ip, userAgent: input.userAgent ?? null },
    });
    return null;
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
    await recordAuditLog({
      actorUserId: user.id,
      action: "AUTH_LOGIN_FAILURE",
      entityType: "user",
      entityId: user.id,
      metadata: {
        reason: "account_locked",
        lockedUntil: user.lockedUntil.toISOString(),
        ip,
        userAgent: input.userAgent ?? null,
      },
    });
    return null;
  }

  const passwordValid = await verifyPassword(
    parsed.data.password,
    user.passwordHash
  );

  if (!passwordValid) {
    const nextFailures = user.failedLoginAttempts + 1;
    const nextLockedUntil =
      nextFailures >= MAX_FAILED_ATTEMPTS
        ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
        : null;

    await Promise.all([
      db
        .update(users)
        .set({
          failedLoginAttempts: nextFailures,
          lockedUntil: nextLockedUntil,
        })
        .where(eq(users.id, user.id)),
      consumeRateLimit({
        scope: "login_ip",
        identifier: ip,
        maxAttempts: 25,
        windowMs: RATE_LIMIT_WINDOW_MS,
        blockDurationMs: LOCKOUT_DURATION_MS,
      }),
      consumeRateLimit({
        scope: "login_email",
        identifier: email,
        maxAttempts: 10,
        windowMs: RATE_LIMIT_WINDOW_MS,
        blockDurationMs: LOCKOUT_DURATION_MS,
      }),
      recordAuditLog({
        actorUserId: user.id,
        action: "AUTH_LOGIN_FAILURE",
        entityType: "user",
        entityId: user.id,
        metadata: {
          reason: "invalid_password",
          failedLoginAttempts: nextFailures,
          lockedUntil: nextLockedUntil?.toISOString() ?? null,
          ip,
          userAgent: input.userAgent ?? null,
        },
      }),
    ]);

    return null;
  }

  await Promise.all([
    db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      })
      .where(eq(users.id, user.id)),
    resetRateLimit("login_email", email),
    recordAuditLog({
      actorUserId: user.id,
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "user",
      entityId: user.id,
      metadata: { ip, userAgent: input.userAgent ?? null },
    }),
  ]);

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    sessionVersion: user.sessionVersion,
  };
}
