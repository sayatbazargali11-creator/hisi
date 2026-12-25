import { z } from "zod";
import { needIn } from "@/server/auth";
import { actRoom, roomActSchema, viewRoom } from "@/server/cards";
import { HttpError, body, route } from "@/server/http";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (p: Ctx["params"]) => { const r = z.uuid().safeParse((await p).id); if (!r.success) throw new HttpError(404, "Бөлме табылмады."); return r.data; };

/** Бөлменің күйі. Ойын кезінде шамамен секунд сайын сұралады. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await needIn("cards");
  await limit(db, `room:${me.id}`, 240, 60);
  return await viewRoom(db, me, await idOf(params));
});

/** Жауап жазу, дауыс беру, «Дайын», ойыннан шығу. Жауап жазған сайын сақталады, сондықтан шегі кеңірек. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("cards");
  await limit(db, `room:act:${me.id}`, 180, 60);
  return await actRoom(db, me, await idOf(params), await body(req, roomActSchema));
});
