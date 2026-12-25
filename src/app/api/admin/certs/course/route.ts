import { z } from "zod";
import { need } from "@/server/auth";
import { codeSchema } from "@/server/cert";
import { body, route } from "@/server/http";
import { courseCertRows, courseCertSheet, renameCourseCert } from "@/server/report";
import { fullNameSchema } from "@/server/users";

export const dynamic = "force-dynamic";
/** Видеокурс сертификаттары: менеджер мен әкімшіге. ?code — PDF-ке керек парақ. */
export const GET = route(async (req) => {
  const { db, me } = await need("manager");
  const code = new URL(req.url).searchParams.get("code");
  return code === null ? { list: await courseCertRows(db, me) } : await courseCertSheet(db, me, code);
});

/** Сертификаттағы аты-жөнін түзету. */
export const POST = route(async (req) => {
  const { db, me } = await need("manager");
  const x = await body(req, z.object({ code: codeSchema, name: fullNameSchema }));
  return await renameCourseCert(db, me, x.code, x.name);
});
