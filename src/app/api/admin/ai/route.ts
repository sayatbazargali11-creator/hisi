import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { schema as s } from "@/server/db";
import { analytics, libraryStats } from "@/server/ai/analytics";
import { MODEL, aiReady, aiSettings, embedReady, saveAiSettings, settingsSchema, webEnabled } from "@/server/ai/config";
import { vectorTable } from "@/server/ai/embed";
import { storageMode } from "@/server/ai/files";

export const dynamic = "force-dynamic";

/** HiSi AI баптаулары, қосылған қызметтер және жиынтық аналитика (тек әкімшіге). */
export const GET = route(async (req) => {
  const { db } = await need("admin");
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days") ?? 30) || 30));
  return {
    settings: await aiSettings(db),
    services: { claude: aiReady(), model: MODEL, storage: storageMode(), embeddings: embedReady(), vector: await vectorTable(db), web: webEnabled() },
    library: await libraryStats(db),
    analytics: await analytics(db, days),
  };
});

/** Баптауларды сақтау. Әр өзгеріс журналға жазылады. */
export const POST = route(async (req) => {
  const { db, me } = await need("admin");
  const v = await body(req, settingsSchema);
  // Интернеттен іздеу серверде өшірулі болса (HISI_AI_WEB жоқ), баптауда да өшірулі болып сақталады
  const v2 = { ...v, web: webEnabled() && v.web, trusted: [...new Set(v.trusted.map((d) => d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "")))] };
  await saveAiSettings(db, v2);
  await db.insert(s.adminLogs).values({ userId: me.id, action: "ai.settings", target: "ai", detail: v2 });
  return { settings: v2 };
});
