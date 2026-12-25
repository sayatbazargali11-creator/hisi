/**
 * Видеосабақтар: сервер мен браузерге ортақ түрлер және көмекші функциялар.
 * Топ курс сияқты өтеді: оқушы топқа жазылады, сабақтар ретімен ашылады. Әр сабақ: видеоны соңына дейін көру → сұрақтар
 * (тест, хронология, сәйкестендіру, карта, дереккөз — олимпиаданың тапсырмалары) → XP → келесі сабақ ашылады.
 */
import type { Answer, Mark, Task, TaskView, TaskKind } from "./olympiad";

export type VideoStatus = "draft" | "review" | "published";
export const VIDEO_STATUS: Record<VideoStatus, string> = { draft: "Жоба", review: "Тексеруде", published: "Жарияланған" };

/** Топтың түсі: платформаның алты түсі. */
export const VIDEO_TONES = ["violet", "orange", "blue", "teal", "coral", "sun", "ink"] as const;
export type VideoTone = (typeof VIDEO_TONES)[number];
export const TONE_LABEL: Record<VideoTone, string> = { violet: "Күлгін", orange: "Қызғылт сары", blue: "Көк", teal: "Көгілдір", coral: "Маржан", sun: "Сары", ink: "Қою" };

export const VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];
export const MAX_VIDEO = 500 * 1024 * 1024;
/** Видеоның қанша бөлігі көрілгенде сұрақтар ашылады. */
export const DONE_AT = 0.9;
/** Сабақтан өту шегі: сұрақтардың ұпайының кемі 70%-ы. */
export const PASS = 70;
/** Сабақ үшін XP: видеоны көргені үшін және сұрақтар үшін (бірінші тапсырғандағы нәтижеге қарай). Бір сабаққа бір рет. */
export const VIDEO_XP = 20;
export const QUIZ_XP = 30;
export const MAX_LESSON_TASKS = 20;
/** Видео астындағы бонус файл: PDF сайттың ішінде ашылады, PPTX (презентация) құрылғыға жүктеледі. */
export type BonusKind = "pdf" | "pptx";
export const BONUS_MIME: Record<BonusKind, string> = { pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
/** Бір сабақтағы бонус файл саны. Бір файлдың көлемінің шегі баптауда: server/settings (limits.bonusMb). */
export const MAX_BONUSES = 5;
export const lessonXpMax = (tasks: number) => VIDEO_XP + (tasks > 0 ? QUIZ_XP : 0);
/** Сабақ аяқталғанда берілетін XP: сұрақтар бөлігі бірінші тапсырған нәтижеден есептеледі (қайта тапсырып XP жинауға болмайды). */
export const lessonXp = (firstGot: number, firstMax: number) => VIDEO_XP + (firstMax > 0 ? Math.floor((QUIZ_XP * firstGot) / firstMax) : 0);
export const passed = (got: number, max: number) => max <= 0 || got * 100 >= PASS * max;

export interface Chapter { t: number; title: string }

export const lessonHref = (collectionId: string, l: { id: string }) => `/videos/${collectionId}/${l.id}`;
/** «2. Атауы». Әкімші атауды өзі нөмірлеп жазса («1. …», «1-сабақ …»), нөмір қайталанбайды. */
export const numbered = (no: number, title: string) => (/^\d+\s*(?:[.)]|-\s*сабақ)/i.test(title.trim()) ? title : `${no}. ${title}`);

/** closed — менеджер рұқсат бермеген; locked — алдыңғы видео соңына дейін көрілмеген; open — көруге болады; done — сабақ аяқталды. */
export type LessonState = "closed" | "locked" | "open" | "done";
/** Сабақ қазір ашылмайды: рұқсат жоқ не кезегі келмеген. */
export const isShut = (l: { state: LessonState }) => l.state === "closed" || l.state === "locked";

