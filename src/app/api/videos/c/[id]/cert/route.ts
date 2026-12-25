import { z } from "zod";
import { need } from "@/server/auth";
import { courseCertFor, nameCourseCert } from "@/server/course-cert";
import { body, route } from "@/server/http";
import { fullNameSchema, limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Оқушының осы курстан алған сертификаты: дайын не аты-жөні сұралады. Курс аяқталмаса — 409, әкімшіге үлгі. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await need();
  await limit(db, `cert:${me.id}`, 60, 60);
  return await courseCertFor(db, me, (await params).id);
});

/** Сертификатқа жазылатын толық аты-жөні: бір рет расталады. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  await limit(db, `cert:name:${me.id}`, 20, 600);
  const x = await body(req, z.object({ name: fullNameSchema }));
  return await nameCourseCert(db, me, (await params).id, x.name);
});
