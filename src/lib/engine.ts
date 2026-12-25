/**
 * Оқу қозғалтқышы: бағалау, XP, қайталау кезегі, деңгейлер.
 * Таза функциялар ғана. Клиент (localStorage режимі) пен сервер (PostgreSQL) бірдей ережені қолданады.
 */
import type { Content, HEvent, Pair, Person, Place, Question } from "@/content/types";

export const DAY = 86_400_000;
/** Қайталау аралықтары, күнмен. Дұрыс жауап келесі қорапқа көшіреді. */
export const INTERVALS = [0, 1, 3, 7, 16, 35, 80];
export const MASTERED_BOX = 3;

export interface ItemStat {
  /** 0 — жаңа немесе қате кеткен, 6 — берік меңгерілген */
  box: number;
  due: number;
  seen: number;
  ok: number;
  last: number;
  lastOk: boolean;
  /** Қате жауаптар саны */
  miss: number;
}

export type Kind = "question" | "event" | "person" | "pair" | "place" | "case" | "puzzle";

/* ───────────── Жауаптар және бағалау ───────────── */

export type Answer =
  | { t: "q"; id: string; v: number }
  | { t: "order"; ids: string[] }
  | { t: "date"; id: string; v: string }
  | { t: "person"; id: string; v: string; hints: number }
  | { t: "place"; id: string; v: string }
  | { t: "pair"; id: string; v: string }
  | { t: "case"; id: string; v: number; hints: number }
  | { t: "puzzle"; id: string; v: string[][] };

export interface Graded {
  id: string;
  ok: boolean;
  /** Жұмсалған қосымша белгілер саны */
  hints: number;
}

const find = <T extends { id: string }>(list: T[], id: string) => list.find((x) => x.id === id);

/** Жауапты контентпен салыстырады. Белгісіз id болса, бос тізім қайтады. */
export function grade(c: Content, a: Answer): Graded[] {
  switch (a.t) {
    case "q": {
      const x = find(c.questions, a.id);
      return x ? [{ id: a.id, ok: x.answer === a.v, hints: 0 }] : [];
    }
    case "order": {
      const list = a.ids.map((id) => find(c.events, id)).filter((x): x is HEvent => !!x);
      if (list.length !== a.ids.length || new Set(a.ids).size !== a.ids.length) return [];
      const right = [...list].sort((x, y) => x.year - y.year);
      return list.map((x, i) => ({ id: x.id, ok: x.year === right[i].year, hints: 0 }));
    }
    case "date": {
      const x = find(c.events, a.id);
      return x ? [{ id: a.id, ok: x.label === a.v, hints: 0 }] : [];
    }
    case "person": {
      const x = find(c.people, a.id);
      return x ? [{ id: a.id, ok: a.v === a.id, hints: a.hints }] : [];
    }
    case "place": {
      const x = find(c.places, a.id);
      return x ? [{ id: a.id, ok: a.v === a.id, hints: 0 }] : [];
    }
    case "pair": {
      const x = find(c.pairs, a.id);
      const y = find(c.pairs, a.v);
      return x ? [{ id: a.id, ok: !!y && y.b === x.b, hints: 0 }] : [];
    }
    case "case": {
      const x = find(c.cases, a.id);
      return x ? [{ id: a.id, ok: x.answer === a.v, hints: a.hints }] : [];
    }
    case "puzzle": {
      const x = find(c.puzzles, a.id);
      if (!x) return [];
      const want = x.rows.map((r) => r.join("|")).sort().join("¦");
      const got = a.v.map((r) => r.join("|")).sort().join("¦");
      return [{ id: a.id, ok: want === got, hints: 0 }];
    }
  }
}

/* ───────────── XP және қайталау ───────────── */

export interface Applied {
  stat: ItemStat;
  xp: number;
  /** Алғаш рет дұрыс жауап берілді */
  first: boolean;
  /** Мерзімі жеткен қайталау болды */
  review: boolean;
}

/**
 * Бір жауапты ескереді. XP ережесі: жаңа білім үшін толық, мерзімі жеткен қайталау үшін аз,
 * мерзімі жетпеген тапсырманы қайта орындағанға XP берілмейді.
 */
