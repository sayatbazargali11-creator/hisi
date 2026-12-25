import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Answer, FAST_MS, FIXED, GRACE_MS, type OlympView, type Task, fitAnswer, isBlank, markTask, maxScore, percentOf, tasksSchema, totalOf, viewOf, answeredOf, countOf } from "@/lib/olympiad";
import {
  type Review, WEEK_GRADES, type WeakTopic, type WeekAdmin, type WeekAdminCard, type WeekCard, type WeekEntry, type WeekMeta, type WeekMine, type WeekStatus, type WeekTopic, type WeekView,
  deadlineOf, isTechnical, reviewOf, shiftWeek, topicRows, weakTopics, type weekEvents, weekPhase,
} from "@/lib/weekly";
import { isShut } from "@/lib/videos";
import { weekStart } from "@/lib/week";
import { issueCert } from "./cert";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { dayOf } from "./progress";
import { logAdmin } from "./rating";
import type { Me } from "./users";
import { videosHome } from "./videos";

/*
 * Апталық ҰБТ сынағы. Әкімші нобай жасап, жариялайды; оқушы тек жарияланған әрі уақыты келген сынақты аша алады.
 * Басталған әрекетке тапсырмалардың нұсқасы (ubt_versions) мен мерзімі бекітіледі: кейінгі түзету оған әсер етпейді.
 * Уақыт пен ұпайды сервер есептейді. Уақыты біткен әрекет сақталған жауаптары бойынша бір-ақ рет қорытындыланады.
 * Прокторинг камерасыз: белгілер ұпайды өзгертпейді және сертификатты тоқтатпайды, әкімшіге журнал болып көрінеді.
 */

const W = s.ubtWeeks, N = s.ubtVersions, T = s.ubtAttempts, A = s.ubtAnswers, X = s.ubtEvents;
type Week = typeof W.$inferSelect;
type Attempt = typeof T.$inferSelect;
type Version = Pick<typeof N.$inferSelect, "tasks" | "topics" | "minutes">;
const EVENTS_MAX = 300;
/** Әр ұпайға берілетін XP және бір сынақтың шегі. XP тек бірінші әрекетке беріледі: қайта тапсырып XP жинауға болмайды. */
const XP_EACH = 5, XP_MAX = 200;
const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
const hashOf = (x: string) => createHash("sha256").update(x).digest("hex");

async function getWeek(db: Db, id: string): Promise<Week> {
  const [w] = isUuid(id) ? await db.select().from(W).where(and(eq(W.id, id), isNull(W.hiddenAt))) : [];
  if (!w) throw new HttpError(404, "Сынақ табылмады.");
  return w;
}
/** Оқушыға көрінетіні: жарияланған не жабылған. Нобай мен мұрағат «табылмады» деп қайтады. */
async function openWeek(db: Db, id: string) {
  const w = await getWeek(db, id);
  if (w.status !== "published" && w.status !== "closed") throw new HttpError(404, "Сынақ табылмады.");
  return w;
}

async function versionOf(db: Db, w: Week, version: number): Promise<Version> {
  const [v] = await db.select({ tasks: N.tasks, topics: N.topics, minutes: N.minutes }).from(N).where(and(eq(N.weekId, w.id), eq(N.version, version)));
  return v ?? { tasks: w.tasks, topics: w.topics, minutes: w.minutes };
}
async function answersOf(db: Db, attemptId: string): Promise<Record<number, Answer>> {
  return Object.fromEntries((await db.select({ n: A.n, value: A.value }).from(A).where(eq(A.attemptId, attemptId))).map((x) => [x.n, x.value]));
}
const attemptsOf = (db: Db, weekId: string, userId: string) => db.select().from(T).where(and(eq(T.weekId, weekId), eq(T.userId, userId))).orderBy(desc(T.no));
const endedOf = (e: Attempt, now: number) => e.submittedAt !== null || now >= e.deadline + GRACE_MS;

