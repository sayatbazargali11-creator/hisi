import { z } from "zod";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { exportStudents, exportWatch, studentDetail, students, watchReport } from "@/server/report";

export const dynamic = "force-dynamic";

/** Оқушылар есебі (әкімшіге). ?id — бір оқушының карточкасы (менеджерге де), ?watch — видеосабақ есебі, мәні сабақтың id-і не бос. */
export const GET = route(async (req) => {
  const p = new URL(req.url).searchParams;
  const id = p.get("id"), lesson = p.get("watch");
  const { db, me } = await need(id === null ? "admin" : "manager");
  if (id !== null) return studentDetail(db, me, id);
  if (lesson !== null) return watchReport(db, me, lesson || null);
  return { now: Date.now(), list: await students(db, me) };
});

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("export"), ids: z.array(z.uuid()).max(5000).nullable() }),
  z.object({ t: z.literal("watch"), lesson: z.uuid() }),
]);
/** Экспорт серверде жиналады: құқық қайта тексеріліп, журналға жазылады. */
export const POST = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, act);
  return { csv: x.t === "export" ? await exportStudents(db, me, x.ids) : await exportWatch(db, me, x.lesson) };
});
