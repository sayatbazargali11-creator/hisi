import { after } from "next/server";
import { z } from "zod";
import { needIn } from "@/server/auth";
import { body, logError, route } from "@/server/http";
import { chat, chatSchema } from "@/server/ai/chat";
import { markStop, stopped } from "@/server/ai/quota";
import type { ChatEvent } from "@/lib/ai/types";

export const dynamic = "force-dynamic";
/** Интернеттен іздейтін «Зерттеу» жауабы бір-екі минутқа созылуы мүмкін. */
export const maxDuration = 300;

/**
 * Сұраққа жауап: ағынмен (бір жолға бір JSON оқиға). Шек, рұқсат, деректер қатесі ағын басталмай тұрып
 * әдеттегі JSON қате ретінде қайтады.
 * Байланыс үзілсе, жауап соңына дейін жазылып сақталады: браузер сол сұрау id-імен қайта сұрағанда, дайын жауап беріледі.
 * Оқушы «Тоқтат» басса, алдымен PATCH келеді де, Claude-қа сұрау үзіледі, жауап «тоқтатылды» болып сақталады.
 */
export const POST = route(async (req) => {
  const { db, me } = await needIn("ai");
  const x = await body(req, chatSchema);
  const stop = new AbortController();
  const gen = chat(db, me, x, stop.signal);
  const first = await gen.next(); // қате болса — осы жерде JSON болып шығады
  const enc = new TextEncoder();
  const out: { c: ReadableStreamDefaultController<Uint8Array> | null } = { c: null };
  const push = (e: ChatEvent) => { try { out.c?.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); } catch { out.c = null; } };
  const stream = new ReadableStream<Uint8Array>({
    start(c) { out.c = c; },
    async cancel() {
      out.c = null;
      if (await stopped(db, me.id, x.id).catch(() => false)) stop.abort();
    },
  });
  // Генератор браузердің оқу жылдамдығына не байланысына тәуелді емес: өз бетімен соңына дейін жүреді
  const run = (async () => {
    try {
      for (let r = first; !r.done; r = await gen.next()) push(r.value);
    } catch (e) {
      logError("[ai] ағын", e);
      push({ t: "error", error: "HiSi AI уақытша жауап бере алмады. Біраздан соң қайталап көр." });
    }
    try { out.c?.close(); } catch { /* жабылып қойған */ }
  })();
  after(() => run);
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no", "X-Content-Type-Options": "nosniff" } });
});

/** «Тоқтат» батырмасы: байланыс үзілуінен айыратын белгі. */
export const PATCH = route(async (req) => {
  const { db, me } = await needIn("ai");
  const x = await body(req, z.object({ stop: z.uuid() }));
  await markStop(db, me.id, x.stop);
});
