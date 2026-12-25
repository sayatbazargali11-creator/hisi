import { weekBody } from "@/lib/weekly";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { adminWeeks, saveWeek } from "@/server/weekly";

export const dynamic = "force-dynamic";
export const GET = route(async () => { const { db, me } = await need("admin"); return { now: Date.now(), list: await adminWeeks(db, me) }; });
export const POST = route(async (req) => { const { db, me } = await need("admin"); return { id: await saveWeek(db, me, null, await body(req, weekBody)) }; });
