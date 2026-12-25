import { need } from "@/server/auth";
import { route } from "@/server/http";
import { limit } from "@/server/users";
import { lessonFor, serveVideo } from "@/server/videos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Видео файлы бөліктеп (Range) беріледі. Тек топқа жазылған оқушыға, тек жарияланған әрі ашық сабақ. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  await limit(db, `video:file:${me.id}`, 600, 60);
  const { v } = await lessonFor(db, me, (await params).id);
  return await serveVideo(v, req);
});
