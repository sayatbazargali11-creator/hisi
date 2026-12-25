import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  type AdminCard, type AdminOlymp, type Answer, type BoardRow, type PromoInfo, CLIENT_EVENTS, DEFAULT_TH, DEGREE, type Degree, type Diploma, FAST_MS, GRACE_MS, type Meta, type Mine, type OlympCard, type OlympView, type Prize, type Result, type Task, XP_FOR,
  degreeOf, endOf, fitAnswer, groupRank, isBlank, lateOf, markTask, maxScore, percentOf, placeIn, tgUserSchema, totalOf, viewOf,
} from "@/lib/olympiad";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { newCode } from "./cert";
import { dayOf } from "./progress";
import { logAdmin } from "./rating";
import type { Me } from "./users";

type Olymp = typeof s.olympiads.$inferSelect;
type Entry = typeof s.olympEntries.$inferSelect;

const o_ = s.olympiads, e_ = s.olympEntries, a_ = s.olympAnswers, ev_ = s.olympEvents;
/** Қатысушыға тек осылар көрінеді: жоба мен тексерудегі олимпиада оқушыға ашылмайды. */
const PUBLIC = ["published", "final", "cancelled"] as const;
/** Бір қатысушыдан сақталатын прокторинг оқиғаларының шегі */
const EVENTS_MAX = 300;

export const deviceSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "Құрылғы белгісі дұрыс емес. Бетті жаңарт.");
const hashOf = (x: string) => createHash("sha256").update(x).digest("hex");
const over = (o: Olymp, now: number) => now >= endOf(o) + GRACE_MS;

/* ───────────── Кодтар ───────────── */

const ABC = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const part = () => Array.from(randomBytes(4), (b) => ABC[b % ABC.length]).join("");
const newPromo = () => `OL-${part()}-${part()}`;

/* ───────────── Оқу ───────────── */

async function getOlymp(db: Db, id: string): Promise<Olymp> {
  const [o] = await db.select().from(o_).where(eq(o_.id, id));
  if (!o) throw new HttpError(404, "Олимпиада табылмады.");
  return o;
}

async function publicOlymp(db: Db, id: string): Promise<Olymp> {
  const o = await getOlymp(db, id);
  if (!(PUBLIC as readonly string[]).includes(o.status)) throw new HttpError(404, "Олимпиада табылмады.");
  return o;
}

async function entryOf(db: Db, id: string, userId: string): Promise<Entry | null> {
  const [e] = await db.select().from(e_).where(and(eq(e_.olympId, id), eq(e_.userId, userId)));
  return e ?? null;
}

async function counts(db: Db, ids: string[]) {
  if (!ids.length) return new Map<string, number>();
  const r = await db.select({ id: e_.olympId, n: count() }).from(e_).where(inArray(e_.olympId, ids)).groupBy(e_.olympId);
  return new Map(r.map((x) => [x.id, x.n]));
}

const mineOf = (e: Entry | null): Mine | null => (e ? { registeredAt: e.registeredAt, startedAt: e.startedAt, submittedAt: e.submittedAt } : null);

const cardOf = (o: Olymp, n: number, e: Entry | null): OlympCard => ({
  id: o.id, title: o.title, note: o.note, startAt: o.startAt, minutes: o.minutes, late: o.late, status: o.status,
  count: n, size: o.tasks.length, max: maxScore(o.tasks), prize: o.prize, mine: mineOf(e),
});

async function myAnswers(db: Db, id: string, userId: string): Promise<Record<number, Answer>> {
  const list = await db.select({ n: a_.n, value: a_.value }).from(a_).where(and(eq(a_.olympId, id), eq(a_.userId, userId)));
  return Object.fromEntries(list.map((x) => [x.n, x.value]));
}

export async function managerOf(db: Db): Promise<string | null> {
  const [r] = await db.select().from(s.settings).where(eq(s.settings.key, "olymp"));
  const v = z.object({ manager: z.string().nullable() }).safeParse(r?.value);
  return v.success ? v.data.manager : null;
}

/* ───────────── Оқушы: тізім мен бет ───────────── */

/** Жарияланған, біткен және тоқтатылған олимпиадалар: ең жақыны алдымен. */
export async function listOlympiads(db: Db, me: Me | null, now = Date.now()) {
  const list = await db.select().from(o_).where(inArray(o_.status, [...PUBLIC])).orderBy(desc(o_.startAt)).limit(40);
  const n = await counts(db, list.map((o) => o.id));
  const mine = me && list.length ? await db.select().from(e_).where(and(eq(e_.userId, me.id), inArray(e_.olympId, list.map((o) => o.id)))) : [];
  return { now, list: list.map((o) => cardOf(o, n.get(o.id) ?? 0, mine.find((e) => e.olympId === o.id) ?? null)) };
}

/** Нәтижеге кіретіндер: бастаған, кемі бір тапсырмаға жауап берген және шеттетілмеген. */
const eligible = (e: Entry) => e.startedAt !== null && (e.answered ?? 0) > 0 && e.review !== "dq";

