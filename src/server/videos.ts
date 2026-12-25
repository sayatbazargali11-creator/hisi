import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { and, asc, count, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { MEMBER_ONLY } from "@/lib/course";
import { type Answer, type Mark, type Task, type TaskKind, answerSchema, fitAnswer, isBlank, markTask, percentOf, taskSchema, totalOf, viewOf } from "@/lib/olympiad";
import {
  type AdminCollection, type Chapter, type CollectionCard, type CollectionView, DONE_AT, type Hero, type LessonQuiz, type LessonState, MAX_LESSON_TASKS, MAX_VIDEO, type NextLesson,
  type ProgressResult, type PublicTopic, type QuizAttempt, type QuizResult, type Ranges, VIDEO_TONES, VIDEO_TYPES, type VideoCard, type VideoStatus, type VideoTone, type VideoView, type VideosHome, KS_MIME, YT_MIME,
  addPlayed, coverUrl, creditAt, isShut, kinescopeEmbed, lessonXp, lessonXpMax, parseKinescope, parseYoutube, passed, rangeSum, seenPct, youtubeWatch,
} from "@/lib/videos";
import { blobSize, storageMode } from "./ai/files";
import { adminBonuses, bonusCleaner, bonusRow, bonusesOf, serveBonus } from "./bonus";
import { isMember, needMember } from "./access";
import { issueCourseCert } from "./course-cert";
import { type Db, schema as s } from "./db";
import { videoMark } from "./device";
import type { VideoAttempt } from "./db/schema";
import { HttpError } from "./http";
import { dayOf } from "./progress";
import { logAdmin } from "./rating";
import { readLimits } from "./settings";
import type { Me } from "./users";

/*
 * Видеосабақтар курс сияқты өтеді: сабақтар ретімен ашылады, оқушы көре бастағанда топқа өзі жазылады.
 * Құқық: барлық сабақ тіркелген оқушыға ашық, бірақ қадаммен: келесі сабақ алдыңғы видео соңына дейін көрілгенде ашылады. Әр сұрауда тексеріледі:
 * жабық сабақтың видео мекенжайы, тапсырмасы мен файлы браузерге мүлде жіберілмейді, атауы мен сипаттамасы ғана көрінеді.
 * Сабақ: видеоны соңына дейін көру (алға секірген бөлік саналмайды) → сұрақтар мен келесі сабақ ашылады → сұрақтардан кемі 70% → XP.
 * Видео YouTube-та не Kinescope-та тұрады (сайтта сол сервистің ойнатқышымен ашылады) не файлы Vercel Blob-та (жабық) не сервердің дискінде
 * сақталып, тек кірген оқушыға бөліктеп беріледі. Барлық тексеру мен XP серверде; дұрыс жауап сұраққа жауап берілгеннен кейін ғана.
 * Топ пен видеоны, сұрақтарды тек әкімші қосады, өзгертеді, өшіреді; әр әрекеті журналға жазылады.
 */

/**
 * Видео файлдары қайда жүктеледі. Blob тегін (Hobby) тарифте HiSi AI кітаптарымен ортақ: 1 ГБ орын, айына 10 ГБ трафик,
 * асып кетсе Blob 30 күнге жабылады (кітаптар да ашылмай қалады). Сондықтан Blob-қа видео файлы тек VIDEO_BLOB=on болса жүктеледі,
 * әйтпесе ("off") видеолар YouTube сілтемесімен қосылады. disk — жергілікті не өз сервер.
 */
export type VideoFiles = "blob" | "disk" | "off" | "none";
export function videoFiles(): VideoFiles {
  const m = storageMode();
  return m === "blob" && process.env.VIDEO_BLOB?.trim() !== "on" ? "off" : m;
}

const uuid = (id: string, what: string) => { if (!z.uuid().safeParse(id).success) throw new HttpError(404, what); return id; };
const isAdmin = (me: Me) => me.role === "admin";
const needAdmin = (me: Me) => { if (!isAdmin(me)) throw new HttpError(403, "Видеосабақтарды тек әкімші басқарады."); };

/* ───────────── Тексеру сұлбалары ───────────── */

export const imageSchema = z.string().max(400_000, "Сурет тым үлкен.").regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/, "Сурет дұрыс емес.");
const statusSchema = z.enum(["draft", "review", "published"]);
const chapterSchema = z.object({ t: z.number().int().min(0).max(36_000), title: z.string().trim().min(1).max(120) });

export const collectionSchema = z.object({
  title: z.string().trim().min(2, "Топтың атауын жаз.").max(120, "Атауы тым ұзын."),
  description: z.string().trim().max(400, "Қысқа сипаттама 400 таңбадан аспасын.").default(""),
  info: z.string().trim().max(6000, "Толық ақпарат 6000 таңбадан аспасын.").default(""),
  tone: z.enum(VIDEO_TONES).default("violet"),
  ai: z.boolean().default(false),
  /** undefined — өзгертпеу (жаңа топта қосулы). */
  certs: z.boolean().optional(),
  status: statusSchema.default("draft"),
  n: z.number().int().min(0).max(999).default(0),
  /** undefined — өзгертпеу, null — алып тастау. */
  cover: imageSchema.nullable().optional(),
});

const videoFields = {
  title: z.string().trim().min(2, "Видеоның атауын жаз.").max(160, "Атауы тым ұзын."),
  description: z.string().trim().max(2000, "Сипаттама 2000 таңбадан аспасын.").default(""),
  era: z.string().regex(/^e[1-9]$/).nullable().default(null),
  chapters: z.array(chapterSchema).max(60, "Тайм-код 60-тан аспасын.").default([]),
  status: statusSchema.default("draft"),
  n: z.number().int().min(0).max(9999).optional(),
  /** Мақсаты мен мұғалімі. Жіберілмесе, өзгермейді. */
  goal: z.string().trim().max(300, "Сабақ мақсаты 300 таңбадан аспасын.").optional(),
  teacher: z.string().trim().max(80, "Мұғалімнің аты 80 таңбадан аспасын.").optional(),
};
const extra = (x: { goal?: string; teacher?: string }) => ({ ...(x.goal === undefined ? {} : { goal: x.goal }), ...(x.teacher === undefined ? {} : { teacher: x.teacher }) });
const ytDuration = z.number().int().min(1, "Видеоның ұзақтығын жаз.").max(12 * 3600, "Видео 12 сағаттан аспасын.");
/** duration — тек YouTube не Kinescope видеосында өзгереді (оның ұзақтығын әкімші түзей алады). */
export const videoEditSchema = z.object({ ...videoFields, collectionId: z.uuid().optional(), duration: ytDuration.optional() });
export const youtubeCreateSchema = z.object({
  ...videoFields,
  collectionId: z.uuid(),
  url: z.string().trim().min(5, "Видеоның сілтемесін қой.").max(400, "Сілтеме тым ұзын."),
  duration: ytDuration,
  portrait: z.boolean(),
});
export const videoCreateSchema = z.object({
  ...videoFields,
  collectionId: z.uuid(),
  duration: z.number().int().min(1, "Видеоның ұзақтығы анықталмады.").max(4 * 3600, "Видео 4 сағаттан аспасын."),
  portrait: z.boolean(),
  mime: z.enum(VIDEO_TYPES, { error: "Тек MP4 не WebM видео жүктеледі." }),
  size: z.number().int().min(1).max(MAX_VIDEO, "Видео 500 МБ-тан аспасын."),
});

export const videoActionSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("progress"), pos: z.number().min(0).max(43_200), played: z.array(z.tuple([z.number().min(0).max(43_200), z.number().min(0).max(43_200)])).max(40).default([]) }),
  z.object({ t: z.literal("quiz-start") }),
  z.object({ t: z.literal("quiz-answer"), n: z.number().int().min(0).max(MAX_LESSON_TASKS - 1), value: answerSchema }),
]);
export const collectionActionSchema = z.object({ t: z.literal("enroll"), on: z.boolean() });

