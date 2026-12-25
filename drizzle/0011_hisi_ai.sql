CREATE TABLE "ai_bookmarks" (
	"user_id" uuid NOT NULL,
	"doc_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_bookmarks_user_id_doc_id_page_pk" PRIMARY KEY("user_id","doc_id","page")
);
--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"scope" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_document_chunks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"doc_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"heading" text,
	"text" text NOT NULL,
	"norm" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_document_pages" (
	"doc_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"label" text,
	"heading" text,
	"text" text NOT NULL,
	"ocr" boolean DEFAULT false NOT NULL,
	CONSTRAINT "ai_document_pages_doc_id_n_pk" PRIMARY KEY("doc_id","n")
);
--> statement-breakpoint
CREATE TABLE "ai_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid,
	"title" text NOT NULL,
	"author" text DEFAULT '' NOT NULL,
	"publisher" text DEFAULT '' NOT NULL,
	"year" integer,
	"grade" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"lang" text DEFAULT 'kk' NOT NULL,
	"status" text DEFAULT 'uploading' NOT NULL,
	"error" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"pages" integer DEFAULT 0 NOT NULL,
	"ocr_pages" integer DEFAULT 0 NOT NULL,
	"chunks" integer DEFAULT 0 NOT NULL,
	"file" text,
	"storage" text,
	"size" bigint,
	"sha256" text,
	"cover" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"indexed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ai_feedback" (
	"message_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"value" integer NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_feedback_message_id_user_id_pk" PRIMARY KEY("message_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "ai_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"mode" text NOT NULL,
	"style" text NOT NULL,
	"status" text DEFAULT 'done' NOT NULL,
	"attach" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cache_key" text,
	"ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"message_id" uuid,
	"doc_id" uuid,
	"page" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_quizzes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid,
	"topic" text NOT NULL,
	"level" text NOT NULL,
	"source" text NOT NULL,
	"questions" jsonb NOT NULL,
	"answers" jsonb,
	"score" integer,
	"total" integer NOT NULL,
	"xp" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ai_sources" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"message_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"kind" text NOT NULL,
	"doc_id" uuid,
	"page" integer,
	"label" text,
	"heading" text,
	"url" text,
	"title" text NOT NULL,
	"domain" text,
	"age" text,
	"quote" text DEFAULT '' NOT NULL,
	"trusted" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"day" text NOT NULL,
	"model" text NOT NULL,
	"in_tokens" integer DEFAULT 0 NOT NULL,
	"out_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read" integer DEFAULT 0 NOT NULL,
	"cache_write" integer DEFAULT 0 NOT NULL,
	"searches" integer DEFAULT 0 NOT NULL,
	"cost" integer DEFAULT 0 NOT NULL,
	"ms" integer DEFAULT 0 NOT NULL,
	"ok" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_bookmarks" ADD CONSTRAINT "ai_bookmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_bookmarks" ADD CONSTRAINT "ai_bookmarks_doc_id_ai_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."ai_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_document_chunks" ADD CONSTRAINT "ai_document_chunks_doc_id_ai_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."ai_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_document_pages" ADD CONSTRAINT "ai_document_pages_doc_id_ai_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."ai_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_documents" ADD CONSTRAINT "ai_documents_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_documents" ADD CONSTRAINT "ai_documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_message_id_ai_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."ai_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."ai_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_notes" ADD CONSTRAINT "ai_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_notes" ADD CONSTRAINT "ai_notes_message_id_ai_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."ai_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_notes" ADD CONSTRAINT "ai_notes_doc_id_ai_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."ai_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_quizzes" ADD CONSTRAINT "ai_quizzes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_quizzes" ADD CONSTRAINT "ai_quizzes_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."ai_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_sources" ADD CONSTRAINT "ai_sources_message_id_ai_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."ai_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_sources" ADD CONSTRAINT "ai_sources_doc_id_ai_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."ai_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_conversations_user_idx" ON "ai_conversations" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "ai_chunks_doc_idx" ON "ai_document_chunks" USING btree ("doc_id","page");--> statement-breakpoint
CREATE INDEX "ai_chunks_fts_idx" ON "ai_document_chunks" USING gin (to_tsvector('simple', "norm"));--> statement-breakpoint
CREATE INDEX "ai_documents_owner_idx" ON "ai_documents" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "ai_documents_sha_idx" ON "ai_documents" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "ai_messages_conv_idx" ON "ai_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_messages_cache_idx" ON "ai_messages" USING btree ("cache_key");--> statement-breakpoint
CREATE INDEX "ai_notes_user_idx" ON "ai_notes" USING btree ("user_id","kind","updated_at");--> statement-breakpoint
CREATE INDEX "ai_quizzes_user_idx" ON "ai_quizzes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_quizzes_conv_idx" ON "ai_quizzes" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "ai_sources_message_idx" ON "ai_sources" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "ai_sources_doc_idx" ON "ai_sources" USING btree ("doc_id");--> statement-breakpoint
CREATE INDEX "ai_usage_day_idx" ON "ai_usage" USING btree ("day");--> statement-breakpoint
CREATE INDEX "ai_usage_user_idx" ON "ai_usage" USING btree ("user_id","day");--> statement-breakpoint
-- Мағыналық іздеуге арналған векторлар (pgvector). Кеңейтім жоқ серверде (мысалы, жергілікті PGlite) кесте ашылмайды, іздеу толық мәтінмен жүреді.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS vector;
      CREATE TABLE IF NOT EXISTS "ai_embeddings" (
        "chunk_id" bigint PRIMARY KEY REFERENCES "ai_document_chunks"("id") ON DELETE CASCADE,
        "doc_id" uuid NOT NULL REFERENCES "ai_documents"("id") ON DELETE CASCADE,
        "model" text NOT NULL,
        "embedding" vector(1024) NOT NULL
      );
      CREATE INDEX IF NOT EXISTS "ai_embeddings_doc_idx" ON "ai_embeddings" ("doc_id");
      CREATE INDEX IF NOT EXISTS "ai_embeddings_hnsw_idx" ON "ai_embeddings" USING hnsw ("embedding" vector_cosine_ops);
    EXCEPTION WHEN others THEN
      RAISE NOTICE 'pgvector қосылмады: %', SQLERRM;
    END;
  END IF;
END $$;