function ranked(o: Olymp, list: Entry[]) {
  if (o.status === "final") return list.filter((e) => e.place !== null).map((e) => ({ e, place: e.place!, of: e.placeOf! }));
  return placeIn(list.filter(eligible).map((e) => ({ e, group: e.grade, got: e.score ?? 0, ms: e.ms ?? 0 }))).map((r) => ({ e: r.e, place: r.place, of: r.of }));
}

const TOP = 20;

function board(o: Olymp, list: Entry[], meId: string) {
  const groups = new Map<string, BoardRow[]>();
  for (const r of ranked(o, list).sort((a, b) => a.place - b.place)) {
    const row: BoardRow = { place: r.place, nick: r.e.nick, grade: r.e.grade, region: r.e.region, got: r.e.score ?? 0, max: r.e.max ?? 0, ms: r.e.ms ?? 0, me: r.e.userId === meId };
    const g = groups.get(r.e.grade) ?? [];
    if (g.length < TOP || row.me) g.push(row);
    groups.set(r.e.grade, g);
  }
  return [...groups.entries()].sort((a, b) => groupRank(a[0]) - groupRank(b[0]) || a[0].localeCompare(b[0])).map(([grade, rows]) => ({ grade, rows }));
}

/** Оқушының олимпиада беті. Тапсырмалар мұнда тек олимпиада біткен соң беріледі, жүріп жатқанда — тек start арқылы. */
export async function olympView(db: Db, me: Me, id: string, now = Date.now()): Promise<OlympView> {
  let o = await publicOlymp(db, id);
  o = await settle(db, o, now);
  const e = await entryOf(db, id, me.id);
  const [{ n }] = await db.select({ n: count() }).from(e_).where(eq(e_.olympId, id));
  const view: OlympView = { ...cardOf(o, n, e), now };
  if (!over(o, now) || o.status === "cancelled") return view;
  const all = await db.select().from(e_).where(and(eq(e_.olympId, id), isNotNull(e_.startedAt)));
  view.board = board(o, all, me.id);
  if (!e?.startedAt) return view;
  const answers = await myAnswers(db, id, me.id);
  view.tasks = viewOf(o.tasks, e.seed);
  view.answers = answers;
  view.review = o.tasks.map((t, i) => ({ n: i, ...markTask(t, i, e.seed, answers[i]) }));
  const mine = ranked(o, all).find((r) => r.e.userId === me.id);
  const final = o.status === "final";
  const got = e.score ?? 0, max = e.max ?? maxScore(o.tasks);
  const result: Result = {
    got, max, percent: percentOf(got, max), answered: e.answered ?? 0, ms: e.ms ?? 0, prelim: !final, dq: e.review === "dq",
    place: mine?.place ?? null, of: mine?.of ?? null,
    degree: final ? (e.degree as Degree | null) : mine ? degreeOf(got, max, o.prize?.th ?? DEFAULT_TH) : null,
    xp: final ? e.xp : null, diploma: final ? e.diploma : null,
    promo: final && e.promo ? { code: e.promo, off: e.promoOff ?? 0, until: e.promoUntil ?? 0, usedAt: e.promoUsedAt } : null,
  };
  view.result = result;
  if (result.promo) view.manager = await managerOf(db);
  return view;
}

/* ───────────── Оқушы: әрекеттер ───────────── */

async function profileOf(db: Db, userId: string) {
  const [p] = await db.select({ nick: s.profiles.nick, grade: s.profiles.grade, region: s.profiles.region, show: s.profiles.showRegion }).from(s.profiles).where(eq(s.profiles.userId, userId));
  if (!p) throw new HttpError(404, "Профиль табылмады.");
  return p;
}

async function register(db: Db, me: Me, o: Olymp, now: number) {
  const p = await profileOf(db, me.id);
  await db.insert(e_).values({ olympId: o.id, userId: me.id, nick: p.nick, grade: p.grade, region: p.show ? p.region : null, seed: randomBytes(12).toString("base64url"), registeredAt: now }).onConflictDoNothing();
}

/** «Қатысамын»: олимпиада басталғанға дейін және басталған соң кешігіп кіру уақыты біткенше. */
export async function join(db: Db, me: Me, id: string, now = Date.now()) {
  const o = await publicOlymp(db, id);
  if (o.status !== "published") throw new HttpError(409, "Бұл олимпиадаға тіркелу жабық.");
  if (now >= lateOf(o)) throw new HttpError(409, "Тіркелу жабылды: олимпиада басталып кетті.");
  await register(db, me, o, now);
  return olympView(db, me, id, now);
}

/** Тіркелуден бас тарту: тек олимпиада басталғанға дейін. */
export async function leave(db: Db, me: Me, id: string, now = Date.now()) {
  const o = await publicOlymp(db, id);
  if (now >= o.startAt) throw new HttpError(409, "Олимпиада басталды: енді бас тартуға болмайды.");
  await db.delete(e_).where(and(eq(e_.olympId, id), eq(e_.userId, me.id), sql`${e_.startedAt} is null`));
  return olympView(db, me, id, now);
}

