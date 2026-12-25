/**
 * HiSi апталық олимпиадасы. Таза модуль: тапсырма түрлері, араластыру, ұпай, дәреже, кезеңдер.
 * Сервер де, мұғалімнің редакторы да, оқушының беті де осыны қолданады.
 * Дұрыс жауап оқушыға олимпиада біткенше жіберілмейді: viewOf тек мәтінді береді, ұпайды markTask арқылы сервер есептейді.
 */
import { z } from "zod";

const MIN = 60_000;
export const DAY = 86_400_000;
/** Қазақстан уақыты (UTC+5) */
export const KZ_MS = 5 * 3_600_000;
/** Желі баяу болса, соңғы секундтағы жауап та қабылдансын */
export const GRACE_MS = 5_000;

/* ───────────── Тапсырмалар ───────────── */

const line = (what: string, max: number) => z.string().trim().min(1, `${what} жаз.`).max(max, `${what} ${max} таңбадан аспасын.`);
const points = z.number().int().min(1, "Ұпай кемі 1.").max(10, "Ұпай ең көбі 10.");
const quiz = { q: line("Сұрақты", 600), options: z.array(line("Жауап нұсқасын", 200)).min(2, "Кемі екі нұсқа керек.").max(6, "Ең көбі алты нұсқа."), right: z.number().int().min(0).max(5) };
/** Түсіндірме міндетті емес: оқушы жауап бергеннен кейін ғана көрінеді. */
const base = { points, explain: z.string().trim().max(800, "Түсіндірме 800 таңбадан аспасын.").optional() };
const lon = z.number().min(40, "Нүктені картадан көрсет.").max(95, "Нүкте картадан тыс тұр."), lat = z.number().min(35, "Нүктені картадан көрсет.").max(60, "Нүкте картадан тыс тұр.");
const row = (n: number, m: number) => z.array(z.array(line("Ұяшықты", 200)).min(n).max(m)).min(3, "Кемі үш жол керек.").max(6, "Ең көбі алты жол.");
export const DAILY_SIZE = 5;
export const DOC_KINDS = ["fact", "source", "fiction"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
/** Детектив ісіндегі айғақтың түрі: оқушы қайсысына сенуге болатынын көреді. */
export const DOC_LABEL: Record<DocKind, string> = { fact: "Факт", source: "Дереккөз", fiction: "Көркем реконструкция" };

export const taskSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("quiz"), ...base, ...quiz }),
  z.object({ kind: z.literal("order"), ...base, q: line("Тапсырманы", 600), items: z.array(line("Оқиғаны", 200)).min(3, "Кемі үш оқиға керек.").max(8, "Ең көбі сегіз оқиға.") }),
  z.object({ kind: z.literal("match"), ...base, q: line("Тапсырманы", 600), rows: row(2, 3) }),
  z.object({ kind: z.literal("map"), ...base, q: line("Сұрақты", 600), pins: z.array(z.object({ name: line("Нүктенің атын", 80), lon, lat })).min(3, "Кемі үш нүкте керек.").max(6, "Ең көбі алты нүкте."), right: z.number().int().min(0).max(5) }),
  z.object({ kind: z.literal("source"), ...base, title: line("Дереккөздің атын", 200), text: z.string().trim().min(20, "Дереккөз мәтінін жаз: кемі 20 таңба.").max(4000, "Мәтін 4000 таңбадан аспасын."), origin: z.string().trim().max(300), items: z.array(z.object(quiz)).min(1, "Кемі бір сұрақ керек.").max(5, "Ең көбі бес сұрақ.") }),
  // Төмендегілер — платформаның ойын түрлері, тек видеосабақта қолданылады (OLYMP_KINDS)
  z.object({ kind: z.literal("truth"), ...base, q: line("Тұжырымды", 600), right: z.boolean() }),
  z.object({ kind: z.literal("who"), ...base, clues: z.array(line("Белгіні", 300)).min(2, "Кемі екі белгі керек.").max(6, "Ең көбі алты белгі."), options: quiz.options, right: quiz.right }),
  z.object({ kind: z.literal("case"), ...base, title: line("Істің атын", 160), brief: line("Істің мәнін", 800), docs: z.array(z.object({ kind: z.enum(DOC_KINDS), title: line("Айғақтың атын", 160), text: line("Айғақ мәтінін", 1000) })).min(2, "Кемі екі айғақ керек.").max(6, "Ең көбі алты айғақ."), ...quiz }),
  z.object({ kind: z.literal("puzzle"), ...base, q: line("Тапсырманы", 600), rows: row(3, 3) }),
  z.object({ kind: z.literal("boss"), ...base, title: line("Босстың атын", 120), items: z.array(z.object(quiz)).min(3, "Кемі үш шабуыл керек.").max(12, "Ең көбі он екі шабуыл.") }),
  z.object({ kind: z.literal("daily"), ...base, title: line("Тақырыбын", 120), items: z.array(z.object(quiz)).length(DAILY_SIZE, `Daily Challenge-те дәл ${DAILY_SIZE} тапсырма болады.`) }),
  z.object({ kind: z.literal("point"), ...base, q: line("Сұрақты", 600), name: line("Нүктенің атын", 80), lon, lat, km: z.number().int().min(20, "Радиус кемі 20 км.").max(500, "Радиус ең көбі 500 км.") }),
]).superRefine((t, ctx) => {
  const bad = (message: string, path: (string | number)[]) => ctx.addIssue({ code: "custom", message, path });
  // Бірдей нұсқаларды оқушы ажырата алмайды
  const dup = (xs: string[]) => new Set(xs.map((x) => x.toLowerCase())).size !== xs.length;
  switch (t.kind) {
    case "quiz": case "who": case "case":
      if (t.right >= t.options.length) bad("Дұрыс жауапты таңда.", ["right"]);
      if (dup(t.options)) bad("Нұсқалар қайталанбасын.", ["options"]);
      break;
    case "order":
      if (dup(t.items)) bad("Оқиғалар қайталанбасын.", ["items"]);
      break;
    case "match": case "puzzle":
      if (t.rows.some((r) => r.length !== t.rows[0].length)) bad("Барлық жолда ұяшық саны бірдей болсын.", ["rows"]);
      else for (let c = 0; c < t.rows[0].length; c++) if (dup(t.rows.map((r) => r[c]))) bad(`${c + 1}-бағандағы мәтіндер қайталанбасын.`, ["rows"]);
      break;
    case "map":
      if (t.right >= t.pins.length) bad("Дұрыс нүктені таңда.", ["right"]);
      if (dup(t.pins.map((p) => p.name))) bad("Нүктелер қайталанбасын.", ["pins"]);
      break;
    case "source": case "boss": case "daily":
      t.items.forEach((x, i) => {
        if (x.right >= x.options.length) bad("Дұрыс жауапты таңда.", ["items", i, "right"]);
        if (dup(x.options)) bad("Нұсқалар қайталанбасын.", ["items", i, "options"]);
      });
  }
});

