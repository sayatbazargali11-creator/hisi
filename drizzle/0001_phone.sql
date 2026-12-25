CREATE TABLE "pending_users" (
	"ticket_hash" text PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"login" text NOT NULL,
	"password_hash" text NOT NULL,
	"nick" text NOT NULL,
	"grade" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
CREATE INDEX "pending_users_phone_idx" ON "pending_users" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "pending_users_expires_idx" ON "pending_users" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_key" ON "users" USING btree ("phone");