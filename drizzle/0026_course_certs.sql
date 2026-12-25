CREATE TABLE "course_certs" (
	"code" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"collection_id" uuid,
	"title" text NOT NULL,
	"lessons" integer NOT NULL,
	"seconds" integer NOT NULL,
	"got" integer NOT NULL,
	"max" integer NOT NULL,
	"teacher" text DEFAULT '' NOT NULL,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_certs" ADD CONSTRAINT "course_certs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_certs" ADD CONSTRAINT "course_certs_collection_id_video_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."video_collections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_certs_user_course_key" ON "course_certs" USING btree ("user_id","collection_id");