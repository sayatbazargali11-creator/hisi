import { z } from "zod";
import { needIn } from "@/server/auth";
import { cancelRoomSearch, searchRoom, startCardBot } from "@/server/cards";
import { duelIp } from "@/server/duel";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

const act = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("bot") }),
]);

/** «Тарих карточкасы»: бөлме іздеу, іздеуді тоқтату, Бүркіт-ботпен жаттығу. */
export const POST = route(async (req) => {
  const { db, me } = await needIn("cards");
  const x = await body(req, act);
  const ip = duelIp(req.headers);
  // Іздеу секунд сайын қайталанады, қалғаны сирек
  await limit(db, `cards:${x.action === "search" ? "s" : "a"}:${me.id}`, x.action === "search" ? 150 : 30, 60);
  switch (x.action) {
    case "search": return await searchRoom(db, me, ip);
    case "cancel": await cancelRoomSearch(db, me); return { ok: true };
    case "bot": return await startCardBot(db, me, ip);
  }
});