/** Сертификаттағы жолдар: тақырып бойынша ұпай. */
const certRows = (w: Week, v: Version, marks: { got: number }[]) => topicRows(v.tasks, v.topics, marks, Object.keys(v.topics).length ? "Басқа тапсырмалар" : w.title).map((r) => ({ era: "", title: r.title, n: r.max, ok: r.got }));

/**
 * Қорытынды: тапсырғанда не уақыты біткен соң бірінші қарағанда, бір-ақ рет (жол құлыпталады).
 * Нәтиже ҰБТ сынағы болып сақталады, сертификат бірден беріледі. Әкімші қаласа, кейін күшін жоя алады.
 */
async function settle(db: Db, w: Week, e: Attempt, now: number): Promise<Attempt> {
  if (e.score !== null || !endedOf(e, now)) return e;
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [x] = await tx.select().from(T).where(eq(T.id, e.id)).for("update");
    if (!x || x.score !== null) return x ?? e;
    const v = await versionOf(tx, w, x.version);
    const answers = await answersOf(tx, x.id);
    const t = totalOf(v.tasks, x.seed, answers);
    const at = Math.min(x.submittedAt ?? x.deadline, x.deadline), ms = Math.max(0, at - x.startedAt);
    const answered = answeredOf(v.tasks, answers), size = countOf(v.tasks);
    const fast = answered > 0 && answered >= size / 2 && ms < FAST_MS * size;
    if (fast) await tx.insert(X).values({ attemptId: x.id, kind: "fast", at: now, ms });
    const flags = x.flags + (fast ? 1 : 0);
    let session: string | null = null;
    // Бірде-бір жауап берілмесе, нәтиже мен сертификат жасалмайды
    if (answered > 0) {
      session = randomUUID();
      const when = new Date(at);
      const xp = x.no === 1 ? Math.min(XP_MAX, t.got * XP_EACH) : 0;
      await tx.insert(s.gameSessions).values({ id: session, userId: x.userId, mode: "ubt", total: t.max, correct: t.got, xp, ms, passed: null, createdAt: when });
      if (xp) {
        await tx.insert(s.xpTransactions).values({ userId: x.userId, sessionId: session, day: dayOf(at), amount: xp, reason: "Апталық ҰБТ сынағы" });
        await tx.update(s.profiles).set({ xp: sql`${s.profiles.xp} + ${xp}` }).where(eq(s.profiles.userId, x.userId));
      }
      await issueCert(tx, x.userId, session, { title: w.title, rows: certRows(w, v, v.tasks.map((k, n) => markTask(k, n, x.seed, answers[n]))) }, when);
    }
    const [r] = await tx.update(T).set({ score: t.got, max: t.max, answered, ms, submittedAt: at, sessionId: session, flags }).where(eq(T.id, x.id)).returning();
    return r;
  });
}

const mineOf = (e: Attempt, max: number): WeekMine => ({
  id: e.id, no: e.no, startedAt: e.startedAt, deadline: e.deadline, done: e.score !== null, got: e.score ?? 0, max: e.max ?? max, ms: e.ms ?? 0, answered: e.answered ?? 0,
  review: reviewOf(e.review), session: reviewOf(e.review) === "ok" ? e.sessionId : null,
});

function whyBlocked(me: Me, w: Week, grade: string): WeekCard["blocked"] {
  if (me.role !== "student") return null;
  return w.grades.length && !w.grades.includes(grade) ? "grade" : null;
}

async function cardOf(db: Db, me: Me, w: Week, grade: string, now: number): Promise<WeekCard> {
  const max = maxScore(w.tasks);
  const list: Attempt[] = [];
  for (const e of await attemptsOf(db, w.id, me.id)) list.push(await settle(db, w, e, now));
  const good = list.filter((e) => e.score !== null && e.review !== "dq").map((e) => e.score!);
  return {
    id: w.id, title: w.title, note: w.note, week: w.week, openAt: w.openAt, closeAt: w.closeAt, minutes: w.minutes, attempts: w.attempts,
    closed: w.status === "closed", size: countOf(w.tasks), max, mine: list.map((e) => mineOf(e, max)), best: good.length ? Math.max(...good) : null, blocked: whyBlocked(me, w, grade),
  };
}

