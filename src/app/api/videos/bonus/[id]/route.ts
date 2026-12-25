import { need } from "@/server/auth";
import { route } from "@/server/http";
import { limit } from "@/server/users";
import { bonusFile } from "@/server/videos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Видео астындағы бонус файл (PDF, PPTX). Тек сабағы ашық оқушыға. ?save=1 — құрылғыға жүктеу, әйтпесе PDF браузерде ашылады. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  await limit(db, `video:bonus:${me.id}`, 300, 60);
  return await bonusFile(db, me, (await params).id, req, new URL(req.url).searchParams.get("save") === "1");
});