/** Сабақтың сұрақтары: олимпиаданың тапсырма түрлері, бір сабаққа 20-ға дейін. */
export const lessonTasksSchema = z.array(taskSchema).max(MAX_LESSON_TASKS, `Бір сабақта ең көбі ${MAX_LESSON_TASKS} ойын.`);

/** Тайм-кодтар видеоның ұзақтығынан аспайды, уақыт бойынша реттеледі, бір уақытта біреу ғана. */
function cleanChapters(list: Chapter[], duration: number): Chapter[] {
  const seen = new Set<number>();
  return list.filter((c) => c.t <= duration).sort((a, b) => a.t - b.t).filter((c) => (seen.has(c.t) ? false : (seen.add(c.t), true)));
}

/* ───────────── Файлдар ───────────── */

const ext = (mime: string) => (mime === "video/webm" ? "webm" : "mp4");
export const videoBlobPath = (id: string, mime: string) => `videos/${id}.${ext(mime)}`;
// Дискідегі қойма тек жергілікті не өз серверде (turbopackIgnore: бүкіл жоба функцияға қосылып кетпесін)
const dir = () => join(resolve(/* turbopackIgnore: true */ process.env.AI_FILES_DIR?.trim() || "./.data/files"), "videos");
/** Файл аты тек видеоның id-інен құралады: жолға бөгде таңба кірмейді. */
const diskPath = (id: string, mime: string) => { if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, "Видео табылмады."); return join(/* turbopackIgnore: true */ dir(), `${id}.${ext(mime)}`); };

/** Дискке бір сұраумен жүктелетін бөлік және бір жауаппен берілетін бөлік (Vercel функциясының 4,5 МБ шегінен аз). */
export const VIDEO_PART = 3 * 1024 * 1024;
const CHUNK = 3 * 1024 * 1024;

const looksLikeVideo = (b: Uint8Array, mime: string) => (mime === "video/webm"
  ? b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3
  : b.length > 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70);

async function removeVideoFile(v: { id: string; storage: string | null; file: string | null; mime: string }) {
  try {
    if (v.storage === "disk") await rm(diskPath(v.id, v.mime), { force: true });
    else if (v.storage === "blob") { const { del } = await import("@vercel/blob"); await del(v.file ?? videoBlobPath(v.id, v.mime)); }
  } catch (e) { console.error("[video] файлды өшіру", e instanceof Error ? e.message : e); }
}

/** Range тақырыбын талдайды: «bytes=0-65535», «bytes=1000-». */
function rangeOf(h: string, size: number): [number, number] | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h.trim());
  if (!m) return null;
  let a = m[1] === "" ? NaN : Number(m[1]);
  let b = m[2] === "" ? size - 1 : Number(m[2]);
  if (Number.isNaN(a)) { a = Math.max(0, size - b); b = size - 1; }
  if (a > b || a >= size) return null;
  return [a, Math.min(b, size - 1)];
}

/**
 * Видеоны бөліктеп береді. Сұралған бөлік үлкен болса (мысалы, «bytes=0-»), 3 МБ-қа дейін ғана беріледі:
 * браузердің ойнатқышы келесі бөлікті өзі сұрайды. Рұқсатты шақырушы тексереді.
 */