export interface VideoCard {
  id: string; collectionId: string; title: string; era: string | null; duration: number; portrait: boolean;
  cover: string | null; status: VideoStatus;
  /** Топтағы реттік нөмірі (1-ден). */
  no: number;
  state: LessonState;
  /** Сабақ мақсаты мен мұғалімнің аты (бос болуы мүмкін). */
  goal: string; teacher: string;
  /** Соңғы тоқтаған жері (секунд) және видеоның қанша пайызы шынымен көрілгені. */
  pos: number; seen: number;
  /** watched — видео көрілді (сұрақтар да, келесі сабақ та ашылды); done — сабақ аяқталды. */
  watched: boolean; done: boolean;
  /** Тапсырма саны және алған XP. */
  tasks: number; xp: number;
  /** Бонус файлдардың саны және видеодан кейінгі ойындардың түрлері (қайталанбай, ретімен). */
  bonus: number; games: TaskKind[];
}

/** Видео астындағы бонус файл. reward — сабақ аяқталған соң ашылады; url бос болса, жабық. */
export interface AdminBonus { id: string; title: string; kind: BonusKind; size: number; reward: boolean }
export interface Bonus extends AdminBonus { url: string | null }

export interface NextLesson { id: string; title: string; no: number; goal: string }

/** Курс карточкасындағы бір сабақ (тізімнің қысқа үзіндісі). */
export type LessonPeek = Pick<VideoCard, "id" | "no" | "title" | "duration" | "state" | "seen" | "watched" | "tasks">;

export interface CollectionCard {
  id: string; title: string; description: string; tone: VideoTone; ai: boolean; status: VideoStatus;
  /** Барлық сабағын өткенге сертификат беріледі. */
  certs: boolean;
  /** Курстың дәуірі: сабақтарында ең жиі кездесетін дәуір (e1…e6), белгісіз болса null. */
  era: string | null;
  /** Карточкада көрінетін үш сабақ: келесі өтетін сабақ пен оның маңы, болмаса алғашқы үшеуі. */
  peek: LessonPeek[];
  /** Оқушыға көрінетін сабақтар саны мен жалпы ұзақтығы, секунд. */
  count: number; seconds: number;
  /** Бір мұқаба, 16:9: топтың өз суреті, ол болмаса 1-сабақтың мұқабасы. */
  cover: string | null;
  /** Барлық сұрақ саны және топтан жинауға болатын XP. */
  tasks: number; xpMax: number;
  /** Курстағы бонус файлдардың саны мен ойын түрлері. */
  bonus: number; games: TaskKind[];
  enrolled: boolean;
  /** Аяқталған сабақтар, жинаған XP, келесі өтетін сабақ (жазылғанда). */
  done: number; xp: number; next: NextLesson | null;
}

export interface CollectionView extends CollectionCard {
  info: string; lessons: VideoCard[];
  /** Курсты аяқтау сертификаты берілген (кейін сабақ қосылса да, сақталады). */
  cert: boolean;
}

/** Сұрақтарға бір тапсыру: тапсырмалар (дұрыс жауапсыз), берілген жауаптар, жауап берілген сұрақтың бағасы. */
export interface QuizAttempt { tasks: TaskView[]; answers: Record<number, Answer>; marks: Record<number, Mark>; result: QuizResult | null }
export interface QuizResult { got: number; max: number; percent: number; passed: boolean; xp: number; first: boolean; next: NextLesson | null; finished: boolean; cert: boolean }
export interface LessonQuiz { count: number; tries: number; attempt: QuizAttempt | null }

