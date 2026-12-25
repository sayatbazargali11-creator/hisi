import "server-only";
import { type SQL, and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Cert } from "@/lib/cert";
import type { CourseCert } from "@/lib/course-cert";
import { CALL, type ConsentBy } from "@/lib/consent";
import { LEAD_FROM, LEAD_STATUS, type LeadFrom, type LeadStatus, VERDICT, type Verdict } from "@/lib/course";
import { showPhone } from "@/lib/phone";
import { type Analytics, type CertAdminRow, type Contact, type CourseCertRow, type Filters, LEAD_EVENT, type LessonRef, type StudentDetail, type StudentRow, type StepKey, type TimelineItem, type Watch, type WatchReport, type WatchState, WATCH_STATES, toCsv, watchState } from "@/lib/report";
import { type Source, sourceKey, sourceName } from "@/lib/source";
import { numbered, type Ranges, seenPct } from "@/lib/videos";
import { DAY, endOfDay, weekStart } from "@/lib/week";
import { REVIEW_TEXT, reviewOf } from "@/lib/weekly";
import { HOLD_MS } from "./ai/quota";
import { accessOf } from "./access";
import { certByCode } from "./cert";
import { readOffer } from "./course";
import { courseCertByCode } from "./course-cert";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { logAdmin } from "./rating";
import type { Me } from "./users";

/*
 * Есептер. Оқушылар, видеосабақ және аналитика — тек әкімшіге. Сертификаттар мен оқушы карточкасы — менеджерге де, бірақ прокторингсіз.
 * Телефон әр сұрауда қайта тексеріледі: нөмір расталған және қоңырауға келісім дәл қазір күшінде болса ғана беріледі.
 */

const U = s.users, PR = s.profiles, K = s.contactConsents, L = s.leads, H = s.leadEvents, V = s.videos, C = s.videoCollections, P = s.videoProgress, T = s.ubtAttempts, W = s.ubtWeeks, G = s.gameSessions, Q = s.ubtCertificates, R = s.aiRequests;
type Read = Pick<Db, "select">;

export const needAdmin = (me: Me) => { if (me.role !== "admin") throw new HttpError(403, "Бұл есепті тек әкімші көреді."); };
export const needSales = (me: Me) => { if (me.role !== "admin" && me.role !== "manager") throw new HttpError(403, "Бұл бөлімді менеджер мен әкімші ғана көреді."); };
const ms = (x: Date | null | undefined) => x?.getTime() ?? null;
const by = <T, K2>(list: T[], key: (x: T) => K2) => { const m = new Map<K2, T[]>(); for (const x of list) { const k = key(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); } return m; };

/** Қарау да журналға түседі. Бет өзі жаңарып тұратындықтан, бір адамның бір бөлімді қарауы 10 минутта бір рет жазылады. */
export async function seenBy(db: Db, me: Me, what: string, target = "") {
  const [had] = await db.select({ id: s.adminLogs.id }).from(s.adminLogs).where(and(eq(s.adminLogs.userId, me.id), eq(s.adminLogs.action, what), eq(s.adminLogs.target, target), gte(s.adminLogs.createdAt, new Date(Date.now() - 600_000)))).limit(1);
  if (!had) await logAdmin(db, me.id, what, target);
}

/** Байланыс: расталған нөмірі мен қоңырауға күшіндегі келісімі бар оқушыларға ғана нөмір қайтады. */
export async function contactsOf(db: Read, ids: string[]): Promise<Map<string, Contact>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: U.id, phone: U.phone, by: K.by, guardian: K.guardian }).from(U)
    .leftJoin(K, and(eq(K.userId, U.id), eq(K.purpose, CALL.purpose), isNull(K.withdrawnAt))).where(inArray(U.id, ids));
  return new Map(rows.map((r) => [r.id, {
    phone: r.phone && r.by ? showPhone(r.phone) : null, why: !r.phone ? "none" as const : !r.by ? "consent" as const : null,
    by: r.by as ConsentBy | null, guardian: r.by ? r.guardian : null,
  }]));
}

/* ───────────── Оқушылар ───────────── */

