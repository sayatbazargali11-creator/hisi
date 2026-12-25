import { needIn } from "@/server/auth";
import { route } from "@/server/http";
import { listOlympiads, nextOlymp } from "@/server/olympiad";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Олимпиадалар тізімі. ?next — басты беттегі карточка үшін ең жақын олимпиада ғана. */
export const GET = route(async (req) => {
  const { db, me } = await needIn("olympiad");
  await limit(db, `olymp:list:${me.id}`, 120, 60);
  if (new URL(req.url).searchParams.has("next")) return { now: Date.now(), next: await nextOlymp(db, me) };
  return await listOlympiads(db, me);
});