const gradeOf = async (db: Db, me: Me) => (await db.select({ grade: s.profiles.grade }).from(s.profiles).where(eq(s.profiles.userId, me.id)))[0]?.grade ?? "";

/* ───────────── Оқушы ───────────── */

export async function weekList(db: Db, me: Me, now = Date.now()): Promise<{ now: number; list: WeekCard[]; current: boolean }> {
  const rows = await db.select().from(W).where(and(inArray(W.status, ["published", "closed"]), isNull(W.hiddenAt))).orderBy(desc(W.openAt)).limit(30);
  const grade = await gradeOf(db, me);
  const list: WeekCard[] = [];
  for (const w of rows) list.push(await cardOf(db, me, w, grade, now));
  // Жабылған сынақтан тек оқушы өзі тапсырғандары қалады
  return { now, list: list.filter((x) => weekPhase(x, now) !== "closed" || x.mine.length > 0), current: rows.some((r) => r.week === weekStart(now)) };
}

export async function weekView(db: Db, me: Me, id: string, now = Date.now()): Promise<WeekView> {
  const w = await openWeek(db, id);
  const card = await cardOf(db, me, w, await gradeOf(db, me), now);
  const view: WeekView = { ...card, now, weak: [] };
  const last = card.mine.find((x) => x.done && x.answered > 0);
  if (!last) return view;
  const [e] = await db.select().from(T).where(eq(T.id, last.id));
  const v = await versionOf(db, w, e.version);
  const answers = await answersOf(db, e.id);
  // Бұрынғы әрекетте мәтіннің сұрақтары бір жауап болып саналған: саны жауаптарынан қайта шығарылады
  view.mine = card.mine.map((x) => (x.id === last.id ? { ...x, answered: answeredOf(v.tasks, answers) } : x));
  const marks = v.tasks.map((t, n) => ({ n, ...markTask(t, n, e.seed, answers[n]) }));
  const weak = weakTopics(topicRows(v.tasks, v.topics, marks, "Басқа тапсырмалар"));
  const lessons = weak.some((x) => x.video) ? (await videosHome(db, me)).topics.flatMap((t) => t.lessons) : [];
  view.weak = weak.filter((x) => Object.keys(v.topics).length > 0 || x.video).map((x): WeakTopic => {
    const l = lessons.find((y) => y.id === x.video);
    return { title: x.title, got: x.got, max: x.max, lesson: l ? { id: l.id, collectionId: l.collectionId, title: l.title, open: !isShut(l) } : null };
  });
  // Дұрыс жауаптар сынақ бәріне жабылған соң ғана: ерте таралмасын
  if (weekPhase(card, now - GRACE_MS) === "closed" && now >= e.deadline + GRACE_MS) view.review = { tasks: viewOf(v.tasks, e.seed), answers, review: marks };
  return view;
}

/** Ойнату экраны олимпиаданікі: startAt — оқушының бастаған сәті, minutes — оның жеке уақыты. */
const playOf = (w: Week, v: Version, e: Attempt, answers: Record<number, Answer>, now: number): OlympView => ({
  id: w.id, title: w.title, note: w.note, startAt: e.startedAt, minutes: (e.deadline - e.startedAt) / 60_000, late: v.minutes, status: "published",
  count: 0, size: countOf(v.tasks), max: maxScore(v.tasks), prize: null, mine: { registeredAt: e.startedAt, startedAt: e.startedAt, submittedAt: e.submittedAt }, now, tasks: viewOf(v.tasks, e.seed), answers,
});

async function addEvents(db: Db, attemptId: string, list: { kind: string; ms?: number | null }[], now: number) {
  const [{ n }] = await db.select({ n: count() }).from(X).where(eq(X.attemptId, attemptId));
  const room = Math.max(0, EVENTS_MAX - n);
  if (room) await db.insert(X).values(list.slice(0, room).map((x) => ({ attemptId, kind: x.kind, at: now, ms: x.ms ?? null })));
  const marks = list.filter((x) => !isTechnical(x.kind)).length;
  if (marks) await db.update(T).set({ flags: sql`${T.flags} + ${marks}` }).where(eq(T.id, attemptId));
}

