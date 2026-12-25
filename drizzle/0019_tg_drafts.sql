CREATE TABLE "tg_drafts" (
	"tg_user" bigint PRIMARY KEY NOT NULL,
	"step" text NOT NULL,
	"full_name" text,
	"grade" text,
	"phone" text,
	"consent" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "tg_drafts_phone_idx" ON "tg_drafts" USING btree ("phone");