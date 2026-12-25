import { type HandleUploadBody, handleUpload } from "@vercel/blob/client";
import { need } from "@/server/auth";
import { HttpError, route } from "@/server/http";
import { docFor } from "@/server/ai/docs";
import { blobPath, storageMode } from "@/server/ai/files";

export const dynamic = "force-dynamic";

/**
 * Кітаптың PDF-ін браузерден тікелей Vercel Blob-қа (жабық қойма) жүктеуге рұқсат беру.
 * Рұқсат тек әкімшіге және тек осы құжаттың өз жолына (books/<id>.pdf), өлшемі алдын ала айтылғанға тең.
 */
export const POST = route(async (req) => {
  if (storageMode() !== "blob") throw new HttpError(400, "Файл қоймасы (Vercel Blob) қосылмаған.");
  const { db, me } = await need("admin");
  const b = (await req.json()) as HandleUploadBody;
  return await handleUpload({
    body: b,
    request: req,
    onBeforeGenerateToken: async (pathname, clientPayload) => {
      const id = String(clientPayload ?? "");
      const d = await docFor(db, me, id, true);
      if (d.ownerId || pathname !== blobPath(id)) throw new HttpError(403, "Бұл файлға рұқсат жоқ.");
      return { allowedContentTypes: ["application/pdf"], maximumSizeInBytes: d.size ?? 1, addRandomSuffix: false, allowOverwrite: true };
    },
  });
});
