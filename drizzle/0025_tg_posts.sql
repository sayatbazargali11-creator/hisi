CREATE TABLE "tg_contacts" (
	"tg_user" bigint PRIMARY KEY NOT NULL,
	"phone" text,
	"muted_at" timestamp with time zone,
	"blocked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tg_posts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"photo" text,
	"file_id" text,
	"has_photo" boolean DEFAULT false NOT NULL,
	"button" jsonb NOT NULL,
	"audience" text NOT NULL,
	"status" text DEFAULT 'sending' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"ok" integer DEFAULT 0 NOT NULL,
	"gone" integer DEFAULT 0 NOT NULL,
	"fail" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tg_sends" (
	"post_id" uuid NOT NULL,
	"tg_user" bigint NOT NULL,
	"status" text DEFAULT 'wait' NOT NULL,
	CONSTRAINT "tg_sends_post_id_tg_user_pk" PRIMARY KEY("post_id","tg_user")
);
--> statement-breakpoint
ALTER TABLE "tg_posts" ADD CONSTRAINT "tg_posts_by_users_id_fk" FOREIGN KEY ("by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tg_sends" ADD CONSTRAINT "tg_sends_post_id_tg_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."tg_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tg_sends" ADD CONSTRAINT "tg_sends_tg_user_tg_contacts_tg_user_fk" FOREIGN KEY ("tg_user") REFERENCES "public"."tg_contacts"("tg_user") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tg_contacts_phone_idx" ON "tg_contacts" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "tg_posts_created_idx" ON "tg_posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "tg_sends_status_idx" ON "tg_sends" USING btree ("post_id","status");--> statement-breakpoint
-- Бұған дейін ботта келісім беріп, тіркелгендер: олар менеджердің курс туралы хабарласуына келіскен
INSERT INTO "tg_contacts" ("tg_user", "phone", "created_at", "last_at") SELECT "tg_user", "phone", "created_at", "updated_at" FROM "tg_drafts" ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "tg_contacts" ("tg_user", "phone", "created_at", "last_at") SELECT DISTINCT ON ("tg_user") "tg_user", "phone", "created_at", "created_at" FROM "tg_orders" WHERE "phone" IS NOT NULL ORDER BY "tg_user", "created_at" DESC ON CONFLICT DO NOTHING;