export function apply(prev: ItemStat | undefined, g: Graded, level: number, now: number, rules: { xpFirst: number; xpReview: number }): Applied {
  const p: ItemStat = prev ?? { box: 0, due: 0, seen: 0, ok: 0, last: 0, lastOk: false, miss: 0 };
  const due = now >= p.due;
  const first = g.ok && p.ok === 0;
  // Әдейі қателесіп, қайта жауап беру арқылы ұпай жинауға болмайды: қайталау арасында уақыт өтуі керек
  const review = g.ok && p.ok > 0 && due && now - p.last >= DAY / 2;
  let box = p.box;
  let next = p.due;
  if (!g.ok) {
    box = Math.max(0, p.box - 2);
    next = now;
  } else if (first || due) {
    box = Math.min(INTERVALS.length - 1, p.box + 1);
    next = now + INTERVALS[box] * DAY;
  }
  let xp = 0;
  if (first) xp = Math.max(4, rules.xpFirst + (level - 1) * 2 - g.hints * 2);
  else if (review) xp = rules.xpReview;
  return {
    stat: { box, due: next, seen: p.seen + 1, ok: p.ok + (g.ok ? 1 : 0), miss: p.miss + (g.ok ? 0 : 1), last: now, lastOk: g.ok },
    xp, first, review,
  };
}

/* ───────────── Деңгейлер ───────────── */

export const LEVELS = [
  { n: 1, title: "Жас зерттеуші", from: 0 },
  { n: 2, title: "Тарих ізденушісі", from: 250 },
  { n: 3, title: "Тарих білгірі", from: 750 },
  { n: 4, title: "Шежіре шебері", from: 1600 },
  { n: 5, title: "Тарих сарапшысы", from: 3000 },
  { n: 6, title: "HiSi MASTER", from: 5000 },
];

export function levelOf(xp: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].from) i++;
  const cur = LEVELS[i];
  const next = LEVELS[i + 1];
  return { ...cur, next, left: next ? next.from - xp : 0, pct: next ? ((xp - cur.from) / (next.from - cur.from)) * 100 : 100 };
}

/* ───────────── Тапсырмалар индексі ───────────── */

export interface Item {
  id: string;
  kind: Kind;
  era: string;
  chapter?: string;
  level: number;
  title: string;
  detail: string;
}

const cache = new WeakMap<Content, Map<string, Item>>();

/** Барлық бағаланатын тапсырманың бір тізімі. */
export function indexOf(c: Content): Map<string, Item> {
  const hit = cache.get(c);
  if (hit) return hit;
  const m = new Map<string, Item>();
  for (const x of c.questions) m.set(x.id, { id: x.id, kind: "question", era: x.era, chapter: x.chapter, level: x.level, title: x.q, detail: x.kind === "tf" ? x.explain : `${x.options[x.answer]}. ${x.explain}` });
  for (const x of c.events) m.set(x.id, { id: x.id, kind: "event", era: x.era, chapter: x.chapter, level: 1, title: `${x.label}. ${x.title}`, detail: x.note });
  for (const x of c.people) m.set(x.id, { id: x.id, kind: "person", era: x.era, chapter: x.chapter, level: 2, title: x.name, detail: x.bio });
  for (const x of c.pairs) m.set(x.id, { id: x.id, kind: "pair", era: x.era, chapter: x.chapter, level: 1, title: `${x.a}: ${x.b}`, detail: x.explain });
  for (const x of c.places) m.set(x.id, { id: x.id, kind: "place", era: x.era, level: 2, title: x.name, detail: x.note });
  for (const x of c.cases) m.set(x.id, { id: x.id, kind: "case", era: x.era, level: 3, title: x.options[x.answer], detail: x.explain });
  for (const x of c.puzzles) m.set(x.id, { id: x.id, kind: "puzzle", era: x.era, level: 3, title: x.title, detail: x.explain });
  cache.set(c, m);
  return m;
}

/* ───────────── Кездейсоқтық (тұқымы бар) ───────────── */

export type Rng = () => number;

