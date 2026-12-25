ALTER TABLE "game_sessions" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "verdict" text;--> statement-breakpoint
ALTER TABLE "ubt_weeks" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
-- Менеджердің бұрынғы бес мәртебесі екі белгіге бөлінді: қоңырау күйі (status) мен түсініктеме (verdict)
UPDATE "leads" SET "verdict" = 'bought', "status" = 'contacted' WHERE "status" = 'enrolled';--> statement-breakpoint
UPDATE "leads" SET "verdict" = 'other', "status" = 'contacted' WHERE "status" = 'declined';--> statement-breakpoint
UPDATE "leads" SET "status" = 'contacted' WHERE "status" = 'callback';--> statement-breakpoint
-- Бір оқушыға бір карточка: ашығы жоқ болса, соңғы жабылғаны қайта ашылады
UPDATE "leads" l SET "closed_at" = NULL WHERE l."closed_at" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "leads" o WHERE o."user_id" = l."user_id" AND o."course_id" = l."course_id" AND o."closed_at" IS NULL)
  AND l."id" = (SELECT x."id" FROM "leads" x WHERE x."user_id" = l."user_id" AND x."course_id" = l."course_id" ORDER BY x."created_at" DESC, x."id" DESC LIMIT 1);