const quizMark = (p: { firstGot: number | null; firstMax: number | null }) => ({ got: p.firstGot, max: p.firstMax });
/** Көру дерегі: бұл есепке дейін көрілген сабақта ойналған аралықтар жиналмаған болса, пайызы белгісіз. */
const pctOf = (p: { seen: Ranges; done: boolean }, duration: number) => (p.seen.length || !p.done ? seenPct(p.seen, duration) : null);

async function rowsFor(db: Db, where: SQL | undefined, now: number): Promise<StudentRow[]> {
  const users = await db.select({ id: U.id, name: sql<string | null>`coalesce(${U.fullName}, ${U.firstName})`, nick: PR.nick, grade: PR.grade, createdAt: U.createdAt, source: U.source, lastAt: U.lastSeenAt, xp: PR.xp })
    .from(U).innerJoin(PR, eq(PR.userId, U.id)).where(and(eq(U.role, "student"), where)).orderBy(desc(U.createdAt)).limit(20_000);
  if (!users.length) return [];
  const one = users.length <= 200 ? users.map((u) => u.id) : null;
  const mine = <T extends { userId: unknown }>(t: T) => (one ? inArray(t.userId as typeof P.userId, one) : undefined);
  const prog = by(await db.select({ id: P.userId, seen: P.seen, done: P.done, completedAt: P.completedAt, firstGot: P.firstGot, firstMax: P.firstMax, duration: V.duration, at: P.updatedAt }).from(P).innerJoin(V, eq(V.id, P.videoId)).where(mine(P)), (x) => x.id);
  const ubt = new Map((await db.select({ id: T.userId, best: sql<string>`(array_agg(${T.score} || '/' || ${T.max} order by ${T.score}::float / nullif(${T.max}, 0) desc nulls last))[1]` }).from(T).innerJoin(W, eq(W.id, T.weekId)).where(and(isNull(W.hiddenAt), isNotNull(T.score), ne(T.review, "dq"), sql`${T.answered} > 0`, mine(T))).groupBy(T.userId)).map((x) => [x.id, x.best]));
  const old = new Map((await db.select({ id: G.userId, at: sql<string>`max(${G.createdAt})`, best: sql<string | null>`(array_agg(${G.correct} || '/' || ${G.total} order by ${G.correct}::float / nullif(${G.total}, 0) desc nulls last) filter (where ${G.mode} = 'ubt' and ${G.hiddenAt} is null and not exists (select 1 from ${T} where ${T.sessionId} = ${G.id})))[1]` }).from(G).where(mine(G)).groupBy(G.userId)).map((x) => [x.id, x]));
  const certs = new Map((await db.select({ id: Q.userId, n: sql<number>`count(*)::int` }).from(Q).innerJoin(G, eq(G.id, Q.sessionId)).leftJoin(T, eq(T.sessionId, Q.sessionId)).where(and(isNull(G.hiddenAt), sql`coalesce(${T.review}, 'none') <> 'dq'`, mine(Q))).groupBy(Q.userId)).map((x) => [x.id, x.n]));
  const ai = new Map((await db.select({ id: R.userId, n: sql<number>`count(*)::int` }).from(R).where(and(eq(R.week, weekStart(now)), eq(R.free, true), sql`(${R.state} = 'done' or (${R.state} <> 'released' and ${R.heldAt} >= ${now - HOLD_MS}))`, mine(R))).groupBy(R.userId)).map((x) => [x.id, x.n]));
  const cards = new Map((await db.select({ id: L.userId, status: L.status, verdict: L.verdict }).from(L).where(and(isNull(L.closedAt), mine(L)))).map((x) => [x.id, x]));
  const access = await accessOf(db, one ?? undefined, now);
  const { aiWeekly } = await readOffer(db);
  const best = (x: string | null | undefined) => { const [got, max] = (x ?? "").split("/").map(Number); return max > 0 ? { got, max } : null; };
  return users.map((u) => {
    const ps = prog.get(u.id) ?? [];
    const pcts = ps.map((p) => pctOf(p, p.duration)).filter((x) => x !== null);
    const card = cards.get(u.id);
    const last = Math.max(ms(u.lastAt) ?? 0, old.get(u.id) ? new Date(old.get(u.id)!.at).getTime() : 0, ...ps.map((p) => p.at.getTime()));
    const wk = best(ubt.get(u.id)), prev = best(old.get(u.id)?.best);
    return {
      id: u.id, name: u.name, nick: u.nick, grade: u.grade, createdAt: u.createdAt.getTime(), source: sourceName(u.source), lastAt: last || null, xp: u.xp,
      opened: ps.length, watch: pcts.length ? Math.round(pcts.reduce((n, x) => n + x, 0) / pcts.length) : null, done: ps.filter((p) => p.done).length,
      got: ps.reduce((n, p) => n + (p.firstGot ?? 0), 0), max: ps.reduce((n, p) => n + (p.firstMax ?? 0), 0),
      ubt: wk ?? prev, certs: certs.get(u.id) ?? 0, ai: { left: Math.max(0, aiWeekly - (ai.get(u.id) ?? 0)), max: aiWeekly },
      status: (card?.status ?? "new") as LeadStatus, verdict: (card?.verdict ?? null) as Verdict | null, access: access.has(u.id),
    };
  });
}

