ALTER TABLE "pending_users" ADD COLUMN "tg_user" bigint;--> statement-breakpoint
ALTER TABLE "pending_users" ADD COLUMN "verified" boolean DEFAULT false NOT NULL;