export async function serveVideo(v: { id: string; file: string | null; storage: string | null; size: number; mime: string }, req: Request): Promise<Response> {
  if (!v.file || !v.storage) throw new HttpError(404, "Видео файлы әлі жүктелмеген.");
  if (v.storage !== "disk" && v.storage !== "blob") throw new HttpError(404, "Бұл видео YouTube не Kinescope-та: ол сайттағы ойнатқышта ашылады.");
  const size = v.size;
  const want = req.headers.get("range");
  const r = want ? rangeOf(want, size) : [0, size - 1] as [number, number];
  if (!r) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const a = r[0];
  const b = Math.min(r[1], a + CHUNK - 1);
  const part = !!want || b < size - 1;
  const headers: Record<string, string> = { "Content-Type": v.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Length": String(b - a + 1), ...(part ? { "Content-Range": `bytes ${a}-${b}/${size}` } : {}) };
  if (v.storage === "disk") {
    const p = diskPath(v.id, v.mime);
    if ((await stat(p).then((x) => x.size, () => -1)) !== size) throw new HttpError(404, "Видео файлы табылмады.");
    return new Response(Readable.toWeb(createReadStream(p, { start: a, end: b })) as ReadableStream, { status: part ? 206 : 200, headers });
  }
  const { get } = await import("@vercel/blob");
  const res = await get(v.file, { access: "private", headers: { Range: `bytes=${a}-${b}` } });
  if (!res || !res.stream) throw new HttpError(404, "Видео файлы табылмады.");
  return new Response(res.stream, { status: part ? 206 : 200, headers });
}

/** data:image жолын суретке айналдырады. Сілтемеде ?v= бар, сондықтан ұзақ сақталады. */
function imageResponse(dataUrl: string): Response {
  const m = /^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new HttpError(404, "Мұқаба табылмады.");
  return new Response(Buffer.from(m[2], "base64"), { headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
}

/* ───────────── Оқу: топтар мен сабақтар ───────────── */

const C = s.videoCollections;
const V = s.videos;
const P = s.videoProgress;
const E = s.videoEnrollments;
const ccols = { id: C.id, courseId: C.courseId, title: C.title, description: C.description, tone: C.tone, ai: C.ai, certs: C.certs, status: C.status, n: C.n, updatedAt: C.updatedAt, hasCover: sql<boolean>`${C.cover} is not null` };
const vcols = {
  id: V.id, collectionId: V.collectionId, title: V.title, era: V.era, duration: V.duration, portrait: V.portrait, file: V.file, status: V.status, n: V.n, updatedAt: V.updatedAt,
  description: V.description, goal: V.goal, teacher: V.teacher,
  hasCover: sql<boolean>`${V.cover} is not null`, tasks: sql<number>`jsonb_array_length(${V.tasks})::int`,
  bonus: sql<number>`(select count(*)::int from "video_bonuses" b where b."video_id" = "videos"."id" and b."file" is not null)`,
  games: sql<TaskKind[]>`jsonb_path_query_array(${V.tasks}, '$[*].kind')`,
};
type CRow = { id: string; courseId: string; title: string; description: string; tone: string; ai: boolean; certs: boolean; status: VideoStatus; n: number; updatedAt: Date; hasCover: boolean };
type VRow = { id: string; collectionId: string; title: string; era: string | null; duration: number; portrait: boolean; file: string | null; status: VideoStatus; n: number; updatedAt: Date; hasCover: boolean; tasks: number; bonus: number; games: TaskKind[]; description: string; goal: string; teacher: string };
type Prog = { pos: number; done: boolean; seen: Ranges; completedAt: Date | null; startedAt: Date | null; xp: number; updatedAt: Date };

/** Оқушыға көрінетін видео: өзі де, тобы да жарияланған, файлы толық жүктелген. */
const shownVideo = and(eq(V.status, "published"), isNotNull(V.file));

const tone = (t: string): VideoTone => ((VIDEO_TONES as readonly string[]).includes(t) ? (t as VideoTone) : "violet");

async function progressOf(db: Db, me: Me, ids: string[]): Promise<Map<string, Prog>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: P.videoId, pos: P.pos, done: P.done, seen: P.seen, completedAt: P.completedAt, startedAt: P.startedAt, xp: P.xp, updatedAt: P.updatedAt }).from(P).where(and(eq(P.userId, me.id), inArray(P.videoId, ids)));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Оқушы жазылған топтар: топ → жазылған уақыты. */
async function enrollments(db: Db, me: Me): Promise<Map<string, Date>> {
  const rows = await db.select({ id: E.collectionId, at: E.createdAt }).from(E).where(eq(E.userId, me.id));
  return new Map(rows.map((r) => [r.id, r.at]));
}

async function isEnrolled(db: Db, me: Me, collectionId: string) {
  const [r] = await db.select({ id: E.collectionId }).from(E).where(and(eq(E.userId, me.id), eq(E.collectionId, collectionId)));
  return !!r;
}

/**
 * Топтың сабақтары ретімен, қадаммен ашылады: 1-сабақ бірден, әр келесісі алдыңғы видео соңына дейін көрілгенде.
 * Тапсырмалар келесі сабақты ұстап тұрмайды: олар XP мен сабақты аяқтау үшін. Әкімші бәрін ашады (қарап шығу үшін).
 * open — менеджер рұқсат берген (server/access). Рұқсат болмаса, бұрын өтілген сабақ та жабық, бірақ прогресі сақталады.
 */
function lessonsOf(vids: VRow[], prog: Map<string, Prog>, admin: boolean, open: boolean): VideoCard[] {
  let reached = true;
  return vids.map((v, i) => {
    const p = prog.get(v.id);
    const done = !!p?.completedAt, watched = done || !!p?.done;
    const state: LessonState = !open ? "closed" : done ? "done" : admin || reached || watched ? "open" : "locked";
    reached = reached && watched;
    return {
      id: v.id, collectionId: v.collectionId, title: v.title, era: v.era, duration: v.duration, portrait: v.portrait, status: v.status,
      cover: v.hasCover ? coverUrl("v", v.id, v.updatedAt.getTime()) : null, no: i + 1, state, goal: v.goal, teacher: v.teacher,
      pos: p?.pos ?? 0, seen: p ? seenPct(p.seen, v.duration) : 0, watched, done, tasks: v.tasks, xp: p?.xp ?? 0,
      bonus: Number(v.bonus), games: [...new Set(v.games)],
    };
  });
}

const nextOf = (ls: VideoCard[], i: number): NextLesson | null => { const x = ls[i + 1]; return x ? { id: x.id, title: x.title, no: x.no, goal: x.goal } : null; };

function collectionCard(c: CRow, ls: VideoCard[], vids: VRow[], enrolled: boolean): CollectionCard {
  // Бір мұқаба: топтың өз суреті, ол болмаса 1-сабақтың (не мұқабасы бар алғашқы сабақтың) суреті
  const first = vids.find((v) => v.hasCover);
  // Келесі сабақ: алдымен ашық, әлі көрілмегені, ондай болмаса, тапсырмасы қалғаны
  const next = ls.find((l) => !l.watched && l.state === "open") ?? ls.find((l) => !l.done);
  // Дәуір: сабақтарда ең жиі кездесетіні (тең болса — ертерегі)
  const eras = new Map<string, number>();
  for (const v of vids) if (v.era) eras.set(v.era, (eras.get(v.era) ?? 0) + 1);
  const era = [...eras].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  // Карточкаға үш сабақ: келесі сабақтың алдыңғысынан бастап
  const at = next ? ls.indexOf(next) : 0;
  const from = Math.max(0, Math.min(at - 1, ls.length - 3));
  return {
    id: c.id, title: c.title, description: c.description, tone: tone(c.tone), ai: c.ai, certs: c.certs, status: c.status, era,
    peek: ls.slice(from, from + 3).map(({ id, no, title, duration, state, seen, watched, tasks }) => ({ id, no, title, duration, state, seen, watched, tasks })),
    count: ls.length, seconds: vids.reduce((n, v) => n + v.duration, 0),
    cover: c.hasCover ? coverUrl("c", c.id, c.updatedAt.getTime()) : first ? coverUrl("v", first.id, first.updatedAt.getTime()) : null,
    tasks: vids.reduce((n, v) => n + v.tasks, 0), xpMax: vids.reduce((n, v) => n + lessonXpMax(v.tasks), 0),
    bonus: ls.reduce((n, l) => n + l.bonus, 0), games: [...new Set(ls.flatMap((l) => l.games))],
    enrolled, done: ls.filter((l) => l.done).length, xp: ls.reduce((n, l) => n + l.xp, 0),
    next: next ? { id: next.id, title: next.title, no: next.no, goal: next.goal } : null,
  };
}

/** Оқушы көре алатын топтар мен видеолар. Әкімші бәрін көреді (жоба мен тексерудегісін де). */
async function catalog(db: Db, me: Me): Promise<{ cols: CRow[]; vids: VRow[] }> {
  const admin = isAdmin(me);
  const cols = await db.select(ccols).from(C).where(admin ? undefined : eq(C.status, "published")).orderBy(asc(C.n), asc(C.createdAt));
  if (!cols.length) return { cols, vids: [] };
  const vids = await db.select(vcols).from(V).where(and(inArray(V.collectionId, cols.map((c) => c.id)), admin ? undefined : shownVideo)).orderBy(asc(V.n), asc(V.createdAt));
  return { cols, vids };
}

/** Топтар мен олардағы оқушының жағдайы. */
async function groupsOf(db: Db, me: Me) {
  const admin = isAdmin(me);
  const { cols, vids } = await catalog(db, me);
  const enr = await enrollments(db, me), open = await isMember(db, me);
  const prog = await progressOf(db, me, vids.map((v) => v.id));
  return cols.map((c) => {
    const vs = vids.filter((v) => v.collectionId === c.id);
    const on = enr.has(c.id);
    const ls = lessonsOf(vs, prog, admin, open);
    return { c, vs, ls, on, card: collectionCard(c, ls, vs, on) };
  }).filter((g) => g.vs.length > 0).map((g) => ({ ...g, prog }));
}

/**
 * /app пен /videos беттерінің ортақ дерегі. Бірінші блок: басталып, соңына дейін көрілмеген сабақ → жаңа оқушыға 1-сабақ →
 * келесі ашық сабақ → видеосы көрілген, тапсырмасы қалған сабақ → өткен сабағы. Жабық сабақ бірінші блокқа шықпайды: рұқсаты жоқ оқушыда ол бос.
 */
export async function videosHome(db: Db, me: Me): Promise<VideosHome> {
  const groups = await groupsOf(db, me);
  const all = groups.flatMap((g) => g.ls.map((l, i) => ({ l, v: g.vs[i], g })));
  const at = (id: string) => groups[0]?.prog.get(id)?.updatedAt.getTime() ?? 0;
  const began = (id: string) => { const p = groups[0]?.prog.get(id); return !!p && (!!p.startedAt || p.pos > 0 || p.seen.length > 0 || !!p.completedAt); };
  const mine = all.filter((x) => began(x.l.id)).sort((a, b) => at(b.l.id) - at(a.l.id));
  const open = all.filter((x) => x.l.state === "open");
  const last = mine[0]?.g;
  let kind: Hero["kind"] = "resume";
  let pick = mine.find((x) => x.l.state === "open" && !x.l.watched);
  if (!pick && !mine.length) { kind = "start"; pick = open[0]; }
  if (!pick) { kind = "next"; const fresh = open.filter((x) => !x.l.watched); pick = fresh.find((x) => x.g === last) ?? fresh[0]; }
  if (!pick) { kind = "resume"; pick = mine.find((x) => x.l.state === "open"); }
  if (!pick) { kind = "again"; pick = mine.find((x) => x.l.state === "done"); }
  return {
    hero: pick ? { kind, lesson: pick.l, description: pick.v.description, topic: pick.g.c.title } : null,
    topics: groups.map((g) => ({ card: g.card, lessons: g.ls })), mine: mine.map((x) => x.l),
    done: all.filter((x) => x.l.done).length, xp: all.reduce((n, x) => n + x.l.xp, 0),
  };
}

/** Қонаққа: жарияланған сабақтардың атауы, сипаттамасы мен мұқабасы. Видеоның мекенжайы, тапсырмасы мен файлы жоқ. */
export async function publicTopics(db: Db): Promise<PublicTopic[]> {
  const cols = await db.select(ccols).from(C).where(eq(C.status, "published")).orderBy(asc(C.n), asc(C.createdAt));
  if (!cols.length) return [];
  const vids = await db.select(vcols).from(V).where(and(inArray(V.collectionId, cols.map((c) => c.id)), shownVideo)).orderBy(asc(V.n), asc(V.createdAt));
  return cols.map((c) => ({
    id: c.id, title: c.title, description: c.description, tone: tone(c.tone), ai: c.ai,
    lessons: vids.filter((v) => v.collectionId === c.id).map((v, i) => ({
      id: v.id, collectionId: c.id, no: i + 1, title: v.title, description: v.description, goal: v.goal, teacher: v.teacher, duration: v.duration, portrait: v.portrait,
      tasks: v.tasks, cover: v.hasCover ? coverUrl("v", v.id, v.updatedAt.getTime()) : null,
    })),
  })).filter((c) => c.lessons.length > 0);
}

export async function collectionView(db: Db, me: Me, id: string): Promise<CollectionView> {
  uuid(id, "Топ табылмады.");
  const admin = isAdmin(me);
  const [c] = await db.select({ ...ccols, info: C.info }).from(C).where(eq(C.id, id));
  if (!c || (!admin && c.status !== "published")) throw new HttpError(404, "Топ табылмады.");
  const vids = await db.select(vcols).from(V).where(and(eq(V.collectionId, id), admin ? undefined : shownVideo)).orderBy(asc(V.n), asc(V.createdAt));
  const on = await isEnrolled(db, me, id);
  const ls = lessonsOf(vids, await progressOf(db, me, vids.map((v) => v.id)), admin, await isMember(db, me));
  const [had] = await db.select({ code: s.courseCerts.code }).from(s.courseCerts).where(and(eq(s.courseCerts.userId, me.id), eq(s.courseCerts.collectionId, id)));
  return { ...collectionCard(c, ls, vids, on), info: c.info, lessons: ls, cert: !!had || (c.certs && ls.length > 0 && ls.every((l) => l.done)) };
}

/** Топқа жазылу не жазылудан шығу. Шыққанда өткен сабақтары мен XP-і сақталады: қайта жазылса, сол жерден жалғастырады. */
export async function setEnrolled(db: Db, me: Me, id: string, on: boolean): Promise<CollectionView> {
  const view = await collectionView(db, me, id);
  if (on) {
    await needMember(db, me);
    if (!view.count) throw new HttpError(409, "Бұл топта әлі сабақ жоқ. Сабақтар қосылғанда жазыл.");
    await db.insert(E).values({ userId: me.id, collectionId: id }).onConflictDoNothing();
  } else {
    await db.delete(E).where(and(eq(E.userId, me.id), eq(E.collectionId, id)));
  }
  return await collectionView(db, me, id);
}

/** Видео жарияланған ба: оқушы мен қонаққа тек көрінетіні, әкімшіге бәрі. Мұқабасыз (ауыр data:image) оқылады. */
export async function videoFor(db: Db, me: Me | null, id: string) {
  uuid(id, "Видео табылмады.");
  const [v] = await db.select({ ...vcols, chapters: V.chapters, storage: V.storage, size: V.size, mime: V.mime, col: { id: C.id, courseId: C.courseId, title: C.title, tone: C.tone, ai: C.ai, certs: C.certs, status: C.status } })
    .from(V).innerJoin(C, eq(C.id, V.collectionId)).where(eq(V.id, id));
  if (!v || (!(me && isAdmin(me)) && !(v.col.status === "published" && v.status === "published" && v.file))) throw new HttpError(404, "Видео табылмады.");
  return v;
}

type Lesson = Awaited<ReturnType<typeof lessonAny>>;

/** Сабақ пен оның топтағы орны, рұқсатына қарамай. Жабық сабақтың атауын көрсетуге ғана қолданылады. */
async function lessonAny(db: Db, me: Me, id: string) {
  const v = await videoFor(db, me, id);
  const admin = isAdmin(me);
  const on = await isEnrolled(db, me, v.collectionId);
  const sibs = await db.select(vcols).from(V).where(and(eq(V.collectionId, v.collectionId), admin ? undefined : shownVideo)).orderBy(asc(V.n), asc(V.createdAt));
  const ls = lessonsOf(sibs, await progressOf(db, me, sibs.map((x) => x.id)), admin, await isMember(db, me));
  const i = ls.findIndex((l) => l.id === v.id);
  if (i < 0) throw new HttpError(404, "Видео табылмады.");
  // Әкімші жазылмай да қарай алады (preview): ол кезде көргені мен жауабы сақталмайды
  return { v, ls, i, on, preview: admin && !on };
}

/** Сабаққа рұқсат: менеджер ашқан және алдыңғы видео соңына дейін көрілген. Видео, тапсырма, файл, прогресс — бәрі осыдан өтеді. */
export async function lessonFor(db: Db, me: Me, id: string): Promise<Lesson> {
  const l = await lessonAny(db, me, id);
  if (l.ls[l.i].state === "closed") throw new HttpError(403, MEMBER_ONLY);
  if (l.ls[l.i].state === "locked") throw new HttpError(403, "Бұл сабақ әлі жабық: алдымен алдыңғы видеоны соңына дейін көр.");
  return l;
}

const sigOf = (tasks: Task[]) => createHash("sha256").update(JSON.stringify(tasks)).digest("base64url").slice(0, 16);

async function tasksOf(db: Db, l: Lesson): Promise<Task[]> {
  const [r] = await db.select({ tasks: V.tasks }).from(V).where(eq(V.id, l.v.id));
  return r?.tasks ?? [];
}

function attemptView(tasks: Task[], at: VideoAttempt, result: QuizResult | null): QuizAttempt {
  const marks: Record<number, Mark> = {};
  for (const [k, a] of Object.entries(at.answers)) { const n = Number(k); if (tasks[n]) marks[n] = markTask(tasks[n], n, at.seed, a); }
  return { tasks: viewOf(tasks, at.seed), answers: at.answers, marks, result };
}

/** Аяқталған тапсырудың нәтижесі (бетті жаңартқанда да көрсетіледі). */
function resultOf(l: Lesson, at: VideoAttempt, tries: number, finished: boolean): QuizResult | null {
  if (at.got === null || at.max === null) return null;
  return { got: at.got, max: at.max, percent: percentOf(at.got, at.max), passed: passed(at.got, at.max), xp: at.xp ?? 0, first: tries === 1, next: nextOf(l.ls, l.i), finished, cert: finished && l.v.col.certs };
}

export async function videoView(db: Db, me: Me, id: string, now = Date.now()): Promise<VideoView> {
  const l = await lessonAny(db, me, id);
  const { v, ls, i } = l;
  const card = ls[i];
  const collection = { id: v.col.id, title: v.col.title, tone: tone(v.col.tone), ai: v.col.ai, certs: v.col.certs, enrolled: l.on };
  // Жабық сабақ: атауы, мақсаты мен сипаттамасы ғана. Видеоның id-і, тайм-кодтары, тапсырмалары мен файл сілтемелері жіберілмейді
  if (isShut(card)) {
    return {
      ...card, description: v.description, chapters: [], src: null, youtube: null, kinescope: null, collection, lessons: ls, quiz: { count: card.tasks, tries: 0, attempt: null },
      bonuses: [], next: nextOf(ls, i), preview: false, mark: null, locked: true,
    };
  }
  const tasks = await tasksOf(db, l);
  // «Бетін ашты» күйі: алғашқы ашқан сәті. Көру қоры да осы сәттен жинала бастайды
  if (!l.preview) await db.insert(P).values({ userId: me.id, videoId: id, openedAt: new Date(now), tickAt: now, updatedAt: new Date(now) })
    .onConflictDoUpdate({ target: [P.userId, P.videoId], set: { openedAt: sql`coalesce(${P.openedAt}, excluded.opened_at)`, tickAt: sql`coalesce(${P.tickAt}, excluded.tick_at)` } });
  const [p] = l.preview ? [] : await db.select({ quiz: P.quiz, tries: P.tries }).from(P).where(and(eq(P.userId, me.id), eq(P.videoId, id)));
  // Тапсырмалар өзгерсе (әкімші түзетті), ескі тапсыру жарамсыз: оқушы қайта бастайды
  const at = p?.quiz && p.quiz.sig === sigOf(tasks) ? p.quiz : null;
  return {
    ...card, description: v.description, chapters: v.chapters,
    src: isLink(v.storage) ? null : `/api/videos/v/${v.id}/file?v=${v.updatedAt.getTime()}`,
    youtube: v.storage === "youtube" ? v.file : null, kinescope: v.storage === "kinescope" ? v.file : null,
    collection, lessons: ls, quiz: { count: tasks.length, tries: p?.tries ?? 0, attempt: at ? attemptView(tasks, at, resultOf(l, at, p?.tries ?? 0, ls.every((x) => x.done))) : null },
    bonuses: await bonusesOf(db, id, card.done || isAdmin(me)), next: nextOf(ls, i), preview: l.preview, mark: me.role === "student" ? videoMark(me.id) : null, locked: false,
  };
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Сабақ аяқталды: XP (бір рет), топ толық аяқталса — белгі, сертификат пен хабарлама. XP бірінші тапсырудың нәтижесінен есептеледі.
 */
async function completeLesson(tx: Tx, me: Me, l: Lesson, firstGot: number, firstMax: number, now: number): Promise<{ xp: number; next: NextLesson | null; finished: boolean }> {
  const xp = lessonXp(firstGot, firstMax);
  const at = new Date(now);
  await tx.update(P).set({ completedAt: at, xp }).where(and(eq(P.userId, me.id), eq(P.videoId, l.v.id)));
  await tx.insert(s.xpTransactions).values({ userId: me.id, day: dayOf(now), amount: xp, reason: `Видеосабақ: ${l.v.title.slice(0, 80)}` });
  await tx.update(s.profiles).set({ xp: sql`${s.profiles.xp} + ${xp}`, updatedAt: at }).where(eq(s.profiles.userId, me.id));
  const finished = l.ls.every((x) => x.done || x.id === l.v.id);
  if (finished) {
    const r = await tx.update(E).set({ doneAt: at }).where(and(eq(E.userId, me.id), eq(E.collectionId, l.v.collectionId), isNull(E.doneAt))).returning({ id: E.collectionId });
    const total = l.ls.reduce((n, x) => n + (x.id === l.v.id ? xp : x.xp), 0);
    const [had] = await tx.select({ code: s.courseCerts.code }).from(s.courseCerts).where(and(eq(s.courseCerts.userId, me.id), eq(s.courseCerts.collectionId, l.v.collectionId)));
    const code = await issueCourseCert(tx, me.id, l.v.collectionId);
    // Хабарлама бір рет; курс кейін толықса, сертификаты жаңа берілген оқушыға тағы бір рет
    if (r.length || (code && !had)) await tx.insert(s.notifications).values({ userId: me.id, title: "Курс аяқталды!", text: `«${l.v.col.title}» курсының барлық сабағын өттің. ${code ? "Сертификатың дайын. " : ""}Жинаған XP: ${total}.`, href: `/videos/${l.v.collectionId}${code ? "/certificate" : ""}` });
  }
  return { xp, next: nextOf(l.ls, l.i), finished };
}

/**
 * Қай жерде тоқтағанын сақтайды және шынымен көрілген бөлігін есептейді. played — браузердегі ойнатқыш үздіксіз ойнаған аралықтар,
 * сервер оларды өткен нақты уақытпен шектейді (creditAt): секіру, кідіріс, фондағы уақыт пен қайталау пайызды өсірмейді.
 * Видеоның 90%-ы көрілсе, тапсырмалар ашылады; тапсырмасы жоқ сабақ сол сәтте аяқталып, XP беріледі.
 */
export async function setProgress(db: Db, me: Me, id: string, x: { pos: number; played?: Ranges }, now = Date.now()): Promise<ProgressResult> {
  const l = await lessonFor(db, me, id);
  const { v } = l;
  const p = Math.max(0, Math.min(v.duration, Math.round(x.pos)));
  if (l.preview) return { pos: p, seen: 0, watched: false, completed: null };
  const at = new Date(now);
  return await db.transaction(async (tx) => {
    // Жол жоқ болса да құлыпталатын жазба болсын: екі құрылғының есебі қатар келсе, кезекпен саналады
    await tx.insert(P).values({ userId: me.id, videoId: id, openedAt: at, tickAt: now, updatedAt: at }).onConflictDoNothing();
    const [row] = await tx.select({ done: P.done, seen: P.seen, startedAt: P.startedAt, halfAt: P.halfAt, tickAt: P.tickAt, credit: P.credit, completedAt: P.completedAt }).from(P)
      .where(and(eq(P.userId, me.id), eq(P.videoId, id))).for("update");
    const credit = creditAt(row.credit, row.tickAt === null ? 0 : now - row.tickAt);
    const { seen, left, used } = addPlayed(row.seen, x.played ?? [], credit, v.duration);
    const watched = row.done || rangeSum(seen) >= v.duration * DONE_AT;
    const begins = used > 0 && !row.startedAt;
    const half = !row.halfAt && rangeSum(seen) >= v.duration / 2;
    await tx.update(P).set({
      pos: p, done: watched, seen, tickAt: now, credit: Math.floor(left), updatedAt: at,
      ...(begins ? { startedAt: at } : {}), ...(half ? { halfAt: at } : {}), ...(watched && !row.done ? { watchedAt: at } : {}),
    }).where(and(eq(P.userId, me.id), eq(P.videoId, id)));
    // Көре бастаған оқушы топқа өзі жазылады: бөлек батырма іздемейді
    if (used > 0 && !l.on) await tx.insert(E).values({ userId: me.id, collectionId: v.collectionId, createdAt: at }).onConflictDoNothing();
    let completed: QuizResult | null = null;
    if (watched && !row.completedAt && l.ls[l.i].tasks === 0) {
      const c = await completeLesson(tx, me, l, 0, 0, now);
      completed = { got: 0, max: 0, percent: 100, passed: true, xp: c.xp, first: true, next: c.next, finished: c.finished, cert: c.finished && l.v.col.certs };
    }
    return { pos: p, seen: seenPct(seen, v.duration), watched, completed };
  });
}

/** Сұрақтарды бастау не жалғастыру. Видеоның 90%-ы көрілгеннен кейін ғана. Сабақ аяқталған соң да қайта тапсыруға болады (XP берілмейді). */
export async function quizStart(db: Db, me: Me, id: string): Promise<LessonQuiz> {
  const l = await lessonFor(db, me, id);
  if (l.preview) throw new HttpError(403, "Ойнау үшін топқа жазыл. Ойындарды «Оқушы көзімен» әкімші бетінен қарай аласың.");
  const tasks = await tasksOf(db, l);
  if (!tasks.length) throw new HttpError(409, "Бұл сабақта ойын жоқ.");
  const sig = sigOf(tasks);
  return await db.transaction(async (tx) => {
    const [row] = await tx.select({ done: P.done, quiz: P.quiz, tries: P.tries }).from(P).where(and(eq(P.userId, me.id), eq(P.videoId, id))).for("update");
    if (!row?.done) throw new HttpError(409, "Алдымен видеоны соңына дейін көр: ойындар видеоның 90%-ы көрілгенде ашылады.");
    let at = row.quiz;
    if (!at || at.sig !== sig || at.got !== null) {
      at = { seed: randomUUID(), sig, answers: {}, got: null, max: null, xp: null };
      await tx.update(P).set({ quiz: at }).where(and(eq(P.userId, me.id), eq(P.videoId, id)));
    }
    return { count: tasks.length, tries: row.tries, attempt: attemptView(tasks, at, null) };
  });
}

/**
 * Бір сұраққа жауап. Жауап өзгертілмейді, дұрыс жауап тек жауап берілгеннен кейін ғана қайтарылады.
 * Соңғы сұрақтан кейін нәтиже: кемі 70% болса, сабақ аяқталады, XP беріледі.
 */
export async function quizAnswer(db: Db, me: Me, id: string, n: number, value: Answer, now = Date.now()): Promise<{ mark: Mark; result: QuizResult | null }> {
  const l = await lessonFor(db, me, id);
  if (l.preview) throw new HttpError(403, "Ойнау үшін топқа жазыл.");
  const tasks = await tasksOf(db, l);
  return await db.transaction(async (tx) => {
    const [row] = await tx.select({ quiz: P.quiz, tries: P.tries, firstGot: P.firstGot, firstMax: P.firstMax, completedAt: P.completedAt }).from(P)
      .where(and(eq(P.userId, me.id), eq(P.videoId, id))).for("update");
    const at = row?.quiz;
    if (!row || !at || at.got !== null) throw new HttpError(409, "Ойындар басталмаған: «Ойындарға өту» батырмасын бас.");
    if (at.sig !== sigOf(tasks)) throw new HttpError(409, "Ойындар жаңартылды. Бетті жаңартып, қайта баста.");
    const t = tasks[n];
    if (!t) throw new HttpError(400, "Мұндай ойын жоқ.");
    if (at.answers[n] !== undefined) throw new HttpError(409, "Бұл ойынға жауап беріп қойдың.");
    const a = fitAnswer(t, value);
    if (a === null || isBlank(a)) throw new HttpError(400, "Алдымен жауапты таңда.");
    const answers = { ...at.answers, [n]: a };
    const mark = markTask(t, n, at.seed, a);
    if (Object.keys(answers).length < tasks.length) {
      await tx.update(P).set({ quiz: { ...at, answers } }).where(and(eq(P.userId, me.id), eq(P.videoId, id)));
      return { mark, result: null };
    }
    // Барлық сұраққа жауап берілді: нәтиже
    const { got, max } = totalOf(tasks, at.seed, answers);
    const first = row.firstMax === null;
    const fg = first ? got : row.firstGot ?? 0;
    const fm = first ? max : row.firstMax ?? 0;
    const ok = passed(got, max);
    let xp = 0;
    let next = nextOf(l.ls, l.i);
    let finished = l.ls.every((x) => x.done);
    await tx.update(P).set({ tries: row.tries + 1, firstGot: fg, firstMax: fm, quiz: { ...at, answers, got, max, xp } }).where(and(eq(P.userId, me.id), eq(P.videoId, id)));
    if (ok && !row.completedAt) ({ xp, next, finished } = await completeLesson(tx, me, l, fg, fm, now));
    await tx.update(P).set({ quiz: { ...at, answers, got, max, xp } }).where(and(eq(P.userId, me.id), eq(P.videoId, id)));
    return { mark, result: { got, max, percent: percentOf(got, max), passed: ok, xp, first, next, finished, cert: finished && l.v.col.certs } };
  });
}

/** Бонус файл: сабақ ашық болуы керек, «сабақтан кейін» деген файл сабақ аяқталған соң ғана беріледі. */
export async function bonusFile(db: Db, me: Me, id: string, req: Request, save: boolean): Promise<Response> {
  const b = await bonusRow(db, id);
  const { ls, i } = await lessonFor(db, me, b.videoId);
  if (b.reward && !ls[i].done && !isAdmin(me)) throw new HttpError(403, "Бұл бонус сабақты аяқтаған соң ашылады.");
  return await serveBonus(b, req, save);
}

/** Мұқабалар ашық тізімде де көрінеді, сондықтан қонаққа да беріледі: тек жарияланғаны. */
export async function videoCover(db: Db, me: Me | null, id: string): Promise<Response> {
  await videoFor(db, me, id);
  const [r] = await db.select({ cover: V.cover }).from(V).where(eq(V.id, id));
  if (!r?.cover) throw new HttpError(404, "Мұқаба жоқ.");
  return imageResponse(r.cover);
}

export async function collectionCover(db: Db, me: Me | null, id: string): Promise<Response> {
  uuid(id, "Топ табылмады.");
  const [c] = await db.select({ status: C.status, cover: C.cover }).from(C).where(eq(C.id, id));
  if (!c || (!(me && isAdmin(me)) && c.status !== "published") || !c.cover) throw new HttpError(404, "Мұқаба жоқ.");
  return imageResponse(c.cover);
}

/* ───────────── Басқару (тек әкімші) ───────────── */

export async function adminVideos(db: Db, me: Me): Promise<{ storage: VideoFiles; pdf: boolean; bonusMb: number; collections: AdminCollection[] }> {
  needAdmin(me);
  const bonuses = await adminBonuses(db);
  const cols = await db.select({ ...ccols, info: C.info }).from(C).orderBy(asc(C.n), asc(C.createdAt));
  const vids = await db.select({ ...vcols, chapters: V.chapters, size: V.size, mime: V.mime, storage: V.storage, quiz: V.tasks }).from(V).orderBy(asc(V.n), asc(V.createdAt));
  const enr = await db.select({ id: E.collectionId, n: count() }).from(E).groupBy(E.collectionId);
  const enrolled = new Map(enr.map((r) => [r.id, Number(r.n)]));
  return {
    storage: videoFiles(), pdf: storageMode() !== "none", bonusMb: (await readLimits(db)).bonusMb,
    collections: cols.map((c) => {
      const vs = vids.filter((v) => v.collectionId === c.id);
      const ls = lessonsOf(vs, new Map(), true, true);
      return {
        id: c.id, title: c.title, description: c.description, info: c.info, tone: tone(c.tone), ai: c.ai, certs: c.certs, status: c.status, n: c.n, enrolled: enrolled.get(c.id) ?? 0,
        hasCover: c.hasCover, cover: c.hasCover ? coverUrl("c", c.id, c.updatedAt.getTime()) : null,
        videos: vs.map((v, i) => ({
          ...ls[i], description: v.description, chapters: v.chapters, size: v.size, mime: v.mime, hasFile: !!v.file, storage: v.storage,
          youtube: v.storage === "youtube" ? v.file : null, kinescope: v.storage === "kinescope" ? v.file : null, n: v.n, quiz: v.quiz, bonuses: bonuses.get(v.id) ?? [],
        })),
      };
    }),
  };
}

/** Сабақтың сұрақтары. Өзгерсе, оқушылардың басталған тапсыруы жарамсыз болып, қайта басталады (өткен сабақтары сақталады). */
export async function saveVideoTasks(db: Db, me: Me, id: string, tasks: Task[]) {
  needAdmin(me);
  const v = await adminRow(db, id);
  await db.update(V).set({ tasks }).where(eq(V.id, id));
  await logAdmin(db, me.id, "video.tasks", id, { title: v.title, count: tasks.length });
}

export async function saveCollection(db: Db, me: Me, id: string | null, x: z.infer<typeof collectionSchema>): Promise<{ id: string }> {
  needAdmin(me);
  const { cover, ...rest } = x;
  if (id) {
    uuid(id, "Топ табылмады.");
    const r = await db.update(C).set({ ...rest, ...(cover === undefined ? {} : { cover }), updatedAt: new Date() }).where(eq(C.id, id)).returning({ id: C.id });
    if (!r.length) throw new HttpError(404, "Топ табылмады.");
    await logAdmin(db, me.id, "video.collection.edit", id, { title: x.title, status: x.status, ai: x.ai, certs: x.certs });
    return { id };
  }
  const [r] = await db.insert(C).values({ ...rest, cover: cover ?? null, createdBy: me.id }).returning({ id: C.id });
  await logAdmin(db, me.id, "video.collection.create", r.id, { title: x.title, status: x.status, ai: x.ai, certs: x.certs });
  return { id: r.id };
}

export async function deleteCollection(db: Db, me: Me, id: string) {
  needAdmin(me);
  uuid(id, "Топ табылмады.");
  const [{ n }] = await db.select({ n: count() }).from(V).where(eq(V.collectionId, id));
  if (n) throw new HttpError(409, "Топта видео бар. Алдымен видеоларды өшір не басқа топқа ауыстыр.");
  const r = await db.delete(C).where(eq(C.id, id)).returning({ title: C.title });
  if (!r.length) throw new HttpError(404, "Топ табылмады.");
  await logAdmin(db, me.id, "video.collection.delete", id, { title: r[0].title });
}

async function adminRow(db: Db, id: string) {
  uuid(id, "Видео табылмады.");
  const [v] = await db.select({ id: V.id, title: V.title, storage: V.storage, file: V.file, size: V.size, mime: V.mime, duration: V.duration }).from(V).where(eq(V.id, id));
  if (!v) throw new HttpError(404, "Видео табылмады.");
  return v;
}

async function collectionExists(db: Db, id: string) {
  const [c] = await db.select({ id: C.id }).from(C).where(eq(C.id, id));
  if (!c) throw new HttpError(404, "Топ табылмады.");
}

/** Жаңа видео: алдымен жазба жасалады, файл кейін жүктеліп, confirmVideo арқылы бекітіледі. */
export async function createVideo(db: Db, me: Me, x: z.infer<typeof videoCreateSchema>): Promise<{ id: string; storage: "blob" | "disk"; path: string | null }> {
  needAdmin(me);
  const storage = videoFiles();
  if (storage === "off") throw new HttpError(409, "Видео файлдарын жүктеу өшірулі: Blob қоймасы HiSi AI кітаптарымен ортақ және тегін тарифте шегі аз. Видеоны YouTube сілтемесімен қос.");
  if (storage === "none") throw new HttpError(409, "Видео файлдарын сақтайтын қойма жоқ. Видеоны YouTube сілтемесімен қос.");
  await collectionExists(db, x.collectionId);
  const [{ n }] = await db.select({ n: count() }).from(V).where(eq(V.collectionId, x.collectionId));
  const [v] = await db.insert(V).values({
    collectionId: x.collectionId, title: x.title, description: x.description, era: x.era, chapters: cleanChapters(x.chapters, x.duration), status: x.status, n: x.n ?? n,
    duration: x.duration, portrait: x.portrait, mime: x.mime, size: x.size, storage, createdBy: me.id, ...extra(x),
  }).returning({ id: V.id });
  await logAdmin(db, me.id, "video.create", v.id, { title: x.title, size: x.size, collection: x.collectionId });
  return { id: v.id, storage, path: storage === "blob" ? videoBlobPath(v.id, x.mime) : null };
}

/* ───────────── YouTube ───────────── */

/** Видео сыртқы сервисте тұр (файлы жоқ). */
const isLink = (storage: string | null) => storage === "youtube" || storage === "kinescope";

export interface YoutubeMeta { title: string; author: string; portrait: boolean }
/** Видео YouTube-та бар ма және сайтқа қоюға бола ма (oEmbed). Тесттерде орнына басқасы беріледі. */
export type YoutubeCheck = (id: string) => Promise<YoutubeMeta>;

export const youtubeOembed: YoutubeCheck = async (id) => {
  let r: Response;
  try {
    r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(youtubeWatch(id))}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch { throw new HttpError(502, "YouTube-қа қосылу мүмкін болмады. Сәлден соң қайталап көр."); }
  if (r.status === 401 || r.status === 403) throw new HttpError(400, "Бұл видеоны сайтқа қоюға болмайды: ол жабық (Private) не авторы басқа сайттарда көрсетуге тыйым салған. YouTube-та видеоны «Unlisted» (сілтеме арқылы) не «Public» етіп, ендіруге (embedding) рұқсат бер.");
  if (r.status === 400 || r.status === 404) throw new HttpError(404, "YouTube-та мұндай видео табылмады. Сілтемені тексер.");
  if (!r.ok) throw new HttpError(502, "YouTube жауап бермеді. Сәлден соң қайталап көр.");
  const j = (await r.json().catch(() => ({}))) as { title?: unknown; author_name?: unknown; width?: unknown; height?: unknown };
  const w = Number(j.width) || 16;
  const h = Number(j.height) || 9;
  return { title: String(j.title ?? "").slice(0, 160), author: String(j.author_name ?? "").slice(0, 120), portrait: h > w };
};

/** YouTube-тың өз суреті (мұқабаға): ең үлкенінен бастап. Жоқ сурет орнына YouTube 404 және кішкентай сұр сурет береді. */
async function youtubeThumb(id: string, short: boolean): Promise<string | null> {
  for (const name of short ? ["oardefault", "hqdefault"] : ["maxresdefault", "sddefault", "hqdefault"]) {
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/jpeg")) continue;
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length > 2000 && b.length < 1_500_000) return `data:image/jpeg;base64,${b.toString("base64")}`;
    } catch { /* келесі өлшемі */ }
  }
  return null;
}

