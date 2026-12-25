import { need } from "@/server/auth";
import { HttpError, route } from "@/server/http";
import { docFor } from "@/server/ai/docs";
import { PART, writePart } from "@/server/ai/files";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** PDF файлды сервер дискіне бөліктеп жүктеу (Vercel Blob қосылмаған өз серверде). ?offset= — бөліктің басы. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need("admin");
  const id = (await params).id;
  const d = await docFor(db, me, id, true);
  if (d.ownerId || d.storage !== "disk") throw new HttpError(400, "Бұл құжаттың файлы дискке жүктелмейді.");
  const offset = Number(new URL(req.url).searchParams.get("offset"));
  if (!Number.isInteger(offset) || offset < 0) throw new HttpError(400, "Бөлік қате.");
  if (Number(req.headers.get("content-length") ?? 0) > PART + 1024) throw new HttpError(413, "Бөлік тым үлкен.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > PART || !bytes.length) throw new HttpError(413, "Бөлік тым үлкен.");
  if (offset === 0 && !(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) throw new HttpError(415, "Бұл PDF файл емес.");
  if (offset + bytes.length > (d.size ?? 0)) throw new HttpError(400, "Файлдың көлемі сәйкес емес.");
  return { size: await writePart(id, offset, bytes) };
});