export type Task = z.infer<typeof taskSchema>;
export type TaskKind = Task["kind"];
/** Видеосабақ сұрақтары: барлық ойын түрі. Санын сервер MAX_LESSON_TASKS арқылы шектейді. */
export const lessonListSchema = z.array(taskSchema);
/** Олимпиадада тек осы бес түр: ұпай мен әділ бақылау соларға есептелген. */
export const OLYMP_KINDS = ["quiz", "order", "match", "map", "source"] as const satisfies readonly TaskKind[];
export const tasksSchema = z.array(taskSchema).max(60, "Бір олимпиадада ең көбі 60 тапсырма.").superRefine((ts, ctx) => ts.forEach((t, i) => {
  if (!(OLYMP_KINDS as readonly string[]).includes(t.kind)) ctx.addIssue({ code: "custom", message: "Бұл ойын түрі тек видеосабақта бар.", path: [i, "kind"] });
}));

export const KIND: Record<TaskKind, { title: string; hint: string }> = {
  quiz: { title: "Тест", hint: "Бір дұрыс жауапты таңда." },
  order: { title: "Хронология", hint: "Оқиғаларды ертеден кейінгіге қарай орналастыр." },
  match: { title: "Сәйкестендіру", hint: "Әр жолға сәйкесін таңда." },
  map: { title: "Тарихи карта", hint: "Картадан дұрыс нүктені таңда." },
  source: { title: "Дереккөзбен жұмыс", hint: "Мәтінді оқып, сұрақтарға жауап бер." },
  truth: { title: "Дұрыс немесе бұрыс", hint: "Тұжырым рас па, жоқ па?" },
  who: { title: "Мен кіммін?", hint: "Белгілерді аш та, тұлғаны тап." },
  case: { title: "Тарихи детектив", hint: "Айғақтарды аш та, қорытынды жаса." },
  puzzle: { title: "Тарихи пазл", hint: "Датаға оқиғасы мен нәтижесін қой." },
  boss: { title: "Boss Level", hint: "Әр дұрыс жауап боссқа соққы болады." },
  daily: { title: "Daily Challenge", hint: `${DAILY_SIZE} жылдам сұрақ.` },
  point: { title: "Картадан тап", hint: "Орынды картаға басып көрсет." },
};

