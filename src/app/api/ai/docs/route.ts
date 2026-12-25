import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { createDoc, createSchema, listDocs } from "@/server/ai/docs";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Кітапхана және оқушының өз файлдары. ?all=1 — әкімшіге барлық кітап (дайын еместері де). */
export const GET = route(async (req) => {
  const { db, me } = await needIn("ai", true);
  return { items: await listDocs(db, me, new URL(req.url).searchParams.get("all") === "1") };
});

/** Жаңа құжат: PDF браузерде ашылып, беттері мен көлемі анықталған соң шақырылады. */
export const POST = route(async (req) => {
  const { db, me } = await needIn("ai", true);
  await limit(db, `ai:doc:new:${me.id}`, 20, 3600);
  return await createDoc(db, me, await body(req, createSchema));
});
