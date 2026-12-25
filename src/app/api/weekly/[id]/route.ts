import { z } from "zod";
import { weekEvents } from "@/lib/weekly";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { answerBody, deviceSchema } from "@/server/olympiad";
import { limit } from "@/server/users";
import { answerWeek, eventsWeek, finishWeek, startWeek, weekView } from "@/server/weekly";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => { const { db, me } = await need(); await limit(db, `week:view:${me.id}`, 120, 60); return weekView(db, me, (await params).id); });

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("start"), device: deviceSchema }),
  answerBody.extend({ t: z.literal("answer") }),
  weekEvents.extend({ t: z.literal("events") }),
  z.object({ t: z.literal("finish"), device: deviceSchema }),
]);

/** Бастау, жауап сақтау, прокторинг оқиғалары, тапсыру. Уақыт пен құрылғыны сервер тексереді. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  const { id } = await params;
  const x = await body(req, act);
  switch (x.t) {
    case "start": await limit(db, `week:start:${me.id}`, 30, 600); return startWeek(db, me, id, x.device);
    case "answer": await limit(db, `week:ans:${me.id}`, 900, 600); return answerWeek(db, me, id, x.device, x.n, x.value);
    case "events": await limit(db, `week:ev:${me.id}`, 120, 600); return eventsWeek(db, me, id, x);
    case "finish": await limit(db, `week:start:${me.id}`, 30, 600); return finishWeek(db, me, id, x.device);
  }
});
