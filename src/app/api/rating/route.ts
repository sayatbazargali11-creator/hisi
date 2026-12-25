import { z } from "zod";
import { maybe } from "@/server/auth";
import { route } from "@/server/http";
import { leaderboard } from "@/server/rating";
import { readSections } from "@/server/settings";

export const dynamic = "force-dynamic";
const q = z.object({ period: z.enum(["week", "month", "all"]).catch("week"), scope: z.enum(["all", "region", "friends"]).catch("all") });

/** Рейтинг кестесі. Кірмеген адам да көре алады, бірақ «Менің өңірім» мен «Достарым» тек кіргенде. */
export const GET = route(async (req) => {
  const x = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  const { db, me: who } = await maybe();
  const me = who?.id ?? null;
  // Дуэль өшірулі болса, рейтинг XP бойынша саналады
  return await leaderboard(db, me, x.period, me ? x.scope : "all", Date.now(), !(await readSections(db)).duel);
});
