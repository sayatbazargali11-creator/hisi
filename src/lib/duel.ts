/**
 * Онлайн дуэль мен рейтингтің ережелері. Таза модуль: сервер де, демодағы жаттығу матчы да осыны қолданады,
 * сондықтан ұпай, уақыт, лига және кезең шекаралары екі жақта бірдей есептеледі.
 */
import type { CardRules } from "./cards";
import { hash, rng, shuffle } from "./engine";

/** Әкімші өзгерте алатын бөлігі: сұрақ саны мен бір сұраққа берілетін уақыт. */
export interface DuelRules { count: number; seconds: number }
export const DEFAULT_RULES: DuelRules = { count: 10, seconds: 15 };
export const RULE_LIMITS = { count: [5, 20], seconds: [10, 30] } as const;

/** VS экраны: карточкалар, 3-2-1 және «БАСТАЛДЫ!» */
export const VS_MS = 5_000;
/** Дұрыс жауап пен түсіндірме көрсетілетін уақыт */
export const REVEAL_MS = 4_500;
/** Желі кешіккен жауап осы уақыт ішінде келсе де қабылданады (жылдамдық бонусы 0) */
export const GRACE_MS = 600;
/** Байланысы үзілген ойыншы осы уақыт ішінде оралмаса, ойыннан шықты деп саналады */
export const BACK_MS = 15_000;
/** Кезектегі адам осы уақыт ішінде белгі бермесе, кезектен шығарылады */
export const QUEUE_TTL = 6_000;
/** Осы уақыттан кейін қарсылас табылмаса, бот ұсынылады */
export const SEARCH_HINT_MS = 15_000;

export const RP = { win: 25, draw: 10, loss: -10, leave: -15 } as const;
export const XP_RESULT = { win: 20, draw: 10, loss: 0 } as const;
/** Бір жұп бір тәулікте осынша рейтингтік матч ойнай алады: досымен келісіп ұпай жинауға жол бермейді */
export const PAIR_LIMIT = 3;

export type Result = "win" | "draw" | "loss";

/** Дұрыс жауап: 100 ұпай және жылдамдық бонусы floor(50 × қалған уақыт / барлық уақыт). */
export function points(ok: boolean, spentMs: number, seconds: number): number {
  if (!ok) return 0;
  const total = seconds * 1000;
  const left = Math.max(0, Math.min(total, total - spentMs));
  return 100 + Math.floor((50 * left) / total);
}

/** Матч ұпайы бойынша нәтиже. */
export const resultOf = (mine: number, theirs: number): Result => (mine > theirs ? "win" : mine < theirs ? "loss" : "draw");

/* ───────────── Уақыт желісі ───────────── */

/** Қазіргі сұрақтың күйі. Сервер оны дерекқорда сақтайды, демо жадта ұстайды. */
export interface Clock { q: number; openAt: number; closeAt: number | null; done: boolean }

export const firstClock = (startAt: number): Clock => ({ q: 0, openAt: startAt, closeAt: null, done: false });

/**
 * Уақыт өткен сайын күйді алға жылжытады. answered(q) әр ойыншының жауап берген сәтін қайтарады (бермесе null).
 * Сұрақ екеуі де жауап бергенде не уақыты біткенде жабылады, сосын түсіндірмеден кейін келесісі ашылады.
 */
export function advance(c: Clock, r: DuelRules, answered: (q: number) => (number | null)[], now: number, steps = Number.POSITIVE_INFINITY): Clock {
  let x = { ...c };
  // Әр қадам бір өзгеріс: сұрақ жабылады не келесісі ашылады
  for (let k = 0; k < Math.min(steps, 2 * r.count + 2) && !x.done; k++) {
    if (x.closeAt === null) {
      const deadline = x.openAt + r.seconds * 1000;
      const times = answered(x.q);
      if (times.every((t) => t !== null)) x = { ...x, closeAt: Math.min(deadline, Math.max(x.openAt, ...(times as number[]))) };
      else if (now >= deadline) x = { ...x, closeAt: deadline };
      else break;
    } else if (now >= x.closeAt + REVEAL_MS) {
      x = x.q + 1 >= r.count ? { ...x, done: true } : { q: x.q + 1, openAt: x.closeAt + REVEAL_MS, closeAt: null, done: false };
    } else break;
  }
  return x;
}

export type Phase = "vs" | "question" | "reveal" | "done";
export const phaseOf = (startAt: number, c: Clock, now: number): Phase => (c.done ? "done" : now < startAt ? "vs" : c.closeAt === null ? "question" : "reveal");

