import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type DbInstance = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as {
  __pgPool?: Pool;
  __drizzleDb?: DbInstance;
};

function normalizeConnectionString(rawUrl: string): string {
  // Neon URLs carry sslmode=require; pg recommends sslmode=verify-full to avoid libpq alias warnings.
  return rawUrl.replace("sslmode=require", "sslmode=verify-full");
}

export function getPooledDatabaseUrl(): string {
  const connectionString =
    process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL_POOLED or DATABASE_URL must be configured in .env."
    );
  }
  return normalizeConnectionString(connectionString);
}

export function getPool(): Pool {
  if (globalForDb.__pgPool) {
    return globalForDb.__pgPool;
  }

  const pool = new Pool({
    connectionString: getPooledDatabaseUrl(),
    max: 10,
    idleTimeoutMillis: 30_000,
  });

  // Prevent unhandled error crashes when Neon compute scales to zero and closes idle sockets.
  pool.on("error", (error: Error) => {
    console.error("[Neon Postgres Pool]", error.message);
  });

  attachDatabasePool(pool);
  globalForDb.__pgPool = pool;
  return pool;
}

/**
 * Returns the pooled node-postgres Drizzle client for application queries and transactions.
 * Migrations in drizzle.config.ts continue to use the direct (non-pooled) connection string.
 */
export function getDb(): DbInstance {
  if (globalForDb.__drizzleDb) {
    return globalForDb.__drizzleDb;
  }

  const db = drizzle(getPool(), { schema });
  globalForDb.__drizzleDb = db;
  return db;
}

export type Database = DbInstance;
export { schema };
