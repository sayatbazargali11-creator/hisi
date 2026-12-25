import { z } from "zod";
import { needIn } from "@/server/auth";
import { actMatch, actSchema, duelIp, viewMatch } from "@/server/duel";
import { HttpError, body, route } from "@/server/http";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (p: Ctx["params"]) => { const r = z.uuid().safeParse((await p).id); if (!r.success) throw new HttpError(404, "Матч табылмады."); return r.data; };

/** Матчтың күйі. Ойын кезінде шамамен секунд сайын сұралады. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("duel");
  await limit(db, `match:${me.id}`, 240, 60);
  return await viewMatch(db, me, await idOf(params), new URL(req.url).searchParams.has("full"));
});

export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("duel");
  await limit(db, `match:act:${me.id}`, 60, 60);
  return await actMatch(db, me, await idOf(params), await body(req, actSchema), duelIp(req.headers));
});
