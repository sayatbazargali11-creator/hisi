/** Ойын тапсырмаларын контенттен құрастырады. React-ке тәуелсіз, сондықтан тестпен тексеріледі. */
import type { Case, Content, HEvent, Person, Place, Puzzle } from "@/content/types";
import { MAP_H, MAP_W, project } from "@/content/geo";
import { type ItemStat, type Quiz, type Rng, dailyIds, dateKey, pick, prioritize, quizFromId, quizFromQuestion, rng, shuffle } from "@/lib/engine";

export type MatchKind = "date" | "deed" | "capital" | "term";

export type Task =
  | { type: "quiz" | "truth"; key: string; quiz: Quiz }
  | { type: "timeline"; key: string; events: HEvent[] }
  | { type: "who"; key: string; person: Person; options: Person[] }
  | { type: "map"; key: string; place: Place; pins: Place[] }
  | { type: "region"; key: string; place: Place; options: Place[] }
  | { type: "match"; key: string; kind: MatchKind; title: string; left: { id: string; text: string }[]; right: { id: string; text: string }[] }
  | { type: "case"; key: string; item: Case; order: number[] }
  | { type: "puzzle"; key: string; item: Puzzle; tiles: { col: 1 | 2; text: string }[] };

export interface Build {
  c: Content;
  mode: string;
  /** Дәуір id-і немесе "all" */
  era?: string;
  items: Record<string, ItemStat>;
  seed: string | number;
  now: number;
}

const inEra = <T extends { era: string }>(list: T[], era?: string) => (!era || era === "all" ? list : list.filter((x) => x.era === era));

/** Бірдей жылдағы оқиғалар бір тапсырмаға түспейді, әйтпесе рет бірмәнді болмайды. */
function distinctYears(list: HEvent[], n: number): HEvent[] {
  const seen = new Set<number>();
  const out: HEvent[] = [];
  for (const x of list) {
    if (seen.has(x.year)) continue;
    seen.add(x.year);
    out.push(x);
    if (out.length === n) break;
  }
  return out;
}

export function timelineTask(events: HEvent[], r: Rng, key: string): Task {
  const sorted = [...events].sort((a, b) => a.year - b.year);
  let mixed = shuffle(sorted, r);
  // Дайын тұрған дұрыс ретпен басталмасын
  if (mixed.length > 1 && mixed.every((x, i) => x === sorted[i])) mixed = [...sorted.slice(1), sorted[0]];
  return { type: "timeline", key, events: mixed };
}

const dist = (a: Place, b: Place) => {
  const [x1, y1] = project(a.lon, a.lat);
  const [x2, y2] = project(b.lon, b.lat);
  return Math.hypot(x1 - x2, y1 - y2);
};
/** Картада саусақпен басуға ыңғайлы ең аз арақашықтық, карта бірлігімен */
export const PIN_GAP = 128;

export function mapTask(place: Place, c: Content, r: Rng): Task {
  if (place.kind === "region") {
    const others = pick(c.places.filter((x) => x.kind === "region" && x.id !== place.id), 3, r);
    return { type: "region", key: place.id, place, options: shuffle([place, ...others], r) };
  }
  const pins = [place];
  for (const x of shuffle(c.places.filter((p) => p.kind !== "region" && p.id !== place.id), r)) {
    const [px, py] = project(x.lon, x.lat);
    if (px < 30 || px > MAP_W - 30 || py < 30 || py > MAP_H - 30) continue;
    if (pins.every((p) => dist(p, x) >= PIN_GAP)) pins.push(x);
    if (pins.length === 5) break;
  }
  return { type: "map", key: place.id, place, pins: shuffle(pins, r) };
}

export function whoTask(person: Person, c: Content, r: Rng): Task {
  const near = c.people.filter((x) => x.id !== person.id && x.era === person.era);
  const far = c.people.filter((x) => x.id !== person.id && x.era !== person.era);
  const others = [...shuffle(near, r), ...shuffle(far, r)].slice(0, 3);
  return { type: "who", key: person.id, person, options: shuffle([person, ...others], r) };
}