async function addEvents(db: Db, o: Olymp, userId: string, list: { kind: string; ms?: number | null }[], now: number) {
  if (!list.length) return;
  const [{ n }] = await db.select({ n: count() }).from(ev_).where(and(eq(ev_.olympId, o.id), eq(ev_.userId, userId)));
  const room = Math.max(0, EVENTS_MAX - n);
  if (room) await db.insert(ev_).values(list.slice(0, room).map((x) => ({ olympId: o.id, userId, kind: x.kind, at: now, ms: x.ms ?? null })));
  await db.update(e_).set({ flags: sql`${e_.flags} + ${list.length}` }).where(and(eq(e_.olympId, o.id), eq(e_.userId, userId)));
}

/**
 * Олимпиаданы бастау не жалғастыру. Бет ашылған құрылғының белгісі сақталады (ізі ғана).
 * Басқа құрылғыдан не беттен ашса, жұмыс сонда ауысады, ал бұл оқиға тексеруге жазылады.
 */
export async function start(db: Db, me: Me, id: string, device: string, now = Date.now()): Promise<OlympView> {
  const o = await publicOlymp(db, id);
  if (o.status !== "published") throw new HttpError(409, "Бұл олимпиада жүрмейді.");
  if (now < o.startAt) throw new HttpError(409, "Олимпиада әлі басталған жоқ.");
  if (now >= endOf(o)) throw new HttpError(409, "Олимпиада аяқталды.");
  let e = await entryOf(db, id, me.id);
  if (!e?.startedAt && now >= lateOf(o)) throw new HttpError(409, `Кіру уақыты өтіп кетті: олимпиада басталған соң ${o.late} минутқа дейін ғана кіруге болады.`);
  if (!e) { await register(db, me, o, now); e = await entryOf(db, id, me.id); }
  if (e?.submittedAt) throw new HttpError(409, "Сен жұмысыңды тапсырып қойдың. Нәтиже олимпиада біткен соң шығады.");
  const h = hashOf(device);
  const moved = await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [x] = await tx.select().from(e_).where(and(eq(e_.olympId, id), eq(e_.userId, me.id))).for("update");
    if (!x) throw new HttpError(409, "Тіркелу табылмады. Бетті жаңарт.");
    if (x.device === h) return false;
    await tx.update(e_).set({ device: h, startedAt: x.startedAt ?? now }).where(and(eq(e_.olympId, id), eq(e_.userId, me.id)));
    return x.device !== null;
  });
  if (moved) await addEvents(db, o, me.id, [{ kind: "device" }], now);
  const fresh = (await entryOf(db, id, me.id))!;
  const [{ n }] = await db.select({ n: count() }).from(e_).where(eq(e_.olympId, id));
  return { ...cardOf(o, n, fresh), now, tasks: viewOf(o.tasks, fresh.seed), answers: await myAnswers(db, id, me.id) };
}

/** Жауап беруге бола ма: олимпиада жүріп жатыр, жұмыс тапсырылмаған, бет осы құрылғыда ашық. */
async function liveEntry(db: Db, me: Me, id: string, device: string, now: number) {
  const o = await publicOlymp(db, id);
  if (o.status !== "published" || now > endOf(o) + GRACE_MS) throw new HttpError(409, "Олимпиада аяқталды: жауап енді қабылданбайды.");
  const e = await entryOf(db, id, me.id);
  if (!e?.startedAt) throw new HttpError(409, "Алдымен олимпиаданы баста.");
  if (e.submittedAt) throw new HttpError(409, "Жұмыс тапсырылған: жауапты енді өзгертуге болмайды.");
  if (e.device !== hashOf(device)) throw new HttpError(409, "Олимпиада басқа құрылғыда не басқа бетте ашылған. Осы жерде жалғастыру үшін «Осы құрылғыда жалғастыру» батырмасын бас.");
  return { o, e };
}

export const answerBody = z.object({ device: deviceSchema, n: z.number().int().min(0).max(59), value: z.unknown() });

export async function saveAnswer(db: Db, me: Me, id: string, device: string, n: number, value: unknown, now = Date.now()) {
  const { o } = await liveEntry(db, me, id, device, now);
  const t = o.tasks[n];
  if (!t) throw new HttpError(422, "Мұндай тапсырма жоқ.");
  const blank = value === null || isBlank(value as Answer);
  const fit = blank ? null : fitAnswer(t, value as Answer);
  if (!blank && fit === null) throw new HttpError(422, "Жауап дұрыс пішінде емес. Бетті жаңартып көр.");
  const key = and(eq(a_.olympId, id), eq(a_.userId, me.id), eq(a_.n, n));
  if (blank) await db.delete(a_).where(key);
  else await db.insert(a_).values({ olympId: id, userId: me.id, n, value: fit!, at: now }).onConflictDoUpdate({ target: [a_.olympId, a_.userId, a_.n], set: { value: fit!, at: now } });
  return { ok: true as const, at: now };
}