/** Сұрақ әлі ашық па: уақыты бітпеген, жабылмаған. Кешіккен жауапқа аз ғана рұқсат бар. */
export const canAnswer = (c: Clock, r: DuelRules, q: number, now: number) => !c.done && c.q === q && c.closeAt === null && now >= c.openAt && now <= c.openAt + r.seconds * 1000 + GRACE_MS;

/** Жауап нұсқаларының реті: матчтың кілтінен шығады, екі ойыншыда бірдей. */
export function optionOrder(seed: string, n: number, size: number): number[] {
  return shuffle(Array.from({ length: size }, (_, i) => i), rng(`opt${seed}:${n}`));
}

/* ───────────── Ойыншыға көрінетін күй (сервер мен демо бірдей береді) ───────────── */

export type DuelKind = "ranked" | "friend" | "bot";
export type DuelStatus = "playing" | "done" | "void";
export interface Card { nick: string; region: string | null; bot: boolean; rp: number; league: string; level: number | null; xp: number | null; winRate: number | null }
export interface Side { nick: string; bot: boolean; score: number; answered: number; correct: number; online: boolean; left: boolean }
export interface ReviewRow { n: number; q: string; options: string[]; right: number; explain: string; verified: boolean; mine: number | null; theirs: number | null; myPoints: number; theirPoints: number; myMs: number | null }
export interface DuelView {
  id: string; kind: DuelKind; rated: boolean; status: DuelStatus; now: number; startAt: number; count: number; seconds: number;
  phase: Phase; q: number; openAt: number; closeAt: number | null;
  me: Side; opp: Side; cards?: [Card, Card];
  question: { n: number; q: string; options: string[]; verified: boolean } | null;
  myChoice: number | null; oppAnswered: boolean;
  reveal: { right: number; explain: string; mine: number | null; theirs: number | null; myPoints: number; theirPoints: number } | null;
  result: { result: Result | null; reason: string | null; voided: string | null; rpBefore: number; rpDelta: number | null; xp: number | null; placeBefore: number | null; placeAfter: number | null; review: ReviewRow[] } | null;
  rematch: { from: "me" | "opp"; state: "waiting" | "declined" | "started" | "expired"; matchId: string | null } | null;
}

/** Нәтиже беті мен рейтингтегі «Сенің орның» осыдан. */
export interface Overview {
  active: string | null; room: string | null; cards?: CardRules; rp: number; league: ReturnType<typeof leagueOf>; place: number | null; weekPlace: number | null;
  games: number; wins: number; winRate: number | null; xp: number;
  recent: { id: string; kind: DuelKind; voided: boolean; rated: boolean; at: number; opp: string; bot: boolean; result: string | null; mine: number; theirs: number; rpDelta: number | null }[];
  missions: { id: MissionId; title: string; goal: number; xp: number; value: number; claimed: boolean }[];
  rules: DuelRules;
}

/* ───────────── Жаттықтырушы бот ───────────── */

/** Бот: сұрақтардың шамамен 65%-ына 3–11 секундта жауап береді. Ол рейтингке әсер етпейді және әрдайым «бот» деп белгіленеді. */
export function botMove(seed: string, q: number, seconds: number, right: number, size = 4): { at: number; choice: number } {
  const r = rng(`bot${seed}:${q}`);
  const ok = r() < 0.65;
  const at = Math.round(Math.min(seconds * 1000 - 800, 3000 + r() * 8000));
  const wrong = Array.from({ length: size }, (_, i) => i).filter((i) => i !== right);
  return { at, choice: ok ? right : wrong[Math.floor(r() * wrong.length)] };
}
export const BOT_NAME = "Бүркіт-бот";

/* ───────────── Кезектегі сәйкестік ───────────── */

/** Ұзақ күткен сайын рейтинг аралығы кеңейеді. Он секундтан соң кез келген қарсылас лайық. */
export const rpRange = (waitMs: number) => (waitMs < 3_000 ? 150 : waitMs < 6_000 ? 400 : waitMs < 10_000 ? 1_000 : Number.POSITIVE_INFINITY);

/* ───────────── Лигалар ───────────── */

export const LEAGUES = [
  { id: "bronze", name: "Қола", from: 0 },
  { id: "silver", name: "Күміс", from: 500 },
  { id: "gold", name: "Алтын", from: 1000 },
  { id: "platinum", name: "Платина", from: 2000 },
  { id: "diamond", name: "Алмас", from: 3500 },
  { id: "legend", name: "Аңыз", from: 5000 },
] as const;
export type LeagueId = (typeof LEAGUES)[number]["id"];