export interface VideoView extends VideoCard {
  /** src — өз қоймадағы файл; youtube — YouTube видеосының id-і; kinescope — Kinescope видеосының id-і (үшеуінің біреуі ғана). */
  description: string; chapters: Chapter[]; src: string | null; youtube: string | null; kinescope: string | null;
  collection: { id: string; title: string; tone: VideoTone; ai: boolean; certs: boolean; enrolled: boolean };
  /** Топтың барлық сабағы (сол жақтағы тізім). */
  lessons: VideoCard[];
  quiz: LessonQuiz;
  bonuses: Bonus[];
  next: NextLesson | null;
  /** Әкімші топқа жазылмай қарап отыр: көргені мен жауабы сақталмайды. */
  preview: boolean;
  /** Оқушының жеке коды: видеоның үстінде тұрады, жазып алынған көшірменің кімнен тарағаны осыдан білінеді. Қызметкер мен жабық сабақта бос. */
  mark: string | null;
  /** Жабық сабақ: атауы мен сипаттамасы ғана беріледі. Себебі state өрісінде: менеджердің рұқсаты жоқ не алдыңғы видео көрілмеген. */
  locked: boolean;
}

/** Қай жерге дейін көргені: watched — сұрақтар мен келесі сабақ ашылды; completed — сабақ осы сәтте аяқталды (сұрақсыз сабақ). */
export interface ProgressResult { pos: number; seen: number; watched: boolean; completed: QuizResult | null }

/**
 * Бірінші блоктағы сабақ. resume — соңғы аяқталмаған сабағы, start — жаңа оқушының алғашқы сабағы,
 * next — келесі қолжетімді сабақ, again — бәрін өтті, өткен сабағын қайта көре алады.
 */
export interface Hero { kind: "resume" | "start" | "next" | "again"; lesson: VideoCard; description: string; topic: string }
/** Тақырып (топ) пен оның сабақтары. */
export interface Topic { card: CollectionCard; lessons: VideoCard[] }
/** /app пен /videos беттерінің ортақ дерегі. mine — оқушы бастаған не өткен сабақтар, соңғысы жоғарыда. */
export interface VideosHome { hero: Hero | null; topics: Topic[]; mine: VideoCard[]; done: number; xp: number }
/** Қонаққа көрінетін ашық тізім: видеоның мекенжайы да, тапсырмасы да жоқ. */
export interface PublicLesson { id: string; collectionId: string; no: number; title: string; description: string; goal: string; teacher: string; duration: number; cover: string | null; tasks: number; portrait: boolean }
export interface PublicTopic { id: string; title: string; description: string; tone: VideoTone; ai: boolean; lessons: PublicLesson[] }

/** Әкімшіге: топ барлық видеоларымен (жоба мен тексерудегілері де). quiz — сабақтың сұрақтары. */
export interface AdminVideo extends VideoCard { description: string; chapters: Chapter[]; size: number; mime: string; hasFile: boolean; storage: string | null; youtube: string | null; kinescope: string | null; n: number; quiz: Task[]; bonuses: AdminBonus[] }

/* ───────────── Көрілген бөлік ───────────── */

/** Видеоның көрілген аралықтары, секунд: [[0, 120], [300, 360]]. */
export type Ranges = [number, number][];

/** Аралық қосады: қиылысатын не жанасатын аралықтар бірігеді. */
export function addRange(list: Ranges, a: number, b: number): Ranges {
  if (!(b > a)) return list;
  let x = a;
  let y = b;
  const out: Ranges = [];
  for (const [p, q] of list) {
    if (q < x || p > y) out.push([p, q]);
    else { x = Math.min(x, p); y = Math.max(y, q); }
  }
  out.push([x, y]);
  return out.sort((m, n) => m[0] - n[0]).slice(-200);
}

export const rangeSum = (list: Ranges) => list.reduce((n, [a, b]) => n + Math.max(0, b - a), 0);
export const seenPct = (list: Ranges, duration: number) => (duration > 0 ? Math.min(100, Math.floor((rangeSum(list) * 100) / duration)) : 0);

/**
 * Көру қоры (секунд): браузер «осы аралықтар ойналды» деп хабарлайды, ал сервер оны өткен нақты уақытпен шектейді.
 * Ойнатқыш ең көбі 2 есе жылдам, сондықтан бір секундта 2,1 секундтан артық бөлік саналмайды. Ұзақ үзілістен кейін де қор CREDIT_MAX-тан аспайды:
 * соңына секіру, кідіріс не бетті ашық қалдыру пайызды өсірмейді.
 */