export const eventsBody = z.object({ device: deviceSchema, list: z.array(z.object({ kind: z.enum(CLIENT_EVENTS), ms: z.number().int().min(0).max(3 * 3_600_000).optional() })).min(1).max(20) });

/** Беттен шығу, көшіру т.б. Тек түрі мен уақыты жазылады. */
export async function saveEvents(db: Db, me: Me, id: string, x: z.infer<typeof eventsBody>, now = Date.now()) {
  const o = await publicOlymp(db, id);
  if (o.status !== "published" || now > endOf(o) + GRACE_MS) return { ok: true as const };
  const e = await entryOf(db, id, me.id);
  if (!e?.startedAt || e.submittedAt) return { ok: true as const };
  await addEvents(db, o, me.id, x.list, now);
  return { ok: true as const };
}

/** Жұмысты мерзімінен бұрын тапсыру. Уақыт біткенде жұмыс өзі тапсырылған болып саналады. */
export async function finish(db: Db, me: Me, id: string, device: string, now = Date.now()) {
  await liveEntry(db, me, id, device, now);
  await db.update(e_).set({ submittedAt: now }).where(and(eq(e_.olympId, id), eq(e_.userId, me.id), sql`${e_.submittedAt} is null`));
  return olympView(db, me, id, now);
}

/* ───────────── Ұпай ───────────── */

/**
 * Олимпиада біткен соң бір-ақ рет: әр қатысушының ұпайы, уақыты және «тым жылдам» белгісі.
 * Мұны кез келген оқушының не әкімшінің беті шақыра береді: екінші рет шақырылса, ештеңе өзгермейді.
 */
export async function settle(db: Db, o: Olymp, now = Date.now()): Promise<Olymp> {
  if (o.status !== "published" || o.scoredAt || !over(o, now)) return o;
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [claim] = await tx.update(o_).set({ scoredAt: now }).where(and(eq(o_.id, o.id), sql`${o_.scoredAt} is null`)).returning();
    if (!claim) return (await getOlymp(tx, o.id));
    const list = await tx.select().from(e_).where(and(eq(e_.olympId, o.id), isNotNull(e_.startedAt)));
    const answers = await tx.select({ userId: a_.userId, n: a_.n, value: a_.value }).from(a_).where(eq(a_.olympId, o.id));
    const by = new Map<string, Record<number, Answer>>();
    for (const a of answers) by.set(a.userId, { ...(by.get(a.userId) ?? {}), [a.n]: a.value });
    const end = endOf(o);
    const rows = list.map((e) => {
      const t = totalOf(o.tasks, e.seed, by.get(e.userId) ?? {});
      const ms = Math.max(0, Math.min(e.submittedAt ?? end, end) - e.startedAt!);
      const fast = t.answered > 0 && t.answered >= o.tasks.length / 2 && ms < FAST_MS * o.tasks.length ? 1 : 0;
      return { userId: e.userId, got: t.got, max: t.max, ms, answered: t.answered, fast };
    });
    for (let i = 0; i < rows.length; i += 400) {
      const chunk = rows.slice(i, i + 400);
      await tx.execute(sql`update ${e_} as e set score = v.score, max = v.max, ms = v.ms, answered = v.answered, flags = e.flags + v.fast
        from (values ${sql.join(chunk.map((r) => sql`(${r.userId}::uuid, ${r.got}::int, ${r.max}::int, ${r.ms}::int, ${r.answered}::int, ${r.fast}::int)`), sql`, `)}) as v(user_id, score, max, ms, answered, fast)
        where e.olymp_id = ${o.id} and e.user_id = v.user_id`);
    }
    const fast = rows.filter((r) => r.fast);
    if (fast.length) await tx.insert(ev_).values(fast.map((r) => ({ olympId: o.id, userId: r.userId, kind: "fast", at: now, ms: r.ms })));
    return claim;
  });
}

/* ───────────── Диплом ───────────── */

const diplomaOf = (o: Olymp, e: Entry): Diploma => ({
  code: e.diploma!, at: o.finalAt!, nick: e.nick, grade: e.grade, title: o.title, startAt: o.startAt,
  degree: e.degree as Degree, place: e.place!, of: e.placeOf!, got: e.score ?? 0, max: e.max ?? 0,
});

/** Оқушының өз дипломы не қатысушы сертификаты. */
export async function myDiploma(db: Db, me: Me, id: string): Promise<Diploma> {
  const o = await publicOlymp(db, id);
  const e = await entryOf(db, id, me.id);
  if (o.status !== "final" || !e?.diploma) throw new HttpError(404, "Диплом әлі берілмеген: нәтиже бекітілгенде шығады.");
  return diplomaOf(o, e);
}

