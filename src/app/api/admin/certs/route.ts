import { z } from "zod";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { certSheet, certificates, exportCerts } from "@/server/report";

export const dynamic = "force-dynamic";
/** Сертификаттар: менеджер мен әкімшіге, прокторинг оқиғаларынсыз. ?code — PDF-ке керек парақ. */
export const GET = route(async (req) => {
  const { db, me } = await need("manager");
  const code = new URL(req.url).searchParams.get("code");
  return code === null ? { list: await certificates(db, me) } : certSheet(db, me, code);
});

/** Экспорт: экрандағы сүзгіден өткен жолдар. */
export const POST = route(async (req) => {
  const { db, me } = await need("manager");
  const { codes } = await body(req, z.object({ codes: z.array(z.string().max(40)).max(5000) }));
  return { csv: await exportCerts(db, me, codes) };
});
