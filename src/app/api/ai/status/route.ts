import { and, count, eq, isNull } from "drizzle-orm";
import type { AiStatus } from "@/lib/ai/types";
import { needIn } from "@/server/auth";
import { schema as s } from "@/server/db";
import { route } from "@/server/http";
import { leftOf, todayUse } from "@/server/ai/chat";
import { weekLeft } from "@/server/ai/quota";
import { aiReady, aiSettings } from "@/server/ai/config";
import { storageMode } from "@/server/ai/files";

export const dynamic = "force-dynamic";

/** HiSi AI-дың күйі: қосылған ба, не қолжетімді, бүгін қанша сұрақ қалды. Кілттің өзі ешқашан берілмейді. */
export const GET = route(async (): Promise<AiStatus> => {
  const { db, me } = await needIn("ai");
  const st = await aiSettings(db);
  const use = await todayUse(db, me.id);
  const [{ n }] = await db.select({ n: count() }).from(s.aiDocuments).where(and(isNull(s.aiDocuments.ownerId), eq(s.aiDocuments.enabled, true), eq(s.aiDocuments.status, "ready")));
  const admin = me.role === "admin";
  // Сұрақ пен тест бір күндік шектен алынады
  const { left, quizLeft } = leftOf(st, use);
  const week = await weekLeft(db, me);
  return {
    ready: aiReady(),
    web: st.web,
    books: st.books,
    bookCount: n,
    storage: storageMode(),
    left: admin ? 999 : Math.min(left, week?.left ?? left),
    quizLeft: admin ? 999 : Math.min(quizLeft, week?.left ?? quizLeft),
    week,
    // Әкімшіге шек жоқ: 0 болса, экранда қалған сұрақ саны көрсетілмейді
    limit: admin ? 0 : st.daily,
  };
});
