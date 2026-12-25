import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { getDb } from "@/server/db";
import { HttpError, logError, route } from "@/server/http";
import { dailyReceipts } from "@/server/pay";
import { resumePosts } from "@/server/posts";
import { closePeriods } from "@/server/rating";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Vercel Cron күн сайын шақырады: біткен апта мен айды жабады. Қайта шақырылса, ештеңе екі рет берілмейді. */
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new HttpError(401, "Рұқсат жоқ.");
  const db = await getDb();
  const closed = await closePeriods(db, Date.now(), true);
  // Чектер бөлек: Telegram істемей қалса да, рейтинг кезеңі жабылады
  const receipts = await dailyReceipts(db).catch((e) => { logError("[bot]", e); return 0; });
  after(() => resumePosts(db).catch((e) => logError("[post]", e)));
  return { closed, receipts };
});