/** Видеосабақ сұрақтары платформаның ойын атауларымен шығады. Реті — редактордағы реті. */
export const LESSON_KINDS: { kind: TaskKind; title: string }[] = [
  { kind: "quiz", title: "Білім сынағы" },
  { kind: "truth", title: KIND.truth.title },
  { kind: "map", title: KIND.map.title },
  { kind: "point", title: KIND.point.title },
  { kind: "order", title: "Уақыт машинасы" },
  { kind: "who", title: KIND.who.title },
  { kind: "match", title: KIND.match.title },
  { kind: "puzzle", title: KIND.puzzle.title },
  { kind: "case", title: KIND.case.title },
  { kind: "boss", title: KIND.boss.title },
  { kind: "daily", title: KIND.daily.title },
  { kind: "source", title: KIND.source.title },
];
export const lessonTitle = (k: TaskKind) => LESSON_KINDS.find((x) => x.kind === k)!.title;

/** Бірнеше сұрақтан тұратын түрлер: ұпай әр сұраққа бөлек беріледі. */
export const isMulti = (k: TaskKind) => k === "source" || k === "boss" || k === "daily";

/** Тапсырманың ең жоғары ұпайы: дереккөзде, босста және Daily-де әр сұрақ бөлек есептеледі. */
export const maxOf = (t: Task | TaskView) => ("items" in t && t.kind !== "order" ? t.points * t.items.length : t.points);
export const maxScore = (tasks: Task[]) => tasks.reduce((n, t) => n + maxOf(t), 0);

/* ───────────── Олимпиада, жүлде ───────────── */

export const metaSchema = z.object({
  title: line("Атауын", 120),
  note: z.string().trim().max(1000, "Сипаттама 1000 таңбадан аспасын."),
  startAt: z.number().int().positive(),
  minutes: z.number().int().min(10, "Ұзақтығы кемі 10 минут.").max(180, "Ұзақтығы ең көбі 180 минут."),
  late: z.number().int().min(1, "Кешігіп кіру уақыты кемі 1 минут.").max(30, "Кешігіп кіру уақыты ең көбі 30 минут."),
});
export type Meta = z.infer<typeof metaSchema>;

const pct = z.number().int().min(1).max(100);
const off = z.number().int().min(0, "Жеңілдік 0-ден кем болмайды.").max(100, "Жеңілдік 100%-дан аспайды.");
/** th — дәреже шегі (жинаған ұпайдың пайызы), off — курсқа жеңілдік (%), days — промокодтың жарамдылық мерзімі. */
export const prizeSchema = z.object({
  th: z.object({ i: pct, ii: pct, iii: pct }),
  off: z.object({ i: off, ii: off, iii: off, part: off }),
  days: z.number().int().min(1, "Мерзімі кемі 1 күн.").max(365, "Мерзімі ең көбі 365 күн."),
}).refine((p) => p.th.i > p.th.ii && p.th.ii > p.th.iii, { message: "Шектер I > II > III ретімен азайсын.", path: ["th"] });
export type Prize = z.infer<typeof prizeSchema>;
export const DEFAULT_TH: Prize["th"] = { i: 90, ii: 75, iii: 60 };

export type Degree = "i" | "ii" | "iii" | "part";
export const DEGREES: Degree[] = ["i", "ii", "iii", "part"];
export const DEGREE: Record<Degree, { title: string; short: string; medal: string | null }> = {
  i: { title: "I дәрежелі диплом", short: "I дәреже", medal: "medalgold" },
  ii: { title: "II дәрежелі диплом", short: "II дәреже", medal: "medalsilver" },
  iii: { title: "III дәрежелі диплом", short: "III дәреже", medal: "medalbronze" },
  part: { title: "Қатысушы сертификаты", short: "Қатысушы", medal: null },
};
/** Нәтиже бекітілгенде берілетін XP */
export const XP_FOR: Record<Degree, number> = { i: 200, ii: 150, iii: 100, part: 40 };