/** Бастау не жалғастыру. Уақыт бірінші бастағаннан саналады: басқа құрылғыға ауысса да, интернет үзілсе де қайта басталмайды. */
export async function startWeek(db: Db, me: Me, id: string, device: string, now = Date.now()): Promise<OlympView> {
  const w = await openWeek(db, id);
  const h = hashOf(device);
  const [p] = await db.select({ nick: s.profiles.nick, grade: s.profiles.grade }).from(s.profiles).where(eq(s.profiles.userId, me.id));
  if (!p) throw new HttpError(404, "Профиль табылмады.");
  for (const e of await attemptsOf(db, id, me.id)) await settle(db, w, e, now);
  const e = await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    // Екі беттен қатар басса, бір-ақ әрекет ашылады
    await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.id, me.id)).for("update");
    const list = await attemptsOf(tx, id, me.id);
    if (list[0] && !endedOf(list[0], now)) return list[0];
    const phase = weekPhase({ ...w, closed: w.status === "closed" }, now);
    if (phase === "soon") throw new HttpError(409, "Сынақ әлі ашылған жоқ.");
    if (phase === "closed") throw new HttpError(409, "Сынақ жабылды.");
    if (whyBlocked(me, w, p.grade)) throw new HttpError(403, `Бұл сынақ мына сыныптарға арналған: ${w.grades.join(", ")}.`);
    if (list.length >= w.attempts) throw new HttpError(409, w.attempts === 1 ? "Бұл сынақты тапсырып қойдың: бір-ақ рет тапсырылады." : `Барлық ${w.attempts} әрекетті пайдаландың.`);
    await tx.insert(N).values({ weekId: id, version: w.version, tasks: w.tasks, topics: w.topics, minutes: w.minutes }).onConflictDoNothing();
    const [r] = await tx.insert(T).values({ weekId: id, version: w.version, userId: me.id, no: list.length + 1, nick: p.nick, grade: p.grade, seed: FIXED + randomBytes(12).toString("base64url"), device: h, startedAt: now, deadline: deadlineOf(w, now) }).returning();
    return r;
  });
  if (e.device !== h) {
    await db.update(T).set({ device: h }).where(eq(T.id, e.id));
    await addEvents(db, e.id, [{ kind: "device" }], now);
  }
  return playOf(w, await versionOf(db, w, e.version), e, await answersOf(db, e.id), now);
}

const lastOf = async (db: Db, me: Me, id: string): Promise<Attempt | undefined> => (await attemptsOf(db, id, me.id))[0];

async function live(db: Db, me: Me, id: string, device: string, now: number) {
  const w = await openWeek(db, id);
  const e = await lastOf(db, me, id);
  if (!e) throw new HttpError(409, "Алдымен сынақты баста.");
  if (endedOf(e, now)) throw new HttpError(409, "Сынақ аяқталды: жауап енді қабылданбайды.");
  if (e.device !== hashOf(device)) {
    // Ескі бет әлі жұмыс істеп тұр: қатар сессия. Минутына бір реттен жиі жазылмайды
    const [last] = await db.select({ at: X.at }).from(X).where(and(eq(X.attemptId, e.id), eq(X.kind, "parallel"))).orderBy(desc(X.at)).limit(1);
    if (!last || now - last.at > 60_000) await addEvents(db, e.id, [{ kind: "parallel" }], now);
    throw new HttpError(409, "Сынақ басқа құрылғыда не басқа бетте ашылған. Осы жерде жалғастыру үшін «Осы құрылғыда жалғастыру» батырмасын бас.");
  }
  return { w, e };
}

