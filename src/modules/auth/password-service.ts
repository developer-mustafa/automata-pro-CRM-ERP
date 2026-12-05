import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { passwordResetTokens, sessions, users } from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/auth/errors";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  strongPasswordSchema,
  verifyPassword,
} from "@/lib/auth/password";
import { enforceRateLimit } from "@/lib/auth/rate-limit";

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255).toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20).max(256),
  newPassword: strongPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: strongPasswordSchema,
});

export interface PasswordResetDelivery {
  sendResetEmail(params: {
    toEmail: string;
    toName: string;
    resetUrl: string;
    expiresAt: Date;
  }): Promise<void>;
}

const defaultEmailDelivery: PasswordResetDelivery = {
  async sendResetEmail({ toEmail, expiresAt }) {
    // Do not expose tokens in production logs or API responses; integrate SMTP/Resend here when keys are configured.
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[Password Reset Dispatched] recipient=${toEmail} expiresAt=${expiresAt.toISOString()}`
      );
    }
  },
};

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_RATE_WINDOW_MS = 15 * 60 * 1000;

export async function requestPasswordReset(
  input: { email: string; ipAddress?: string | null; origin?: string },
  delivery: PasswordResetDelivery = defaultEmailDelivery
): Promise<{ ok: true }> {
  const parsed = forgotPasswordSchema.safeParse({ email: input.email });
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Valid email is required"
    );
  }

  const email = parsed.data.email;
  const ip = input.ipAddress?.trim() || "unknown";

  await Promise.all([
    enforceRateLimit({
      scope: "forgot_password_ip",
      identifier: ip,
      maxAttempts: 10,
      windowMs: RESET_RATE_WINDOW_MS,
      blockDurationMs: RESET_RATE_WINDOW_MS,
    }),
    enforceRateLimit({
      scope: "forgot_password_email",
      identifier: email,
      maxAttempts: 5,
      windowMs: RESET_RATE_WINDOW_MS,
      blockDurationMs: RESET_RATE_WINDOW_MS,
    }),
  ]);

  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isActive: users.isActive,
    })
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);

  if (!user || !user.isActive) {
    // Return uniform response to prevent user enumeration
    return { ok: true };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await db.transaction(async (tx) => {
    await tx.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
      requestedIp: ip,
    });

    await recordAuditLog(
      {
        actorUserId: user.id,
        action: "AUTH_PASSWORD_RESET_REQUESTED",
        entityType: "user",
        entityId: user.id,
        metadata: { ip },
      },
      tx
    );
  });

  const baseOrigin =
    input.origin || process.env.AUTH_URL || "http://localhost:3000";
  const resetUrl = `${baseOrigin.replace(/\/+$/, "")}/reset-password?token=${encodeURIComponent(rawToken)}`;

  await delivery.sendResetEmail({
    toEmail: user.email,
    toName: user.name,
    resetUrl,
    expiresAt,
  });

  return { ok: true };
}

export async function completePasswordReset(input: {
  token: string;
  newPassword: string;
  ipAddress?: string | null;
}): Promise<{ userId: string }> {
  const parsed = resetPasswordSchema.safeParse({
    token: input.token,
    newPassword: input.newPassword,
  });
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid reset token or weak password"
    );
  }

  const ip = input.ipAddress?.trim() || "unknown";
  await enforceRateLimit({
    scope: "reset_password_ip",
    identifier: ip,
    maxAttempts: 10,
    windowMs: RESET_RATE_WINDOW_MS,
    blockDurationMs: RESET_RATE_WINDOW_MS,
  });

  const db = getDb();
  const tokenHash = hashOpaqueToken(parsed.data.token);
  const now = new Date();
  const newPasswordHash = await hashPassword(parsed.data.newPassword);

  return db.transaction(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now)
        )
      )
      .limit(1);

    if (!tokenRow) {
      throw new ValidationError("Reset token is invalid or has expired");
    }

    const [claimed] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(passwordResetTokens.id, tokenRow.id),
          isNull(passwordResetTokens.usedAt)
        )
      )
      .returning({ id: passwordResetTokens.id });

    if (!claimed) {
      throw new ValidationError("Reset token has already been used");
    }

    const [updatedUser] = await tx
      .update(users)
      .set({
        passwordHash: newPasswordHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(and(eq(users.id, tokenRow.userId), isNull(users.deletedAt)))
      .returning({ id: users.id, isActive: users.isActive });

    if (!updatedUser || !updatedUser.isActive) {
      throw new NotFoundError("Account is inactive or unavailable");
    }

    await tx.delete(sessions).where(eq(sessions.userId, updatedUser.id));

    await recordAuditLog(
      {
        actorUserId: updatedUser.id,
        action: "AUTH_PASSWORD_RESET_COMPLETED",
        entityType: "user",
        entityId: updatedUser.id,
        metadata: { ip },
      },
      tx
    );

    return { userId: updatedUser.id };
  });
}

export async function changeOwnPassword(input: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ newSessionVersion: number }> {
  const parsed = changePasswordSchema.safeParse({
    currentPassword: input.currentPassword,
    newPassword: input.newPassword,
  });
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid password payload"
    );
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    throw new ValidationError(
      "New password must differ from current password"
    );
  }

  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
    })
    .from(users)
    .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
    .limit(1);

  if (!user || !user.isActive) {
    throw new UnauthorizedError("Account is inactive or unavailable");
  }

  const valid = await verifyPassword(
    parsed.data.currentPassword,
    user.passwordHash
  );
  if (!valid) {
    await recordAuditLog({
      actorUserId: user.id,
      action: "AUTH_PASSWORD_CHANGE_FAILED",
      entityType: "user",
      entityId: user.id,
      metadata: { reason: "wrong_current_password" },
    });
    throw new ValidationError("Current password is incorrect");
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  const now = new Date();

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(users)
      .set({
        passwordHash: newHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
      .returning({ sessionVersion: users.sessionVersion });

    await tx.delete(sessions).where(eq(sessions.userId, user.id));

    await recordAuditLog(
      {
        actorUserId: user.id,
        action: "AUTH_PASSWORD_CHANGED",
        entityType: "user",
        entityId: user.id,
        metadata: { sessionInvalidated: true },
      },
      tx
    );

    return { newSessionVersion: updated?.sessionVersion ?? 1 };
  });
}
