import { type HandleUploadBody, handleUpload } from "@vercel/blob/client";
import { need } from "@/server/auth";
import { HttpError, route } from "@/server/http";
import { storageMode } from "@/server/ai/files";
import { bonusUploadRule } from "@/server/bonus";
import { materialUploadRule } from "@/server/materials";
import { blobUploadRule } from "@/server/videos";

export const dynamic = "force-dynamic";

/**
 * Видеоны, бонус файлды (bonus/<id>.pdf | .pptx) не материалды (materials/<id>.pdf | .pptx | .docx) браузерден тікелей Vercel Blob-қа (жабық қойма) жүктеуге рұқсат.
 * Тек әкімшіге, тек осы видеоның өз жолына (videos/<id>.mp4), көлемі алдын ала айтылғанға тең.
 */
export const POST = route(async (req) => {
  if (storageMode() !== "blob") throw new HttpError(400, "Файл қоймасы (Vercel Blob) қосылмаған.");
  const { db, me } = await need("admin");
  const b = (await req.json()) as HandleUploadBody;
  return await handleUpload({
    body: b,
    request: req,
    onBeforeGenerateToken: async (pathname, clientPayload) => await (pathname.startsWith("bonus/") ? bonusUploadRule : pathname.startsWith("materials/") ? materialUploadRule : blobUploadRule)(db, me, pathname, clientPayload),
  });
});
