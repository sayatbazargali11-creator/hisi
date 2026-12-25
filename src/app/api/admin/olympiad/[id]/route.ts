import { z } from "zod";
import { metaSchema, prizeSchema, tasksSchema } from "@/lib/olympiad";
import { need } from "@/server/auth";
import { HttpError, body, route } from "@/server/http";
import { adminGet, entryLog, finalize, moveOlymp, reviewEntry, saveOlymp } from "@/server/olympiad";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (p: Ctx["params"]) => { const r = z.uuid().safeParse((await p).id); if (!r.success) throw new HttpError(404, "Олимпиада табылмады."); return r.data; };

/** Олимпиаданың толық күйі. Мұғалім тек тапсырмалар мен жалпы көрсеткішті көреді; қатысушылар мен промокодтар тек әкімшіге. ?log=userId — прокторинг журналы. */
export const GET = route<Ctx>(async (req, { params }) => {
  const id = await idOf(params);
  const log = new URL(req.url).searchParams.get("log");
  if (log !== null) {
    const { db } = await need("admin");
    const user = z.uuid().safeParse(log);
    if (!user.success) throw new HttpError(404, "Қатысушы табылмады.");
    return { log: await entryLog(db, id, user.data) };
  }
  const { db, me } = await need("teacher");
  return await adminGet(db, me, id);
});

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("save"), meta: metaSchema, tasks: tasksSchema }),
  z.object({ t: z.literal("move"), move: z.enum(["submit", "back", "publish", "unpublish", "cancel", "remove"]), prize: prizeSchema.optional() }),
  z.object({ t: z.literal("review"), user: z.uuid(), verdict: z.enum(["ok", "dq", "none"]), note: z.string().trim().max(300).nullable() }),
  z.object({ t: z.literal("finalize") }),
]);

/** Әр әрекет серверде тексеріліп, журналға жазылады. */
export const POST = route<Ctx>(async (req, { params }) => {
  const id = await idOf(params);
  const x = await body(req, act);
  switch (x.t) {
    case "save": { const { db, me } = await need("teacher"); await saveOlymp(db, me, id, x.meta, x.tasks); return await adminGet(db, me, id); }
    case "move": {
      const { db, me } = await need("teacher");
      await moveOlymp(db, me, id, x.move, x.prize);
      return x.move === "remove" ? { removed: true } : await adminGet(db, me, id);
    }
    case "review": { const { db, me } = await need("admin"); await reviewEntry(db, me, id, x.user, x.verdict, x.note || null); return await adminGet(db, me, id); }
    case "finalize": { const { db, me } = await need("admin"); const r = await finalize(db, me, id); return { ...r, olymp: await adminGet(db, me, id) }; }
  }
});
