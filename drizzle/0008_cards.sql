CREATE TYPE "public"."card_kind" AS ENUM('random', 'bot');--> statement-breakpoint
CREATE TABLE "card_answers" (
	"room_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"seat" integer NOT NULL,
	"cat" integer NOT NULL,
	"text" text NOT NULL,
	"status" text NOT NULL,
	"known" boolean DEFAULT false NOT NULL,
	"yes" integer,
	"no" integer,
	"accepted" boolean,
	CONSTRAINT "card_answers_room_id_round_seat_cat_pk" PRIMARY KEY("room_id","round","seat","cat")
);
--> statement-breakpoint
CREATE TABLE "card_players" (
	"room_id" uuid NOT NULL,
	"seat" integer NOT NULL,
	"user_id" uuid,
	"bot" boolean DEFAULT false NOT NULL,
	"nick" text NOT NULL,
	"region" text,
	"ip" text,
	"seen_at" bigint NOT NULL,
	"ready" text,
	"ready_at" bigint,
	"score" integer DEFAULT 0 NOT NULL,
	"accepted" integer DEFAULT 0 NOT NULL,
	"place" integer,
	"result" text,
	"xp" integer,
	"live" boolean DEFAULT true NOT NULL,
	"left" boolean DEFAULT false NOT NULL,
	"xp_saved" boolean DEFAULT false NOT NULL,
	CONSTRAINT "card_players_room_id_seat_pk" PRIMARY KEY("room_id","seat")
);
--> statement-breakpoint
CREATE TABLE "card_queue" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"joined_at" bigint NOT NULL,
	"seen_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "card_rooms" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "card_kind" NOT NULL,
	"status" "duel_status" DEFAULT 'playing' NOT NULL,
	"rounds" integer NOT NULL,
	"seconds" integer NOT NULL,
	"vote" integer NOT NULL,
	"letter" boolean NOT NULL,
	"cards" jsonb NOT NULL,
	"start_at" bigint NOT NULL,
	"round" integer DEFAULT 0 NOT NULL,
	"stage" text DEFAULT 'write' NOT NULL,
	"stage_at" bigint NOT NULL,
	"ended_at" bigint,
	"end_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "card_votes" (
	"room_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"seat" integer NOT NULL,
	"cat" integer NOT NULL,
	"voter" integer NOT NULL,
	"ok" boolean NOT NULL,
	CONSTRAINT "card_votes_room_id_round_seat_cat_voter_pk" PRIMARY KEY("room_id","round","seat","cat","voter")
);
--> statement-breakpoint
ALTER TABLE "card_answers" ADD CONSTRAINT "card_answers_room_id_card_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."card_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_players" ADD CONSTRAINT "card_players_room_id_card_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."card_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_players" ADD CONSTRAINT "card_players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_queue" ADD CONSTRAINT "card_queue_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_votes" ADD CONSTRAINT "card_votes_room_id_card_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."card_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_players_live_key" ON "card_players" USING btree ("user_id") WHERE "card_players"."live";--> statement-breakpoint
CREATE INDEX "card_players_user_idx" ON "card_players" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "card_queue_seen_idx" ON "card_queue" USING btree ("seen_at");--> statement-breakpoint
CREATE INDEX "card_rooms_status_idx" ON "card_rooms" USING btree ("status","created_at");