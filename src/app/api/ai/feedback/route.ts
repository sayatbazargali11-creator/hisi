import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { bookmarkSchema, feedback, feedbackSchema, setBookmark } from "@/server/ai/store";
import { limit } from "@/server/users";
import { z } from "zod";

export const dynamic = "force-dynamic";

const act = z.discriminatedUnion("t", [feedbackSchema.extend({ t: z.literal("vote") }), bookmarkSchema.extend({ t: z.literal("bookmark") })]);

/** Жауапқа баға (👍/👎 орнына 1/-1) және кітаптағы бетбелгі. */
export const POST = route(async (req) => {
  const { db, me } = await needIn("ai");
  await limit(db, `ai:fb:${me.id}`, 60, 60);
  const x = await body(req, act);
  if (x.t === "vote") await feedback(db, me, x);
  else await setBookmark(db, me, x);
  return { ok: true };
});