export async function students(db: Db, me: Me, now = Date.now()): Promise<StudentRow[]> {
  needAdmin(me);
  await seenBy(db, me, "Оқушылар тізімін қарау");
  return rowsFor(db, undefined, now);
}

/** Есептегі уақыт: Алматы бойынша, Excel сұрыптай алатын түрде. */
const at = (t: number | null) => (t === null ? "" : new Date(t + 5 * 3_600_000).toISOString().slice(0, 16).replace("T", " "));
const NODATA = "Дерек жоқ";

/** Оқушылар экспорты: экрандағы бағандар, телефонсыз. ids — сүзгіден өткен жолдар, null — бәрі. */
export async function exportStudents(db: Db, me: Me, ids: string[] | null, now = Date.now()): Promise<string> {
  needAdmin(me);
  const on = ids && new Set(ids);
  const list = (await rowsFor(db, undefined, now)).filter((r) => !on || on.has(r.id));
  await logAdmin(db, me.id, "Оқушылар экспорты", "students", { n: list.length });
  return toCsv(["ID", "Аты", "Ойын аты", "Сыныбы", "Тіркелген күні", "Келу көзі", "Соңғы белсенділігі", "Ашқан сабағы", "Аяқтаған сабағы", "Көру пайызы", "Тапсырма ұпайы", "Тапсырма ең жоғары ұпайы", "XP", "ҰБТ ұпайы", "ҰБТ ең жоғары ұпайы", "Сертификат", "AI қалдығы", "Қоңырау", "Түсініктеме"],
    list.map((r) => [r.id, r.name, r.nick, r.grade, at(r.createdAt), r.source, r.lastAt === null ? NODATA : at(r.lastAt), r.opened, r.done, r.watch === null ? (r.opened ? NODATA : 0) : r.watch, r.got, r.max, r.xp, r.ubt?.got ?? "", r.ubt?.max ?? "", r.certs, r.ai.left, LEAD_STATUS[r.status], r.verdict ? VERDICT[r.verdict] : ""]));
}

/** Видеосабақ есебінің экспорты: бір сабақ, барлық оқушы. */
export async function exportWatch(db: Db, me: Me, lesson: string): Promise<string> {
  needAdmin(me);
  const r = await watchReport(db, me, lesson);
  const l = r.lessons.find((x) => x.id === r.lesson);
  if (!l) throw new HttpError(404, "Сабақ табылмады.");
  await logAdmin(db, me.id, "Видеосабақ есебінің экспорты", l.id, { n: r.rows.length });
  const seen = (t: number | null, need: boolean) => (t === null ? (need ? NODATA : "") : at(t));
  const rank = Object.keys(WATCH_STATES);
  return toCsv(["Сабақ", "ID", "Аты", "Ойын аты", "Сыныбы", "Күйі", "Көру пайызы", "Бетін ашты", "Көруді бастады", "Жартылай көрді", "Аяқтады", "Тапсырма ұпайы", "Ең жоғары ұпай"],
    r.rows.map((x) => { const n = rank.indexOf(x.state); return [numbered(l.no, l.title), x.userId, x.name, x.nick, x.grade, WATCH_STATES[x.state], x.pct ?? NODATA, seen(x.opened, n >= 1), seen(x.started, n >= 2), seen(x.half, n >= 3), seen(x.done, n >= 4), x.got ?? "", x.max ?? ""]; }));
}

