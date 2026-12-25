CREATE TYPE "public"."award_status" AS ENUM('pending', 'confirmed', 'awarded');--> statement-breakpoint
CREATE TYPE "public"."duel_kind" AS ENUM('ranked', 'friend', 'bot');--> statement-breakpoint
CREATE TYPE "public"."duel_status" AS ENUM('playing', 'done', 'void');--> statement-breakpoint
CREATE TABLE "admin_logs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_missions" (
	"user_id" uuid NOT NULL,
	"day" text NOT NULL,
	"mission" text NOT NULL,
	"xp" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_missions_user_id_day_mission_pk" PRIMARY KEY("user_id","day","mission")
);
--> statement-breakpoint
CREATE TABLE "duel_invites" (
	"code" text PRIMARY KEY NOT NULL,
	"host_id" uuid NOT NULL,
	"guest_id" uuid,
	"from_match" uuid,
	"kind" "duel_kind" NOT NULL,
	"match_id" uuid,
	"declined" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "friendships" (
	"user_id" uuid NOT NULL,
	"friend_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "friendships_user_id_friend_id_pk" PRIMARY KEY("user_id","friend_id")
);
--> statement-breakpoint
CREATE TABLE "leaderboard_snapshots" (
	"period" text NOT NULL,
	"place" integer NOT NULL,
	"user_id" uuid,
	"nick" text NOT NULL,
	"region" text,
	"rp" integer NOT NULL,
	"wins" integer NOT NULL,
	"games" integer NOT NULL,
	CONSTRAINT "leaderboard_snapshots_period_place_pk" PRIMARY KEY("period","place")
);
--> statement-breakpoint
CREATE TABLE "match_answers" (
	"match_id" uuid NOT NULL,
	"seat" integer NOT NULL,
	"n" integer NOT NULL,
	"choice" integer NOT NULL,
	"at" bigint NOT NULL,
	"ms" integer NOT NULL,
	"ok" boolean NOT NULL,
	"points" integer NOT NULL,
	CONSTRAINT "match_answers_match_id_seat_n_pk" PRIMARY KEY("match_id","seat","n")
);
--> statement-breakpoint
CREATE TABLE "match_players" (
	"match_id" uuid NOT NULL,
	"seat" integer NOT NULL,
	"user_id" uuid,
	"bot" boolean DEFAULT false NOT NULL,
	"nick" text NOT NULL,
	"region" text,
	"rp" integer DEFAULT 0 NOT NULL,
	"ip" text,
	"score" integer DEFAULT 0 NOT NULL,
	"answered" integer DEFAULT 0 NOT NULL,
	"correct" integer DEFAULT 0 NOT NULL,
	"correct_ms" integer DEFAULT 0 NOT NULL,
	"result" text,
	"rp_delta" integer,
	"xp" integer,
	"place_before" integer,
	"place_after" integer,
	"live" boolean DEFAULT true NOT NULL,
	"left" boolean DEFAULT false NOT NULL,
	"seen_at" bigint NOT NULL,
	"xp_saved" boolean DEFAULT false NOT NULL,
	CONSTRAINT "match_players_match_id_seat_pk" PRIMARY KEY("match_id","seat")
);
--> statement-breakpoint
CREATE TABLE "match_questions" (
	"match_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"question_id" text NOT NULL,
	"q" text NOT NULL,
	"options" text[] DEFAULT '{}'::text[] NOT NULL,
	"right" integer NOT NULL,
	"explain" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "match_questions_match_id_n_pk" PRIMARY KEY("match_id","n")
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "duel_kind" NOT NULL,
	"status" "duel_status" DEFAULT 'playing' NOT NULL,
	"rated" boolean DEFAULT false NOT NULL,
	"count" integer NOT NULL,
	"seconds" integer NOT NULL,
	"seed" text NOT NULL,
	"start_at" bigint NOT NULL,
	"q" integer DEFAULT 0 NOT NULL,
	"open_at" bigint NOT NULL,
	"close_at" bigint,
	"ended_at" bigint,
	"winner_seat" integer,
	"end_reason" text,
	"void_reason" text,
	"voided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matchmaking_queue" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"rp" integer NOT NULL,
	"ip" text NOT NULL,
	"joined_at" bigint NOT NULL,
	"seen_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"href" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rank_marks" (
	"period" text NOT NULL,
	"day" text NOT NULL,
	"user_id" uuid NOT NULL,
	"place" integer NOT NULL,
	CONSTRAINT "rank_marks_period_day_user_id_pk" PRIMARY KEY("period","day","user_id")
);
--> statement-breakpoint
CREATE TABLE "rating_periods" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"starts_at" bigint NOT NULL,
	"ends_at" bigint NOT NULL,
	"closed_at" bigint
);
--> statement-breakpoint
CREATE TABLE "rating_scores" (
	"period" text NOT NULL,
	"user_id" uuid NOT NULL,
	"rp" integer DEFAULT 0 NOT NULL,
	"games" integer DEFAULT 0 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"answered" integer DEFAULT 0 NOT NULL,
	"correct" integer DEFAULT 0 NOT NULL,
	"correct_ms" bigint DEFAULT 0 NOT NULL,
	"reached_at" bigint NOT NULL,
	CONSTRAINT "rating_scores_period_user_id_pk" PRIMARY KEY("period","user_id")
);
--> statement-breakpoint
CREATE TABLE "rating_transactions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"at" bigint NOT NULL,
	"voided" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"period" text NOT NULL,
	"place" integer NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"xp" integer NOT NULL,
	"status" "award_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "show_region" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_logs" ADD CONSTRAINT "admin_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_missions" ADD CONSTRAINT "daily_missions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duel_invites" ADD CONSTRAINT "duel_invites_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duel_invites" ADD CONSTRAINT "duel_invites_guest_id_users_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duel_invites" ADD CONSTRAINT "duel_invites_from_match_matches_id_fk" FOREIGN KEY ("from_match") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duel_invites" ADD CONSTRAINT "duel_invites_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_friend_id_users_id_fk" FOREIGN KEY ("friend_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leaderboard_snapshots" ADD CONSTRAINT "leaderboard_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_answers" ADD CONSTRAINT "match_answers_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_questions" ADD CONSTRAINT "match_questions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matchmaking_queue" ADD CONSTRAINT "matchmaking_queue_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_marks" ADD CONSTRAINT "rank_marks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_scores" ADD CONSTRAINT "rating_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_transactions" ADD CONSTRAINT "rating_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_transactions" ADD CONSTRAINT "rating_transactions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_logs_at_idx" ON "admin_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "invites_from_idx" ON "duel_invites" USING btree ("from_match");--> statement-breakpoint
CREATE INDEX "invites_host_idx" ON "duel_invites" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "snapshots_user_idx" ON "leaderboard_snapshots" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "match_players_live_key" ON "match_players" USING btree ("user_id") WHERE "match_players"."live";--> statement-breakpoint
CREATE INDEX "match_players_user_idx" ON "match_players" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "matches_status_idx" ON "matches" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "queue_seen_idx" ON "matchmaking_queue" USING btree ("seen_at");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "periods_end_idx" ON "rating_periods" USING btree ("ends_at");--> statement-breakpoint
CREATE INDEX "scores_period_rp_idx" ON "rating_scores" USING btree ("period","rp");--> statement-breakpoint
CREATE INDEX "rating_tx_user_idx" ON "rating_transactions" USING btree ("user_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "rating_tx_match_user_key" ON "rating_transactions" USING btree ("match_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rewards_period_user_key" ON "rewards" USING btree ("period","user_id");--> statement-breakpoint
CREATE INDEX "rewards_user_idx" ON "rewards" USING btree ("user_id");