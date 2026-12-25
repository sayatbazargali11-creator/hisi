import { z } from "zod";
import { weekBody } from "@/lib/weekly";
import { need } from "@/server/auth";
import { HttpError, body, route } from "@/server/http";
import { adminWeek, moveWeek, reviewWeek, saveWeek, weekLog } from "@/server/weekly";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Сынақ, нәтижелер мен прокторинг: тек әкімшіге. ?log=attemptId — бір әрекеттің журналы. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need("admin");
  const log = new URL(req.url).searchParams.get("log");
  return log === null ? adminWeek(db, me, (await params).id) : { log: await weekLog(db, me, log) };
});

const act = z.discriminatedUnion("t", [
  weekBody.extend({ t: z.literal("save") }),
  z.object({ t: z.literal("move"), move: z.enum(["publish", "draft", "close", "archive", "copy", "remove"]) }),
  z.object({ t: z.literal("review"), attempt: z.uuid(), verdict: z.enum(["ok", "dq"]), note: z.string().trim().min(3, "Шешімнің себебін жаз.").max(300) }),
]);

export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need("admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Сынақ табылмады.");
  const x = await body(req, act);
  if (x.t === "move") return moveWeek(db, me, id, x.move);
  if (x.t === "save") await saveWeek(db, me, id, x);
  else await reviewWeek(db, me, x.attempt, x.verdict, x.note);
  return adminWeek(db, me, id);
});
