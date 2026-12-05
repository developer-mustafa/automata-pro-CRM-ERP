import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authRateLimits } from "@/db/schema";
import { RateLimitError } from "./errors";
import { hashOpaqueToken } from "./password";

export interface RateLimitRule {
  scope: string;
  identifier: string;
  maxAttempts: number;
  windowMs: number;
  blockDurationMs: number;
}

export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function checkRateLimit(
  scope: string,
  identifier: string,
  maxAttempts: number,
  windowMs: number
): Promise<RateLimitStatus> {
  const db = getDb();
  const identifierHash = hashOpaqueToken(`${scope}:${identifier.toLowerCase().trim()}`);
  const now = new Date();

  const [record] = await db
    .select()
    .from(authRateLimits)
    .where(
      and(
        eq(authRateLimits.scope, scope),
        eq(authRateLimits.identifierHash, identifierHash)
      )
    )
    .limit(1);

  if (!record) {
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }

  if (record.blockedUntil && record.blockedUntil.getTime() > now.getTime()) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((record.blockedUntil.getTime() - now.getTime()) / 1000)
    );
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  const windowExpired =
    record.windowStartedAt.getTime() + windowMs < now.getTime();
  if (windowExpired) {
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }

  const remaining = Math.max(0, maxAttempts - record.attemptCount);
  return {
    allowed: remaining > 0,
    remaining,
    retryAfterSeconds: 0,
  };
}

export async function consumeRateLimit(
  rule: RateLimitRule
): Promise<RateLimitStatus> {
  const db = getDb();
  const identifierHash = hashOpaqueToken(
    `${rule.scope}:${rule.identifier.toLowerCase().trim()}`
  );
  const now = new Date();
  const windowThreshold = new Date(now.getTime() - rule.windowMs);
  const blockUntilValue = new Date(now.getTime() + rule.blockDurationMs);

  const [updated] = await db
    .insert(authRateLimits)
    .values({
      scope: rule.scope,
      identifierHash,
      windowStartedAt: now,
      attemptCount: 1,
      blockedUntil: rule.maxAttempts < 1 ? blockUntilValue : null,
    })
    .onConflictDoUpdate({
      target: [authRateLimits.scope, authRateLimits.identifierHash],
      set: {
        attemptCount: sql`CASE
          WHEN ${authRateLimits.blockedUntil} IS NOT NULL AND ${authRateLimits.blockedUntil} > ${now} THEN ${authRateLimits.attemptCount}
          WHEN ${authRateLimits.windowStartedAt} < ${windowThreshold} OR (${authRateLimits.blockedUntil} IS NOT NULL AND ${authRateLimits.blockedUntil} <= ${now}) THEN 1
          ELSE ${authRateLimits.attemptCount} + 1
        END`,
        windowStartedAt: sql`CASE
          WHEN ${authRateLimits.blockedUntil} IS NOT NULL AND ${authRateLimits.blockedUntil} > ${now} THEN ${authRateLimits.windowStartedAt}
          WHEN ${authRateLimits.windowStartedAt} < ${windowThreshold} OR (${authRateLimits.blockedUntil} IS NOT NULL AND ${authRateLimits.blockedUntil} <= ${now}) THEN ${now}
          ELSE ${authRateLimits.windowStartedAt}
        END`,
        blockedUntil: sql`CASE
          WHEN ${authRateLimits.blockedUntil} IS NOT NULL AND ${authRateLimits.blockedUntil} > ${now} THEN ${authRateLimits.blockedUntil}
          WHEN (${authRateLimits.windowStartedAt} < ${windowThreshold} OR (${authRateLimits.blockedUntil} IS NOT NULL AND ${authRateLimits.blockedUntil} <= ${now})) THEN ${rule.maxAttempts < 1 ? blockUntilValue : null}
          WHEN ${authRateLimits.attemptCount} + 1 > ${rule.maxAttempts} THEN ${blockUntilValue}
          ELSE NULL
        END`,
        updatedAt: now,
      },
    })
    .returning();

  if (
    updated?.blockedUntil &&
    updated.blockedUntil.getTime() > now.getTime()
  ) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((updated.blockedUntil.getTime() - now.getTime()) / 1000)
    );
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  return {
    allowed: true,
    remaining: Math.max(0, rule.maxAttempts - (updated?.attemptCount ?? 1)),
    retryAfterSeconds: 0,
  };
}

export async function enforceRateLimit(rule: RateLimitRule): Promise<void> {
  const result = await consumeRateLimit(rule);
  if (!result.allowed) {
    throw new RateLimitError(result.retryAfterSeconds);
  }
}

export async function resetRateLimit(
  scope: string,
  identifier: string
): Promise<void> {
  const db = getDb();
  const identifierHash = hashOpaqueToken(`${scope}:${identifier.toLowerCase().trim()}`);
  await db
    .delete(authRateLimits)
    .where(
      and(
        eq(authRateLimits.scope, scope),
        eq(authRateLimits.identifierHash, identifierHash)
      )
    );
}
