/**
 * Профиль және ойын нәтижесін есептеу. Таза модуль: браузердегі қойма да, сервер де осыны шақырады,
 * сондықтан XP ережесі екі жақта бірдей.
 */
import type { Achievement, Content } from "@/content/types";
import { type CertRow, eraRows } from "./cert";
import { type Answer, type Graded, type ItemStat, apply, dailyIds, dateKey, grade, indexOf, levelOf } from "./engine";

/** manager — сату бөлімі: тіркелгендер мен сертификаттар ғана. Профильдегі «Мұғалім» деген сынып таңдауы рөлге әсер етпейді. */
/** Платформа тек осы үш сыныпқа арналған. */
export const GRADES = ["9-сынып", "10-сынып", "11-сынып"] as const;
/** Оқушының өз экранындағы аты. Басқаларға тек nick көрінеді. */
export const nameOf = (p: { firstName?: string | null; fullName?: string | null; nick: string }) => p.fullName || p.firstName || p.nick;
export type Role = "student" | "teacher" | "manager" | "admin";

export interface Session {
  id: string;
  mode: string;
  era?: string;
  at: number;
  total: number;
  correct: number;
  xp: number;
  wrong: string[];
  ms: number;
}

export interface Profile {
  id: string;
  nick: string;
  grade: string;
  role: Role;
  goalXp: number;
  createdAt: number;
  xp: number;
  /** Күн → жиналған XP */
  xpDays: Record<string, number>;
  items: Record<string, ItemStat>;
  lessons: Record<string, number>;
  finals: Record<string, number>;
  sessions: Session[];
  achievements: Record<string, number>;
  daily: Record<string, number>;
  /** Дүкеннен алынған заттар: зат → қашан алынды, неше XP төленді, қазір бүркітте ме */
  shop: Record<string, { at: number; xp: number; worn?: true }>;
  /** rows: дәуірлер бойынша нәтиже (сертификат үшін). Серверден келген профильде жоқ, сертификатты сервер өзі береді. */
  ubt: { id: string; at: number; correct: number; total: number; ms: number; passed: boolean; rows?: CertRow[] }[];
  reviews: number;
  readUpTo: number;
  /** Есімі мен толық аты-жөні: тек иесіне келеді, басқа оқушыларға бүркеншік ат қана көрінеді. */
  firstName?: string | null;
  fullName?: string | null;
  /** Өңір: тек оқушы өзі таңдаса. showRegion қосылмаса, басқаларға көрінбейді. */
  region?: string | null;
  showRegion?: boolean;
}

export interface Run { mode: string; era?: string; answers: Answer[]; ms: number; lesson?: string }

export interface Settled {
  profile: Profile;
  session: Session;
  graded: Graded[];
  /** Алғаш рет дұрыс орындалған тапсырмалар */
  fresh: string[];
  badges: Achievement[];
  levelUp: boolean;
  bonus: { label: string; xp: number }[];
}

export const emptyProfile = (id: string, nick: string, grade: string, role: Role, now: number): Profile => ({
  id, nick, grade, role, goalXp: 60, createdAt: now, xp: 0, xpDays: {}, items: {}, lessons: {}, finals: {}, sessions: [], achievements: {}, daily: {}, shop: {}, ubt: [], reviews: 0, readUpTo: 0,
});

export function metricValue(p: Profile, arena: number, m: Achievement["metric"], c: Content): number {
  switch (m) {
    case "lessons": return Object.keys(p.lessons).length;
    case "games": return p.sessions.length;
    case "mastered": return Object.values(p.items).filter((s) => s.ok > 0).length;
    case "xp": return p.xp;
    case "eras":
    case "finals": return Object.values(p.finals).filter((x) => x >= c.settings.finalPass).length;
    case "daily": return Object.keys(p.daily).length;
    case "reviews": return p.reviews;
    case "perfect": return p.sessions.filter((s) => s.total >= 3 && s.correct === s.total).length;
    case "arena": return arena;
    case "modes": return new Set(p.sessions.map((s) => s.mode)).size;
    case "people": { const idx = indexOf(c); return Object.entries(p.items).filter(([id, s]) => s.ok > 0 && idx.get(id)?.kind === "person").length; }
  }
}

