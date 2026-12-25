import "server-only";
import { and, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { nextWeek, weekStart } from "@/lib/week";
import { isStaff } from "../access";
import { readOffer } from "../course";
import { type Db, schema as s } from "../db";
import { HttpError } from "../http";
import type { Me } from "../users";

/*
 * Тегін оқушының апталық хабар есебі: дүйсенбі 00:00-ден (Алматы), барлық чат, тест пен құрылғыға ортақ.
 * Әр сұрау алдымен орын алады (hold), жауап сақталған транзакцияда есептеледі (settle), сақталмаса, орын қайтады (release).
 * ai_weeks жолы құлыпталатындықтан, екі құрылғыдан қатар келген 5-ші мен 6-шы сұрақтың біреуі ғана өтеді.
 * Белсенді курсы барлар мен қызметкерлер де тіркеледі (қайталанған сұрауға бұрынғы жауап беру үшін), бірақ free = false болып, шекке кірмейді.
 */

const W = s.aiWeeks, R = s.aiRequests;
type Row = typeof R.$inferSelect;
export type Hold = Pick<Row, "conversationId" | "askId">;

/** Жауап жазу шегі 5 минут. Одан асқан орын — үзілген сұрау: ол қайтарылады. */
export const HOLD_MS = 6 * 60_000;
export const WEEK_DONE = (max: number) => `Осы аптадағы ${max} сұрағыңды пайдаландың. Дүйсенбіде тағы ${max} сұрақ қоя аласың.`;
/** Сол сұраудың жауабы әлі жазылып жатыр: клиент біраздан соң сол id-мен қайта сұрайды. */
export const BUSY = 425;

const live = (now: number) => sql`(${R.state} = 'done' or (${R.state} in ('held', 'stopping') and ${R.heldAt} >= ${now - HOLD_MS}))`;
const used = (db: Pick<Db, "select">, userId: string, week: string, now: number, but?: string) =>
  db.select({ n: sql<number>`count(*)::int` }).from(R).where(and(eq(R.userId, userId), eq(R.week, week), eq(R.free, true), live(now), but ? ne(R.id, but) : undefined)).then(([x]) => x?.n ?? 0);

export interface WeekLeft { left: number; max: number; next: number }
/** Осы аптадағы қалдық: null — апталық шек жоқ (қызметкер). */
export async function weekLeft(db: Db, me: Me, now = Date.now()): Promise<WeekLeft | null> {
  if (isStaff(me)) return null;
  const max = (await readOffer(db)).aiWeekly;
  return { left: Math.max(0, max - (await used(db, me.id, weekStart(now), now))), max, next: nextWeek(now) };
}

/** Шектер тексерілмей тұрып: бұл сұраудың сақталған жауабы бар ма. Бар болса, сол қайтады: екінші рет есептелмейді, модель шақырылмайды. */
export async function replayOf(db: Db, userId: string, id: string, now = Date.now()): Promise<Row | null> {
  const [r] = await db.select().from(R).where(and(eq(R.userId, userId), eq(R.id, id)));
  if (!r) return null;
  if (r.state === "done") return r;
  if (r.state !== "released" && r.heldAt >= now - HOLD_MS) throw new HttpError(BUSY, "Бұл сұрағыңның жауабы әлі жазылып жатыр. Сәл күте тұр.");
  return null;
}

/** Орын алу. Орын қалмаса, 402: сұрау модельге жетпейді. */
export async function hold(db: Db, me: Me, id: string, kind: "chat" | "find" | "quiz", now = Date.now()): Promise<Hold> {
  const week = weekStart(now);
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await tx.insert(W).values({ userId: me.id, week }).onConflictDoNothing();
    await tx.select({ week: W.week }).from(W).where(and(eq(W.userId, me.id), eq(W.week, week))).for("update");
    const [had] = await tx.select().from(R).where(and(eq(R.userId, me.id), eq(R.id, id)));
    if (had?.state === "done") throw new HttpError(BUSY, "Бұл сұраққа жауап берілген. Бетті жаңартып көр.");
    if (had && had.state !== "released" && had.heldAt >= now - HOLD_MS) throw new HttpError(BUSY, "Бұл сұрағыңның жауабы әлі жазылып жатыр. Сәл күте тұр.");
    await tx.update(R).set({ state: "released" }).where(and(eq(R.userId, me.id), inArray(R.state, ["held", "stopping"]), lt(R.heldAt, now - HOLD_MS)));
    const free = !isStaff(me);
    if (free) {
      const max = (await readOffer(tx)).aiWeekly;
      if ((await used(tx, me.id, week, now, id)) >= max) throw new HttpError(402, WEEK_DONE(max));
    }
    await tx.insert(R).values({ userId: me.id, id, week, kind, free, heldAt: now }).onConflictDoUpdate({ target: [R.userId, R.id], set: { week, kind, free, state: "held", heldAt: now, doneAt: null } });
    return { conversationId: had?.conversationId ?? null, askId: had?.askId ?? null };
  });
}

/** Сұрақтың өзі чатқа жазылды: сол id қайта келсе, сұрақ екінші рет жазылмайды. */
export const heldAsk = (db: Db, userId: string, id: string, conversationId: string, askId: string) =>
  db.update(R).set({ conversationId, askId }).where(and(eq(R.userId, userId), eq(R.id, id)));

/** Жауап сақталған транзакцияның ішінде шақырылады: жауап пен есеп бірге жазылады не бірге жазылмайды. */
export async function settle(tx: Db, userId: string, id: string, x: { messageId?: string; quizId?: string }, now = Date.now()) {
  await tx.update(R).set({ state: "done", doneAt: now, messageId: x.messageId ?? null, quizId: x.quizId ?? null }).where(and(eq(R.userId, userId), eq(R.id, id)));
}
export const release = (db: Db, userId: string, id: string) => db.update(R).set({ state: "released" }).where(and(eq(R.userId, userId), eq(R.id, id), ne(R.state, "done")));

/** Оқушы «Тоқтат» басты. Байланыс үзілуінен айыратын белгі: үзілсе, жауап соңына дейін жазылып, сақталады. */
export const markStop = (db: Db, userId: string, id: string) => db.update(R).set({ state: "stopping" }).where(and(eq(R.userId, userId), eq(R.id, id), eq(R.state, "held")));
export async function stopped(db: Db, userId: string, id: string) {
  const [r] = await db.select({ state: R.state }).from(R).where(and(eq(R.userId, userId), eq(R.id, id)));
  return r?.state === "stopping";
}