/** Әкімші сілтеме қойғанда: видеоның атауы, авторы, тік пе, мұқабаға сурет. Ештеңе сақталмайды. */
export async function youtubeInfo(me: Me, url: string, check: YoutubeCheck = youtubeOembed) {
  needAdmin(me);
  const yt = parseYoutube(url);
  if (!yt) throw new HttpError(400, "YouTube сілтемесі танылмады. Видеоның сілтемесін көшіріп қой (youtube.com/watch?v=… не youtu.be/…).");
  const meta = await check(yt.id);
  return { id: yt.id, title: meta.title, author: meta.author, portrait: yt.short || meta.portrait, thumb: await youtubeThumb(yt.id, yt.short || meta.portrait) };
}

/** YouTube видеосын топқа қосады. Файл жүктелмейді: видео YouTube-та тұрады, сайт оны YouTube ойнатқышымен көрсетеді. */
export async function createYoutubeVideo(db: Db, me: Me, x: z.infer<typeof youtubeCreateSchema>, check: YoutubeCheck = youtubeOembed): Promise<{ id: string }> {
  needAdmin(me);
  const yt = parseYoutube(x.url);
  if (!yt) throw new HttpError(400, "YouTube сілтемесі танылмады. Видеоның сілтемесін көшіріп қой (youtube.com/watch?v=… не youtu.be/…).");
  await collectionExists(db, x.collectionId);
  const [dup] = await db.select({ id: V.id }).from(V).where(and(eq(V.collectionId, x.collectionId), eq(V.storage, "youtube"), eq(V.file, yt.id)));
  if (dup) throw new HttpError(409, "Бұл YouTube видеосы осы топта бар.");
  await check(yt.id);
  const [{ n }] = await db.select({ n: count() }).from(V).where(eq(V.collectionId, x.collectionId));
  const [v] = await db.insert(V).values({
    collectionId: x.collectionId, title: x.title, description: x.description, era: x.era, chapters: cleanChapters(x.chapters, x.duration), status: x.status, n: x.n ?? n,
    duration: x.duration, portrait: x.portrait, storage: "youtube", file: yt.id, mime: YT_MIME, size: 0, createdBy: me.id, ...extra(x),
  }).returning({ id: V.id });
  await logAdmin(db, me.id, "video.youtube", v.id, { title: x.title, youtube: yt.id, collection: x.collectionId });
  return { id: v.id };
}

