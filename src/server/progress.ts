import "server-only";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Content } from "@/content/types";
import { dateKey } from "@/lib/engine";
import { type Profile, type Run, emptyProfile, settle } from "@/lib/progress";
import { dailyFor, loadLive } from "./content";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import type { profileSchema } from "./users";

/** Күн Қазақстан уақытымен есептеледі (UTC+5), сервер қай аймақта тұрса да. */
export const dayOf = (now: number) => dateKey(now + (5 * 60 + new Date(now).getTimezoneOffset()) * 60_000);

/** Оқушы бүгінгі (UTC+5) Күн тапсырмасын орындады ма. */
export async function dailyDone(db: Db, userId: string, now = Date.now()): Promise<boolean> {
  const r = await db.select({ ref: s.userProgress.ref }).from(s.userProgress)
    .where(and(eq(s.userProgress.userId, userId), eq(s.userProgress.kind, "daily"), eq(s.userProgress.ref, dayOf(now)))).limit(1);
  return r.length > 0;
}

const id = z.string().regex(/^[a-z0-9]{1,40}$/);
const hints = z.number().int().min(0).max(20);
const answer = z.discriminatedUnion("t", [
  z.object({ t: z.literal("q"), id, v: z.number().int().min(-1).max(9) }),
  z.object({ t: z.literal("order"), ids: z.array(id).min(2).max(12) }),
  z.object({ t: z.literal("date"), id, v: z.string().max(80) }),
  z.object({ t: z.literal("person"), id, v: z.string().max(40), hints }),
  z.object({ t: z.literal("place"), id, v: z.string().max(40) }),
  z.object({ t: z.literal("pair"), id, v: z.string().max(40) }),
  z.object({ t: z.literal("case"), id, v: z.number().int().min(-1).max(9), hints }),
  z.object({ t: z.literal("puzzle"), id, v: z.array(z.array(z.string().max(200)).max(4)).max(6) }),
]);
export const answersSchema = z.array(answer).max(200);
export const runSchema = z.object({ id: z.uuid(), mode: z.string().regex(/^[a-z]{2,20}$/), era: id.optional(), lesson: id.optional(), answers: answersSchema, ms: z.number().int().min(0).max(6 * 3_600_000) });

type Read = Pick<Db, "select">;

/** Профильді кестелерден жинап, клиентпен ортақ үлгіге келтіреді. */
export async function readProfile(db: Read, userId: string): Promise<Profile> {
  const [u] = await db.select().from(s.users).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id)).where(eq(s.users.id, userId));
  if (!u) throw new HttpError(401, "Аккаунт табылмады. Қайта кір.");
  const p = emptyProfile(userId, u.profiles.nick, u.profiles.grade, u.users.role, u.users.createdAt.getTime());
  p.goalXp = u.profiles.goalXp; p.xp = u.profiles.xp; p.reviews = u.profiles.reviews; p.region = u.profiles.region; p.showRegion = u.profiles.showRegion; p.firstName = u.users.firstName; p.fullName = u.users.fullName;
  const [queue, progress, sessions, badges, days, shop] = [
    await db.select().from(s.reviewQueue).where(eq(s.reviewQueue.userId, userId)),
    await db.select().from(s.userProgress).where(eq(s.userProgress.userId, userId)),
    await db.select().from(s.gameSessions).where(and(eq(s.gameSessions.userId, userId), isNull(s.gameSessions.hiddenAt))).orderBy(desc(s.gameSessions.createdAt)).limit(300),
    await db.select().from(s.userAchievements).where(eq(s.userAchievements.userId, userId)),
    await db.select({ day: s.xpTransactions.day, xp: sql<number>`sum(${s.xpTransactions.amount})::int` }).from(s.xpTransactions).where(eq(s.xpTransactions.userId, userId)).groupBy(s.xpTransactions.day),
    await db.select().from(s.shopPurchases).where(eq(s.shopPurchases.userId, userId)),
  ];
  for (const q of queue) p.items[q.itemId] = { box: q.box, due: q.dueAt.getTime(), seen: q.seen, ok: q.ok, miss: q.miss, last: q.lastAt.getTime(), lastOk: q.lastOk };
  for (const x of progress) { if (x.kind === "lesson") p.lessons[x.ref] = x.at.getTime(); else if (x.kind === "final") p.finals[x.ref] = x.value; else p.daily[x.ref] = x.value; }
  p.sessions = sessions.map((x) => ({ id: x.id, mode: x.mode, era: x.era ?? undefined, at: x.createdAt.getTime(), total: x.total, correct: x.correct, xp: x.xp, wrong: x.wrong, ms: x.ms }));
  p.ubt = sessions.filter((x) => x.mode === "ubt").map((x) => ({ id: x.id, at: x.createdAt.getTime(), correct: x.correct, total: x.total, ms: x.ms, passed: !!x.passed })).slice(0, 100);
  for (const b of badges) p.achievements[b.achievementId] = b.at.getTime();
  for (const d of days) p.xpDays[d.day] = d.xp;
  for (const x of shop) p.shop[x.itemId] = x.worn ? { at: x.createdAt.getTime(), xp: x.xp, worn: true } : { at: x.createdAt.getTime(), xp: x.xp };
  return p;
}

/** Жауаптардағы барлық тапсырманың id-і. */
export const idsOf = (answers: Run["answers"]) => answers.flatMap((a) => (a.t === "order" ? a.ids : [a.id]));

/**
 * Ойын нәтижесін қабылдайды. Дұрыс-бұрысын да, XP-ді де сервер өзі есептейді.
 */
