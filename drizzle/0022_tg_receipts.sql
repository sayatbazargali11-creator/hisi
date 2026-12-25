CREATE TABLE "tg_staff" (
	"tg_user" bigint PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tg_orders" ADD COLUMN "file_id" text;--> statement-breakpoint
ALTER TABLE "tg_orders" ADD COLUMN "file_key" text;--> statement-breakpoint
ALTER TABLE "tg_orders" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "tg_orders" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tg_staff" ADD CONSTRAINT "tg_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tg_orders" ADD CONSTRAINT "tg_orders_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tg_orders_wait_key" ON "tg_orders" USING btree ("tg_user","phone") WHERE "tg_orders"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "tg_orders_file_idx" ON "tg_orders" USING btree ("file_key");