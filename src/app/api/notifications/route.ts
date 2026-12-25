import { need } from "@/server/auth";
import { route } from "@/server/http";
import { listNotifications, myRewards, readNotifications } from "@/server/rating";
import { openHref, readSections } from "@/server/settings";

export const dynamic = "force-dynamic";

export const GET = route(async () => { const { db, me } = await need(); const open = openHref(await readSections(db)); return { list: (await listNotifications(db, me.id)).filter(open), rewards: await myRewards(db, me.id) }; });
export const POST = route(async () => { const { db, me } = await need(); await readNotifications(db, me.id); return { ok: true }; });