export function leagueOf(rp: number) {
  let i = 0;
  while (i + 1 < LEAGUES.length && rp >= LEAGUES[i + 1].from) i++;
  const cur = LEAGUES[i];
  const next = LEAGUES[i + 1];
  return { ...cur, n: i, next, left: next ? next.from - rp : 0, pct: next ? ((rp - cur.from) / (next.from - cur.from)) * 100 : 100 };
}

/* ───────────── Рейтинг кезеңдері (Asia/Almaty) ───────────── */

/** 2024 жылдың 1 наурызынан бері бүкіл Қазақстан UTC+5 уақытында, Asia/Almaty да солай. */
export const KZ_OFFSET = 5 * 3_600_000;
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

export type PeriodKind = "week" | "month" | "all";
export interface Period { id: string; kind: PeriodKind; start: number; end: number }

/** Апта: дүйсенбі 00:00-ден келесі дүйсенбі 00:00-ге дейін (соңғы сәт кірмейді). */
export function weekOf(now: number): Period {
  const local = new Date(now + KZ_OFFSET);
  const dow = local.getUTCDay() || 7;
  const mondayLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - (dow - 1));
  const thursday = new Date(mondayLocal + 3 * DAY);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY)) + 1;
  const start = mondayLocal - KZ_OFFSET;
  return { id: `w:${year}-W${pad(week)}`, kind: "week", start, end: start + 7 * DAY };
}

/** Ай: айдың 1-і 00:00-ден келесі айдың 1-і 00:00-ге дейін. */
export function monthOf(now: number): Period {
  const local = new Date(now + KZ_OFFSET);
  const y = local.getUTCFullYear(), m = local.getUTCMonth();
  return { id: `m:${y}-${pad(m + 1)}`, kind: "month", start: Date.UTC(y, m, 1) - KZ_OFFSET, end: Date.UTC(y, m + 1, 1) - KZ_OFFSET };
}

export const ALL_TIME: Period = { id: "all", kind: "all", start: 0, end: Number.MAX_SAFE_INTEGER };
export const periodsAt = (now: number): Period[] => [ALL_TIME, weekOf(now), monthOf(now)];

const MONTHS = ["Қаңтар", "Ақпан", "Наурыз", "Сәуір", "Мамыр", "Маусым", "Шілде", "Тамыз", "Қыркүйек", "Қазан", "Қараша", "Желтоқсан"];

/** «2026 ж. 51-апта» не «Желтоқсан 2026». */
export function periodName(id: string): string {
  if (id === "all") return "Барлық уақыт";
  const w = /^w:(\d{4})-W(\d{2})$/.exec(id);
  if (w) return `${w[1]} ж. ${Number(w[2])}-апта`;
  const m = /^m:(\d{4})-(\d{2})$/.exec(id);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : id;
}

/** Кезең бітуге қалған уақыт: «02 күн 14 сағат 32 минут». */
export function leftText(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 60_000));
  return `${pad(Math.floor(t / 1440))} күн ${pad(Math.floor((t % 1440) / 60))} сағат ${pad(t % 60)} минут`;
}

/** Қазақстан күні, мысалы 2026-12-17 */
export const kzDay = (now: number) => new Date(now + KZ_OFFSET).toISOString().slice(0, 10);

/* ───────────── Рейтинг кестесінің реті ───────────── */

export interface Standing { userId: string; rp: number; wins: number; answered: number; correct: number; correctMs: number; reachedAt: number }

/** RP, жеңіс саны, дұрыс жауап пайызы, дұрыс жауаптың орташа уақыты, RP-ге ертерек жеткені, соңында id. */
export function compareStanding(a: Standing, b: Standing): number {
  const acc = (x: Standing) => (x.answered ? x.correct / x.answered : 0);
  const avg = (x: Standing) => (x.correct ? x.correctMs / x.correct : Number.MAX_SAFE_INTEGER);
  return b.rp - a.rp || b.wins - a.wins || acc(b) - acc(a) || avg(a) - avg(b) || a.reachedAt - b.reachedAt || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0);
}

/** Кезең бітуге жақын: кемінде бір ойын ойнаған адам ғана кестеге кіреді. */
export const applyRp = (rp: number, delta: number) => Math.max(0, rp + delta);

/* ───────────── Марапаттар ───────────── */

