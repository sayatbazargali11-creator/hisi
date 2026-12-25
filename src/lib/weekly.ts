/**
 * Апталық ҰБТ сынағы: сұрағын да, жауабын да әкімші өзі енгізеді, автоматты құрастыру жоқ.
 * Тапсырмасы, бағалауы және ойнату экраны олимпиаданікімен ортақ (lib/olympiad). Таза модуль: сервер де, экран да қолданады.
 */
import { z } from "zod";
import { GRADES } from "./progress";
import { DAY, endOfWeek, isMonday } from "./week";
import { CLIENT_EVENTS, EVENT_LABEL, type EventKind, type OlympView, type Task, maxOf, tasksSchema } from "./olympiad";

export const WEEK_GRADES = GRADES;

/** Тапсырманың тақырыбы: нәтижеде әлсіз тақырып осыдан шығады. video — сол тақырыптың видеосабағы. */
export interface WeekTopic { title: string; video?: string }
const topicSchema = z.object({ title: z.string().trim().min(2, "Тақырыптың атын жаз.").max(120), video: z.uuid().optional() });

export const weekSchema = z.object({
  title: z.string().trim().min(3, "Сынақтың атауын жаз.").max(120),
  note: z.string().trim().max(600),
  /** Аптаның дүйсенбісі, YYYY-MM-DD */
  week: z.iso.date("Аптаны таңда.").refine(isMonday, "Апта дүйсенбіден басталады."),
  openAt: z.number().int().positive("Басталу уақытын қой."), closeAt: z.number().int().positive("Аяқталу уақытын қой."),
  minutes: z.number().int().min(5, "Кемінде 5 минут бер.").max(240, "Ең көбі 240 минут."),
  attempts: z.number().int().min(1, "Кемі бір әрекет.").max(5, "Ең көбі бес әрекет."),
  grades: z.array(z.enum(WEEK_GRADES)).max(WEEK_GRADES.length),
}).refine((x) => x.closeAt >= x.openAt + 3_600_000, { message: "Аяқталу уақыты басталу уақытынан кемі бір сағат кейін болсын.", path: ["closeAt"] });
export type WeekMeta = z.infer<typeof weekSchema>;
/** topics кілті — тапсырманың реті (0-ден). */
export const weekBody = z.object({ meta: weekSchema, tasks: tasksSchema, topics: z.record(z.string().regex(/^\d{1,2}$/), topicSchema) });

/** draft — нобай, published — жарияланған (уақыты келмесе, жоспарланған), closed — жабылған, archived — мұрағат. */
export type WeekStatus = "draft" | "published" | "closed" | "archived";
export const statusText = (w: { status: WeekStatus; openAt: number; closeAt: number }, now: number) =>
  w.status === "draft" ? "Нобай" : w.status === "archived" ? "Мұрағат" : w.status === "closed" || now >= w.closeAt ? "Жабылды" : now < w.openAt ? "Жоспарланған" : "Ашық";

export type WeekPhase = "soon" | "open" | "closed";
export const weekPhase = (w: { openAt: number; closeAt: number; closed?: boolean }, now: number): WeekPhase => (w.closed || now >= w.closeAt ? "closed" : now < w.openAt ? "soon" : "open");
/** Әр оқушының өз мерзімі: бастаған сәті + берілген минут, бірақ сынақ жабылатын уақыттан аспайды. */
export const deadlineOf = (w: { closeAt: number; minutes: number }, startedAt: number) => Math.min(startedAt + w.minutes * 60_000, w.closeAt);

/** Келесі аптаға көшіру: күндері жеті күннен жылжып, болашаққа түседі. */
export function shiftWeek(x: Pick<WeekMeta, "week" | "openAt" | "closeAt">, now: number) {
  let k = 1;
  while (x.openAt + k * 7 * DAY < now && k < 520) k++;
  return { week: new Date(Date.parse(`${x.week}T00:00:00Z`) + k * 7 * DAY).toISOString().slice(0, 10), openAt: x.openAt + k * 7 * DAY, closeAt: x.closeAt + k * 7 * DAY };
}
export const weekSpan = (week: string) => { const a = Date.parse(`${week}T00:00:00+05:00`); return { from: a, to: endOfWeek(week) - 1 }; };

/* ───────────── Прокторинг ───────────── */

