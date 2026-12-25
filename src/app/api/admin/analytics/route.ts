import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { report } from "@/server/progress";
import { analytics, filterSchema } from "@/server/report";

export const dynamic = "force-dynamic";
/** Сұрақтардың қиындығы мен жалпы сандар: мұғалім мен әкімшіге. */
export const GET = route(async () => report((await need("teacher")).db));
/** Тіркелуден курсқа дейінгі жол. Сүзгілер мекенжайға шықпауы үшін денеде келеді. */
export const POST = route(async (req) => { const { db, me } = await need("admin"); return analytics(db, me, await body(req, filterSchema)); });
