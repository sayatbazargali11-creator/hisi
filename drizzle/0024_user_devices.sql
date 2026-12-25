CREATE TABLE IF NOT EXISTS "user_devices" (
	"user_id" uuid PRIMARY KEY NOT NULL CONSTRAINT "user_devices_user_id_users_id_fk" REFERENCES "public"."users"("id") ON DELETE cascade,
	"sid" text NOT NULL,
	"label" text NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"recent" jsonb DEFAULT '[]'::jsonb NOT NULL
);