/** Байланыс үзілуі — техникалық оқиға: белгіге саналмайды, әкімшіге бөлек көрінеді. */
export const WEEK_CLIENT = [...CLIENT_EVENTS, "offline"] as const;
export const weekEvents = z.object({ device: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/), list: z.array(z.object({ kind: z.enum(WEEK_CLIENT), ms: z.number().int().min(0).max(24 * 3_600_000).nullish() })).min(1).max(20) });
export type WeekEventKind = EventKind | "offline" | "parallel";
export const WEEK_EVENT: Record<WeekEventKind, string> = { ...EVENT_LABEL, device: "Басқа құрылғыда не бетте жалғастырды", parallel: "Екі жерде қатар ашық тұрды", offline: "Интернет байланысы үзілді" };
export const isTechnical = (k: string) => k === "offline";

/** Нәтиже бірден қабылданады, әкімшінің растауы күтілмейді. dq — әкімші кейін күшін жойған әрекет. */
export type Review = "ok" | "dq";
/** Базада бұрынғы none, pending мәндері де бар: растау күтіп тұрғандары да қабылданған болып саналады. */
export const reviewOf = (x: string | null | undefined): Review => (x === "dq" ? "dq" : "ok");
export const REVIEW_TEXT: Record<Review, string> = { ok: "Қабылданды", dq: "Күші жойылған" };

/* ───────────── Тақырыптар бойынша нәтиже ───────────── */

export interface TopicRow { title: string; video: string | null; got: number; max: number }
/** Ұпайды тақырыптарға бөледі. Тақырыбы қойылмаған тапсырмалар жеке жолға түседі. */
export function topicRows(tasks: Task[], topics: Record<string, WeekTopic>, marks: { got: number }[], rest: string): TopicRow[] {
  const out = new Map<string, TopicRow>();
  tasks.forEach((t, n) => {
    const x = topics[n];
    const title = x?.title ?? rest;
    const row = out.get(title) ?? { title, video: x?.video ?? null, got: 0, max: 0 };
    row.got += marks[n]?.got ?? 0; row.max += maxOf(t); row.video ??= x?.video ?? null;
    out.set(title, row);
  });
  return [...out.values()];
}
/** Әлсіз тақырыптар: нәтижесі 70%-дан төмен, ең төменінен бастап, үшеуге дейін. */
export const weakTopics = (rows: TopicRow[]) => rows.filter((r) => r.max > 0 && r.got * 100 < 70 * r.max).sort((a, b) => a.got / a.max - b.got / b.max).slice(0, 3);

/* ───────────── Серверден келетін күй ───────────── */

export interface WeekMine {
  id: string; no: number; startedAt: number; deadline: number;
  /** Жұмыс тапсырылды не уақыты бітті: нәтиже дайын */
  done: boolean;
  got: number; max: number; ms: number; answered: number; review: Review;
  /** Сертификат осы сынақ бойынша ашылады (күші жойылған әрекетте бос) */
  session: string | null;
}
export interface WeekCard extends Omit<WeekMeta, "grades"> {
  id: string; closed: boolean; size: number; max: number;
  /** Оқушының әрекеттері, соңғысы бірінші; best — жарамды әрекеттердің ең жоғары ұпайы */
  mine: WeekMine[]; best: number | null;
  /** Тапсыра алмаса, себебі: курс керек не сыныбы сәйкес емес */
  blocked: "grade" | null;
}
export interface WeakTopic { title: string; got: number; max: number; lesson: { id: string; collectionId: string; title: string; open: boolean } | null }
/** review — сынақ жабылған соң ғана (жауаптар ерте таралмасын). */
export interface WeekView extends WeekCard { now: number; weak: WeakTopic[]; review?: Pick<OlympView, "tasks" | "answers" | "review"> }

export interface WeekAdminCard extends WeekMeta { id: string; status: WeekStatus; size: number; count: number }
export interface WeekEntry {
  id: string; no: number; userId: string; nick: string; name: string | null; grade: string; startedAt: number; submittedAt: number | null; got: number | null; max: number | null; ms: number | null; answered: number | null;
  version: number; flags: number; kinds: Record<string, number>; review: Review; reviewNote: string | null; cert: string | null;
}
export interface WeekAdmin { id: string; meta: WeekMeta; tasks: Task[]; topics: Record<string, WeekTopic>; version: number; locked: boolean; status: WeekStatus; now: number; entries: WeekEntry[]; stats: { n: number; avg: number }[] }