import { eq } from "drizzle-orm";
import { z } from "zod";
import { need } from "@/server/auth";
import { cardRules, cardRulesSchema, saveCardRules } from "@/server/cards";
import { schema as s } from "@/server/db";
import { duelRules, listMatches, rulesSchema, saveRules, voidMatch } from "@/server/duel";
import { HttpError, body, route } from "@/server/http";
import { adminLogs, adminTable, closePeriods, logAdmin, periodList, suspicious, winners } from "@/server/rating";

export const dynamic = "force-dynamic";

const q = z.object({
  view: z.enum(["table", "winners", "matches", "logs", "suspicious", "rules"]).catch("table"),
  kind: z.enum(["week", "month", "all"]).catch("week"),
  period: z.string().max(16).optional(),
  q: z.string().max(40).optional(),
});

/** Әкімші бөлімі: рейтинг, жеңімпаздар, матчтар, күдікті әрекет, журнал, баптау. Мұғалім тек көреді. */
export const GET = route(async (req) => {
  const { db } = await need("teacher");
  const x = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  switch (x.view) {
    case "table": await closePeriods(db); return { ...(await adminTable(db, x.kind, x.period)), periods: await periodList(db) };
    case "winners": return { list: await winners(db) };
    case "matches": return { list: await listMatches(db, x.q) };
    case "logs": return { list: await adminLogs(db) };
    case "suspicious": return await suspicious(db);
    case "rules": return { rules: await duelRules(db), cards: await cardRules(db) };
  }
});

const act = z.discriminatedUnion("action", [
  z.object({ action: z.literal("void"), id: z.uuid(), reason: z.string().trim().min(3, "Себебін жаз.").max(300) }),
  z.object({ action: z.literal("award"), id: z.number().int().positive(), status: z.enum(["pending", "confirmed", "awarded"]) }),
  z.object({ action: z.literal("rules"), rules: rulesSchema }),
  z.object({ action: z.literal("cards"), rules: cardRulesSchema }),
  z.object({ action: z.literal("close") }),
]);

/** Әр әрекет серверде тексеріліп, журналға жазылады. */
export const POST = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, act);
  switch (x.action) {
    case "void": await voidMatch(db, me, x.id, x.reason); return { ok: true };
    case "award": {
      const [r] = await db.update(s.rewards).set({ status: x.status, updatedAt: new Date() }).where(eq(s.rewards.id, x.id)).returning({ id: s.rewards.id, period: s.rewards.period, place: s.rewards.place });
      if (!r) throw new HttpError(404, "Жүлде табылмады.");
      await logAdmin(db, me.id, "Жүлде күйі", `${r.period} #${r.place}`, { status: x.status });
      return { ok: true };
    }
    case "rules": await saveRules(db, me, x.rules); return { rules: x.rules };
    case "cards": await saveCardRules(db, me, x.rules); return { cards: x.rules };
    case "close": { const closed = await closePeriods(db, Date.now(), true); await logAdmin(db, me.id, "Кезеңдерді жабу", closed.join(", ") || "—"); return { closed }; }
  }
});
