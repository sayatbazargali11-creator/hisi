import { needIn } from "@/server/auth";
import { route } from "@/server/http";
import { listConversations, wipe } from "@/server/ai/store";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Чаттар тізімі. ?q= — атауы мен хабарларының ішінен іздеу. */
export const GET = route(async (req) => {
  const { db, me } = await needIn("ai");
  return { items: await listConversations(db, me, new URL(req.url).searchParams.get("q") ?? "") };
});

/** Оқушының HiSi AI-дағы барлық дерегін өшіру. */
export const DELETE = route(async () => {
  const { db, me } = await needIn("ai");
  await limit(db, `ai:wipe:${me.id}`, 3, 3600);
  await wipe(db, me);
  return { ok: true };
});
