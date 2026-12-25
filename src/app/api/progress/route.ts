import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { readProfile, saveProfile } from "@/server/progress";
import { profileSchema } from "@/server/users";

export const GET = route(async () => { const { db, me } = await need(); return { profile: await readProfile(db, me.id) }; });

export const PATCH = route(async (req) => { const { db, me } = await need(); return { profile: await saveProfile(db, me.id, await body(req, profileSchema)) }; });