/* ───────────── Kinescope ───────────── */

export interface KinescopeMeta { title: string; duration: number; portrait: boolean; poster: string | null }
/** Видео Kinescope-та бар ма және сайтқа ендіруге бола ма (ендіру бетінің og-тегтері). Тесттерде орнына басқасы беріледі. */
export type KinescopeCheck = (id: string) => Promise<KinescopeMeta>;

const KS_BAD = "Kinescope сілтемесі танылмады. Видеоның сілтемесін көшіріп қой: kinescope.io/… (бөлісу сілтемесі).";
const metaOf = (html: string, prop: string) => {
  const m = new RegExp(`<meta[^>]+property=["']${prop.replace(/[.:]/g, "\\$&")}["'][^>]*content=["']([^"']*)["']`, "i").exec(html);
  return m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : null;
};

export const kinescopePage: KinescopeCheck = async (id) => {
  let r: Response;
  try {
    // Kinescope-та видео тек біздің доменге рұқсат етілсе, сұраудың қай сайттан келгені қаралады
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    r = await fetch(kinescopeEmbed(id), { ...(site && { headers: { Referer: `${site.replace(/\/$/, "")}/` } }), cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(8000) });
  } catch { throw new HttpError(502, "Kinescope-қа қосылу мүмкін болмады. Сәлден соң қайталап көр."); }
  if (r.status === 400 || r.status === 404 || r.status === 410) throw new HttpError(404, "Kinescope-та мұндай видео табылмады. Сілтемені тексер.");
  if (r.status === 401 || r.status === 403) throw new HttpError(400, "Бұл видео Kinescope-та жабық: оны сайтқа ендіруге рұқсат бер (видеоның баптауындағы қолжетімділік не рұқсат етілген домендер).");
  if (!r.ok) throw new HttpError(502, "Kinescope жауап бермеді. Сәлден соң қайталап көр.");
  const html = (await r.text()).slice(0, 300_000);
  const duration = Math.round(Number(metaOf(html, "og:video:duration")) || 0);
  const w = Number(metaOf(html, "og:video:width")) || 16;
  const h = Number(metaOf(html, "og:video:height")) || 9;
  const poster = metaOf(html, "og:image");
  return { title: (metaOf(html, "og:title") ?? "").slice(0, 160), duration: duration > 0 ? duration : 0, portrait: h > w, poster: poster && /^https:\/\/[a-z0-9.-]+\.kinescopecdn\.net\//i.test(poster) ? poster : null };
};

/** Kinescope-тың мұқаба суреті (тек kinescopecdn.net-тен). */
async function kinescopeThumb(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length > 2000 && b.length < 1_500_000 ? `data:${type.split(";")[0]};base64,${b.toString("base64")}` : null;
  } catch { return null; }
}