/** Дәреже: бүтін санмен салыстырылады, сондықтан 89,99% ешқашан 90% болып кетпейді. */
export function degreeOf(got: number, max: number, th: Prize["th"]): Degree {
  if (max <= 0) return "part";
  if (got * 100 >= th.i * max) return "i";
  if (got * 100 >= th.ii * max) return "ii";
  if (got * 100 >= th.iii * max) return "iii";
  return "part";
}

export const percentOf = (got: number, max: number) => (max > 0 ? Math.floor((got * 1000) / max) / 10 : 0);

/* ───────────── Кезеңдер ───────────── */

export interface Timing { startAt: number; minutes: number; late: number }
export const endOf = (o: Timing) => o.startAt + o.minutes * MIN;
/** Осы сәтке дейін кіруге болады. Уақыт бәріне бір сәтте бітеді. */
export const lateOf = (o: Timing) => o.startAt + Math.min(o.late, o.minutes) * MIN;
/** soon — әлі басталмаған, open — кіруге болады, live — жүріп жатыр, бірақ кіру жабық, ended — біткен. */
export type Phase = "soon" | "open" | "live" | "ended";
export const phaseOf = (o: Timing, now: number): Phase => (now < o.startAt ? "soon" : now < lateOf(o) ? "open" : now < endOf(o) ? "live" : "ended");

/* ───────────── Араластыру ───────────── */

function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

