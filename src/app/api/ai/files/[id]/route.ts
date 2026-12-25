import { needIn } from "@/server/auth";
import { HttpError, route } from "@/server/http";
import { docFor } from "@/server/ai/docs";
import { serveFile } from "@/server/ai/files";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Кітаптың түпнұсқа PDF-і бөліктеп (Range) беріледі. Тек кіруге рұқсаты бар оқушыға. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("ai", true);
  await limit(db, `ai:file:${me.id}`, 600, 60);
  const d = await docFor(db, me, (await params).id);
  if (!d.file) throw new HttpError(404, "Бұл кітаптың PDF файлы серверде сақталмаған.");
  return await serveFile(d.storage, d.file, d.id, req);
});