export async function answerWeek(db: Db, me: Me, id: string, device: string, n: number, value: unknown, now = Date.now()) {
  const { w, e } = await live(db, me, id, device, now);
  const t = (await versionOf(db, w, e.version)).tasks[n];
  if (!t) throw new HttpError(422, "Мұндай тапсырма жоқ.");
  const blank = value === null || isBlank(value as Answer);
  const fit = blank ? null : fitAnswer(t, value as Answer);
  if (!blank && fit === null) throw new HttpError(422, "Жауап дұрыс пішінде емес. Бетті жаңартып көр.");
  if (blank) await db.delete(A).where(and(eq(A.attemptId, e.id), eq(A.n, n)));
  else await db.insert(A).values({ attemptId: e.id, n, value: fit!, at: now }).onConflictDoUpdate({ target: [A.attemptId, A.n], set: { value: fit!, at: now } });
  return { ok: true as const, at: now };
}

export async function eventsWeek(db: Db, me: Me, id: string, x: z.infer<typeof weekEvents>, now = Date.now()) {
  await openWeek(db, id);
  const e = await lastOf(db, me, id);
  if (e && !endedOf(e, now) && e.device === hashOf(x.device)) await addEvents(db, e.id, x.list, now);
  return { ok: true as const };
}

export async function finishWeek(db: Db, me: Me, id: string, device: string, now = Date.now()): Promise<WeekView> {
  const { e } = await live(db, me, id, device, now);
  await db.update(T).set({ submittedAt: now }).where(and(eq(T.id, e.id), isNull(T.submittedAt)));
  return weekView(db, me, id, now);
}

/* ───────────── Әкімші ───────────── */

const needAdmin = (me: Me) => { if (me.role !== "admin") throw new HttpError(403, "Апталық сынақты тек әкімші басқарады."); };
const metaOf = (w: Week): WeekMeta => ({ title: w.title, note: w.note, week: w.week, openAt: w.openAt, closeAt: w.closeAt, minutes: w.minutes, attempts: w.attempts, grades: WEEK_GRADES.filter((g) => w.grades.includes(g)) });

export async function adminWeeks(db: Db, me: Me): Promise<WeekAdminCard[]> {
  needAdmin(me);
  const n = db.select({ id: T.weekId, n: sql<number>`count(distinct ${T.userId})`.as("n") }).from(T).groupBy(T.weekId).as("n");
  const rows = await db.select({ w: W, n: n.n }).from(W).leftJoin(n, eq(n.id, W.id)).where(isNull(W.hiddenAt)).orderBy(desc(W.openAt)).limit(300);
  return rows.map(({ w, n }) => ({ id: w.id, ...metaOf(w), status: w.status as WeekStatus, size: countOf(w.tasks), count: Number(n ?? 0) }));
}

export async function adminWeek(db: Db, me: Me, id: string, now = Date.now()): Promise<WeekAdmin> {
  needAdmin(me);
  const w = await getWeek(db, id);
  for (const e of await db.select().from(T).where(and(eq(T.weekId, id), isNull(T.score)))) await settle(db, w, e, now);
  const rows = await db.select({ e: T, name: s.users.fullName, first: s.users.firstName, role: s.users.role, cert: s.ubtCertificates.code, named: s.ubtCertificates.name })
    .from(T).innerJoin(s.users, eq(s.users.id, T.userId)).leftJoin(s.ubtCertificates, eq(s.ubtCertificates.sessionId, T.sessionId)).where(eq(T.weekId, id));
  const kinds = rows.length ? await db.select({ id: X.attemptId, kind: X.kind, n: count() }).from(X).innerJoin(T, eq(T.id, X.attemptId)).where(eq(T.weekId, id)).groupBy(X.attemptId, X.kind) : [];
  // Орташа нәтиже соңғы нұсқа бойынша, қызметкердің сынап көргені есепке кірмейді
  const scored = rows.filter((r) => r.e.score !== null && r.e.version === w.version && r.role === "student");
  const by = new Map<string, Record<number, Answer>>();
  if (scored.length) for (const a of await db.select({ id: A.attemptId, n: A.n, value: A.value }).from(A).innerJoin(T, eq(T.id, A.attemptId)).where(eq(T.weekId, id))) by.set(a.id, { ...(by.get(a.id) ?? {}), [a.n]: a.value });
  const tasks = scored.length ? (await versionOf(db, w, w.version)).tasks : [];
  const stats = tasks.map((t, n) => {
    let got = 0, max = 0;
    for (const { e } of scored) { const m = markTask(t, n, e.seed, by.get(e.id)?.[n]); got += m.got; max += m.max; }
    return { n, avg: percentOf(got, max) };
  });
  const [{ n: used }] = await db.select({ n: count() }).from(N).where(and(eq(N.weekId, id), eq(N.version, w.version)));
  const entries: WeekEntry[] = rows.map(({ e, name, first, cert, named }) => ({
    id: e.id, no: e.no, userId: e.userId, nick: e.nick, name: named ?? name ?? first, grade: e.grade, startedAt: e.startedAt, submittedAt: e.submittedAt, got: e.score, max: e.max, ms: e.ms, answered: e.answered, version: e.version, flags: e.flags,
    kinds: Object.fromEntries(kinds.filter((k) => k.id === e.id).map((k) => [k.kind, k.n])), review: reviewOf(e.review), reviewNote: e.reviewNote, cert: named && reviewOf(e.review) === "ok" ? cert : null,
  }));
  return { id, meta: metaOf(w), tasks: w.tasks, topics: w.topics, version: w.version, locked: used > 0, status: w.status as WeekStatus, now, stats, entries: entries.sort((a, b) => (b.got ?? -1) - (a.got ?? -1) || (a.ms ?? 0) - (b.ms ?? 0)) };
}