/** Әкімші Kinescope сілтемесін қойғанда: атауы, ұзақтығы, тік пе, мұқабаға сурет. Ештеңе сақталмайды. */
export async function kinescopeInfo(me: Me, url: string, check: KinescopeCheck = kinescopePage) {
  needAdmin(me);
  const id = parseKinescope(url);
  if (!id) throw new HttpError(400, KS_BAD);
  const meta = await check(id);
  return { id, title: meta.title, author: "Kinescope", portrait: meta.portrait, duration: meta.duration, thumb: await kinescopeThumb(meta.poster) };
}

/** Kinescope видеосын топқа қосады. Файл жүктелмейді: видео Kinescope-та тұрады, сайт оны Kinescope ойнатқышымен көрсетеді. */
export async function createKinescopeVideo(db: Db, me: Me, x: z.infer<typeof youtubeCreateSchema>, check: KinescopeCheck = kinescopePage): Promise<{ id: string }> {
  needAdmin(me);
  const id = parseKinescope(x.url);
  if (!id) throw new HttpError(400, KS_BAD);
  await collectionExists(db, x.collectionId);
  const [dup] = await db.select({ id: V.id }).from(V).where(and(eq(V.collectionId, x.collectionId), eq(V.storage, "kinescope"), eq(V.file, id)));
  if (dup) throw new HttpError(409, "Бұл Kinescope видеосы осы топта бар.");
  await check(id);
  const [{ n }] = await db.select({ n: count() }).from(V).where(eq(V.collectionId, x.collectionId));
  const [v] = await db.insert(V).values({
    collectionId: x.collectionId, title: x.title, description: x.description, era: x.era, chapters: cleanChapters(x.chapters, x.duration), status: x.status, n: x.n ?? n,
    duration: x.duration, portrait: x.portrait, storage: "kinescope", file: id, mime: KS_MIME, size: 0, createdBy: me.id, ...extra(x),
  }).returning({ id: V.id });
  await logAdmin(db, me.id, "video.kinescope", v.id, { title: x.title, kinescope: id, collection: x.collectionId });
  return { id: v.id };
}

