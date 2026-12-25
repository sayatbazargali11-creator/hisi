CREATE TABLE "tg_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tg_user" bigint NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"amount" integer NOT NULL,
	"test" boolean NOT NULL,
	"full_name" text,
	"grade" text,
	"phone" text,
	"consent" jsonb,
	"provider_id" text,
	"url" text,
	"expires_at" timestamp with time zone,
	"user_id" uuid,
	"paid_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tg_orders" ADD CONSTRAINT "tg_orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tg_orders_provider_key" ON "tg_orders" USING btree ("provider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tg_orders_open_key" ON "tg_orders" USING btree ("tg_user","phone","kind") WHERE "tg_orders"."status" in ('new', 'pending');--> statement-breakpoint
CREATE INDEX "tg_orders_status_idx" ON "tg_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "tg_orders_phone_idx" ON "tg_orders" USING btree ("phone");