/** Бір әрекеттің прокторинг журналы, уақыт белгісімен. Тек әкімшіге: сату бөліміне берілмейді. */
export async function weekLog(db: Db, me: Me, attemptId: string) {
  needAdmin(me);
  return isUuid(attemptId) ? db.select({ kind: X.kind, at: X.at, ms: X.ms }).from(X).where(eq(X.attemptId, attemptId)).orderBy(asc(X.at), asc(X.id)).limit(EVENTS_MAX) : [];
}

type Draft = { meta: WeekMeta; tasks: Task[]; topics: Record<string, WeekTopic> };
const trim = (x: Draft) => ({ ...x.meta, tasks: x.tasks, topics: Object.fromEntries(Object.entries(x.topics).filter(([n]) => Number(n) < x.tasks.length)) });

/** Нобай не өзгерту. Біреу бастап қойған нұсқа өзгермейді: түзету жаңа нұсқа ашады, келесі әрекеттер соны алады. */
export async function saveWeek(db: Db, me: Me, id: string | null, x: Draft): Promise<string> {
  needAdmin(me);
  const row = trim(x);
  if (!id) {
    const [r] = await db.insert(W).values({ ...row, createdBy: me.id }).returning({ id: W.id });
    await logAdmin(db, me.id, "Апталық сынақ: жаңа нобай", r.id, { title: row.title });
    return r.id;
  }
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [w] = await tx.select().from(W).where(eq(W.id, id)).for("update");
    if (!w) throw new HttpError(404, "Сынақ табылмады.");
    if (w.status === "archived") throw new HttpError(409, "Мұрағаттағы сынақ өзгермейді. Келесі аптаға көшіріп, сонда түзет.");
    if (w.status === "published") checkPublish(row, null);
    const changed = JSON.stringify([row.tasks, row.topics, row.minutes]) !== JSON.stringify([w.tasks, w.topics, w.minutes]);
    const [used] = changed ? await tx.select({ v: N.version }).from(N).where(and(eq(N.weekId, id), eq(N.version, w.version))) : [];
    await tx.update(W).set({ ...row, version: used ? w.version + 1 : w.version, updatedAt: new Date() }).where(eq(W.id, id));
    await logAdmin(tx, me.id, "Апталық сынақ: өзгерту", id, { title: row.title, tasks: row.tasks.length, version: used ? w.version + 1 : w.version });
  });
  return id;
}