function mulberry(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Осы белгіден басталатын seed реті сақталған әрекет: апталық сынақта оқушы сұрақ пен нұсқаны әкімші енгізген ретпен көреді. */
export const FIXED = "=";

/** Тұрақты араластыру: p[экрандағы орны] = бастапқы орны. Бір оқушы мен бір кілт үшін әрдайым бірдей. */
export const perm = (seed: string, key: string, n: number): number[] => (seed.startsWith(FIXED) ? Array.from({ length: n }, (_, i) => i) : mix(seed, key, n));

function mix(seed: string, key: string, n: number): number[] {
  const r = mulberry(fnv(`${seed}|${key}`));
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Хронология мен сәйкестендіру реті сақталған сынақта да араласады, әйтпесе жауабы дайын тұрар еді. Дұрыс рет кездейсоқ та шығып қалмайды. */
function shuffled(seed: string, key: string, n: number) {
  const a = mix(seed, key, n);
  if (n > 1 && a.every((x, i) => x === i)) a.push(a.shift()!);
  return a;
}

const pick = <T,>(xs: T[], p: number[]) => p.map((i) => xs[i]);

/** «Дұрыс / Бұрыс» жұбы босс пен Daily-де де әдеттегі ретімен тұрады. */
export const TRUTH = ["Дұрыс", "Бұрыс"];
const quick = (seed: string, key: string, options: string[]) => (options.length === 2 && options[0] === TRUTH[0] && options[1] === TRUTH[1] ? [0, 1] : perm(seed, key, options.length));

/* ───────────── Оқушыға көрінетін тапсырма ───────────── */

export type TaskView =
  | { n: number; kind: "quiz"; points: number; q: string; options: string[] }
  | { n: number; kind: "order"; points: number; q: string; items: string[] }
  | { n: number; kind: "match"; points: number; q: string; left: string[]; cols: string[][] }
  | { n: number; kind: "map"; points: number; q: string; pins: { lon: number; lat: number }[] }
  | { n: number; kind: "source"; points: number; title: string; text: string; origin: string; items: { q: string; options: string[] }[] }
  | { n: number; kind: "truth"; points: number; q: string }
  | { n: number; kind: "who"; points: number; clues: string[]; options: string[] }
  | { n: number; kind: "case"; points: number; title: string; brief: string; docs: { kind: DocKind; title: string; text: string }[]; q: string; options: string[] }
  | { n: number; kind: "puzzle"; points: number; q: string; left: string[]; cols: string[][] }
  | { n: number; kind: "boss" | "daily"; points: number; title: string; items: { q: string; options: string[] }[] }
  | { n: number; kind: "point"; points: number; q: string; km: number };

/** Тапсырманың мәтіні ғана: дұрыс жауап, түсіндірме, нүктелердің аты және бастапқы рет жіберілмейді. */
export function viewTask(t: Task, n: number, seed: string): TaskView {
  switch (t.kind) {
    case "quiz": return { n, kind: t.kind, points: t.points, q: t.q, options: pick(t.options, perm(seed, `${n}:o`, t.options.length)) };
    case "order": return { n, kind: t.kind, points: t.points, q: t.q, items: pick(t.items, shuffled(seed, `${n}:i`, t.items.length)) };
    case "match": case "puzzle": return { n, kind: t.kind, points: t.points, q: t.q, left: t.rows.map((r) => r[0]), cols: Array.from({ length: t.rows[0].length - 1 }, (_, c) => pick(t.rows.map((r) => r[c + 1]), shuffled(seed, `${n}:c${c}`, t.rows.length))) };
    case "map": return { n, kind: t.kind, points: t.points, q: t.q, pins: pick(t.pins, perm(seed, `${n}:p`, t.pins.length)).map(({ lon, lat }) => ({ lon, lat })) };
    case "source": return { n, kind: t.kind, points: t.points, title: t.title, text: t.text, origin: t.origin, items: t.items.map((x, j) => ({ q: x.q, options: pick(x.options, perm(seed, `${n}:s${j}`, x.options.length)) })) };
    case "truth": return { n, kind: t.kind, points: t.points, q: t.q };
    case "who": return { n, kind: t.kind, points: t.points, clues: t.clues, options: pick(t.options, perm(seed, `${n}:o`, t.options.length)) };
    case "case": return { n, kind: t.kind, points: t.points, title: t.title, brief: t.brief, docs: t.docs, q: t.q, options: pick(t.options, perm(seed, `${n}:o`, t.options.length)) };
    case "boss": case "daily": return { n, kind: t.kind, points: t.points, title: t.title, items: t.items.map((x, j) => ({ q: x.q, options: pick(x.options, quick(seed, `${n}:s${j}`, x.options)) })) };
    case "point": return { n, kind: t.kind, points: t.points, q: t.q, km: t.km };
  }
}

/** Әр оқушыда тапсырмалардың реті де әртүрлі, тек босс соңында тұрады. n — тапсырманың бастапқы нөмірі, жауап сонымен сақталады. */
export const viewOf = (tasks: Task[], seed: string): TaskView[] => perm(seed, "tasks", tasks.length).sort((a, b) => Number(tasks[a].kind === "boss") - Number(tasks[b].kind === "boss")).map((n) => viewTask(tasks[n], n, seed));

/* ───────────── Жауап және ұпай ───────────── */

/**
 * Жауап экрандағы реттің нөмірлерімен беріледі:
 * тест пен карта — таңдалған нұсқа; хронология — нұсқалардың таңдалған реті;
 * сәйкестендіру мен пазл — әр жолға әр бағаннан таңдалғаны (-1 — бос); дереккөз, босс, Daily — әр сұрақтың жауабы (-1 — бос);
 * «Картадан тап» — оқушы басқан жердің координаты.
 */
export interface GeoPoint { lon: number; lat: number }
export type Answer = number | number[] | number[][] | GeoPoint;
const idx = z.number().int().min(-1).max(9);
export const answerSchema: z.ZodType<Answer> = z.union([idx, z.array(idx).max(12), z.array(z.array(idx).max(2)).max(6), z.object({ lon: z.number().min(-180).max(180), lat: z.number().min(-90).max(90) })]);
const isPoint = (a: Answer | null | undefined): a is GeoPoint => !!a && typeof a === "object" && !Array.isArray(a);

/** Екі нүктенің арасы, км (жер шарының бетімен). */
export function kmBetween(a: GeoPoint, b: GeoPoint) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const within = (x: unknown, n: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n;
const blankOr = (x: unknown, n: number) => x === -1 || within(x, n);

/** Жауапты тапсырманың пішініне тексереді: сай келмесе null. */
export function fitAnswer(t: Task, a: Answer): Answer | null {
  switch (t.kind) {
    case "quiz": case "who": case "case": return within(a, t.options.length) ? a : null;
    case "truth": return within(a, 2) ? a : null;
    case "point": return isPoint(a) ? a : null;
    case "map": return within(a, t.pins.length) ? a : null;
    case "order": return Array.isArray(a) && a.length === t.items.length && a.every((x) => within(x, t.items.length)) && new Set(a as number[]).size === a.length ? a : null;
    case "match": case "puzzle": { const k = t.rows[0].length - 1; return Array.isArray(a) && a.length === t.rows.length && a.every((r) => Array.isArray(r) && r.length === k && r.every((x) => blankOr(x, t.rows.length))) ? a : null; }
    case "source": case "boss": case "daily": return Array.isArray(a) && a.length === t.items.length && a.every((x, j) => blankOr(x, t.items[j].options.length)) ? a : null;
  }
}

/** Бос жауап: оқушы әлі ештеңе таңдамаған. Хронологияда рет бекітілгенше жауап жоқ деп саналады. */
export function isBlank(a: Answer | undefined) {
  if (a === undefined || a === -1) return true;
  if (!Array.isArray(a)) return false;
  return (a as (number | number[])[]).every((x) => (Array.isArray(x) ? x.every((y) => y === -1) : x === -1));
}

/* ───────────── Ұяшықтар: экрандағы сұрақ нөмірлері ───────────── */

/** Апталық сынақта мәтінге берілген әр сұрақ өз ұяшығында тұрады: j — мәтіннің нешінші сұрағы. Қалған тапсырмада бір ұяшық, j — null. */
export interface Cell { t: TaskView; j: number | null }
export const cellsOf = (tasks: TaskView[], split: boolean): Cell[] => tasks.flatMap((t): Cell[] => (split && t.kind === "source" ? t.items.map((_, j) => ({ t, j })) : [{ t, j: null }]));
const chosen = (a: Answer | undefined, j: number) => { const x = Array.isArray(a) ? a[j] : undefined; return typeof x === "number" && x >= 0; };
export const cellDone = ({ j }: Cell, a: Answer | undefined) => (j === null ? !isBlank(a) : chosen(a, j));
/** Сұрақ саны: мәтінге берілген әр сұрақ жеке саналады. */
export const countOf = (tasks: Task[]) => tasks.reduce((n, t) => n + (t.kind === "source" ? t.items.length : 1), 0);
export const answeredOf = (tasks: Task[], answers: Record<number, Answer>) => tasks.reduce((n, t, i) => n + (t.kind === "source" ? t.items.filter((_, j) => chosen(answers[i], j)).length : Number(!isBlank(answers[i]))), 0);

/**
 * got — жинаған ұпай, max — ең жоғары ұпай, key — дұрыс жауап экрандағы ретпен (тек олимпиада біткен соң не сабақта жауап берген соң көрсетіледі).
 * note — түсіндірме, names — карта нүктелерінің аты (экрандағы ретпен), km — оқушы басқан жер мен дұрыс нүктенің арасы.
 */
export interface Mark { got: number; max: number; key: Answer; note?: string; names?: string[]; km?: number }

/** Хронология мен сәйкестендіруде әр дұрыс орын ұпайдың бір бөлігін береді (төмен қарай дөңгелектенеді). */
export function markTask(t: Task, n: number, seed: string, a: Answer | undefined): Mark {
  const m = score(t, n, seed, a);
  if (t.explain) m.note = t.explain;
  return m;
}

function score(t: Task, n: number, seed: string, a: Answer | undefined): Mark {
  const f = a === undefined ? null : fitAnswer(t, a);
  switch (t.kind) {
    case "quiz": case "who": case "case": {
      const key = perm(seed, `${n}:o`, t.options.length).indexOf(t.right);
      return { got: f === key ? t.points : 0, max: t.points, key };
    }
    case "map": {
      const p = perm(seed, `${n}:p`, t.pins.length), key = p.indexOf(t.right);
      return { got: f === key ? t.points : 0, max: t.points, key, names: pick(t.pins.map((x) => x.name), p) };
    }
    case "truth": {
      const key = t.right ? 0 : 1;
      return { got: f === key ? t.points : 0, max: t.points, key };
    }
    case "point": {
      const key = { lon: t.lon, lat: t.lat }, km = isPoint(f) ? kmBetween(f, key) : undefined;
      return { got: km !== undefined && km <= t.km ? t.points : 0, max: t.points, key, names: [t.name], km: km === undefined ? undefined : Math.round(km) };
    }
    case "order": {
      const p = shuffled(seed, `${n}:i`, t.items.length);
      const key = t.items.map((_, i) => p.indexOf(i));
      const ok = f ? (f as number[]).filter((x, i) => x === key[i]).length : 0;
      return { got: Math.floor((t.points * ok) / t.items.length), max: t.points, key };
    }
    case "match": case "puzzle": {
      const ps = Array.from({ length: t.rows[0].length - 1 }, (_, c) => shuffled(seed, `${n}:c${c}`, t.rows.length));
      const key = t.rows.map((_, r) => ps.map((p) => p.indexOf(r)));
      const cells = t.rows.length * ps.length;
      const ok = f ? key.reduce((sum, row, r) => sum + row.filter((x, c) => (f as number[][])[r][c] === x).length, 0) : 0;
      return { got: Math.floor((t.points * ok) / cells), max: t.points, key };
    }
    case "source": case "boss": case "daily": {
      const key = t.items.map((x, j) => (t.kind === "source" ? perm(seed, `${n}:s${j}`, x.options.length) : quick(seed, `${n}:s${j}`, x.options)).indexOf(x.right));
      const ok = f ? key.filter((x, j) => (f as number[])[j] === x).length : 0;
      return { got: ok * t.points, max: t.points * t.items.length, key };
    }
  }
}

export function totalOf(tasks: Task[], seed: string, answers: Record<number, Answer>) {
  let got = 0, max = 0, answered = 0;
  tasks.forEach((t, n) => {
    const m = markTask(t, n, seed, answers[n]);
    got += m.got;
    max += m.max;
    if (!isBlank(answers[n])) answered++;
  });
  return { got, max, answered };
}

/* ───────────── Орын ───────────── */

/** Сынып ішіндегі орын: ұпай көп болса жоғары, тең болса жылдамырағы. Ұпайы мен уақыты бірдей болса, орны да бірдей. */
export function placeIn<T extends { group: string; got: number; ms: number }>(rows: T[]): (T & { place: number; of: number })[] {
  const out: (T & { place: number; of: number })[] = [];
  const groups = new Map<string, T[]>();
  for (const r of rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => b.got - a.got || a.ms - b.ms);
    sorted.forEach((r, i) => {
      const prev = out[out.length - 1];
      const same = i > 0 && prev.got === r.got && prev.ms === r.ms;
      out.push({ ...r, place: same ? prev.place : i + 1, of: sorted.length });
    });
  }
  return out;
}

/** Сыныптар тізімде осы ретпен шығады. */
export const GROUP_ORDER = ["9-сынып", "10-сынып", "11-сынып", "ҰБТ тапсырушы"];
export const groupRank = (g: string) => { const i = GROUP_ORDER.indexOf(g); return i < 0 ? GROUP_ORDER.length : i; };

/* ───────────── Прокторинг ───────────── */

export const EVENT_KINDS = ["hidden", "blur", "copy", "paste", "fullscreen", "device", "fast"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
/** Тек осыларды браузер хабарлайды. device пен fast-ты сервер өзі анықтайды. */
export const CLIENT_EVENTS = ["hidden", "blur", "copy", "paste", "fullscreen"] as const;
export const EVENT_LABEL: Record<EventKind, string> = {
  hidden: "Беттен не қолданбадан шықты",
  blur: "Басқа терезеге ауысты",
  copy: "Мәтінді көшірмек болды",
  paste: "Мәтін қоймақ болды",
  fullscreen: "Толық экраннан шықты",
  device: "Басқа құрылғыдан не беттен ашты",
  fast: "Тым жылдам аяқтады",
};
/** Орташа есеппен бір тапсырмаға осыдан аз уақыт кетсе, нәтиже тексеруге түседі. */
export const FAST_MS = 3_000;

/* ───────────── Уақыт пен мәтін ───────────── */

const MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const WEEK = ["жексенбі", "дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі"];
const pad = (n: number) => String(n).padStart(2, "0");
const kz = (t: number) => new Date(t + KZ_MS);
export const kzClock = (t: number) => { const d = kz(t); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
export const kzDay = (t: number) => { const d = kz(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
/** «20 желтоқсан, жексенбі, 15:00» — Алматы уақытымен */
export const kzWhen = (t: number) => `${kzDay(t)}, ${WEEK[kz(t).getUTCDay()]}, ${kzClock(t)}`;
/** <input type="date"> мен <input type="time"> үшін Алматы уақытымен */
export const kzInput = (t: number) => { const d = kz(t); return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: kzClock(t) }; };
export const fromKzInput = (date: string, time: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date), h = /^(\d{2}):(\d{2})$/.exec(time);
  return m && h ? Date.UTC(+m[1], +m[2] - 1, +m[3], +h[1], +h[2]) - KZ_MS : NaN;
};

/** «2 күн 4 сағат», «15 минут», «40 секунд» */
export function leftText(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86_400), h = Math.floor((s % 86_400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} күн ${h} сағат`;
  if (h) return `${h} сағат ${m} минут`;
  if (m) return `${m} минут`;
  return `${s} секунд`;
}

/** Таймер: «39:05» не «1:02:09» */
export function clockText(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

/* ───────────── Серверден келетін күй ───────────── */

export type OlympStatus = "draft" | "review" | "published" | "final" | "cancelled";

export interface Mine {
  registeredAt: number;
  startedAt: number | null;
  submittedAt: number | null;
}

/** Тізімдегі олимпиада */
export interface OlympCard {
  id: string;
  title: string;
  note: string;
  startAt: number;
  minutes: number;
  late: number;
  status: OlympStatus;
  count: number;
  /** Тапсырма саны */
  size: number;
  max: number;
  /** Жүлде шарттары: дәреже шегі мен жеңілдік */
  prize: Prize | null;
  mine: Mine | null;
}

export interface BoardRow { place: number; nick: string; grade: string; region: string | null; got: number; max: number; ms: number; me: boolean }

export interface Result {
  got: number;
  max: number;
  percent: number;
  answered: number;
  ms: number;
  /** Нәтиже әлі бекітілмеген: орын мен дәреже алдын ала */
  prelim: boolean;
  /** Ереже бұзылды деп танылды: нәтиже есепке алынбайды */
  dq: boolean;
  place: number | null;
  of: number | null;
  degree: Degree | null;
  xp: number | null;
  diploma: string | null;
  promo: { code: string; off: number; until: number; usedAt: number | null } | null;
}

/** Бір олимпиаданың оқушыға көрінетін күйі. tasks — тек бастағанда (POST) не олимпиада біткен соң. */
export interface OlympView extends OlympCard {
  now: number;
  tasks?: TaskView[];
  answers?: Record<number, Answer>;
  /** Біткен соң ғана: әр тапсырманың ұпайы мен дұрыс жауабы */
  review?: (Mark & { n: number })[];
  board?: { grade: string; rows: BoardRow[] }[];
  result?: Result;
  /** Промокодты қабылдайтын менеджердің Telegram аты */
  manager?: string | null;
}

/** Диплом не қатысушы сертификаты: QR арқылы тексеріледі. */
export interface Diploma {
  code: string;
  at: number;
  nick: string;
  grade: string;
  title: string;
  startAt: number;
  degree: Degree;
  place: number;
  of: number;
  got: number;
  max: number;
}

/* ───────────── Мұғалім мен әкімші беттері ───────────── */

export interface AdminCard { id: string; title: string; startAt: number; minutes: number; late: number; status: OlympStatus; tasks: number; count: number; author: string | null; updatedAt: number }

export interface AdminEntry {
  userId: string; nick: string; grade: string; startedAt: number | null; submittedAt: number | null; got: number | null; max: number | null; ms: number | null; answered: number | null;
  flags: number; kinds: Record<string, number>; review: string; reviewNote: string | null; place: number | null; of: number | null; degree: string | null; diploma: string | null; promo: string | null; promoOff: number | null; promoUsedAt: number | null;
}

export interface AdminOlymp {
  id: string; meta: Meta; tasks: Task[]; prize: Prize | null; status: OlympStatus; scoredAt: number | null; finalAt: number | null; now: number;
  count: number; started: number;
  /** Әр тапсырманың орташа нәтижесі (%): сұрақтың сапасын көру үшін, аты-жөнсіз */
  stats: { n: number; avg: number }[];
  /** Тек әкімшіге: қатысушылар, прокторинг белгілері, дипломдар мен промокодтар */
  entries?: AdminEntry[];
}

export interface PromoInfo { code: string; nick: string; grade: string; title: string; degree: Degree | null; off: number; until: number; usedAt: number | null; usedBy: string | null; expired: boolean }

/* ───────────── Промокод және менеджер ───────────── */

export const promoSchema = z.string().trim().toUpperCase().regex(/^OL-[2-9A-HJ-KMNP-Z]{4}-[2-9A-HJ-KMNP-Z]{4}$/, "Промокод OL-XXXX-XXXX түрінде болады.");
export const tgUserSchema = z.string().trim().regex(/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/, "Telegram атын @ белгісімен не онсыз жаз: латын әріптері, сандар, _ (5–32 таңба).").transform((x) => x.replace(/^@/, ""));
/** Менеджерге Telegram хабарламасы: промокод хабарламада дайын тұрады. */
export const tgLink = (user: string, text: string) => `https://t.me/${user}?text=${encodeURIComponent(text)}`;