/* ───────────── Видеосабақ есебі ───────────── */

type Lesson = LessonRef & { courseId: string; duration: number };
async function lessonRefs(db: Read): Promise<Lesson[]> {
  const rows = await db.select({ id: V.id, col: C.id, group: C.title, title: V.title, courseId: C.courseId, duration: V.duration }).from(V).innerJoin(C, eq(C.id, V.collectionId))
    .where(and(eq(V.status, "published"), eq(C.status, "published"), isNotNull(V.file))).orderBy(asc(C.n), asc(C.createdAt), asc(V.n), asc(V.createdAt));
  const no = new Map<string, number>();
  return rows.map(({ col, ...r }) => { const n = (no.get(col) ?? 0) + 1; no.set(col, n); return { ...r, no: n }; });
}
const refOf = ({ id, group, no, title }: Lesson): LessonRef => ({ id, group, no, title });

type Progress = { openedAt: Date | null; startedAt: Date | null; halfAt: Date | null; watchedAt: Date | null; updatedAt: Date; seen: Ranges; done: boolean };
function watchOf(l: Lesson, p: Progress | undefined): Watch {
  const x = {
    opened: ms(p?.openedAt), started: ms(p?.startedAt), half: ms(p?.halfAt), done: ms(p?.watchedAt), last: ms(p?.updatedAt),
    pct: p ? pctOf(p, l.duration) : 0,
  };
  // Дерегі бұрынғы есептен қалған сабақ: ашылғаны белгілі, уақыты белгісіз
  const state = watchState({ ...x, opened: x.opened ?? x.last }, !!p?.done);
  return { ...x, state };
}
const pcols = { openedAt: P.openedAt, startedAt: P.startedAt, halfAt: P.halfAt, watchedAt: P.watchedAt, updatedAt: P.updatedAt, seen: P.seen, done: P.done, firstGot: P.firstGot, firstMax: P.firstMax };

/** Бір сабақ бойынша барлық оқушы: бетін ашпағандар да көрінеді. */
export async function watchReport(db: Db, me: Me, lesson: string | null): Promise<WatchReport> {
  needAdmin(me);
  await seenBy(db, me, "Видеосабақ есебін қарау");
  const lessons = await lessonRefs(db);
  const counts = Object.fromEntries(Object.keys(WATCH_STATES).map((k) => [k, 0])) as Record<WatchState, number>;
  const l = lessons.find((x) => x.id === lesson) ?? (lesson ? undefined : lessons[0]);
  if (!l) return { lessons: lessons.map(refOf), lesson: null, rows: [], counts };
  const users = await db.select({ id: U.id, name: sql<string | null>`coalesce(${U.fullName}, ${U.firstName})`, nick: PR.nick, grade: PR.grade }).from(U).innerJoin(PR, eq(PR.userId, U.id)).where(eq(U.role, "student")).orderBy(desc(U.createdAt)).limit(20_000);
  const prog = new Map((await db.select({ id: P.userId, ...pcols }).from(P).where(eq(P.videoId, l.id))).map((x) => [x.id, x]));
  const rows = users.map((u) => {
    const p = prog.get(u.id);
    const w = watchOf(l, p);
    counts[w.state]++;
    return { ...w, userId: u.id, name: u.name, nick: u.nick, grade: u.grade, got: p?.firstGot ?? null, max: p?.firstMax ?? null };
  });
  const rank = Object.keys(WATCH_STATES);
  return { lessons: lessons.map(refOf), lesson: l.id, counts, rows: rows.sort((a, b) => rank.indexOf(b.state) - rank.indexOf(a.state) || (b.last ?? 0) - (a.last ?? 0)) };
}

/* ───────────── Оқушы карточкасы ───────────── */

