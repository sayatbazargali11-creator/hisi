ALTER TABLE "pending_users" ADD COLUMN "consent" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "consent" jsonb;