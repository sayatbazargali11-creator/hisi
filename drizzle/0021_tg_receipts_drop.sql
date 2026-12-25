DROP INDEX "tg_orders_provider_key";--> statement-breakpoint
DROP INDEX "tg_orders_open_key";--> statement-breakpoint
ALTER TABLE "tg_orders" ALTER COLUMN "status" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "tg_orders" DROP COLUMN "test";--> statement-breakpoint
ALTER TABLE "tg_orders" DROP COLUMN "provider_id";--> statement-breakpoint
ALTER TABLE "tg_orders" DROP COLUMN "url";--> statement-breakpoint
ALTER TABLE "tg_orders" DROP COLUMN "expires_at";--> statement-breakpoint
ALTER TABLE "tg_orders" DROP COLUMN "paid_at";