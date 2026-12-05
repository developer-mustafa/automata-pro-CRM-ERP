import { createRealtime } from "@neon/realtime/server";
import { drizzleAdapter } from "@neon/realtime-drizzle";

export function getNeonDatabaseName(): string {
  const raw =
    process.env.DATABASE_URL_POOLED ??
    process.env.DATABASE_URL ??
    "postgresql://localhost/neondb";
  try {
    const parsed = new URL(raw);
    const dbName = parsed.pathname.replace(/^\/+/, "").trim();
    return dbName || "neondb";
  } catch {
    return "neondb";
  }
}

export function normalizeRealtimeWsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("https://")) {
    return `wss://${trimmed.slice("https://".length)}`;
  }
  if (trimmed.startsWith("http://")) {
    return `ws://${trimmed.slice("http://".length)}`;
  }
  return trimmed;
}

export function getPublicRealtimeUrl(): string | null {
  const raw =
    process.env.NEXT_PUBLIC_NEON_REALTIME_URL ??
    process.env.NEON_REALTIME_URL;
  if (!raw?.trim()) {
    return null;
  }
  return normalizeRealtimeWsUrl(raw);
}

export function isRealtimeConfigured(): boolean {
  return Boolean(
    process.env.NEON_REALTIME_SECRET?.trim() &&
      (process.env.NEON_REALTIME_URL?.trim() ||
        process.env.NEXT_PUBLIC_NEON_REALTIME_URL?.trim())
  );
}

function createSealServer(secret: string) {
  return createRealtime({
    secret,
    db: getNeonDatabaseName(),
    adapter: drizzleAdapter(),
    debugMode: process.env.NODE_ENV !== "production",
  });
}

export type NeonRealtimeSealServer = ReturnType<typeof createSealServer>;

const globalForRealtime = globalThis as unknown as {
  __neonRealtimeServer?: NeonRealtimeSealServer;
};

/**
 * Seal-only Realtime server instance (no WebSocket url option) used by
 * Next.js Server Components and Route Handlers to issue short-lived capabilities.
 */
export function getRealtimeServer(): NeonRealtimeSealServer {
  if (globalForRealtime.__neonRealtimeServer) {
    return globalForRealtime.__neonRealtimeServer;
  }

  const secret = process.env.NEON_REALTIME_SECRET?.trim();
  if (!secret) {
    throw new Error("NEON_REALTIME_SECRET is not configured in .env.");
  }

  const server = createSealServer(secret);
  globalForRealtime.__neonRealtimeServer = server;
  return server;
}

/**
 * Direct-subscription Realtime instance for server-side workers and end-to-end verification.
 */
export function createRealtimeDirectClient() {
  const secret = process.env.NEON_REALTIME_SECRET?.trim();
  const url = getPublicRealtimeUrl();
  if (!secret || !url) {
    throw new Error(
      "Both NEON_REALTIME_SECRET and NEON_REALTIME_URL must be configured."
    );
  }

  return createRealtime({
    secret,
    url,
    db: getNeonDatabaseName(),
    adapter: drizzleAdapter(),
    debugMode: process.env.NODE_ENV !== "production",
  });
}