export async function studentDetail(db: Db, me: Me, id: string, now = Date.now()): Promise<StudentDetail> {
  needSales(me);
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Оқушы табылмады.");
  const [row] = await rowsFor(db, eq(U.id, id), now);
  if (!row) throw new HttpError(404, "Оқушы табылмады.");
  await seenBy(db, me, "Оқушы карточкасын қарау", id);
  const [u] = await db.select({ region: PR.region, source: U.source, createdAt: U.createdAt }).from(U).innerJoin(PR, eq(PR.userId, U.id)).where(eq(U.id, id));
  const prog = new Map((await db.select({ videoId: P.videoId, completedAt: P.completedAt, ...pcols }).from(P).where(eq(P.userId, id))).map((x) => [x.videoId, x]));
  const lessons = (await lessonRefs(db)).map((l) => { const p = prog.get(l.id); return { ...refOf(l), ...watchOf(l, p), ...quizMark(p ?? { firstGot: null, firstMax: null }) }; });
  const ubt = await db.select({ id: T.id, title: W.title, no: T.no, at: T.startedAt, submitted: T.submittedAt, got: T.score, max: T.max, review: T.review, note: T.reviewNote, cert: Q.code, named: Q.name })
    .from(T).innerJoin(W, eq(W.id, T.weekId)).leftJoin(Q, eq(Q.sessionId, T.sessionId)).where(and(eq(T.userId, id), isNull(W.hiddenAt))).orderBy(desc(T.startedAt)).limit(100);
  const cards = await db.select({ id: L.id, closed: L.closedAt }).from(L).where(eq(L.userId, id)).orderBy(desc(L.createdAt));
  const events = cards.length ? await db.select().from(H).where(inArray(H.leadId, cards.map((c) => c.id))).orderBy(desc(H.createdAt)).limit(200) : [];
  const consents = await db.select().from(K).where(eq(K.userId, id)).orderBy(desc(K.givenAt)).limit(50);

  const t: TimelineItem[] = [{ at: u.createdAt.getTime(), kind: "account", title: "Тіркелді", text: `Келу көзі: ${sourceName(u.source)}` }];
  const add = (at: number | null | undefined, kind: TimelineItem["kind"], title: string, text = "") => { if (at) t.push({ at, kind, title, text }); };
  for (const l of lessons) {
    const name = `${l.group} · ${numbered(l.no, l.title)}`;
    add(l.opened, "video", "Сабақ бетін ашты", name); add(l.started, "video", "Көруді бастады", name); add(l.half, "video", "Жартысын көрді", name); add(l.done, "video", "Видеоны аяқтады", name);
    if (l.max) add(ms(prog.get(l.id)?.completedAt), "tasks", "Сабақты аяқтады", `${name}: ${l.got} / ${l.max} ұпай`);
  }
  for (const x of ubt) { add(x.at, "ubt", "Апталық ҰБТ сынағын бастады", x.title); add(x.submitted, "ubt", "Сынақты аяқтады", x.got === null ? x.title : `${x.title}: ${x.got} / ${x.max} ұпай`); }
  for (const c of consents) { add(c.givenAt.getTime(), "consent", "Қоңырауға келісім берді", `Мәтін нұсқасы: ${c.version}`); add(ms(c.withdrawnAt), "consent", "Қоңырауға келісімін қайтарды"); }
  for (const e of events) if (e.kind !== "consent" && e.kind !== "withdraw") add(e.createdAt.getTime(), "lead", LEAD_EVENT[e.kind] ?? e.kind, [e.page && (LEAD_FROM[e.page as LeadFrom] ?? e.page), e.kind === "status" ? LEAD_STATUS[e.detail as LeadStatus] ?? e.detail : e.kind === "verdict" ? VERDICT[e.detail as Verdict] ?? "Белгі алынды" : e.kind === "apply" ? null : e.detail].filter(Boolean).join(" · "));
  const contact = (await contactsOf(db, [id])).get(id)!;
  return {
    row, region: u.region, contact, lessons,
    ubt: ubt.map((x) => ({ id: x.id, title: x.title, no: x.no, at: x.submitted ?? x.at, got: x.got, max: x.max, review: reviewOf(x.review), cert: x.named && reviewOf(x.review) === "ok" ? x.cert : null })),
    lead: cards.find((c) => !c.closed)?.id ?? null, timeline: t.sort((a, b) => b.at - a.at).slice(0, 400),
  };
}