export type Tier = "gold" | "silver" | "bronze" | "top";
const TITLES: Record<"week" | "month", [string, string, string, string]> = {
  week: ["Апта чемпионы", "Аптаның күміс жүлдегері", "Аптаның қола жүлдегері", "Аптаның үздік ойыншысы"],
  month: ["Ай чемпионы", "Айдың күміс жүлдегері", "Айдың қола жүлдегері", "Айдың үздік ойыншысы"],
};
const AWARD_XP: Record<"week" | "month", [number, number, number, number]> = { week: [300, 200, 100, 50], month: [1000, 600, 300, 150] };

export function awardFor(kind: "week" | "month", place: number): { code: string; title: string; xp: number; tier: Tier } | null {
  if (place < 1 || place > 10) return null;
  const k = place <= 3 ? place - 1 : 3;
  return { code: `${kind[0]}${place <= 3 ? place : 10}`, title: TITLES[kind][k], xp: AWARD_XP[kind][k], tier: (["gold", "silver", "bronze", "top"] as const)[k] };
}
export const tierOfCode = (code: string): Tier => (code.endsWith("10") ? "top" : code.endsWith("1") ? "gold" : code.endsWith("2") ? "silver" : "bronze");

export const AWARD_STATUS = { pending: "Күтілуде", confirmed: "Расталды", awarded: "Марапатталды" } as const;
export type AwardStatus = keyof typeof AWARD_STATUS;

/* ───────────── Күнделікті тапсырмалар ───────────── */

export const MISSIONS = [
  { id: "play3", title: "3 дуэль ойна", goal: 3, xp: 30, metric: "duels" },
  { id: "right15", title: "15 сұраққа дұрыс жауап бер", goal: 15, xp: 30, metric: "correct" },
  { id: "win2", title: "2 рет жеңіске жет", goal: 2, xp: 40, metric: "wins" },
  // HiSi AI-ға бүгін қойылған сұрақ (ИИ жауабы не тегін іздеу): сервер сәтті жауаптарды санайды
  { id: "ai1", title: "HiSi AI-ға 1 сұрақ қой", goal: 1, xp: 20, metric: "ai" },
] as const;
export type MissionId = (typeof MISSIONS)[number]["id"];
export type MissionMetric = (typeof MISSIONS)[number]["metric"];

/* ───────────── Өңірлер ───────────── */

/** Оқушы өз өңірін таңдай алады, бірақ ол тек өзі рұқсат берсе ғана көрінеді. Нақты мекенжай сұралмайды. */
export const REGIONS = [
  "Астана", "Алматы", "Шымкент", "Абай облысы", "Ақмола облысы", "Ақтөбе облысы", "Алматы облысы", "Атырау облысы", "Батыс Қазақстан облысы", "Жамбыл облысы",
  "Жетісу облысы", "Қарағанды облысы", "Қостанай облысы", "Қызылорда облысы", "Маңғыстау облысы", "Павлодар облысы", "Солтүстік Қазақстан облысы", "Түркістан облысы", "Ұлытау облысы", "Шығыс Қазақстан облысы",
] as const;

/** Іздеу картасындағы безендіру нүктелері: облыс орталықтары. Ойыншының орны көрсетілмейді. */
export const CITIES: [string, number, number][] = [
  ["Астана", 71.43, 51.13], ["Алматы", 76.95, 43.24], ["Шымкент", 69.6, 42.32], ["Орал", 51.37, 51.23], ["Ақтөбе", 57.17, 50.28], ["Атырау", 51.92, 47.1], ["Ақтау", 51.2, 43.65],
  ["Қостанай", 63.62, 53.21], ["Петропавл", 69.15, 54.87], ["Павлодар", 76.95, 52.29], ["Өскемен", 82.61, 49.95], ["Семей", 80.23, 50.41], ["Қарағанды", 73.1, 49.8], ["Тараз", 71.37, 42.9],
  ["Қызылорда", 65.5, 44.85], ["Түркістан", 68.25, 43.3], ["Қонаев", 77.07, 43.87], ["Талдықорған", 78.37, 45.02], ["Жезқазған", 67.71, 47.8], ["Көкшетау", 69.39, 53.28],
];

/* ───────────── Достық код ───────────── */

const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** Досқа арналған алты таңбалы код. 0/O мен 1/I шатаспауы үшін олар жоқ. */
export const inviteCode = (rand: () => number) => Array.from({ length: 6 }, () => ABC[Math.floor(rand() * 32)]).join("");
export const cleanCode = (x: string) => x.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 6);

/** Матч id-інен шығатын тұрақты сан: тесттер мен демо бір нәтиже береді. */
export const seedOf = (id: string) => String(hash(id));
