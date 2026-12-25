/**
 * «Тарих карточкасы»: 2–5 ойыншы бір әріпке бес санатқа (батыр, қала, киім…) жауап жазады,
 * сосын бір-бірінің жауабына «Дұрыс» не «Жоқ» деп дауыс береді. Ең көп жауабы қабылданған жеңеді.
 * Таза модуль: сервер де, демодағы жаттығу да осыны қолданады, сондықтан ереже екі жақта бірдей.
 */
import { rng, shuffle } from "./engine";

/* ───────────── Баптау ───────────── */

/** Әкімші өзгерте алатын бөлігі. letter — әр раундта кездейсоқ әріп бере ме. */
export interface CardRules { rounds: number; seconds: number; vote: number; letter: boolean }
export const DEFAULT_CARD_RULES: CardRules = { rounds: 3, seconds: 60, vote: 35, letter: true };
export const CARD_LIMITS = { rounds: [1, 5], seconds: [30, 120], vote: [20, 60] } as const;

/** Бір карточкадағы санат саны */
export const FIELDS = 5;
export const ROOM_MAX = 5;
/** Кезекте кемі екі адам болып, ең ұзақ күткені осынша күтсе, бөлме жиналады. Бес адам жиналса, бірден. */
export const GATHER_MS = 15_000;
/** Осы уақытта ешкім табылмаса, бот ұсынылады */
export const CARD_HINT_MS = 20_000;
/** Таныстыру: ойыншылар шығады, карточка таратылады */
export const INTRO_MS = 6_500;
/** Раунд нәтижесі көрсетілетін уақыт */
export const SHOW_MS = 7_000;
/** Уақыт біткенде желіде келе жатқан жауап осы аралықта қабылданады */
export const CARD_GRACE_MS = 1_200;
export const MAX_LEN = 32;
/** Қабылданған бір жауап */
export const POINTS = 10;
/** XP: қабылданған әр жауапқа, жеңіске, тең ойынға. Бір күнде бұл ойыннан осыдан артық XP жиналмайды. */
export const CARD_XP = { answer: 2, win: 20, draw: 10, day: 150 } as const;
export const CARD_XP_REASON = "Тарих карточкасы";

/* ───────────── Санаттар ───────────── */

/**
 * words — бот жауап беру және жаттығуда тексеру үшін ғана: бұл тізімде жоқ жауапты ойыншылардың дауысы шешеді.
 * Тізімде тек белгілі тарихи тұлғалар мен атаулар бар, бірақ ол мұғалімнің тексеруін күтеді.
 */
