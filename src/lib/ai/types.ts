/** HiSi AI: клиент пен серверге ортақ түрлер мен атаулар. Мұнда құпия да, серверлік код та жоқ. */
import { ofThem } from "../kz";

/**
 * Іздеу режимі: кітаптан ғана, интернеттен ғана, әлде екеуі де (алдымен кітап) — бұларға HiSi AI жауап жазады.
 * find — тегін іздеу: кітаптан керек беттер мен үзінділер табылады, Claude шақырылмайды (ақы төленбейді). Оқушының апталық есебіне кіреді.
 */
export const MODES = ["auto", "books", "web", "find"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_LABEL: Record<Mode, string> = { auto: "Автоматты", books: "Кітаптан", web: "Интернеттен", find: "Тегін іздеу" };
export const MODE_HINT: Record<Mode, string> = {
  auto: "Алдымен кітаптардан, керек болса интернеттен іздейді және айырмашылығын көрсетеді",
  books: "HiSi AI жауапты тек оқулықтардан тауып, түсіндіріп береді және кітаптың бетін көрсетеді",
  web: "Сенімді сайттардан іздейді, әр фактіге сілтеме береді",
  find: "Кітаптан керек беттер мен үзінділерді табады. Жауапты ИИ жазбайды",
};
/** Режимге HiSi AI (Claude) керек пе. */
export const needsAi = (m: Mode) => m !== "find";

export const FIND_NONE_TEXT = "Кітаптардан бұл сұраққа сай үзінді табылмады. Сұрақты басқаша жазып көр: есімді, жылды не оқиғаны нақтырақ көрсет.";

/** Жауап түрі. */
export const STYLES = ["short", "full", "simple", "ubt", "research"] as const;
export type Style = (typeof STYLES)[number];
export const STYLE_LABEL: Record<Style, string> = { short: "Қысқаша", full: "Толық", simple: "Қарапайым тілмен", ubt: "ҰБТ режимі", research: "Зерттеу" };

/** Жауап дайындалып жатқанда көрсетілетін кезеңдер. Әрқайсысы сол қадам шынымен орындалып жатқанда ғана шығады. */
export const STAGES = ["analyze", "books", "web", "compare", "write"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  analyze: "Сұрағыңды талдап жатырмын...",
  books: "Кітаптардан іздеп жатырмын...",
  web: "Интернеттен ақпарат іздеп жатырмын...",
  compare: "Дереккөздерді салыстырып жатырмын...",
  write: "Жауап дайындап жатырмын...",
};

export const NO_BOOK_TEXT = "Бұл сұраққа HiSi кітапханасындағы оқулықтардан нақты жауап табылмады. Сұрақты басқаша жазып көр: есімді, жылды не оқиғаны нақтырақ көрсет.";

/** Модель [[OFF_TOPIC]] деп қайтарғанда (тарихқа қатысы жоқ, мағынасыз не 18+ сұрақ) оқушыға көрсетілетін мәтін. */
export const OFF_TOPIC_TEXT = "HiSi AI тек тарих, қоғамтану және ҰБТ бойынша сұрақтарға жауап береді. Сұрағыңды осы тақырыпта қойып көр.";

/** Жауаптағы дереккөз. n — мәтіндегі [n] белгісі. */
export type Source =
  | { n: number; kind: "book"; docId: string; title: string; grade: string; page: number; label: string | null; heading: string | null; quote: string }
  | { n: number; kind: "web"; url: string; title: string; domain: string; age: string | null; quote: string; trusted: boolean };

/** Мәтін ішіндегі сілтеме белгісі: ⟦1⟧. Markdown-да кездеспейтін таңба, сондықтан ешнәрсемен шатаспайды. */
export const CITE_RE = /⟦(\d{1,3})⟧/g;
export const cite = (n: number) => `⟦${n}⟧`;

/** Сервер ағынмен жіберетін оқиғалар (бір жолға бір JSON). */
export type ChatEvent =
  | { t: "start"; conversationId: string; messageId: string; title: string }
  | { t: "stage"; s: Stage }
  | { t: "text"; v: string }
  | { t: "source"; src: Source }
  | { t: "nobook" }
  | { t: "done"; messageId: string; status: MsgStatus; ms: number }
  | { t: "error"; error: string };

export type MsgStatus = "done" | "stopped" | "error" | "nobook" | "refusal";

export interface Attach { kind: "image" | "pdf" | "quote"; name: string; docId?: string; page?: number }

export interface Msg {
  id: string;
  role: "user" | "assistant";
  text: string;
  mode: Mode;
  style: Style;
  status: MsgStatus;
  sources: Source[];
  attach: Attach[];
  at: number;
  ms: number | null;
  /** Оқушының бағасы: 1 не -1. */
  vote: number | null;
}

export interface ConvItem { id: string; title: string; pinned: boolean; at: number; scope: string[] }

/** Құжат күйі. */
export const DOC_STATUS = ["uploading", "ocr", "indexing", "ready", "error"] as const;
export type DocStatus = (typeof DOC_STATUS)[number];
export const DOC_STATUS_LABEL: Record<DocStatus, string> = { uploading: "Жүктелуде", ocr: "Мәтін танылуда", indexing: "Индекстелуде", ready: "Дайын", error: "Қате" };

export interface DocItem {
  id: string;
  title: string;
  author: string;
  publisher: string;
  year: number | null;
  grade: string;
  subject: string;
  lang: string;
  status: DocStatus;
  error: string | null;
  enabled: boolean;
  pages: number;
  ocrPages: number;
  chunks: number;
  /** Түпнұсқа PDF серверде сақталған ба. Сақталмаса, қарау терезесі мәтінмен ашылады. */
  hasFile: boolean;
  hasCover: boolean;
  mine: boolean;
  at: number;
  /** Тек әкімшіге: беттердің көбінде мәтін бірдей (мысалы, тек су белгісі) — кітаптың өз мәтіні оқылмаған. */
  sameText?: boolean;
}

/** Беттің баспа нөмірі мен тақырыбы (қарау терезесіне). */
export interface PageMeta { n: number; label: string | null; heading: string | null }

export const NOTE_KINDS = ["answer", "quote", "note"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export interface Note { id: string; kind: NoteKind; title: string; body: string; sources: Source[]; docId: string | null; page: number | null; at: number; updated: number }

export interface Bookmark { docId: string; page: number; note: string; at: number }

/* ───────────── Тест ───────────── */

export const QUIZ_COUNTS = [5, 10, 15, 20, 40] as const;
export const LEVELS = ["easy", "medium", "hard"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { easy: "Оңай", medium: "Орташа", hard: "Қиын" };
export const QUIZ_SOURCES = ["book", "web", "all"] as const;
export type QuizSource = (typeof QUIZ_SOURCES)[number];
export const QUIZ_SOURCE_LABEL: Record<QuizSource, string> = { book: "Кітап", web: "Интернет", all: "Барлығы" };

export type QuizRef =
  | { kind: "book"; docId: string; title: string; page: number; label: string | null; heading: string | null }
  | { kind: "web"; url: string; title: string; domain: string };

/** Тапсырылмаған тест: дұрыс жауаптар клиентке берілмейді. */
export interface QuizView {
  id: string;
  topic: string;
  level: Level;
  source: QuizSource;
  questions: { q: string; options: string[] }[];
  at: number;
  conversationId: string | null;
  result: QuizResult | null;
}

export interface QuizResult {
  score: number;
  total: number;
  percent: number;
  xp: number;
  items: { q: string; options: string[]; answer: number; chosen: number; ok: boolean; explain: string; ref: QuizRef | null }[];
  /** Қайталауға кеңес: қате кеткен тақырыптар. */
  revise: string[];
  at: number;
}

export interface QuizItem { id: string; topic: string; level: Level; total: number; score: number | null; at: number; conversationId: string | null }

/** Сервердің күйі: кілт қойылған ба, не қосулы. */
export interface AiStatus {
  ready: boolean;
  web: boolean;
  books: boolean;
  bookCount: number;
  storage: "blob" | "disk" | "none";
  left: number;
  quizLeft: number;
  /** Курсқа қосылмаған оқушының апталық хабарлары: қалғаны, барлығы, жаңаратын сәті (дүйсенбі 00:00, Алматы). null — апталық шек жоқ. */
  week: { left: number; max: number; next: number } | null;
  limit: number;
}

/** «Осы аптада 5 сұрақтың 2-еуі қалды.» */
export const weekNote = (w: { left: number; max: number }) => (w.left >= w.max ? `Осы аптада ${w.max} сұрақ қоя аласың.` : w.left <= 0 ? `Осы аптадағы ${w.max} сұрағыңды пайдаландың.` : `Осы аптада ${w.max} сұрақтың ${ofThem(w.left)} қалды.`);
export const weekOver = (max: number) => ({ title: `Осы аптадағы ${max} сұрағыңды пайдаландың`, text: `Дүйсенбіде тағы ${max} сұрақ қоя аласың.` });

/** Әкімші баптаулары (settings кестесіндегі «ai» кілті). */
export interface AiSettings {
  web: boolean;
  books: boolean;
  /** Оқушының бір күндегі ИИ сұрауларының саны: сұрақ пен тест бірге есептеледі (тегін іздеу кірмейді). */
  daily: number;
  /** Осы сұраулардың ішінде тест ең көбі нешеу болады. */
  quizDaily: number;
  /** Барлық оқушыға ортақ күндік шығын шегі, АҚШ доллары. */
  budget: number;
  trusted: string[];
  /** Интернеттен тек сенімді сайттардан іздеу. */
  onlyTrusted: boolean;
}

export const DEFAULT_TRUSTED = ["e-history.kz", "history-state.kz", "gov.kz", "adilet.zan.kz", "testcenter.kz", "britannica.com", "unesco.org", "whc.unesco.org", "kaznu.kz", "elibrary.kz", "cyberleninka.ru"];

/** Сайт иесінің шешімі (2026-12-20): HiSi AI тек кітаптан жауап береді, оқушыға күніне 10 сұрау. */
export const DEFAULT_AI_SETTINGS: AiSettings = { web: false, books: true, daily: 10, quizDaily: 5, budget: 10, trusted: DEFAULT_TRUSTED, onlyTrusted: false };

/** Сайттың басты домені: www. алынады. */
export const domainOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
/** Домен сенімді тізімде ме: дәл өзі не оның ішкі домені. */
export const isTrusted = (domain: string, list: string[]) => list.some((d) => domain === d || domain.endsWith(`.${d}`));