/** Видео файлын сервер дискіне бөліктеп жазады (Blob қосылмаған жергілікті не өз серверде). */
export async function writeVideoPart(db: Db, me: Me, id: string, offset: number, bytes: Uint8Array): Promise<number> {
  needAdmin(me);
  const v = await adminRow(db, id);
  if (v.storage !== "disk") throw new HttpError(400, "Бұл видеоның файлы дискке жүктелмейді.");
  if (v.file) throw new HttpError(409, "Файл жүктеліп қойған.");
  if (!bytes.length || bytes.length > VIDEO_PART) throw new HttpError(413, "Бөлік тым үлкен.");
  if (offset === 0 && !looksLikeVideo(bytes, v.mime)) throw new HttpError(415, "Бұл видео файл емес (MP4 не WebM керек).");
  if (offset + bytes.length > v.size) throw new HttpError(400, "Файлдың көлемі сәйкес емес.");
  await mkdir(dir(), { recursive: true });
  const p = diskPath(id, v.mime);
  let size = await stat(p).then((x) => x.size, () => 0);
  if (offset === 0 && size > 0) { await rm(p, { force: true }); size = 0; } // жүктеу басынан қайта басталды
  if (offset !== size) {
    if (offset + bytes.length === size) return size; // бұл бөлік бұрын жазылған
    throw new HttpError(409, "Файл бөлігі ретімен келмеді. Жүктеуді қайта баста.");
  }
  await appendFile(p, bytes);
  return size + bytes.length;
}