export const CREDIT_MAX = 90;
export const creditAt = (credit: number, ms: number) => Math.min(CREDIT_MAX, credit + (Math.max(0, ms) / 1000) * 2.1);

/** Ойналған аралықтарды қордың көлемінде қосады. Қайта ойналған бөлік те қорды жұмсайды, бірақ пайызды екінші рет өсірмейді. */
export function addPlayed(seen: Ranges, played: Ranges, credit: number, duration: number): { seen: Ranges; left: number; used: number } {
  let out = seen;
  let left = credit;
  let used = 0;
  for (const [x, y] of played) {
    const a = Math.max(0, Math.min(duration, x));
    const b = Math.min(Math.max(0, Math.min(duration, y)), a + left);
    if (!(b > a)) continue;
    out = addRange(out, Math.round(a * 10) / 10, Math.round(b * 10) / 10);
    left -= b - a; used += b - a;
  }
  return { seen: out, left, used };
}

/**
 * Браузердегі есеп: ойнатқыш «қазір t секундта» деп айтып тұрады, осыдан үздіксіз ойналған аралықтар жиналады.
 * Секіру, кідіріс және жасырын қойынды жаңа аралық бастайды.
 */
export class PlayLog {
  private list: Ranges = [];
  private at: { t: number; ms: number } | null = null;
  /** Кідіріс, секіру не қойынды жасырылды: келесі сәт жаңа аралықтан басталады. */
  cut() { this.at = null; }
  tick(t: number, ms: number) {
    const p = this.at;
    this.at = { t, ms };
    if (!p) return;
    const d = t - p.t;
    if (d <= 0 || d > ((ms - p.ms) / 1000) * 2.1 + 0.6) return;
    this.list = addRange(this.list, p.t, t);
  }
  get seconds() { return rangeSum(this.list); }
  /** Жиналған аралықтарды алып, тазартады. */
  take(): Ranges { const x = this.list.slice(-40).map(([a, b]) => [Math.round(a * 10) / 10, Math.round(b * 10) / 10] as [number, number]); this.list = []; return x; }
  /** Жіберілмей қалса, қайтарып қояды. */
  put(x: Ranges) { for (const [a, b] of x) this.list = addRange(this.list, a, b); }
}

/** YouTube видеосы базада: storage = "youtube", file = видеоның id-і, mime = YT_MIME, size = 0. */
export const YT_MIME = "video/youtube";
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * YouTube сілтемесінен видеоның id-ін алады: youtube.com/watch?v=…, youtu.be/…, /shorts/…, /embed/…, /live/… не id-дің өзі.
 * short — Shorts (тік видео). Сілтеме танылмаса null.
 */
