import "server-only";
import { type SQL, and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { CourseCert } from "@/lib/course-cert";
import { newCode } from "./cert";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import type { Me } from "./users";

/*
 * Видеокурсты аяқтау сертификаты. Курстың жарияланған барлық сабағы аяқталғанда сервер өзі береді: әр оқушыға әр курстан бір сертификат.
 * Мәліметі берілген сәтте бекітіледі, сондықтан кейін курсқа сабақ қосылса да, рұқсат жабылса да, сертификат өзгермейді.
 */

const K = s.courseCerts, C = s.videoCollections, V = s.videos, P = s.videoProgress;
/** Дерекқор не ашық транзакция. */
type Q = Pick<Db, "select" | "insert">;

const LATER = "Сертификат курстың барлық сабағын аяқтаған соң беріледі.", OFF = "Бұл курста сертификат әзірге берілмейді.";
const mine = (userId: string, collectionId: string) => and(eq(K.userId, userId), eq(K.collectionId, collectionId));

type Tried = { got: number; max: number };
/** Сабақ тапсырмаларының үздік нәтижесі: бірінші тапсыру мен соңғы аяқталған тапсырудың жоғарысы. */
export function bestOf(first: Tried | null, last: Tried | null): Tried {
  if (!first || !last) return first ?? last ?? { got: 0, max: 0 };
  return last.got * first.max > first.got * last.max ? last : first;
}
const tried = (got: number | null | undefined, max: number | null | undefined): Tried | null => (got !== null && got !== undefined && max ? { got, max } : null);

/** Курсты аяқтаған оқушыға сертификат жазады (бар болса, сол қалады). Аяқталмаған сабағы болса не курста сертификат өшірулі болса — null. */
export async function issueCourseCert(db: Q, userId: string, collectionId: string): Promise<string | null> {
  const [had] = await db.select({ code: K.code }).from(K).where(mine(userId, collectionId));
  if (had) return had.code;
  const [c] = await db.select({ title: C.title, certs: C.certs }).from(C).where(eq(C.id, collectionId));
  if (!c?.certs) return null;
  const rows = await db.select({ duration: V.duration, teacher: V.teacher, at: P.completedAt, firstGot: P.firstGot, firstMax: P.firstMax, quiz: P.quiz })
    .from(V).leftJoin(P, and(eq(P.videoId, V.id), eq(P.userId, userId))).where(and(eq(V.collectionId, collectionId), eq(V.status, "published"), isNotNull(V.file))).orderBy(asc(V.n), asc(V.createdAt));
  const ends = rows.flatMap((r) => (r.at ? [r.at.getTime()] : []));
  if (!rows.length || ends.length < rows.length) return null;
  const at = new Date(Math.max(...ends));
  const score = rows.map((r) => bestOf(tried(r.firstGot, r.firstMax), tried(r.quiz?.got, r.quiz?.max)));
  // Мұғалімі барлық сабақта бір адам болса ғана жазылады
  const teachers = new Set(rows.map((r) => r.teacher.trim()));
  const data = {
    userId, collectionId, title: c.title, lessons: rows.length, seconds: rows.reduce((n, r) => n + r.duration, 0), teacher: teachers.size === 1 ? [...teachers][0] : "",
    got: score.reduce((n, x) => n + x.got, 0), max: score.reduce((n, x) => n + x.max, 0), createdAt: at,
  };
  for (let i = 0; i < 4; i++) {
    const [r] = await db.insert(K).values({ ...data, code: newCode(at.getTime()) }).onConflictDoNothing().returning({ code: K.code });
    if (r) return r.code;
    const [now] = await db.select({ code: K.code }).from(K).where(mine(userId, collectionId));
    if (now) return now.code;
  }
  throw new Error("сертификат нөмірі жасалмады");
}

async function read(db: Q, where: SQL | undefined): Promise<{ cert: CourseCert; name: string | null } | null> {
  const [r] = await db.select({ code: K.code, at: K.createdAt, title: K.title, lessons: K.lessons, seconds: K.seconds, got: K.got, max: K.max, teacher: K.teacher, name: K.name, nick: s.profiles.nick })
    .from(K).innerJoin(s.profiles, eq(s.profiles.userId, K.userId)).where(where);
  if (!r) return null;
  const { name, at, ...x } = r;
  return { cert: { ...x, at: at.getTime() }, name };
}

/** ready — дайын, name — аты-жөні бір рет расталуы керек, sample — әкімшіге көрсетілетін үлгі (нөмірі жоқ). */
export interface OwnCourseCert { state: "ready" | "name" | "sample"; cert: CourseCert; name: string }

/** Әкімшіге үлгі: курстың нақты сабақ саны мен ұзақтығы, нәтижесі мен аты-жөні шартты. */
async function sampleOf(db: Q, me: Me, collectionId: string): Promise<OwnCourseCert> {
  const [r] = await db.select({
    title: C.title, lessons: sql<number>`count(${V.id})::int`, seconds: sql<number>`coalesce(sum(${V.duration}), 0)::int`, tasks: sql<number>`coalesce(sum(jsonb_array_length(${V.tasks})), 0)::int`,
    teacher: sql<string | null>`case when count(distinct ${V.teacher}) = 1 then min(${V.teacher}) end`,
  }).from(C).leftJoin(V, and(eq(V.collectionId, C.id), eq(V.status, "published"), isNotNull(V.file))).where(eq(C.id, collectionId)).groupBy(C.id);
  if (!r) throw new HttpError(404, "Курс табылмады.");
  return { state: "sample", name: "Оқушының аты-жөні", cert: { code: "", at: Date.now(), nick: me.nick, title: r.title, lessons: Number(r.lessons), seconds: Number(r.seconds), got: Number(r.tasks), max: Number(r.tasks), teacher: r.teacher ?? "" } };
}

/** Оқушының өз сертификаты. Бұл мүмкіндік қосылғанға дейін курсты аяқтағандарға бірінші сұрағанда жасалады. */
export async function courseCertFor(db: Db, me: Me, collectionId: string): Promise<OwnCourseCert> {
  if (!z.uuid().safeParse(collectionId).success) throw new HttpError(404, "Курс табылмады.");
  let hit = await read(db, mine(me.id, collectionId));
  if (!hit) {
    const [c] = await db.select({ status: C.status, certs: C.certs }).from(C).where(eq(C.id, collectionId));
    if (!c || (me.role !== "admin" && c.status !== "published")) throw new HttpError(404, "Курс табылмады.");
    if (!(await issueCourseCert(db, me.id, collectionId))) {
      if (me.role === "admin") return await sampleOf(db, me, collectionId);
      throw new HttpError(409, c.certs ? LATER : OFF);
    }
    hit = await read(db, mine(me.id, collectionId));
    if (!hit) throw new HttpError(409, LATER);
  }
  if (hit.name) return { state: "ready", cert: hit.cert, name: hit.name };
  const [u] = await db.select({ full: s.users.fullName, first: s.users.firstName }).from(s.users).where(eq(s.users.id, me.id));
  return { state: "name", cert: hit.cert, name: u?.full ?? u?.first ?? "" };
}

/** Оқушы аты-жөнін бір рет растайды. Кейін қатесін менеджер ғана түзетеді (server/report). */
export async function nameCourseCert(db: Db, me: Me, collectionId: string, name: string): Promise<OwnCourseCert> {
  const own = await courseCertFor(db, me, collectionId);
  if (own.state !== "name") throw new HttpError(409, "Бұл сертификаттағы аты-жөні бекітілген. Қатесі болса, менеджерге жаз.");
  await db.transaction(async (tx) => {
    const r = await tx.update(K).set({ name }).where(and(mine(me.id, collectionId), isNull(K.name))).returning({ code: K.code });
    if (r.length) await tx.update(s.users).set({ fullName: name, firstName: name }).where(eq(s.users.id, me.id));
  });
  return await courseCertFor(db, me, collectionId);
}

/** «Әбдірова Аружан» → «Ә. А.» */
export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => `${[...w][0].toLocaleUpperCase("kk")}.`).join(" ");

/**
 * QR арқылы тексеру. Толық аты-жөні қайтарылмайды: курс, нәтиже және аты-жөнінің бас әріптері ғана.
 * Бас әріптер қолдағы қағаздың иесімен салыстыруға жетеді, ал оқушының кім екенін бөгде адамға ашпайды.
 */
export async function courseCertByCode(db: Db, code: string): Promise<{ cert: CourseCert; initials: string } | null> {
  const r = await read(db, eq(K.code, code));
  return r && { cert: r.cert, initials: r.name ? initialsOf(r.name) : "" };
}
