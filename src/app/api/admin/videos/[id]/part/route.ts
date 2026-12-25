import { need } from "@/server/auth";
import { HttpError, route } from "@/server/http";
import { VIDEO_PART, writeVideoPart } from "@/server/videos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Видео файлын сервер дискіне бөліктеп жүктеу (Vercel Blob қосылмаған жергілікті не өз серверде). ?offset= — бөліктің басы. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need("admin");
  const offset = Number(new URL(req.url).searchParams.get("offset"));
  if (!Number.isInteger(offset) || offset < 0) throw new HttpError(400, "Бөлік қате.");
  if (Number(req.headers.get("content-length") ?? 0) > VIDEO_PART + 1024) throw new HttpError(413, "Бөлік тым үлкен.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  return { size: await writeVideoPart(db, me, (await params).id, offset, bytes) };
});