const MATCH_TITLE: Record<MatchKind, string> = { date: "Датаны оқиғамен қос", deed: "Тұлғаны ісімен қос", capital: "Мемлекетті астанасымен қос", term: "Терминді анықтамасымен қос" };

export function matchTask(kind: MatchKind, c: Content, era: string | undefined, items: Record<string, ItemStat>, r: Rng, now: number, key: string): Task | null {
  let rows: { id: string; a: string; b: string }[];
  if (kind === "date") {
    const pool = prioritize(inEra(c.events, era), items, 99, r, now);
    const seen = new Set<string>();
    rows = pool.filter((x) => !seen.has(x.label) && seen.add(x.label)).slice(0, 4).map((x) => ({ id: x.id, a: x.label, b: x.title }));
  } else {
    let pool = inEra(c.pairs, era).filter((x) => x.kind === kind);
    if (pool.length < 4) pool = c.pairs.filter((x) => x.kind === kind);
    const a = new Set<string>();
    const b = new Set<string>();
    rows = prioritize(pool, items, 99, r, now).filter((x) => !a.has(x.a) && !b.has(x.b) && a.add(x.a) && b.add(x.b)).slice(0, 4).map((x) => ({ id: x.id, a: x.a, b: x.b }));
  }
  if (rows.length < 3) return null;
  let right = shuffle(rows, r);
  if (right.every((x, i) => x === rows[i])) right = [...right.slice(1), right[0]];
  return { type: "match", key, kind, title: MATCH_TITLE[kind], left: rows.map((x) => ({ id: x.id, text: x.a })), right: right.map((x) => ({ id: x.id, text: x.b })) };
}

export function caseTask(item: Case, r: Rng): Task {
  return { type: "case", key: item.id, item, order: shuffle(item.options.map((_, i) => i), r) };
}

export function puzzleTask(item: Puzzle, r: Rng): Task {
  const tiles = shuffle(item.rows.flatMap((x) => [{ col: 1 as const, text: x[1] }, { col: 2 as const, text: x[2] }]), r);
  return { type: "puzzle", key: item.id, item, tiles };
}

const quizTask = (quiz: Quiz): Task => ({ type: quiz.label === "Дұрыс немесе бұрыс" ? "truth" : "quiz", key: quiz.id, quiz });

/** Қателерді не мерзімі келген тапсырмаларды қайта орындауға арналған жинақ */
export function tasksFromIds(c: Content, ids: string[], seed: string | number): Task[] {
  const r = rng(seed);
  const out: Task[] = [];
  for (const id of new Set(ids)) {
    const pz = c.puzzles.find((x) => x.id === id);
    if (pz) { out.push(puzzleTask(pz, r)); continue; }
    const q = quizFromId(c, id, r);
    if (q) out.push(quizTask(q));
  }
  return out;
}

export function lessonTasks(c: Content, chapter: string, items: Record<string, ItemStat>, seed: string | number, now: number): Task[] {
  const r = rng(seed);
  const qs = c.questions.filter((x) => x.chapter === chapter);
  const tf = qs.filter((x) => x.kind === "tf");
  const main = qs.filter((x) => x.kind !== "tf");
  const ev = distinctYears(shuffle(c.events.filter((x) => x.chapter === chapter), r), 4);
  const people = c.people.filter((x) => x.chapter === chapter);
  const out: Task[] = [];
  if (ev.length >= 3) out.push(timelineTask(ev, r, `tl-${chapter}`));
  prioritize(main, items, 4, r, now).forEach((q) => out.push(quizTask(quizFromQuestion(q, r))));
  prioritize(tf, items, 1, r, now).forEach((q) => out.splice(Math.min(2, out.length), 0, quizTask(quizFromQuestion(q, r))));
  if (people.length) out.splice(Math.min(4, out.length), 0, whoTask(pick(people, 1, r)[0], c, r));
  return out;
}

