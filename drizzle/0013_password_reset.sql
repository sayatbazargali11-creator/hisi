CREATE TABLE "password_resets" (
	"ticket_hash" text PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"tg_user" bigint,
	"verified" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "password_resets_phone_idx" ON "password_resets" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "password_resets_expires_idx" ON "password_resets" USING btree ("expires_at");