/** Жариялау шарты: бос емес, әр сұрақтың дұрыс жауабы бар, мерзімі дұрыс. */
function checkPublish(w: { tasks: Task[]; openAt: number; closeAt: number }, now: number | null) {
  if (!w.tasks.length) throw new HttpError(422, "Бос сынақ жарияланбайды: кемі бір тапсырма қос.");
  const r = tasksSchema.safeParse(w.tasks);
  if (!r.success) { const i = r.error.issues[0]; throw new HttpError(422, `${Number(i.path[0]) + 1}-тапсырма: ${i.message}`); }
  if (w.closeAt <= w.openAt) throw new HttpError(422, "Аяқталу уақыты басталу уақытынан кейін болсын.");
  if (now !== null && w.closeAt <= now) throw new HttpError(422, "Аяқталу уақыты өтіп кеткен: жаңа уақыт қой.");
}

export type WeekMove = "publish" | "draft" | "close" | "archive" | "copy" | "remove";
export async function moveWeek(db: Db, me: Me, id: string, move: WeekMove, now = Date.now()): Promise<{ id: string }> {
  needAdmin(me);
  const w = await getWeek(db, id);
  const [{ n }] = await db.select({ n: count() }).from(T).where(eq(T.weekId, id));
  const set = (x: Partial<typeof W.$inferInsert>) => db.update(W).set({ ...x, updatedAt: new Date(now) }).where(eq(W.id, id));
  let out = id;
  switch (move) {
    case "publish":
      if (w.status === "archived") throw new HttpError(409, "Мұрағаттағы сынақ қайта жарияланбайды. Келесі аптаға көшір.");
      checkPublish(w, now);
      await set({ status: "published", publishedAt: new Date(now) });
      break;
    case "draft":
      if (n) throw new HttpError(409, "Бұл сынақты бастағандар бар: нобайға қайтаруға болмайды. Оны жабуға болады.");
      await set({ status: "draft", publishedAt: null });
      break;
    case "close":
      if (w.status !== "published") throw new HttpError(409, "Тек жарияланған сынақ жабылады.");
      // Бастап қойған оқушы өз уақытын толық пайдаланады, жаңа әрекет ашылмайды
      await set({ status: "closed" });
      break;
    case "archive":
      if (w.status === "published" && now < w.closeAt) throw new HttpError(409, "Алдымен сынақты жап.");
      await set({ status: "archived" });
      break;
    case "copy": {
      const [r] = await db.insert(W).values({ ...metaOf(w), ...shiftWeek(w, now), tasks: w.tasks, topics: w.topics, createdBy: me.id }).returning({ id: W.id });
      out = r.id;
      break;
    }
    case "remove":
      if (n) throw new HttpError(409, "Бұл сынақты тапсырғандар бар: өшірілмейді, мұрағатқа жіберуге болады.");
      await db.delete(W).where(eq(W.id, id));
      break;
  }
  await logAdmin(db, me.id, `Апталық сынақ: ${{ publish: "жариялау", draft: "нобайға қайтару", close: "жабу", archive: "мұрағат", copy: "келесі аптаға көшіру", remove: "өшіру" }[move]}`, id, { title: w.title, ...(move === "copy" ? { copy: out } : {}) });
  return { id: out };
}

/** Нәтиженің күшін жою (dq) не қайтару (ok). Себебі міндетті: белгі өздігінен ештеңені жоймайды, шешімді адам қабылдайды. */
export async function reviewWeek(db: Db, me: Me, attemptId: string, verdict: Review, note: string, now = Date.now()) {
  needAdmin(me);
  const [r] = await db.update(T).set({ review: verdict, reviewNote: note, reviewedBy: me.id, reviewedAt: now }).where(and(eq(T.id, attemptId), sql`${T.score} is not null`, ne(T.answered, 0))).returning({ nick: T.nick, userId: T.userId, weekId: T.weekId });
  if (!r) throw new HttpError(409, "Оқушы сынақты әлі аяқтамаған.");
  await db.insert(s.notifications).values({
    userId: r.userId, title: "Апталық ҰБТ сынағының нәтижесі", href: `/ubt/week/${r.weekId}`,
    text: verdict === "ok" ? "Нәтижең қайтарылды. Сертификатыңды аша аласың." : `Нәтижеңнің күші жойылды. Себебі: ${note}`,
  });
  await logAdmin(db, me.id, "Апталық сынақ: нәтиже күші", attemptId, { nick: r.nick, verdict, note });
}