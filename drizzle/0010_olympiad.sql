CREATE TYPE "public"."olymp_status" AS ENUM('draft', 'review', 'published', 'final', 'cancelled');--> statement-breakpoint
CREATE TABLE "olymp_answers" (
	"olymp_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"value" jsonb NOT NULL,
	"at" bigint NOT NULL,
	CONSTRAINT "olymp_answers_olymp_id_user_id_n_pk" PRIMARY KEY("olymp_id","user_id","n")
);
--> statement-breakpoint
CREATE TABLE "olymp_entries" (
	"olymp_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"nick" text NOT NULL,
	"grade" text NOT NULL,
	"region" text,
	"seed" text NOT NULL,
	"device" text,
	"registered_at" bigint NOT NULL,
	"started_at" bigint,
	"submitted_at" bigint,
	"score" integer,
	"max" integer,
	"ms" integer,
	"answered" integer,
	"flags" integer DEFAULT 0 NOT NULL,
	"review" text DEFAULT 'none' NOT NULL,
	"review_note" text,
	"reviewed_by" uuid,
	"degree" text,
	"place" integer,
	"place_of" integer,
	"xp" integer,
	"diploma" text,
	"promo" text,
	"promo_off" integer,
	"promo_until" bigint,
	"promo_used_at" bigint,
	"promo_used_by" uuid,
	CONSTRAINT "olymp_entries_olymp_id_user_id_pk" PRIMARY KEY("olymp_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "olymp_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"olymp_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at" bigint NOT NULL,
	"ms" integer
);
--> statement-breakpoint
CREATE TABLE "olympiads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"start_at" bigint NOT NULL,
	"minutes" integer NOT NULL,
	"late" integer DEFAULT 10 NOT NULL,
	"tasks" jsonb NOT NULL,
	"prize" jsonb,
	"status" "olymp_status" DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"approved_by" uuid,
	"final_by" uuid,
	"scored_at" bigint,
	"final_at" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "olymp_answers" ADD CONSTRAINT "olymp_answers_olymp_id_olympiads_id_fk" FOREIGN KEY ("olymp_id") REFERENCES "public"."olympiads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_answers" ADD CONSTRAINT "olymp_answers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_entries" ADD CONSTRAINT "olymp_entries_olymp_id_olympiads_id_fk" FOREIGN KEY ("olymp_id") REFERENCES "public"."olympiads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_entries" ADD CONSTRAINT "olymp_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_entries" ADD CONSTRAINT "olymp_entries_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_entries" ADD CONSTRAINT "olymp_entries_promo_used_by_users_id_fk" FOREIGN KEY ("promo_used_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_events" ADD CONSTRAINT "olymp_events_olymp_id_olympiads_id_fk" FOREIGN KEY ("olymp_id") REFERENCES "public"."olympiads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olymp_events" ADD CONSTRAINT "olymp_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olympiads" ADD CONSTRAINT "olympiads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olympiads" ADD CONSTRAINT "olympiads_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olympiads" ADD CONSTRAINT "olympiads_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "olympiads" ADD CONSTRAINT "olympiads_final_by_users_id_fk" FOREIGN KEY ("final_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "olymp_entries_user_idx" ON "olymp_entries" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "olymp_entries_diploma_key" ON "olymp_entries" USING btree ("diploma");--> statement-breakpoint
CREATE UNIQUE INDEX "olymp_entries_promo_key" ON "olymp_entries" USING btree ("promo");--> statement-breakpoint
CREATE INDEX "olymp_events_entry_idx" ON "olymp_events" USING btree ("olymp_id","user_id");--> statement-breakpoint
CREATE INDEX "olympiads_start_idx" ON "olympiads" USING btree ("start_at");