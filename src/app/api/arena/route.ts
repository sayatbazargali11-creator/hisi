import { createRoom, createSchema } from "@/server/arena";
import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";

export const POST = route(async (req) => {
  const { db, me } = await needIn("arena");
  await limit(db, `room:${me.id}`, 20, 600);
  return { room: await createRoom(db, me.id, await body(req, createSchema)) };
});
