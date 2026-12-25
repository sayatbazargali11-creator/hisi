ALTER TYPE "public"."user_role" ADD VALUE 'manager' BEFORE 'admin';--> statement-breakpoint
CREATE TABLE "ai_requests" (
	"user_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"week" text NOT NULL,
	"kind" text DEFAULT 'chat' NOT NULL,
	"state" text DEFAULT 'held' NOT NULL,
	"free" boolean DEFAULT true NOT NULL,
	"conversation_id" uuid,
	"ask_id" uuid,
	"message_id" uuid,
	"quiz_id" uuid,
	"held_at" bigint NOT NULL,
	"done_at" bigint,
	CONSTRAINT "ai_requests_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "ai_weeks" (
	"user_id" uuid NOT NULL,
	"week" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_weeks_user_id_week_pk" PRIMARY KEY("user_id","week")
);
--> statement-breakpoint
CREATE TABLE "contact_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"version" text NOT NULL,
	"text" text NOT NULL,
	"by" text NOT NULL,
	"guardian" text,
	"place" text NOT NULL,
	"given_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"withdrawn_from" text
);
--> statement-breakpoint
CREATE TABLE "course_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" text NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"note" text DEFAULT '' NOT NULL,
	"granted_by" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "courses" ("id", "title", "text") VALUES ('historica', 'HISTORICA курсы', 'Барлық видеосабақ, тапсырма, бонус материал және HiSi AI ашылады.') ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE TABLE "lead_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"lead_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text,
	"page" text,
	"ref" text,
	"source" jsonb,
	"detail" text,
	"by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"applied_at" timestamp with time zone,
	"prefer" text,
	"manager_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"callback_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ubt_answers" (
	"attempt_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"value" jsonb NOT NULL,
	"at" bigint NOT NULL,
	CONSTRAINT "ubt_answers_attempt_id_n_pk" PRIMARY KEY("attempt_id","n")
);
--> statement-breakpoint
CREATE TABLE "ubt_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"week_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"no" integer NOT NULL,
	"nick" text NOT NULL,
	"grade" text NOT NULL,
	"seed" text NOT NULL,
	"device" text NOT NULL,
	"started_at" bigint NOT NULL,
	"deadline" bigint NOT NULL,
	"submitted_at" bigint,
	"score" integer,
	"max" integer,
	"ms" integer,
	"answered" integer,
	"flags" integer DEFAULT 0 NOT NULL,
	"review" text DEFAULT 'none' NOT NULL,
	"review_note" text,
	"reviewed_by" uuid,
	"reviewed_at" bigint,
	"session_id" uuid
);
--> statement-breakpoint
CREATE TABLE "ubt_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"attempt_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at" bigint NOT NULL,
	"ms" integer
);
--> statement-breakpoint
CREATE TABLE "ubt_versions" (
	"week_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"tasks" jsonb NOT NULL,
	"topics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"minutes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ubt_versions_week_id_version_pk" PRIMARY KEY("week_id","version")
);
--> statement-breakpoint
CREATE TABLE "ubt_weeks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"week" text NOT NULL,
	"open_at" bigint NOT NULL,
	"close_at" bigint NOT NULL,
	"minutes" integer NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"audience" text DEFAULT 'all' NOT NULL,
	"grades" text[] DEFAULT '{}'::text[] NOT NULL,
	"topics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"tasks" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pending_users" ADD COLUMN "first_name" text;--> statement-breakpoint
ALTER TABLE "pending_users" ADD COLUMN "source" jsonb;--> statement-breakpoint
ALTER TABLE "pending_users" ADD COLUMN "call" jsonb;--> statement-breakpoint
ALTER TABLE "ubt_certificates" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "ubt_certificates" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "first_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "full_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "source" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_collections" ADD COLUMN "course_id" text DEFAULT 'historica' NOT NULL;--> statement-breakpoint
ALTER TABLE "video_progress" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_progress" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_progress" ADD COLUMN "half_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_progress" ADD COLUMN "watched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_progress" ADD COLUMN "tick_at" bigint;--> statement-breakpoint
ALTER TABLE "video_progress" ADD COLUMN "credit" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "free" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "free_tasks" jsonb;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "goal" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "teacher" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."ai_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_ask_id_ai_messages_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."ai_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_message_id_ai_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."ai_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_weeks" ADD CONSTRAINT "ai_weeks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_access" ADD CONSTRAINT "course_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_access" ADD CONSTRAINT "course_access_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_access" ADD CONSTRAINT "course_access_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_access" ADD CONSTRAINT "course_access_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_by_users_id_fk" FOREIGN KEY ("by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_manager_id_users_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_answers" ADD CONSTRAINT "ubt_answers_attempt_id_ubt_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."ubt_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_attempts" ADD CONSTRAINT "ubt_attempts_week_id_ubt_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."ubt_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_attempts" ADD CONSTRAINT "ubt_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_attempts" ADD CONSTRAINT "ubt_attempts_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_attempts" ADD CONSTRAINT "ubt_attempts_session_id_game_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."game_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_events" ADD CONSTRAINT "ubt_events_attempt_id_ubt_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."ubt_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_versions" ADD CONSTRAINT "ubt_versions_week_id_ubt_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."ubt_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubt_weeks" ADD CONSTRAINT "ubt_weeks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_requests_week_idx" ON "ai_requests" USING btree ("user_id","week");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_consents_live_key" ON "contact_consents" USING btree ("user_id","purpose") WHERE "contact_consents"."withdrawn_at" is null;--> statement-breakpoint
CREATE INDEX "contact_consents_user_idx" ON "contact_consents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "course_access_user_idx" ON "course_access" USING btree ("user_id","course_id");--> statement-breakpoint
CREATE INDEX "course_access_course_idx" ON "course_access" USING btree ("course_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_events_key" ON "lead_events" USING btree ("key");--> statement-breakpoint
CREATE INDEX "lead_events_lead_idx" ON "lead_events" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_open_key" ON "leads" USING btree ("user_id","course_id") WHERE "leads"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "leads_status_idx" ON "leads" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "leads_manager_idx" ON "leads" USING btree ("manager_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ubt_attempts_no_key" ON "ubt_attempts" USING btree ("week_id","user_id","no");--> statement-breakpoint
CREATE INDEX "ubt_attempts_user_idx" ON "ubt_attempts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ubt_attempts_session_idx" ON "ubt_attempts" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "ubt_events_attempt_idx" ON "ubt_events" USING btree ("attempt_id");--> statement-breakpoint
CREATE INDEX "ubt_weeks_open_idx" ON "ubt_weeks" USING btree ("open_at");--> statement-breakpoint
ALTER TABLE "video_collections" ADD CONSTRAINT "video_collections_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_created_idx" ON "users" USING btree ("created_at");--> statement-breakpoint
-- Бастапқы ұсыныс: жарияланған алғашқы сабақ тегін болады. Кейін әкімші ауыстырады.
UPDATE "videos" SET "free" = true WHERE "id" = (
	SELECT v."id" FROM "videos" v JOIN "video_collections" c ON c."id" = v."collection_id"
	WHERE v."status" = 'published' AND c."status" = 'published' AND v."file" IS NOT NULL
	ORDER BY c."n", c."created_at", v."n", v."created_at" LIMIT 1
);