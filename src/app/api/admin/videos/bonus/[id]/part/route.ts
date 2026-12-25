import { PART } from "@/server/ai/files";
import { need } from "@/server/auth";
import { writeBonusPart } from "@/server/bonus";
import { HttpError, route } from "@/server/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Бонус файлды (PDF, PPTX) сервер дискіне бөліктеп жүктеу (Vercel Blob қосылмаған жергілікті не өз серверде). ?offset= — бөліктің басы. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need("admin");
  const offset = Number(new URL(req.url).searchParams.get("offset"));
  if (!Number.isInteger(offset) || offset < 0) throw new HttpError(400, "Бөлік қате.");
  if (Number(req.headers.get("content-length") ?? 0) > PART + 1024) throw new HttpError(413, "Бөлік тым үлкен.");
  return { size: await writeBonusPart(db, me, (await params).id, offset, new Uint8Array(await req.arrayBuffer())) };
});
