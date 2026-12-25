import { after } from "next/server";
import { z } from "zod";
import { PHOTO_MAX } from "@/lib/post";
import { need } from "@/server/auth";
import { body, logError, route } from "@/server/http";
import { createPost, postSchema, postsState, runPost, stopPost, tryPost } from "@/server/posts";

export const dynamic = "force-dynamic";
/** Жіберу жауаптан кейін осы функцияның ішінде жүреді (after). */
export const maxDuration = 300;

/** Telegram хабарландырулары. Тек әкімшіге. */
export const GET = route(async () => { const { db, me } = await need("admin"); return await postsState(db, me); });

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("try"), data: postSchema }),
  z.object({ t: z.literal("send"), id: z.uuid(), data: postSchema }),
  z.object({ t: z.literal("run"), id: z.uuid() }),
  z.object({ t: z.literal("stop"), id: z.uuid() }),
]);

export const POST = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, act, PHOTO_MAX + 64 * 1024);
  if (x.t === "try") { await tryPost(db, me, x.data); return { ok: true }; }
  if (x.t === "send") await createPost(db, me, x.id, x.data);
  if (x.t === "stop") await stopPost(db, me, x.id);
  after(() => runPost(db, x.id).catch((e) => logError("[post]", e)));
  return await postsState(db, me);
});
