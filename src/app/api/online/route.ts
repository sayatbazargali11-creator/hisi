import { movedAway } from "@/server/auth";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { countOnline, ping, pingSchema, visitorIp } from "@/server/online";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Қазір сайтта отырғандар саны. Кіру қажет емес, жауапта тек сан бар. */
export const GET = route(async () => ({ online: await countOnline(await getDb()) }));

export const POST = route(async (req) => {
  const db = await getDb();
  const { id } = await body(req, pingSchema);
  const ip = visitorIp(req.headers);
  await limit(db, `online:${ip}`, 600, 60);
  // Кірген оқушыға қоса хабарланады: аккаунтына басқа құрылғыдан кірілсе, ашық тұрған бет (видео да) осы белгімен жабылады
  return { online: await ping(db, id, ip), ...((await movedAway()) && { moved: true }) };
});