/* ───────────── Сертификаттар ───────────── */

export async function certificates(db: Db, me: Me): Promise<CertAdminRow[]> {
  needSales(me);
  await seenBy(db, me, "Сертификаттар тізімін қарау");
  const rows = await db.select({ code: Q.code, title: Q.title, name: Q.name, full: sql<string | null>`coalesce(${U.fullName}, ${U.firstName})`, at: G.createdAt, got: G.correct, max: G.total, ms: G.ms, week: W.week, review: T.review, userId: U.id, nick: PR.nick, grade: PR.grade })
    .from(Q).innerJoin(G, eq(G.id, Q.sessionId)).innerJoin(U, eq(U.id, Q.userId)).innerJoin(PR, eq(PR.userId, U.id)).leftJoin(T, eq(T.sessionId, Q.sessionId)).leftJoin(W, eq(W.id, T.weekId))
    .where(and(eq(U.role, "student"), isNull(G.hiddenAt))).orderBy(desc(G.createdAt)).limit(5000);
  const ids = [...new Set(rows.map((r) => r.userId))];
  const contacts = await contactsOf(db, ids);
  const cards = new Map(ids.length ? (await db.select({ user: L.userId, id: L.id }).from(L).where(isNull(L.closedAt))).map((x) => [x.user, x.id]) : []);
  return rows.map((r) => {
    const review = reviewOf(r.review), contact = contacts.get(r.userId)!;
    return {
      code: r.code, at: r.at.getTime(), title: r.title ?? "Сынақ ҰБТ", week: r.week, got: r.got, max: r.max, ms: r.ms, review, ready: !!r.name && review === "ok",
      userId: r.userId, name: r.name ?? r.full, nick: r.nick, grade: r.grade, contact, lead: cards.get(r.userId) ?? null,
    };
  });
}

/** Сертификаттар экспорты экрандағы құқықпен шығады: келісімі жоқ оқушының нөмірі файлға түспейді. */
export async function exportCerts(db: Db, me: Me, codes: string[]): Promise<string> {
  needSales(me);
  const on = new Set(codes);
  const list = (await certificates(db, me)).filter((r) => on.has(r.code));
  await logAdmin(db, me.id, "Сертификаттар экспорты", "certs", { n: list.length });
  return toCsv(["Нөмірі", "Аты-жөні", "Ойын аты", "Сыныбы", "Сынақ", "Сынақ аптасы", "Ұпайы", "Ең жоғары ұпай", "Тапсырған уақыты", "Жұмсаған минуты", "Нәтижесі", "PDF", "Хабарласуға келісім", "Телефон"],
    list.map((r) => [r.code, r.name, r.nick, r.grade, r.title, r.week ?? "", r.got, r.max, at(r.at), Math.round(r.ms / 60_000), REVIEW_TEXT[r.review], r.ready ? "Дайын" : "Дайын емес", r.contact.by ? "Бар" : "Жоқ", r.contact.phone ?? ""]));
}

/** Сертификаттың парағы (PDF): аты-жөні жазылған, күші жойылмаған болса ғана. */
export async function certSheet(db: Db, me: Me, code: string): Promise<{ cert: Cert; name: string }> {
  needSales(me);
  const cert = await certByCode(db, code);
  const [r] = cert ? await db.select({ name: Q.name, userId: Q.userId }).from(Q).where(eq(Q.code, cert.code)) : [];
  if (!cert || !r?.name) throw new HttpError(409, "Бұл сертификат әлі дайын емес: оқушы аты-жөнін жазбаған не нәтиженің күші жойылған.");
  await logAdmin(db, me.id, "Сертификат PDF-ін ашу", cert.code);
  return { cert, name: r.name };
}

const KC = s.courseCerts;