export function rng(seed: number | string): Rng {
  let a = typeof seed === "number" ? seed >>> 0 : hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function shuffle<T>(list: readonly T[], r: Rng): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const pick = <T,>(list: readonly T[], n: number, r: Rng): T[] => shuffle(list, r).slice(0, n);

/* ───────────── Кез келген тапсырманы тест сұрағына айналдыру ───────────── */

export interface Quiz {
  id: string;
  q: string;
  ctx?: string;
  label: string;
  options: string[];
  /** Таңдалған нұсқадан сервер түсінетін жауап құрайды */
  toAnswer: (i: number) => Answer;
  right: number;
  explain: string;
  sources?: string[];
  verified?: boolean;
}

function choice<T>(correct: T, pool: T[], key: (x: T) => string, r: Rng, n = 4): { list: T[]; right: number } {
  const seen = new Set([key(correct)]);
  const others: T[] = [];
  for (const x of shuffle(pool, r)) {
    const k = key(x);
    if (seen.has(k)) continue;
    seen.add(k);
    others.push(x);
    if (others.length === n - 1) break;
  }
  const list = shuffle([correct, ...others], r);
  return { list, right: list.indexOf(correct) };
}

export function quizFromQuestion(x: Question, r: Rng): Quiz {
  const order = x.kind === "tf" ? x.options.map((_, i) => i) : shuffle(x.options.map((_, i) => i), r);
  return {
    id: x.id, q: x.q, ctx: x.ctx, label: x.kind === "tf" ? "Дұрыс немесе бұрыс" : x.kind === "context" ? "Контекстік тапсырма" : "Тест",
    options: order.map((i) => x.options[i]), toAnswer: (i) => ({ t: "q", id: x.id, v: order[i] }), right: order.indexOf(x.answer),
    explain: x.explain, sources: x.sources, verified: x.verified,
  };
}

export function quizFromEvent(x: HEvent, c: Content, r: Rng): Quiz {
  // Жақын мерзімдегі даталар қиынырақ, сондықтан алдымен сол дәуірден аламыз
  const near = c.events.filter((e) => e.era === x.era);
  const { list, right } = choice(x, near.length > 5 ? near : c.events, (e) => e.label, r);
  return {
    id: x.id, q: `«${x.title}» қай уақытқа сай келеді?`, label: "Тарихи дата", options: list.map((e) => e.label), right,
    toAnswer: (i) => ({ t: "date", id: x.id, v: list[i].label }), explain: `${x.label}. ${x.note}`, sources: x.sources, verified: x.verified,
  };
}

export function quizFromPerson(x: Person, c: Content, r: Rng): Quiz {
  const { list, right } = choice(x, c.people, (p) => p.name, r);
  return {
    id: x.id, q: `«${x.clues[x.clues.length - 1].replaceAll("«", "“").replaceAll("»", "”")}» Бұл кім?`, label: "Тарихи тұлға", options: list.map((p) => p.name), right,
    toAnswer: (i) => ({ t: "person", id: x.id, v: list[i].id, hints: 0 }), explain: x.bio, sources: x.sources, verified: x.verified,
  };
}

export function quizFromPair(x: Pair, c: Content, r: Rng): Quiz {
  const same = c.pairs.filter((p) => p.kind === x.kind);
  const { list, right } = choice(x, same, (p) => p.b, r);
  const q = x.kind === "capital" ? `${x.a}: астанасы қайсы?` : x.kind === "term" ? `«${x.a}» деген не?` : `${x.a} тарихта қандай ісімен белгілі?`;
  return {
    id: x.id, q, label: x.kind === "capital" ? "Мемлекет және астана" : x.kind === "term" ? "Термин" : "Тұлға және ісі", options: list.map((p) => p.b), right,
    toAnswer: (i) => ({ t: "pair", id: x.id, v: list[i].id }), explain: x.explain, sources: x.sources, verified: x.verified,
  };
}

export function quizFromPlace(x: Place, c: Content, r: Rng): Quiz {
  const same = c.places.filter((p) => p.kind === x.kind || (x.kind !== "region" && p.kind !== "region"));
  const { list, right } = choice(x, same, (p) => p.name, r);
  return {
    id: x.id, q: x.kind === "region" ? x.note.split(".")[0] + ". Бұл қайсы?" : x.q.replace(/(көрсет|тап)\.$/, "ата."), label: "Тарихи карта", options: list.map((p) => p.name), right,
    toAnswer: (i) => ({ t: "place", id: x.id, v: list[i].id }), explain: x.note, sources: x.sources, verified: x.verified,
  };
}

export function quizFromId(c: Content, id: string, r: Rng): Quiz | null {
  const q = c.questions.find((x) => x.id === id);
  if (q) return quizFromQuestion(q, r);
  const e = c.events.find((x) => x.id === id);
  if (e) return quizFromEvent(e, c, r);
  const p = c.people.find((x) => x.id === id);
  if (p) return quizFromPerson(p, c, r);
  const pr = c.pairs.find((x) => x.id === id);
  if (pr) return quizFromPair(pr, c, r);
  const pl = c.places.find((x) => x.id === id);
  if (pl) return quizFromPlace(pl, c, r);
  const cs = c.cases.find((x) => x.id === id);
  if (cs) {
    const order = shuffle(cs.options.map((_, i) => i), r);
    return { id, q: cs.brief, ctx: cs.docs.filter((d) => d.kind !== "fiction").map((d) => d.text).join(" "), label: "Тарихи детектив", options: order.map((i) => cs.options[i]), right: order.indexOf(cs.answer), toAnswer: (i) => ({ t: "case", id, v: order[i], hints: 0 }), explain: cs.explain, sources: cs.sources, verified: cs.verified };
  }
  return null;
}

/* ───────────── Жоспарлау ───────────── */

/** Аз қаралған және қате кеткен тапсырманы алға шығарады. */
export function prioritize<T extends { id: string }>(list: T[], items: Record<string, ItemStat>, n: number, r: Rng, now: number): T[] {
  const score = (x: T) => {
    const s = items[x.id];
    if (!s) return 0.5 + r() * 0.5;
    if (!s.lastOk) return 1.2 + r() * 0.4;
    if (now >= s.due) return 0.8 + r() * 0.4;
    return r() * 0.3;
  };
  return list.map((x) => [score(x), x] as const).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
}

/** Бүгін қайталайтын тапсырмалар: алдымен қателер, кейін ең ескісі. */
export function dueQueue(items: Record<string, ItemStat>, index: Map<string, Item>, now: number): string[] {
  return Object.entries(items)
    .filter(([id, s]) => s.seen > 0 && now >= s.due && index.has(id) && index.get(id)!.kind !== "puzzle")
    .sort((a, b) => Number(a[1].lastOk) - Number(b[1].lastOk) || a[1].due - b[1].due)
    .map(([id]) => id);
}

export function dateKey(t: number = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const pinned = new Map<string, string[]>();
/** Сервер бекіткен күн тапсырмасы: контент күн ішінде өзгерсе де, жинақ ауыспайды. */
export const pinDaily = (key: string, ids: string[]) => { pinned.set(key, ids); };

/** Күнделікті сынақ: барлық оқушыға бір күнде бірдей бес тапсырма. */
export const dailyIds = (c: Content, key: string): string[] => pinned.get(key) ?? composeDaily(c, key);

export function composeDaily(c: Content, key: string): string[] {
  const r = rng("daily" + key);
  const q = pick(c.questions.filter((x) => x.kind === "mcq"), 2, r).map((x) => x.id);
  const e = pick(c.events, 1, r).map((x) => x.id);
  const p = pick(c.people, 1, r).map((x) => x.id);
  const t = pick(c.questions.filter((x) => x.kind === "tf"), 1, r).map((x) => x.id);
  return shuffle([...q, ...e, ...p, ...t], r);
}

/* ───────────── Прогресс ───────────── */

export interface ProgressLike {
  items: Record<string, ItemStat>;
  lessons: Record<string, number>;
  finals: Record<string, number>;
}

export function chapterProgress(c: Content, p: ProgressLike, chapter: string): number {
  const lessons = c.lessons.filter((l) => l.chapter === chapter);
  const qs = c.questions.filter((q) => q.chapter === chapter);
  const a = lessons.length ? lessons.filter((l) => p.lessons[l.id]).length / lessons.length : 0;
  const b = qs.length ? qs.filter((q) => (p.items[q.id]?.box ?? 0) > 0).length / qs.length : 0;
  return Math.round((lessons.length ? a * 0.4 + b * 0.6 : b) * 100);
}

export function eraProgress(c: Content, p: ProgressLike, era: string, finalPass = 70): number {
  const chs = c.chapters.filter((x) => x.era === era);
  if (!chs.length) return 0;
  const avg = chs.reduce((s, x) => s + chapterProgress(c, p, x.id), 0) / chs.length;
  return Math.round(avg * 0.85 + ((p.finals[era] ?? 0) >= finalPass ? 15 : 0));
}

/** Тақырып меңгерілді деп саналатын шек */
export const TOPIC_DONE = 80;

export interface Weak { chapter: string; era: string; rate: number; seen: number }

/** Әлсіз тақырыптар: кемінде үш жауап берілген, дәлдігі ең төмен тараулар. */
export function weakChapters(c: Content, items: Record<string, ItemStat>): Weak[] {
  const idx = indexOf(c);
  const agg = new Map<string, { ok: number; seen: number; era: string }>();
  for (const [id, s] of Object.entries(items)) {
    const it = idx.get(id);
    if (!it?.chapter) continue;
    const a = agg.get(it.chapter) ?? { ok: 0, seen: 0, era: it.era };
    a.ok += s.ok; a.seen += s.seen;
    agg.set(it.chapter, a);
  }
  return [...agg].filter(([, a]) => a.seen >= 3 && a.ok / a.seen < 0.8).map(([chapter, a]) => ({ chapter, era: a.era, rate: Math.round((a.ok / a.seen) * 100), seen: a.seen })).sort((a, b) => a.rate - b.rate);
}
