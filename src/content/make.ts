import type { Chapter, Era, HEvent, Lesson, Pair, Person, Question, Tag } from "./types";

/** Әр дәуір файлы осы қысқа жазбаларды толық нысандарға айналдырады. */
export interface EraPack {
  era: Era;
  chapters: Chapter[];
  lessons: Lesson[];
  questions: Question[];
  events: HEvent[];
  people: Person[];
  pairs: Pair[];
}

interface ChapterSeed {
  title: string;
  span: string;
  summary: string;
  lead: string;
  minutes?: number;
  blocks: [string, string][];
  /** [id, жыл, жазылуы, атауы, түсіндірме] */
  events: [string, number, string, string, string][];
  /** [id, аты, өмірі, қызметі, белгілер, анықтама] */
  people?: [string, string, string, string, string[], string][];
  /** Осы тарауда аталатын, бірақ басқа тарауда сипатталған тұлғалар */
  peopleRef?: string[];
  terms?: [string, string][];
  capitals?: [string, string, string][];
  deeds?: [string, string, string][];
  /** [деңгей, белгі, сұрақ, [дұрыс, қате, қате, қате], түсіндірме] */
  mcq: [1 | 2 | 3, Tag, string, [string, string, string, string], string][];
  /** [тұжырым, дұрыс па, түсіндірме] */
  tf?: [string, boolean, string][];
  context?: { text: string; qs: [string, [string, string, string, string], string][] };
  sources: string[];
}

export function pack(era: Omit<Era, "status">, seeds: ChapterSeed[]): EraPack {
  const out: EraPack = { era: { ...era, status: "published" }, chapters: [], lessons: [], questions: [], events: [], people: [], pairs: [] };
  seeds.forEach((s, i) => {
    const ch = `${era.id}c${i + 1}`;
    const base = { status: "published" as const, sources: s.sources };
    out.chapters.push({ id: ch, era: era.id, n: i + 1, title: s.title, span: s.span, summary: s.summary, ...base });
    out.lessons.push({
      id: `${ch}l1`, chapter: ch, n: 1, title: s.title, minutes: s.minutes ?? 7, lead: s.lead,
      blocks: s.blocks.map(([h, p]) => ({ h, p })),
      events: s.events.map((e) => `ev${e[0]}`),
      people: [...(s.people ?? []).map((p) => `p${p[0]}`), ...(s.peopleRef ?? []).map((p) => `p${p}`)],
      ...base,
    });
    for (const [id, year, label, title, note] of s.events) out.events.push({ id: `ev${id}`, era: era.id, chapter: ch, year, label, title, note, ...base });
    for (const [id, name, life, role, clues, bio] of s.people ?? []) out.people.push({ id: `p${id}`, era: era.id, chapter: ch, name, life, role, clues, bio, ...base });
    (s.terms ?? []).forEach(([a, b], k) => out.pairs.push({ id: `${ch}t${k + 1}`, era: era.id, chapter: ch, kind: "term", a, b, explain: `${a}: ${b[0].toLowerCase()}${b.slice(1)}.`, ...base }));
    (s.capitals ?? []).forEach(([a, b, explain], k) => out.pairs.push({ id: `${ch}k${k + 1}`, era: era.id, chapter: ch, kind: "capital", a, b, explain, ...base }));
    (s.deeds ?? []).forEach(([a, b, explain], k) => out.pairs.push({ id: `${ch}d${k + 1}`, era: era.id, chapter: ch, kind: "deed", a, b, explain, ...base }));
    s.mcq.forEach(([level, tag, q, options, explain], k) => out.questions.push({ id: `${ch}q${k + 1}`, era: era.id, chapter: ch, kind: "mcq", tag, level, q, options, answer: 0, explain, ...base }));
    (s.tf ?? []).forEach(([q, ok, explain], k) => out.questions.push({ id: `${ch}f${k + 1}`, era: era.id, chapter: ch, kind: "tf", tag: "event", level: 1, q, options: ["Дұрыс", "Бұрыс"], answer: ok ? 0 : 1, explain, ...base }));
    s.context?.qs.forEach(([q, options, explain], k) => out.questions.push({ id: `${ch}x${k + 1}`, era: era.id, chapter: ch, kind: "context", tag: "event", level: 3, q, ctx: s.context!.text, options, answer: 0, explain, ...base }));
  });
  return out;
}