/** QR арқылы тексеру: бүркеншік ат, сынып, дәреже мен орын ғана. */
export async function diplomaByCode(db: Db, code: string): Promise<Diploma | null> {
  const [r] = await db.select({ o: o_, e: e_ }).from(e_).innerJoin(o_, eq(o_.id, e_.olympId)).where(and(eq(e_.diploma, code), eq(o_.status, "final")));
  return r ? diplomaOf(r.o, r.e) : null;
}

/* ───────────── Мұғалім мен әкімші ───────────── */

const ROLE_ERR = new HttpError(403, "Бұл әрекет тек әкімшіге рұқсат етілген.");
const isAdmin = (me: Me) => me.role === "admin";

export async function adminList(db: Db): Promise<AdminCard[]> {
  const list = await db.select({ o: o_, author: s.profiles.nick }).from(o_).leftJoin(s.profiles, eq(s.profiles.userId, o_.createdBy)).orderBy(desc(o_.startAt)).limit(200);
  const n = await counts(db, list.map((x) => x.o.id));
  return list.map(({ o, author }) => ({ id: o.id, title: o.title, startAt: o.startAt, minutes: o.minutes, late: o.late, status: o.status, tasks: o.tasks.length, count: n.get(o.id) ?? 0, author, updatedAt: o.updatedAt.getTime() }));
}

const metaOf = (o: Olymp): Meta => ({ title: o.title, note: o.note, startAt: o.startAt, minutes: o.minutes, late: o.late });

export async function adminGet(db: Db, me: Me, id: string, now = Date.now()): Promise<AdminOlymp> {
  let o = await getOlymp(db, id);
  o = await settle(db, o, now);
  const list = await db.select().from(e_).where(eq(e_.olympId, id));
  const started = list.filter((e) => e.startedAt !== null);
  const stats: AdminOlymp["stats"] = [];
  if (o.scoredAt && started.length) {
    const answers = await db.select({ userId: a_.userId, n: a_.n, value: a_.value }).from(a_).where(eq(a_.olympId, id));
    const by = new Map<string, Record<number, Answer>>();
    for (const a of answers) by.set(a.userId, { ...(by.get(a.userId) ?? {}), [a.n]: a.value });
    o.tasks.forEach((t, n) => {
      let got = 0, max = 0;
      for (const e of started) { const m = markTask(t, n, e.seed, by.get(e.userId)?.[n]); got += m.got; max += m.max; }
      stats.push({ n, avg: percentOf(got, max) });
    });
  }
  const out: AdminOlymp = { id: o.id, meta: metaOf(o), tasks: o.tasks, prize: o.prize, status: o.status, scoredAt: o.scoredAt, finalAt: o.finalAt, now, count: list.length, started: started.length, stats };
  if (!isAdmin(me)) return out;
  const kinds = await db.select({ userId: ev_.userId, kind: ev_.kind, n: count() }).from(ev_).where(eq(ev_.olympId, id)).groupBy(ev_.userId, ev_.kind);
  const pre = new Map(ranked(o, started).map((r) => [r.e.userId, r]));
  out.entries = list.map((e) => ({
    userId: e.userId, nick: e.nick, grade: e.grade, startedAt: e.startedAt, submittedAt: e.submittedAt, got: e.score, max: e.max, ms: e.ms, answered: e.answered,
    flags: e.flags, kinds: Object.fromEntries(kinds.filter((k) => k.userId === e.userId).map((k) => [k.kind, k.n])), review: e.review, reviewNote: e.reviewNote,
    place: pre.get(e.userId)?.place ?? null, of: pre.get(e.userId)?.of ?? null, degree: e.degree ?? (pre.has(e.userId) && o.scoredAt ? degreeOf(e.score ?? 0, e.max ?? 0, o.prize?.th ?? DEFAULT_TH) : null),
    diploma: e.diploma, promo: e.promo, promoOff: e.promoOff, promoUsedAt: e.promoUsedAt,
  })).sort((a, b) => groupRank(a.grade) - groupRank(b.grade) || (a.place ?? 1e9) - (b.place ?? 1e9) || (b.startedAt ? 1 : 0) - (a.startedAt ? 1 : 0));
  return out;
}

/** Бір қатысушының прокторинг журналы: оқиға түрі мен уақыты. */
export async function entryLog(db: Db, id: string, userId: string) {
  return db.select({ kind: ev_.kind, at: ev_.at, ms: ev_.ms }).from(ev_).where(and(eq(ev_.olympId, id), eq(ev_.userId, userId))).orderBy(asc(ev_.at), asc(ev_.id)).limit(EVENTS_MAX);
}

export async function createOlymp(db: Db, me: Me, meta: Meta, tasks: Task[]) {
  const [o] = await db.insert(o_).values({ ...meta, tasks, status: "draft", createdBy: me.id, updatedBy: me.id }).returning({ id: o_.id });
  await logAdmin(db, me.id, "Олимпиада жобасы", o.id, { title: meta.title });
  return o.id;
}

