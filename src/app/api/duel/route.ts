import { z } from "zod";
import { MISSIONS } from "@/lib/duel";
import { needIn } from "@/server/auth";
import { cancelInvite, cancelSearch, claimMission, createInvite, duelIp, joinInvite, overview, search, startBot } from "@/server/duel";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";

const act = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("bot") }),
  z.object({ action: z.literal("invite") }),
  z.object({ action: z.literal("uninvite"), code: z.string().max(12) }),
  z.object({ action: z.literal("join"), code: z.string().min(4).max(12) }),
  z.object({ action: z.literal("claim"), mission: z.enum(MISSIONS.map((m) => m.id) as [string, ...string[]]) }),
]);

/** Басты беттегі дуэль блоктары: лига, статистика, соңғы ойындар, күнделікті тапсырмалар. */
export const GET = route(async () => { const { db, me } = await needIn("duel"); return await overview(db, me); });

export const POST = route(async (req) => {
  const { db, me } = await needIn("duel");
  const x = await body(req, act);
  const ip = duelIp(req.headers);
  // Іздеу секунд сайын қайталанады, қалғаны сирек
  await limit(db, `duel:${x.action === "search" ? "s" : "a"}:${me.id}`, x.action === "search" ? 150 : 30, 60);
  switch (x.action) {
    case "search": return await search(db, me, ip);
    case "cancel": await cancelSearch(db, me); return { ok: true };
    case "bot": return await startBot(db, me, ip);
    case "invite": return await createInvite(db, me);
    case "uninvite": await cancelInvite(db, me, x.code); return { ok: true };
    case "join": await limit(db, `duel:join:${me.id}`, 12, 300); return await joinInvite(db, me, x.code, ip);
    case "claim": return { missions: await claimMission(db, me, x.mission as (typeof MISSIONS)[number]["id"]) };
  }
});