export interface Category { id: string; title: string; hint: string; words: string[] }
const W = (s: string) => s.split("|");
export const CATEGORIES: Category[] = [
  { id: "batyr", title: "Батырдың аты", hint: "Малайсары", words: W("Ағыбай|Ақтамберді|Алпамыс|Әлия|Бөгенбай|Бөкенбай|Бауыржан|Есет|Едіге|Жәнібек|Жанқожа|Жалаңтөс|Исатай|Қабанбай|Қарасай|Қобыланды|Қамбар|Малайсары|Махамбет|Мәншүк|Наурызбай|Нұркен|Олжабай|Райымбек|Рақымжан|Сырым|Талғат|Тарғын") },
  { id: "khan", title: "Хан не би", hint: "Абылай", words: W("Абылай|Әбілқайыр|Әбілмәмбет|Әйтеке|Бұрындық|Бөкей|Барақ|Есім|Жәнібек|Жәңгір|Керей|Кенесары|Қасым|Қазыбек|Майқы|Нұралы|Тәуекел|Тәуке|Төле|Тоқтамыс|Хақназар|Шығай") },
  { id: "city", title: "Қала", hint: "Астана", words: W("Астана|Алматы|Ақтөбе|Атырау|Ақтау|Аягөз|Арқалық|Ақсу|Балқаш|Байқоңыр|Екібастұз|Есік|Ембі|Жезқазған|Жаркент|Жетісай|Жаңаөзен|Қарағанды|Қостанай|Қызылорда|Қонаев|Қаскелең|Көкшетау|Кентау|Орал|Өскемен|Отырар|Петропавл|Павлодар|Риддер|Семей|Сарыағаш|Сайрам|Сығанақ|Сәтбаев|Тараз|Талдықорған|Түркістан|Текелі|Теміртау|Талғар|Шымкент|Шу|Шардара|Шахтинск") },
  { id: "cloth", title: "Киім", hint: "Шапан", words: W("Айыр қалпақ|Бөрік|Бешпент|Белбеу|Жарғақ|Желек|Жейде|Етік|Қалпақ|Қамзол|Кимешек|Көйлек|Күпі|Кебіс|Мәсі|Орамал|Сәукеле|Тымақ|Тақия|Тон|Шапан|Шалбар|Шекпен|Шәлі") },
  { id: "water", title: "Өзен не көл", hint: "Ертіс", words: W("Арал|Алакөл|Арыс|Аягөз|Балқаш|Бұқтырма|Бурабай|Ертіс|Есіл|Жайық|Жем|Іле|Қаратал|Қапшағай|Қорғалжын|Көксу|Каспий|Лепсі|Нұра|Ойыл|Сырдария|Сасықкөл|Сарысу|Тобыл|Талас|Тентек|Шу|Үлбі") },
  { id: "food", title: "Ұлттық тағам", hint: "Бауырсақ", words: W("Айран|Бешбармақ|Бауырсақ|Боза|Жент|Жал|Жая|Қуырдақ|Қымыз|Құрт|Қазы|Қарта|Қаймақ|Құймақ|Көже|Манты|Майсөк|Наурыз көже|Сірне|Сорпа|Сүзбе|Талқан|Тоқаш|Шұбат|Шалап|Шелпек|Ірімшік") },
  { id: "poet", title: "Ақын не жазушы", hint: "Абай", words: W("Абай|Ахмет|Асан Қайғы|Ақан сері|Әуезов|Бұқар жырау|Бейімбет|Біржан сал|Дулат|Жамбыл|Жүсіпбек|Жұбан|Қасым|Мұхтар|Мағжан|Махамбет|Міржақып|Мұқағали|Ғабит|Сұлтанмахмұт|Сәкен|Сабит|Төлеген|Шәкәрім|Шортанбай|Ыбырай|Олжас") },
  { id: "music", title: "Музыкалық аспап", hint: "Домбыра", words: W("Асатаяқ|Домбыра|Дауылпаз|Даңғыра|Дабыл|Жетіген|Қобыз|Қыл қобыз|Қамыс сырнай|Керней|Сыбызғы|Сазсырнай|Шаңқобыз|Шертер") },
  { id: "game", title: "Ұлттық ойын", hint: "Көкпар", words: W("Асық|Аударыспақ|Алтыбақан|Ақсүйек|Бәйге|Бес тас|Жамбы ату|Қыз қуу|Қазақ күресі|Көкпар|Күрес|Орамал тастау|Сақина салу|Соқыр теке|Тоғызқұмалақ|Теңге алу") },
  { id: "state", title: "Ел не мемлекет", hint: "Қазақ хандығы", words: W("Алтын Орда|Ақ Орда|Ауғанстан|Армения|Әзербайжан|Аргентина|Австралия|Бразилия|Беларусь|Болгария|Германия|Грекия|Дания|Египет|Жапония|Жоңғар хандығы|Иран|Испания|Италия|Қазақ хандығы|Қытай|Қырғызстан|Қарахан мемлекеті|Қимақ қағанаты|Корея|Канада|Куба|Моңғолия|Мысыр|Мексика|Моғолстан|Ноғай Ордасы|Норвегия|Өзбекстан|Польша|Пәкістан|Ресей|Рим|Сирия|Сербия|Түркия|Тәжікстан|Түрікменстан|Түрік қағанаты|Түргеш қағанаты|Үндістан|Үйсін|Франция|Швеция|Швейцария") },
  { id: "home", title: "Киіз үй заты", hint: "Шаңырақ", words: W("Адалбақан|Ала қап|Бесік|Босаға|Бақан|Жүкаяқ|Жастық|Қазан|Құман|Қобдиша|Қамшы|Қоржын|Кереге|Кебеже|Келі|Көрпе|Кілем|Мосы|Ошақ|Ожау|Сандық|Сырмақ|Сапты аяқ|Түндік|Текемет|Тостаған|Торсық|Табақ|Тұскиіз|Уық|Шаңырақ|Шелек|Шыны аяқ|Ыдыс") },
];
export const categoryOf = (id: string) => CATEGORIES.find((c) => c.id === id);

