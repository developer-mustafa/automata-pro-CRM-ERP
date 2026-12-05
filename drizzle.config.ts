import "dotenv/config";
import { defineConfig } from "drizzle-kit";

/**
 * Use direct (non-pooled) Neon PostgreSQL connection for migrations.
 * Falls back to DATABASE_URL only for local non-Neon Postgres instances.
 */
const migrationUrl =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/automata_crm";

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema/index.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationUrl,
  },
  strict: true,
  verbose: true,
});