/** Өзгерту: мұғалім жоба мен тексерудегісін, әкімші басталғанға дейін жарияланғанын да. Басталған олимпиада өзгермейді. */
export async function saveOlymp(db: Db, me: Me, id: string, meta: Meta, tasks: Task[], now = Date.now()) {
  const o = await getOlymp(db, id);
  if (o.status === "published") {
    if (!isAdmin(me)) throw new HttpError(403, "Жарияланған олимпиаданы тек әкімші өзгерте алады.");
    if (now >= o.startAt) throw new HttpError(409, "Олимпиада басталды: тапсырмаларды енді өзгертуге болмайды.");
    if (meta.startAt <= now) throw new HttpError(422, "Басталу уақыты келешекте болсын.");
    if (!tasks.length) throw new HttpError(422, "Жарияланған олимпиадада кемі бір тапсырма болсын.");
  } else if (o.status !== "draft" && o.status !== "review") throw new HttpError(409, "Бұл олимпиаданы енді өзгертуге болмайды.");
  await db.update(o_).set({ ...meta, tasks, updatedBy: me.id, updatedAt: new Date(now) }).where(eq(o_.id, id));
  await logAdmin(db, me.id, "Олимпиаданы өзгерту", id, { title: meta.title, tasks: tasks.length, status: o.status });
}

export type Move = "submit" | "back" | "publish" | "unpublish" | "cancel" | "remove";

/** Күйін ауыстыру. Мұғалім: жоба → тексеру → жоба, жобаны өшіру. Әкімші: жариялау, жариялаудан алу, тоқтату. */
export async function moveOlymp(db: Db, me: Me, id: string, move: Move, prize?: Prize, now = Date.now()) {
  const o = await getOlymp(db, id);
  const set = async (status: Olymp["status"], extra: Partial<Olymp> = {}) => {
    const [r] = await db.update(o_).set({ status, updatedBy: me.id, updatedAt: new Date(now), ...extra }).where(and(eq(o_.id, id), eq(o_.status, o.status))).returning({ id: o_.id });
    if (!r) throw new HttpError(409, "Олимпиаданың күйі өзгеріп кетті. Бетті жаңарт.");
  };
  switch (move) {
    case "submit":
      if (o.status !== "draft") throw new HttpError(409, "Тексеруге тек жобаны жіберуге болады.");
      if (!o.tasks.length) throw new HttpError(422, "Алдымен кемі бір тапсырма қос.");
      await set("review");
      break;
    case "back":
      if (o.status !== "review") throw new HttpError(409, "Бұл олимпиада тексеруде емес.");
      await set("draft");
      break;
    case "publish":
      if (!isAdmin(me)) throw ROLE_ERR;
      if (o.status !== "draft" && o.status !== "review") throw new HttpError(409, "Бұл олимпиада жарияланып қойған.");
      if (!o.tasks.length) throw new HttpError(422, "Олимпиадада кемі бір тапсырма болсын.");
      if (o.startAt <= now) throw new HttpError(422, "Басталу уақыты өтіп кеткен: жаңа уақыт қой.");
      if (!prize) throw new HttpError(422, "Жүлде шарттарын толтыр.");
      await set("published", { prize, approvedBy: me.id });
      break;
    case "unpublish":
      if (!isAdmin(me)) throw ROLE_ERR;
      if (o.status !== "published" || now >= o.startAt) throw new HttpError(409, "Жариялаудан тек басталмаған олимпиаданы алуға болады.");
      await set("draft");
      break;
    case "cancel": {
      if (!isAdmin(me)) throw ROLE_ERR;
      if (o.status !== "published") throw new HttpError(409, "Тек жарияланған олимпиаданы тоқтатуға болады.");
      await set("cancelled");
      const list = await db.select({ userId: e_.userId }).from(e_).where(eq(e_.olympId, id));
      for (let i = 0; i < list.length; i += 500) await db.insert(s.notifications).values(list.slice(i, i + 500).map((e) => ({ userId: e.userId, title: "Олимпиада тоқтатылды", text: `«${o.title}» өтпейді. Келесі олимпиаданың уақытын «Олимпиадалар» бөлімінен көр.`, href: "/olympiad" })));
      break;
    }
    case "remove": {
      if (o.status !== "draft") throw new HttpError(409, "Тек жобаны өшіруге болады.");
      const [{ n }] = await db.select({ n: count() }).from(e_).where(eq(e_.olympId, id));
      if (n) throw new HttpError(409, "Бұл олимпиадаға тіркелгендер бар: өшіруге болмайды.");
      await db.delete(o_).where(and(eq(o_.id, id), eq(o_.status, "draft")));
      break;
    }
  }
  await logAdmin(db, me.id, `Олимпиада: ${move}`, id, { title: o.title, ...(prize ? { prize } : {}) });
}

