import { z } from "zod";
import { needIn } from "@/server/auth";
import { HttpError, body, route } from "@/server/http";
import { answerBody, deviceSchema, eventsBody, finish, join, leave, myDiploma, olympView, saveAnswer, saveEvents, start } from "@/server/olympiad";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (p: Ctx["params"]) => { const r = z.uuid().safeParse((await p).id); if (!r.success) throw new HttpError(404, "Олимпиада табылмады."); return r.data; };

/** Олимпиада беті. ?diploma — өз дипломы. Жүріп жатқанда тапсырмалар мұнда берілмейді. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("olympiad");
  await limit(db, `olymp:view:${me.id}`, 120, 60);
  const id = await idOf(params);
  if (new URL(req.url).searchParams.has("diploma")) return { diploma: await myDiploma(db, me, id) };
  return await olympView(db, me, id);
});

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("join") }),
  z.object({ t: z.literal("leave") }),
  z.object({ t: z.literal("start"), device: deviceSchema }),
  answerBody.extend({ t: z.literal("answer") }),
  eventsBody.extend({ t: z.literal("events") }),
  z.object({ t: z.literal("finish"), device: deviceSchema }),
]);

/** Тіркелу, бастау, жауап сақтау, прокторинг оқиғалары, тапсыру. Уақыт пен құрылғыны сервер тексереді. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("olympiad");
  const id = await idOf(params);
  const x = await body(req, act);
  switch (x.t) {
    case "join": await limit(db, `olymp:join:${me.id}`, 20, 600); return await join(db, me, id);
    case "leave": await limit(db, `olymp:join:${me.id}`, 20, 600); return await leave(db, me, id);
    case "start": await limit(db, `olymp:start:${me.id}`, 30, 600); return await start(db, me, id, x.device);
    case "answer": await limit(db, `olymp:ans:${me.id}`, 900, 600); return await saveAnswer(db, me, id, x.device, x.n, x.value);
    case "events": await limit(db, `olymp:ev:${me.id}`, 120, 600); return await saveEvents(db, me, id, x);
    case "finish": await limit(db, `olymp:start:${me.id}`, 30, 600); return await finish(db, me, id, x.device);
  }
});
