import { z } from "zod";
import { need } from "@/server/auth";
import { certForOwner, nameCert } from "@/server/cert";
import { HttpError, body, route } from "@/server/http";
import { fullNameSchema, limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Оқушының өз ҰБТ сынағының сертификаты: дайын не аты-жөні сұралады. Басқа оқушының сынағы 404 қайтарады. */
export const GET = route(async (req) => {
  const { db, me } = await need();
  const id = z.uuid().safeParse(new URL(req.url).searchParams.get("session"));
  if (!id.success) throw new HttpError(400, "Сұрау пішімі қате.");
  await limit(db, `cert:${me.id}`, 60, 60);
  return await certForOwner(db, me.id, id.data);
});

/** Сертификатқа жазылатын толық аты-жөні: бір рет расталады. */
export const POST = route(async (req) => {
  const { db, me } = await need();
  await limit(db, `cert:name:${me.id}`, 20, 600);
  const x = await body(req, z.object({ session: z.uuid(), name: fullNameSchema }));
  return await nameCert(db, me.id, x.session, x.name);
});