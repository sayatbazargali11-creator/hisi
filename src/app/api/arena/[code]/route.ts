import { actRoom, actSchema, viewRoom } from "@/server/arena";
import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";

type Ctx = { params: Promise<{ code: string }> };

export const GET = route<Ctx>(async (_req, { params }) => { const { db, me } = await needIn("arena"); return { room: await viewRoom(db, me.id, (await params).code) }; });

export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("arena");
  // Бөлме кодын іріктеп табуға жол бермейді
  await limit(db, `act:${me.id}`, 30, 60);
  return { room: await actRoom(db, me.id, (await params).code, await body(req, actSchema)) };
});