/** Видеокурсты аяқтағандар: сертификаты курс аяқталған сәтте өзі беріледі. */
export async function courseCertRows(db: Db, me: Me): Promise<CourseCertRow[]> {
  needSales(me);
  await seenBy(db, me, "Курс сертификаттарының тізімін қарау");
  const rows = await db.select({ code: KC.code, at: KC.createdAt, course: KC.title, lessons: KC.lessons, got: KC.got, max: KC.max, name: KC.name, userId: U.id, full: sql<string | null>`coalesce(${U.fullName}, ${U.firstName})`, nick: PR.nick, grade: PR.grade })
    .from(KC).innerJoin(U, eq(U.id, KC.userId)).innerJoin(PR, eq(PR.userId, U.id)).where(eq(U.role, "student")).orderBy(desc(KC.createdAt)).limit(5000);
  const contacts = await contactsOf(db, [...new Set(rows.map((r) => r.userId))]);
  return rows.map((r) => ({ ...r, at: r.at.getTime(), contact: contacts.get(r.userId)! }));
}

/** Курс сертификатының парағы (PDF): оқушы аты-жөнін растаған болса ғана. */
export async function courseCertSheet(db: Db, me: Me, code: string): Promise<{ cert: CourseCert; name: string }> {
  needSales(me);
  const cert = (await courseCertByCode(db, code))?.cert;
  const [r] = cert ? await db.select({ name: KC.name }).from(KC).where(eq(KC.code, cert.code)) : [];
  if (!cert || !r?.name) throw new HttpError(409, "Бұл сертификат әлі дайын емес: оқушы аты-жөнін растамаған.");
  await logAdmin(db, me.id, "Курс сертификатының PDF-ін ашу", cert.code);
  return { cert, name: r.name };
}

/** Оқушы қате жазған аты-жөнін түзету. Нөмірі мен нәтижесі өзгермейді, журналға әрекеттің өзі ғана жазылады. */
export async function renameCourseCert(db: Db, me: Me, code: string, name: string): Promise<{ name: string }> {
  needSales(me);
  const r = await db.update(KC).set({ name }).where(eq(KC.code, code)).returning({ code: KC.code });
  if (!r.length) throw new HttpError(404, "Сертификат табылмады.");
  await logAdmin(db, me.id, "Курс сертификатындағы аты-жөнін түзету", code);
  return { name };
}

/* ───────────── Аналитика ───────────── */

const opt = z.string().trim().min(1).max(80).nullable().default(null);
export const filterSchema = z.object({ from: z.iso.date(), to: z.iso.date(), grade: opt, course: opt, lesson: z.uuid().nullable().default(null), week: z.uuid().nullable().default(null), source: opt, manager: z.uuid().nullable().default(null) })
  .refine((x) => x.from <= x.to, "Кезеңнің басы соңынан кейін тұр.");

/**
 * Жолақ (funnel): кезеңде тіркелген бірегей оқушылар. Әр сатыда алдыңғы сатылардың бәрінен өткендер ғана саналады.
 * Курсты алғаны — менеджердің «Алды» деген белгісі.
 */