/** Файл қоймаға толық жүктелгенін тексеріп, видеоға жазады. Содан кейін ғана видео оқушыға көрінеді (жарияланған болса). */
export async function confirmVideo(db: Db, me: Me, id: string) {
  needAdmin(me);
  const v = await adminRow(db, id);
  let file: string;
  if (v.storage === "disk") {
    if ((await stat(diskPath(id, v.mime)).then((x) => x.size, () => -1)) !== v.size) throw new HttpError(409, "Файл толық жүктелмеді. Қайта жүктеп көр.");
    file = `${id}.${ext(v.mime)}`;
  } else if (v.storage === "blob") {
    if ((await blobSize(videoBlobPath(id, v.mime))) !== v.size) throw new HttpError(409, "Файл қоймаға толық жүктелмеді. Қайта жүктеп көр.");
    file = videoBlobPath(id, v.mime);
  } else throw new HttpError(409, "Видео қоймасы қосылмаған.");
  await db.update(V).set({ file, updatedAt: new Date() }).where(eq(V.id, id));
  await logAdmin(db, me.id, "video.file", id, { size: v.size });
}

export async function editVideo(db: Db, me: Me, id: string, x: z.infer<typeof videoEditSchema>) {
  needAdmin(me);
  const v = await adminRow(db, id);
  if (x.collectionId) await collectionExists(db, x.collectionId);
  // Файлдың ұзақтығы файлдан анықталған, YouTube не Kinescope видеосының ұзақтығын әкімші түзей алады
  const duration = isLink(v.storage) && x.duration ? x.duration : v.duration;
  await db.update(V).set({
    title: x.title, description: x.description, era: x.era, chapters: cleanChapters(x.chapters, duration), status: x.status, duration,
    ...extra(x), ...(x.n === undefined ? {} : { n: x.n }), ...(x.collectionId ? { collectionId: x.collectionId } : {}), updatedAt: new Date(),
  }).where(eq(V.id, id));
  await logAdmin(db, me.id, "video.edit", id, { title: x.title, status: x.status, ...(x.collectionId ? { collection: x.collectionId } : {}) });
}

export async function setVideoCover(db: Db, me: Me, id: string, cover: string | null) {
  needAdmin(me);
  await adminRow(db, id);
  await db.update(V).set({ cover, updatedAt: new Date() }).where(eq(V.id, id));
  await logAdmin(db, me.id, "video.cover", id, { removed: cover === null });
}

export async function deleteVideo(db: Db, me: Me, id: string) {
  needAdmin(me);
  const v = await adminRow(db, id);
  const clean = await bonusCleaner(db, id);
  await db.delete(V).where(eq(V.id, id));
  await removeVideoFile(v);
  await clean();
  await logAdmin(db, me.id, "video.delete", id, { title: v.title });
}

/** Blob-қа тікелей жүктеуге рұқсат: тек әкімші, тек осы видеоның өз жолы, көлемі алдын ала айтылғанға тең. */
export async function blobUploadRule(db: Db, me: Me, pathname: string, payload: string | null) {
  needAdmin(me);
  const v = await adminRow(db, String(payload ?? ""));
  if (v.storage !== "blob" || v.file || pathname !== videoBlobPath(v.id, v.mime)) throw new HttpError(403, "Бұл файлға рұқсат жоқ.");
  return { allowedContentTypes: [v.mime], maximumSizeInBytes: v.size, addRandomSuffix: false, allowOverwrite: true };
}