/* ───────────── Әріп пен мәтін ───────────── */

/** Қазақ әрпі орыс пернетақтасындағы жұбымен бірдей саналады: телефонда қазақ әрпі болмаса да жазуға болады. */
const FOLD: Record<string, string> = { ә: "а", ғ: "г", қ: "к", ң: "н", ө: "о", ұ: "у", ү: "у", һ: "х", і: "и", ё: "е", й: "и" };
export const LETTERS = [
  { key: "а", show: "А/Ә" }, { key: "б", show: "Б" }, { key: "д", show: "Д" }, { key: "е", show: "Е" }, { key: "ж", show: "Ж" }, { key: "к", show: "Қ/К" },
  { key: "м", show: "М" }, { key: "н", show: "Н" }, { key: "о", show: "О/Ө" }, { key: "с", show: "С" }, { key: "т", show: "Т" }, { key: "ш", show: "Ш" },
] as const;

/** Ойыншы жазған мәтін: тек әріп, бос орын, сызықша, дәйекше; ұзындығы шектеулі. */
export function cleanText(s: string): string {
  return s.normalize("NFC").replace(/[^\p{L}\s'’-]/gu, "").replace(/\s+/g, " ").trim().slice(0, MAX_LEN).trim();
}

/** Салыстыруға арналған пішін: кіші әріп, қазақ әрпі жұбына айналады, сызықша бос орын болады. */
export function fold(s: string): string {
  return cleanText(s).toLowerCase().replace(/[әғқңөұүһіёй]/g, (c) => FOLD[c]).replace(/[-'’]/g, " ").replace(/[^a-zа-я ]/g, "").replace(/\s+/g, " ").trim();
}

const BAD_ANY = ["хуй", "хуе", "хуя", "пизд", "ебан", "ебат", "ебал", "мудак", "пидор", "пидар", "гандон", "шлюх", "залуп", "котак"];
const BAD_START = ["бля", "сука", "сик", "ебл", "дроч", "амынд"];
/** Әдепсіз сөз: ондай жауап басқаларға көрсетілмейді және қабылданбайды. */
export function rude(s: string): boolean {
  const f = fold(s);
  if (BAD_ANY.some((w) => f.includes(w))) return true;
  return f.split(" ").some((w) => BAD_START.some((b) => w.startsWith(b)));
}

export type AnswerStatus = "ok" | "empty" | "letter" | "rude";
/** Автоматты тексеру: бос емес, әдепті, әріпке сай. Мағынасын ойыншылар шешеді. */
export function checkAnswer(text: string, key: string | null): AnswerStatus {
  const t = cleanText(text);
  if (!t) return "empty";
  if (rude(t)) return "rude";
  if (key && !fold(t).startsWith(key)) return "letter";
  return "ok";
}

/** Жауап сөздікте бар ма: «Қабанбай батыр» да, «Кабанбай» да «Қабанбай» болып танылады. */
export function known(catId: string, text: string): boolean {
  const c = categoryOf(catId);
  const f = fold(text);
  if (!c || !f) return false;
  return c.words.some((w) => { const k = fold(w); return f === k || f.startsWith(`${k} `); });
}

/* ───────────── Карточкалар ───────────── */

export interface RoundCard { key: string | null; letter: string | null; cats: string[] }

/** Әр санатта осы әріпке кемі бір белгілі жауап бар ма. */
const feasible = (key: string) => CATEGORIES.filter((c) => c.words.some((w) => fold(w).startsWith(key)));

/** Ойынның барлық карточкасы бөлме ашылғанда бекітіледі: әріптер қайталанбайды, әр санатқа жауап табылады. */
export function dealCards(seed: string, rounds: number, letter: boolean): RoundCard[] {
  const r = rng(`cards${seed}`);
  const letters = shuffle(LETTERS.filter((l) => feasible(l.key).length >= FIELDS), r);
  return Array.from({ length: rounds }, (_, i) => {
    if (!letter) return { key: null, letter: null, cats: shuffle(CATEGORIES, r).slice(0, FIELDS).map((c) => c.id) };
    const l = letters[i % letters.length];
    return { key: l.key, letter: l.show, cats: shuffle(feasible(l.key), r).slice(0, FIELDS).map((c) => c.id) };
  });
}

/* ───────────── Бот ───────────── */

export const CARD_BOT = "Бүркіт-бот";

/** Бот әр санатқа шамамен 65% жағдайда өз сөздігінен жауап жазады. Ол әрдайым бот деп белгіленеді. */
export function botAnswers(seed: string, round: number, card: RoundCard): string[] {
  const r = rng(`cbot${seed}:${round}`);
  return card.cats.map((id) => {
    const words = (categoryOf(id)?.words ?? []).filter((w) => !card.key || fold(w).startsWith(card.key));
    return words.length && r() < 0.65 ? words[Math.floor(r() * words.length)] : "";
  });
}

/** Бот тек өз сөздігіндегі жауапқа «Дұрыс» дейді, білмейтінін ойыншылардың өзіне қалдырады. */
export const botVote = (catId: string, text: string): boolean | null => (known(catId, text) ? true : null);

/* ───────────── Дауыс және нәтиже ───────────── */

/** Басқалардың көпшілігі «Дұрыс» десе, жауап қабылданады. Тең болса не ешкім дауыс бермесе, жауап қабылданады. */
export const accepted = (yes: number, no: number) => yes >= no;

export type CardResult = "win" | "draw" | "loss";
/** Орын: ойыннан шыққандар соңында, ұпайы теңдер бір орынды бөліседі. Жалғыз бірінші — жеңіс, бөліскен бірінші — тең. */
export function placesOf(list: { seat: number; score: number; left: boolean }[]): { seat: number; place: number; result: CardResult }[] {
  const order = [...list].sort((a, b) => Number(a.left) - Number(b.left) || b.score - a.score || a.seat - b.seat);
  const out: { seat: number; place: number; result: CardResult }[] = [];
  order.forEach((p, i) => {
    const prev = order[i - 1];
    const place = prev && prev.score === p.score && prev.left === p.left ? out[i - 1].place : i + 1;
    out.push({ seat: p.seat, place, result: "loss" });
  });
  const top = out.filter((x, i) => x.place === 1 && !order[i].left);
  for (const x of top) x.result = top.length === 1 ? "win" : "draw";
  return out;
}

/* ───────────── Уақыт ───────────── */

export type CardStage = "intro" | "write" | "vote" | "show" | "done";

/** Кезеңнің аяқталу сәті: уақыт біткенде не бәрі «Дайын» басқанда (readyAt — соңғысы басқан сәт). */
export function stageEnd(stage: "write" | "vote" | "show", stageAt: number, r: CardRules, readyAt: number | null): number {
  const limit = stageAt + (stage === "write" ? r.seconds * 1000 : stage === "vote" ? r.vote * 1000 : SHOW_MS);
  return stage !== "show" && readyAt !== null ? Math.max(stageAt, Math.min(limit, readyAt)) : limit;
}

/* ───────────── Ойыншыға көрінетін күй ───────────── */

export type CardKind = "random" | "bot";
export interface CardSeat {
  seat: number; nick: string; bot: boolean; region: string | null; me: boolean;
  score: number; accepted: number; online: boolean; left: boolean; ready: boolean; filled: number;
  place: number | null; result: CardResult | null; xp: number | null;
}
export interface CardCell { seat: number; text: string; status: AnswerStatus; mine: boolean; vote: boolean | null; yes: number | null; no: number | null; accepted: boolean | null }
export interface CardBoard { round: number; letter: string | null; cats: { id: string; title: string }[]; rows: CardCell[][] }
export interface CardView {
  id: string; kind: CardKind; status: "playing" | "done" | "void"; now: number; startAt: number; rules: CardRules;
  round: number; stage: CardStage; stageAt: number; endsAt: number | null;
  card: { key: string | null; letter: string | null; cats: { id: string; title: string; hint: string }[] } | null;
  seats: CardSeat[]; me: number;
  /** Менің осы раундтағы сақталған жауаптарым */
  mine: string[];
  /** Дауыс беру мен нәтиже кезінде: осы раундтың барлық жауабы */
  board: CardBoard | null;
  /** Ойын біткенде: барлық раунд */
  review: CardBoard[] | null;
  voided: string | null; reason: string | null;
}

export const cardTitles = (ids: string[]) => ids.map((id) => { const c = categoryOf(id); return { id, title: c?.title ?? id, hint: c?.hint ?? "" }; });
