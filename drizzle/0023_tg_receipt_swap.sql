ALTER TABLE "tg_orders" ADD COLUMN "swap_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tg_orders" ADD COLUMN "messages" jsonb DEFAULT '[]'::jsonb NOT NULL;