export function parseYoutube(input: string): { id: string; short: boolean } | null {
  const s = input.trim();
  if (YT_ID.test(s)) return { id: s, short: false };
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const path = u.pathname.split("/").filter(Boolean);
  let id: string | null = null;
  let short = false;
  if (host === "youtu.be") id = path[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (path[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(path[0] ?? "")) { id = path[1] ?? null; short = path[0] === "shorts"; }
  }
  return id && YT_ID.test(id) ? { id, short } : null;
}

export const youtubeWatch = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** Kinescope видеосы базада: storage = "kinescope", file = видеоның id-і, mime = KS_MIME, size = 0. */
export const KS_MIME = "video/kinescope";
// Қысқа id (wHNQihQ6WehNgZZNTY4FNw), UUID не ескі сандық id
const KS_ID = /^(?:[A-Za-z0-9]{8,40}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Kinescope сілтемесінен видеоның id-ін алады: kinescope.io/<id>, kinescope.io/embed/<id>. Танылмаса null. */
export function parseKinescope(input: string): string | null {
  const s = input.trim();
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname.toLowerCase().replace(/^www\./, "") !== "kinescope.io") return null;
  const path = u.pathname.split("/").filter(Boolean);
  const id = path[0] === "embed" || path[0] === "watch" ? path[1] : path.length === 1 ? path[0] : undefined;
  return id && KS_ID.test(id) && !/^(embed|watch|oembed)$/i.test(id) ? id : null;
}

export const kinescopeWatch = (id: string) => `https://kinescope.io/${id}`;
export const kinescopeEmbed = (id: string) => `https://kinescope.io/embed/${id}`;

/** Видео сілтемесі: YouTube не Kinescope. */
export type VideoLink = { kind: "youtube"; id: string; short: boolean } | { kind: "kinescope"; id: string; short: false };
export function parseVideoLink(input: string): VideoLink | null {
  const ks = parseKinescope(input);
  if (ks) return { kind: "kinescope", id: ks, short: false };
  const yt = parseYoutube(input);
  return yt ? { kind: "youtube", ...yt } : null;
}
export const LINK_NAME = { youtube: "YouTube", kinescope: "Kinescope" } as const;

/** «12:30», «1:02:05» не «95» → секунд. Танылмаса null. */
export function parseClock(text: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$|^(\d{1,5})$/.exec(text.trim());
  if (!m) return null;
  if (m[4] !== undefined) return Number(m[4]);
  if (Number(m[3]) > 59 || (m[1] !== undefined && Number(m[2]) > 59)) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
export interface AdminCollection extends Pick<CollectionCard, "id" | "title" | "description" | "tone" | "ai" | "certs" | "status" | "cover"> { info: string; n: number; hasCover: boolean; enrolled: number; videos: AdminVideo[] }

/** Карточкадағы дәуірдің қысқа белгісі (дәуірдің реттік нөмірі бойынша). */
const ERA_SHORT = ["Ежелгі", "Орта ғасыр", "Хандық", "Жаңа заман", "XX ғасыр", "Тәуелсіздік"];
export const eraShort = (n: number) => ERA_SHORT[n - 1] ?? `${n}-дәуір`;

export const coverUrl = (kind: "v" | "c", id: string, at: number) => `/api/videos/${kind}/${id}/cover?v=${at}`;

/** 95 → «1:35», 3725 → «1:02:05». */
export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** Жалпы ұзақтық: «12 мин», «1 сағ 5 мин». */
export function fmtLength(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} сағ${m % 60 ? ` ${m % 60} мин` : ""}`;
}

/**
 * «0:00 Кіріспе» жолдарын тайм-кодқа айналдырады. Уақытсыз не қате жол өткізіліп, қатесі қайтарылады.
 * Тайм-кодтар уақыт бойынша реттеледі, бірдей уақыттағысы біреу ғана қалады.
 */
export function parseChapters(text: string, duration = Infinity): { chapters: Chapter[]; bad: number[] } {
  const chapters: Chapter[] = [];
  const bad: number[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const l = line.trim();
    if (!l) return;
    const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–—.:)]?\s*(.+)$/.exec(l);
    if (!m) { bad.push(i + 1); return; }
    const t = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    const title = m[4].trim().slice(0, 120);
    if (Number(m[3]) > 59 || (m[1] !== undefined && Number(m[2]) > 59) || t > duration || !title) { bad.push(i + 1); return; }
    chapters.push({ t, title });
  });
  const seen = new Set<number>();
  return { chapters: chapters.sort((a, b) => a.t - b.t).filter((c) => (seen.has(c.t) ? false : (seen.add(c.t), true))).slice(0, 60), bad };
}

export const chaptersText = (list: Chapter[]) => list.map((c) => `${fmtTime(c.t)} ${c.title}`).join("\n");

/** Қазір қай тарау жүріп тұр. */
export function chapterAt(list: Chapter[], t: number): number {
  let at = -1;
  list.forEach((c, i) => { if (c.t <= t + 0.25) at = i; });
  return at;
}
