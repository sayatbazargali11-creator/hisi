CREATE TABLE "ubt_certificates" (
	"code" text PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"attempt" integer NOT NULL,
	"rows" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ubt_certificates" ADD CONSTRAINT "ubt_certificates_session_id_game_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."game_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_certificates" ADD CONSTRAINT "ubt_certificates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ubt_certificates_session_key" ON "ubt_certificates" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "ubt_certificates_user_idx" ON "ubt_certificates" USING btree ("user_id");