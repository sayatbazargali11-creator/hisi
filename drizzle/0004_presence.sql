CREATE TABLE "presence" (
	"id" text PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"seen_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "presence_seen_idx" ON "presence" USING btree ("seen_at");--> statement-breakpoint
CREATE INDEX "presence_ip_idx" ON "presence" USING btree ("ip","seen_at");