/** Тексеру: прокторинг белгісі бар нәтижені қалдыру (ok) не шеттету (dq). Нәтиже бекітілгенше ғана. */
export async function reviewEntry(db: Db, me: Me, id: string, userId: string, verdict: "ok" | "dq" | "none", note: string | null) {
  if (!isAdmin(me)) throw ROLE_ERR;
  const o = await getOlymp(db, id);
  if (o.status !== "published" || !o.scoredAt) throw new HttpError(409, "Тексеру олимпиада біткен соң, нәтиже бекітілгенше ғана жүреді.");
  const [r] = await db.update(e_).set({ review: verdict, reviewNote: note, reviewedBy: me.id }).where(and(eq(e_.olympId, id), eq(e_.userId, userId), isNotNull(e_.startedAt))).returning({ nick: e_.nick });
  if (!r) throw new HttpError(404, "Қатысушы табылмады.");
  await logAdmin(db, me.id, "Олимпиада: тексеру", id, { nick: r.nick, verdict, note });
}

/** Бірегей кодтар: бұрын берілгендермен (ҰБТ сертификаттары да) қайталанбайды. */
async function freshCodes(db: Db, n: number, make: () => string, taken: (codes: string[]) => Promise<string[]>) {
  const out = new Set<string>();
  for (let i = 0; i < 5 && out.size < n; i++) {
    const batch = new Set<string>();
    while (batch.size < n - out.size) { const c = make(); if (!out.has(c)) batch.add(c); }
    const bad = new Set(await taken([...batch]));
    for (const c of batch) if (!bad.has(c)) out.add(c);
  }
  if (out.size < n) throw new Error("бірегей код жасалмады");
  return [...out];
}

/**
 * Нәтижені бекіту: орын (сынып ішінде), дәреже, диплом мен промокод, XP, медаль және хабарлама.
 * Бір-ақ рет: күйі final болған соң қайта шақырылса, қате қайтады.
 */
export async function finalize(db: Db, me: Me, id: string, now = Date.now()) {
  if (!isAdmin(me)) throw ROLE_ERR;
  let o = await getOlymp(db, id);
  o = await settle(db, o, now);
  if (o.status !== "published" || !o.scoredAt) throw new HttpError(409, "Нәтижені олимпиада біткен соң ғана бекітуге болады.");
  const prize = o.prize;
  if (!prize) throw new HttpError(409, "Жүлде шарттары жоқ.");
  const done = await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [claim] = await tx.update(o_).set({ status: "final", finalAt: now, finalBy: me.id, updatedAt: new Date(now) }).where(and(eq(o_.id, id), eq(o_.status, "published"))).returning({ id: o_.id });
    if (!claim) throw new HttpError(409, "Нәтиже бекітіліп қойған.");
    const list = await tx.select().from(e_).where(and(eq(e_.olympId, id), isNotNull(e_.startedAt)));
    const placed = placeIn(list.filter(eligible).map((e) => ({ e, group: e.grade, got: e.score ?? 0, ms: e.ms ?? 0 })));
    const diplomas = await freshCodes(tx, placed.length, () => newCode(now), async (codes) => [
      ...(await tx.select({ c: e_.diploma }).from(e_).where(inArray(e_.diploma, codes))).map((x) => x.c!),
      ...(await tx.select({ c: s.ubtCertificates.code }).from(s.ubtCertificates).where(inArray(s.ubtCertificates.code, codes))).map((x) => x.c),
    ]);
    const rows = placed.map((r, i) => {
      const degree = degreeOf(r.got, r.e.max ?? 0, prize.th);
      return { userId: r.e.userId, nick: r.e.nick, grade: r.e.grade, place: r.place, of: r.of, degree, xp: XP_FOR[degree], diploma: diplomas[i], off: prize.off[degree] };
    });
    const promos = await freshCodes(tx, rows.filter((r) => r.off > 0).length, newPromo, async (codes) => (await tx.select({ c: e_.promo }).from(e_).where(inArray(e_.promo, codes))).map((x) => x.c!));
    const until = now + prize.days * 86_400_000;
    let k = 0;
    const full = rows.map((r) => ({ ...r, promo: r.off > 0 ? promos[k++] : null }));
    for (let i = 0; i < full.length; i += 300) {
      const chunk = full.slice(i, i + 300);
      await tx.execute(sql`update ${e_} as e set place = v.place, place_of = v.place_of, degree = v.degree, xp = v.xp, diploma = v.diploma, promo = v.promo, promo_off = v.promo_off, promo_until = v.promo_until
        from (values ${sql.join(chunk.map((r) => sql`(${r.userId}::uuid, ${r.place}::int, ${r.of}::int, ${r.degree}::text, ${r.xp}::int, ${r.diploma}::text, ${r.promo}::text, ${r.promo ? r.off : null}::int, ${r.promo ? until : null}::bigint)`), sql`, `)})
          as v(user_id, place, place_of, degree, xp, diploma, promo, promo_off, promo_until)
        where e.olymp_id = ${id} and e.user_id = v.user_id`);
      // XP олимпиада өткен күнге жазылады: оқушы сол күні қатысты (әкімші бекіткен күн оқушының белсенді күні емес)
      await tx.insert(s.xpTransactions).values(chunk.map((r) => ({ userId: r.userId, day: dayOf(o.startAt), amount: r.xp, reason: `Олимпиада: ${DEGREE[r.degree].short}` })));
      await tx.execute(sql`update ${s.profiles} as p set xp = p.xp + v.xp, updated_at = now()
        from (values ${sql.join(chunk.map((r) => sql`(${r.userId}::uuid, ${r.xp}::int)`), sql`, `)}) as v(user_id, xp) where p.user_id = v.user_id`);
      const medals = chunk.filter((r) => DEGREE[r.degree].medal);
      if (medals.length) await tx.insert(s.shopPurchases).values(medals.map((r) => ({ userId: r.userId, itemId: DEGREE[r.degree].medal!, xp: 0, createdAt: new Date(now) }))).onConflictDoNothing();
      await tx.insert(s.notifications).values(chunk.map((r) => ({
        userId: r.userId, title: `Олимпиада: ${DEGREE[r.degree].title}`, href: `/olympiad/${id}`,
        text: `«${o.title}»: ${r.grade} ішінде ${r.place}-орын. +${r.xp} XP${DEGREE[r.degree].medal ? ", бүркітке медаль" : ""}${r.promo ? `, курсқа ${r.off}% жеңілдік промокоды` : ""}.`,
      })));
    }
    const dq = list.filter((e) => e.review === "dq");
    if (dq.length) await tx.insert(s.notifications).values(dq.map((e) => ({ userId: e.userId, title: "Олимпиада нәтижесі", href: `/olympiad/${id}`, text: `«${o.title}»: жұмысың ереже бұзылғандықтан есепке алынбады.` })));
    await logAdmin(tx, me.id, "Олимпиада нәтижесін бекіту", id, { title: o.title, placed: full.length, promos: k, dq: dq.length });
    return { placed: full.length, promos: k };
  });
  return done;
}