export function award(p: Profile, arena: number, c: Content, now: number): { p: Profile; badges: Achievement[] } {
  const badges = c.achievements.filter((a) => !p.achievements[a.id] && metricValue(p, arena, a.metric, c) >= a.goal);
  if (!badges.length) return { p, badges };
  return { p: { ...p, achievements: { ...p.achievements, ...Object.fromEntries(badges.map((b) => [b.id, now])) } }, badges };
}

/** Аяқталған ойынды профильге есептейді. day — оқушының жергілікті күні, daily — оған берілген күн тапсырмасы (тегін режимде жинағы бөлек). */
export function settle(before: Profile, arena: number, c: Content, x: Run, o: { id: string; now: number; day?: string; daily?: string[] }): Settled {
  const { now, id } = o;
  const day = o.day ?? dateKey(now);
  const idx = indexOf(c);
  const seen = new Set<string>();
  // Бір ойында бір тапсырма бір-ақ рет есептеледі
  const graded = x.answers.flatMap((a) => grade(c, a)).filter((g) => !seen.has(g.id) && seen.add(g.id));
  const items = { ...before.items };
  const fresh: string[] = [];
  let xp = 0;
  let reviews = before.reviews;
  for (const g of graded) {
    const r = apply(items[g.id], g, idx.get(g.id)?.level ?? 1, now, c.settings);
    items[g.id] = r.stat;
    xp += r.xp;
    if (r.first) fresh.push(g.id);
    if (r.review) reviews++;
  }
  const correct = graded.filter((g) => g.ok).length;
  const pct = graded.length ? Math.round((correct / graded.length) * 100) : 0;
  const bonus: Settled["bonus"] = [];
  const next: Profile = { ...before, items, reviews };
  if (x.lesson && !before.lessons[x.lesson] && c.lessons.some((l) => l.id === x.lesson)) {
    bonus.push({ label: "Сабақ аяқталды", xp: c.settings.xpLesson });
    next.lessons = { ...before.lessons, [x.lesson]: now };
  }
  // Сәйкестендіру тапсырмасы көрші дәуірден жұп алуы мүмкін, сондықтан негізгі бөлігі ғана тексеріледі
  if (x.mode === "boss" && x.era && graded.filter((g) => idx.get(g.id)?.era === x.era).length >= Math.max(5, graded.length * 0.6)) {
    const old = before.finals[x.era] ?? 0;
    if (pct >= c.settings.finalPass && old < c.settings.finalPass) bonus.push({ label: "Дәуір сынағынан өттің", xp: c.settings.xpFinal });
    next.finals = { ...before.finals, [x.era]: Math.max(old, pct) };
  }
  if (x.mode === "daily" && before.daily[day] === undefined && (o.daily ?? dailyIds(c, day)).every((i) => seen.has(i))) {
    bonus.push({ label: "Күн тапсырмасы", xp: c.settings.xpDaily });
    next.daily = { ...before.daily, [day]: correct };
  }
  xp += bonus.reduce((n, b) => n + b.xp, 0);
  const session: Session = { id, mode: x.mode, era: x.era, at: now, total: graded.length, correct, xp, wrong: graded.filter((g) => !g.ok).map((g) => g.id), ms: x.ms };
  next.xp = before.xp + xp;
  next.xpDays = { ...before.xpDays, [day]: (before.xpDays[day] ?? 0) + xp };
  next.sessions = [session, ...before.sessions].slice(0, 300);
  if (x.mode === "ubt") next.ubt = [{ id, at: now, correct, total: graded.length, ms: x.ms, passed: correct >= c.settings.ubtPass, rows: eraRows(c, graded) }, ...before.ubt].slice(0, 100);
  const done = award(next, arena, c, now);
  return { profile: done.p, session, graded, fresh, badges: done.badges, levelUp: levelOf(before.xp).n < levelOf(done.p.xp).n, bonus };
}