export function buildTasks({ c, mode, era, items, seed, now }: Build): Task[] {
  const r = rng(`${mode}${era ?? ""}${seed}`);
  const top = <T extends { id: string }>(list: T[], n: number) => prioritize(list, items, n, r, now);
  const size = c.modes.find((m) => m.id === mode)?.size ?? 10;
  switch (mode) {
    case "timeline": {
      const out: Task[] = [];
      let pool = inEra(c.events, era);
      for (let i = 0; i < size; i++) {
        const set = distinctYears(prioritize(pool, items, pool.length, r, now), 5);
        if (set.length < 3) break;
        out.push(timelineTask(set, r, `tl${i}`));
        const used = new Set(set.map((x) => x.id));
        pool = pool.filter((x) => !used.has(x.id));
      }
      return out;
    }
    case "who": return top(inEra(c.people, era), size).map((x) => whoTask(x, c, r));
    case "map": {
      let pool = inEra(c.places, era);
      // Бір дәуірде нүкте аз болса, қалған орынды басқа дәуірлермен толықтырамыз
      if (pool.length < size) pool = [...pool, ...top(c.places.filter((x) => !pool.includes(x)), size - pool.length)];
      return top(pool, size).map((x) => mapTask(x, c, r));
    }
    case "match": {
      const kinds = shuffle<MatchKind>(["date", "deed", "capital", "term"], r);
      return kinds.map((k, i) => matchTask(k, c, era, items, r, now, `m${i}`)).filter((x): x is Task => !!x).slice(0, size);
    }
    case "detective": return top(inEra(c.cases, era), size).map((x) => caseTask(x, r));
    case "puzzle": return top(inEra(c.puzzles, era), size).map((x) => puzzleTask(x, r));
    case "quiz": return top(inEra(c.questions, era).filter((x) => x.kind === "mcq"), size).map((x) => quizTask(quizFromQuestion(x, r)));
    case "truth": return top(inEra(c.questions, era).filter((x) => x.kind === "tf"), size).map((x) => quizTask(quizFromQuestion(x, r)));
    case "daily": return tasksFromIds(c, dailyIds(c, dateKey(now)), seed);
    case "boss": return bossTasks(c, era ?? c.eras[0]?.id, r);
    default: return [];
  }
}

/** Дәуірдің қорытынды сынағы: үш кезең, бірнеше механика. */
function bossTasks(c: Content, era: string, r: Rng): Task[] {
  const people = pick(inEra(c.people, era), 2, r);
  const mcq = pick(inEra(c.questions, era).filter((x) => x.kind === "mcq"), 4, r).map((x) => quizTask(quizFromQuestion(x, r)));
  const tf = pick(inEra(c.questions, era).filter((x) => x.kind === "tf"), 1, r).map((x) => quizTask(quizFromQuestion(x, r)));
  const ev = distinctYears(shuffle(inEra(c.events, era), r), 4);
  const place = pick(inEra(c.places, era).filter((x) => x.kind !== "region"), 1, r)[0];
  const match = matchTask("date", { ...c, events: inEra(c.events, era).filter((x) => !ev.includes(x)) }, era, {}, r, 0, "bm") ?? matchTask("term", c, era, {}, r, 0, "bm");
  const cs = pick(inEra(c.cases, era), 1, r)[0];
  const pz = pick(inEra(c.puzzles, era), 1, r)[0];
  return [
    mcq[0], people[0] && whoTask(people[0], c, r), tf[0], place && mapTask(place, c, r),
    ev.length >= 3 ? timelineTask(ev, r, "bt") : undefined, mcq[1], match, people[1] && whoTask(people[1], c, r),
    cs && caseTask(cs, r), mcq[2], pz && puzzleTask(pz, r), mcq[3],
  ].filter((x): x is Task => !!x);
}