export async function saveRun(db: Db, userId: string, run: Run & { id: string }, now = Date.now()): Promise<Profile> {
  const c: Content = await loadLive(db);
  const day = dayOf(now);
  const daily = run.mode === "daily" ? await dailyFor(db, day, c) : undefined;
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    // Бір оқушының екі нәтижесі қатар келсе, кезекпен өңделеді
    await tx.select({ id: s.profiles.userId }).from(s.profiles).where(eq(s.profiles.userId, userId)).for("update");
    const [dup] = await tx.select({ userId: s.gameSessions.userId }).from(s.gameSessions).where(eq(s.gameSessions.id, run.id));
    if (dup && dup.userId !== userId) throw new HttpError(409, "Нәтиже қабылданбады.");
    const before = await readProfile(tx, userId);
    if (dup) return before;
    const [arena] = await tx.select({ n: count() }).from(s.gameSessions).where(and(eq(s.gameSessions.userId, userId), eq(s.gameSessions.mode, "arena")));
    const r = settle(before, arena.n + (run.mode === "arena" ? 1 : 0), c, run, { id: run.id, now, day, daily });
    const at = new Date(now);
    const { profile: p, session: x } = r;
    await tx.insert(s.gameSessions).values({ id: x.id, userId, mode: x.mode, era: x.era, total: x.total, correct: x.correct, xp: x.xp, wrong: x.wrong, ms: x.ms, createdAt: at });
    if (r.graded.length) {
      await tx.insert(s.attempts).values(r.graded.map((g) => ({ sessionId: x.id, userId, itemId: g.id, correct: g.ok, hints: g.hints, createdAt: at })));
      const q = s.reviewQueue;
      const ex = (name: string) => sql.raw(`excluded.${name}`);
      await tx.insert(q).values(r.graded.map((g) => { const i = p.items[g.id]; return { userId, itemId: g.id, box: i.box, dueAt: new Date(i.due), seen: i.seen, ok: i.ok, miss: i.miss, lastAt: new Date(i.last), lastOk: i.lastOk }; }))
        .onConflictDoUpdate({ target: [q.userId, q.itemId], set: { box: ex("box"), dueAt: ex("due_at"), seen: ex("seen"), ok: ex("ok"), miss: ex("miss"), lastAt: ex("last_at"), lastOk: ex("last_ok") } });
    }
    const marks: (typeof s.userProgress.$inferInsert)[] = [];
    if (run.lesson && p.lessons[run.lesson] === now) marks.push({ userId, kind: "lesson", ref: run.lesson, value: 1, at });
    if (run.era && p.finals[run.era] !== before.finals[run.era]) marks.push({ userId, kind: "final", ref: run.era, value: p.finals[run.era], at });
    if (p.daily[day] !== undefined && before.daily[day] === undefined) marks.push({ userId, kind: "daily", ref: day, value: p.daily[day], at });
    for (const m of marks) await tx.insert(s.userProgress).values(m).onConflictDoUpdate({ target: [s.userProgress.userId, s.userProgress.kind, s.userProgress.ref], set: { value: m.value, at } });
    const extra = r.bonus.reduce((n, b) => n + b.xp, 0);
    const xp = [{ amount: x.xp - extra, reason: x.mode }, ...r.bonus.map((b) => ({ amount: b.xp, reason: b.label }))].filter((t) => t.amount > 0);
    if (xp.length) await tx.insert(s.xpTransactions).values(xp.map((t) => ({ ...t, userId, sessionId: x.id, day, createdAt: at })));
    if (r.badges.length) await tx.insert(s.userAchievements).values(r.badges.map((b) => ({ userId, achievementId: b.id, at }))).onConflictDoNothing();
    await tx.update(s.profiles).set({ xp: p.xp, reviews: p.reviews, updatedAt: at }).where(eq(s.profiles.userId, userId));
    return p;
  });
}

export async function saveProfile(db: Db, userId: string, x: z.infer<typeof profileSchema>): Promise<Profile> {
  const { firstName, ...profile } = x;
  // Аты-жөні бір өріс: сертификатқа ұсынылатын мәні де осы
  if (firstName !== undefined) await db.update(s.users).set({ firstName, fullName: firstName }).where(eq(s.users.id, userId));
  if (Object.keys(profile).length) await db.update(s.profiles).set({ ...profile, updatedAt: new Date() }).where(eq(s.profiles.userId, userId));
  return readProfile(db, userId);
}

/** Жинақталған аналитика. Жеке оқушының аты көрсетілмейді. */
export async function report(db: Db) {
  const [users] = await db.select({ n: count() }).from(s.users);
  const [sessions] = await db.select({ n: count() }).from(s.gameSessions);
  const [tries] = await db.select({ n: count(), ok: sql<number>`count(*) filter (where ${s.attempts.correct})::int` }).from(s.attempts);
  const modes = await db.select({ mode: s.gameSessions.mode, n: count() }).from(s.gameSessions).groupBy(s.gameSessions.mode).orderBy(desc(count()));
  const rate = sql<number>`round(100.0 * count(*) filter (where ${s.attempts.correct}) / count(*))::int`;
  const hard = await db.select({ id: s.attempts.itemId, seen: count(), rate }).from(s.attempts).groupBy(s.attempts.itemId).having(sql`100.0 * count(*) filter (where ${s.attempts.correct}) / count(*) < 70`).orderBy(rate, desc(count())).limit(10);
  return { users: users.n, sessions: sessions.n, answers: tries.n, accuracy: tries.n ? Math.round((tries.ok / tries.n) * 100) : 0, modes, hard };
}