/* ───────────── Промокод ───────────── */

async function promoRow(db: Db, code: string, now: number): Promise<PromoInfo | null> {
  const [r] = await db.select({ e: e_, title: o_.title }).from(e_).innerJoin(o_, eq(o_.id, e_.olympId)).where(eq(e_.promo, code));
  if (!r) return null;
  const [by] = r.e.promoUsedBy ? await db.select({ nick: s.profiles.nick }).from(s.profiles).where(eq(s.profiles.userId, r.e.promoUsedBy)) : [];
  return { code, nick: r.e.nick, grade: r.e.grade, title: r.title, degree: r.e.degree as Degree | null, off: r.e.promoOff ?? 0, until: r.e.promoUntil ?? 0, usedAt: r.e.promoUsedAt, usedBy: by?.nick ?? null, expired: (r.e.promoUntil ?? 0) < now };
}

export async function checkPromo(db: Db, code: string, now = Date.now()) {
  const r = await promoRow(db, code, now);
  if (!r) throw new HttpError(404, "Мұндай промокод жоқ.");
  return r;
}

/** Менеджер оқушыны курсқа жазғанда промокодты «қолданылды» деп белгілейді. Бір код бір-ақ рет. */
export async function usePromo(db: Db, me: Me, code: string, now = Date.now()) {
  if (!isAdmin(me)) throw ROLE_ERR;
  const r = await checkPromo(db, code, now);
  if (r.usedAt) throw new HttpError(409, "Бұл промокод бұрын қолданылған.");
  if (r.expired) throw new HttpError(409, "Промокодтың мерзімі өтіп кеткен.");
  const [ok] = await db.update(e_).set({ promoUsedAt: now, promoUsedBy: me.id }).where(and(eq(e_.promo, code), sql`${e_.promoUsedAt} is null`)).returning({ code: e_.promo });
  if (!ok) throw new HttpError(409, "Бұл промокод бұрын қолданылған.");
  await logAdmin(db, me.id, "Промокод қолданылды", code, { nick: r.nick, off: r.off });
  return checkPromo(db, code, now);
}

export async function saveManager(db: Db, me: Me, raw: string | null) {
  if (!isAdmin(me)) throw ROLE_ERR;
  const manager = raw === null || raw.trim() === "" ? null : tgUserSchema.parse(raw);
  await db.insert(s.settings).values({ key: "olymp", value: { manager } }).onConflictDoUpdate({ target: s.settings.key, set: { value: { manager }, updatedAt: new Date() } });
  await logAdmin(db, me.id, "Олимпиада менеджері", "olymp", { manager });
  return manager;
}

/** Басты беттегі карточка үшін: тіркелген не жақында басталатын олимпиада. */
export async function nextOlymp(db: Db, me: Me, now = Date.now()): Promise<OlympCard | null> {
  const list = await db.select().from(o_).where(and(eq(o_.status, "published"), sql`${o_.startAt} + ${o_.minutes}::bigint * 60000 > ${now}`)).orderBy(asc(o_.startAt)).limit(1);
  const o = list[0];
  if (!o) return null;
  const n = await counts(db, [o.id]);
  return cardOf(o, n.get(o.id) ?? 0, await entryOf(db, o.id, me.id));
}
