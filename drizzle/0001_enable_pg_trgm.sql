CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
ALTER TYPE "public"."priority_level" RENAME VALUE 'CRITICAL' TO 'VERY_IMPORTANT';
--> statement-breakpoint
ALTER TYPE "public"."voucher_approval_status" ADD VALUE IF NOT EXISTS 'VOID';