export async function analytics(db: Db, me: Me, f: Filters): Promise<Analytics> {
  needAdmin(me);
  await seenBy(db, me, "Аналитиканы қарау");
  const from = endOfDay(f.from) - DAY, to = endOfDay(f.to);
  const lessons = await lessonRefs(db);
  const inScope = lessons.filter((l) => (!f.lesson || l.id === f.lesson) && (!f.course || l.courseId === f.course));
  let users = await db.select({ id: U.id, grade: PR.grade, source: U.source }).from(U).innerJoin(PR, eq(PR.userId, U.id)).where(and(eq(U.role, "student"), gte(U.createdAt, new Date(from)), lt(U.createdAt, new Date(to)), f.grade ? eq(PR.grade, f.grade) : undefined));
  const sourceNames = new Map<string, string>();
  for (const u of users) sourceNames.set(sourceKey(u.source), (u.source as Source | null)?.utm_source ?? u.source?.ref ?? "Тікелей");
  if (f.source) users = users.filter((u) => sourceKey(u.source) === f.source);
  if (f.week) { const on = new Set((await db.selectDistinct({ id: T.userId }).from(T).where(eq(T.weekId, f.week))).map((x) => x.id)); users = users.filter((u) => on.has(u.id)); }
  if (f.manager) { const on = new Set((await db.selectDistinct({ id: L.userId }).from(L).where(eq(L.managerId, f.manager))).map((x) => x.id)); users = users.filter((u) => on.has(u.id)); }
  const all = new Set(users.map((u) => u.id));
  const some = all.size > 0;
  const prog = some && inScope.length ? (await db.select({ id: P.userId, video: P.videoId, quiz: sql<boolean>`${P.firstMax} is not null and ${P.firstMax} > 0`, ...pcols }).from(P).where(inArray(P.videoId, inScope.map((l) => l.id)))).filter((x) => all.has(x.id)) : [];
  const applies = some ? (await db.select({ id: L.userId, page: H.page }).from(H).innerJoin(L, eq(L.id, H.leadId)).where(and(eq(H.kind, "apply"), f.course ? eq(L.courseId, f.course) : undefined))).filter((x) => all.has(x.id)) : [];
  const enrolled = new Set((some ? await db.selectDistinct({ id: L.userId }).from(L).where(and(eq(L.verdict, "bought"), f.course ? eq(L.courseId, f.course) : undefined)) : []).map((x) => x.id).filter((x) => all.has(x)));
  const applied = new Set(applies.map((x) => x.id));
  const steps: [StepKey, Set<string>][] = [
    ["started", new Set(prog.filter((p) => p.startedAt || p.done || p.seen.length).map((p) => p.id))],
    ["finished", new Set(prog.filter((p) => p.done).map((p) => p.id))],
    ["tasks", new Set(prog.filter((p) => p.quiz).map((p) => p.id))],
    ["applied", applied], ["enrolled", enrolled],
  ];
  let left = [...all];
  const funnel: Analytics["funnel"] = [{ key: "registered", n: left.length }];
  let ready = new Set<string>();
  for (const [key, set] of steps) { left = left.filter((id) => set.has(id)); funnel.push({ key, n: left.length }); if (key === "tasks") ready = new Set(left); }
  const froms = by(applies, (x) => x.page ?? "home");
  const src = by(users, (u) => sourceKey(u.source));
  const lp = by(prog, (p) => p.video);
  const courses = await db.select({ id: s.courses.id, title: s.courses.title }).from(s.courses).orderBy(asc(s.courses.n));
  const weeks = await db.select({ id: W.id, title: W.title }).from(W).where(and(isNull(W.hiddenAt), or(eq(W.status, "published"), eq(W.status, "closed"), eq(W.status, "archived")))).orderBy(desc(W.openAt)).limit(100);
  const managers = await db.select({ id: U.id, name: sql<string>`coalesce(${U.firstName}, ${PR.nick})` }).from(U).innerJoin(PR, eq(PR.userId, U.id)).where(inArray(U.role, ["manager", "admin"])).orderBy(asc(PR.nick));
  return {
    filters: f, total: all.size, applied: applied.size, enrolled: enrolled.size, funnel,
    from: (Object.keys(LEAD_FROM) as LeadFrom[]).map((key) => { const ids = [...new Set((froms.get(key) ?? []).map((x) => x.id))]; return { key, n: ids.length, direct: ids.filter((id) => !ready.has(id)).length }; }),
    sources: [...src].map(([key, list]) => ({ key, name: sourceNames.get(key) ?? key, n: list.length, applied: list.filter((u) => applied.has(u.id)).length, enrolled: list.filter((u) => enrolled.has(u.id)).length })).sort((a, b) => b.n - a.n),
    lessons: inScope.map((l) => {
      const ps = lp.get(l.id) ?? [], pcts = ps.map((p) => pctOf(p, l.duration)).filter((x) => x !== null);
      return { id: l.id, title: numbered(l.no, l.title), opened: ps.length, started: ps.filter((p) => p.startedAt || p.done || p.seen.length).length, finished: ps.filter((p) => p.done).length, watch: pcts.length ? Math.round(pcts.reduce((n, x) => n + x, 0) / pcts.length) : null };
    }),
    options: { courses, lessons: lessons.map((l) => ({ id: l.id, title: `${l.group} · ${numbered(l.no, l.title)}` })), weeks, sources: [...sourceNames].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name)), managers },
  };
}
