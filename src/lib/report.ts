/**
 * Әкімші мен менеджердің есептері. Таза модуль: түрлер, атаулар, пайыз және CSV.
 * Телефон — тек расталған және қоңырауға келісімі күшінде тұрған оқушыдікі. Аналитикада аты-жөні де, телефон да жоқ.
 */
import type { ConsentBy } from "./consent";
import type { LeadFrom, LeadStatus, Verdict } from "./course";
import type { DeviceInfo } from "./device";
import type { Review } from "./weekly";

/** Телефон неге көрінбейді: нөмірі расталмаған не қоңырауға келісімі жоқ. */
export type PhoneWhy = "none" | "consent" | null;
export interface Contact { phone: string | null; why: PhoneWhy; by: ConsentBy | null; guardian: string | null }
export const PHONE_WHY: Record<Exclude<PhoneWhy, null>, string> = { none: "Расталған нөмірі жоқ", consent: "Келісім белгісін әлі қоймаған" };

export interface StudentRow {
  id: string; name: string | null; nick: string; grade: string; createdAt: number;
  source: string; lastAt: number | null;
  /** Бетін ашқан сабақ саны; орташа көру пайызы (null — дерек жоқ); аяқтаған сабақ саны */
  opened: number; watch: number | null; done: number;
  /** Сабақ тапсырмаларының бірінші әрекеттегі ұпайы */
  got: number; max: number;
  xp: number; ubt: { got: number; max: number } | null; certs: number;
  /** Осы аптадағы AI қалдығы */
  ai: { left: number; max: number };
  /** Менеджердің белгісі */
  status: LeadStatus; verdict: Verdict | null;
  /** Видеосабақтар мен ойындар ашық па */
  access: boolean;
}

/* ───────────── Видеосабақ есебі ───────────── */

export const WATCH_STATES = { none: "Әлі ашпаған", opened: "Бетін ашты", started: "Көруді бастады", half: "Жартылай көрді", done: "Аяқтады" } as const;
export type WatchState = keyof typeof WATCH_STATES;
export interface Watch {
  state: WatchState;
  /** Әр сатының уақыты бөлек. null — ол саты әлі болмаған не бұрын дерегі жиналмаған */
  opened: number | null; started: number | null; half: number | null; done: number | null; last: number | null;
  /** Қайталанбай ойналған секундтар бойынша. null — «Дерек жоқ» */
  pct: number | null;
}
export interface LessonRef { id: string; group: string; no: number; title: string }
export interface WatchRow extends Watch { userId: string; name: string | null; nick: string; grade: string; got: number | null; max: number | null }
export interface WatchReport { lessons: LessonRef[]; lesson: string | null; rows: WatchRow[]; counts: Record<WatchState, number> }

/** Күй ең соңғы жеткен сатыға тең. Жартылай — видеоның кемі 50%-ы, аяқтады — 90%-ы. */
export function watchState(x: Omit<Watch, "state">, done: boolean): WatchState {
  if (done || x.done !== null) return "done";
  if (x.half !== null || (x.pct ?? 0) >= 50) return "half";
  if (x.started !== null || (x.pct ?? 0) > 0) return "started";
  return x.opened !== null ? "opened" : "none";
}

/* ───────────── Оқушы карточкасы ───────────── */

export type TimelineKind = "account" | "video" | "tasks" | "ubt" | "lead" | "consent";
export interface TimelineItem { at: number; kind: TimelineKind; title: string; text: string }
export interface StudentDetail {
  row: StudentRow; region: string | null; contact: Contact;
  lessons: (LessonRef & Watch & { got: number | null; max: number | null })[];
  ubt: { id: string; title: string; no: number; at: number; got: number | null; max: number | null; review: Review; cert: string | null }[];
  lead: string | null; timeline: TimelineItem[];
}

/* ───────────── Сертификаттар ───────────── */

export interface CertAdminRow {
  code: string; at: number; title: string; week: string | null; got: number; max: number; ms: number; review: Review;
  /** Аты-жөні расталған әрі тексерістен өткен: PDF-ін ашуға болады */
  ready: boolean;
  userId: string; name: string | null; nick: string; grade: string; contact: Contact; lead: string | null;
}

/** Видеокурсты аяқтау сертификаты: name бос болса, оқушы аты-жөнін әлі растамаған, PDF те жоқ. */
export interface CourseCertRow { code: string; at: number; course: string; lessons: number; got: number; max: number; name: string | null; userId: string; full: string | null; nick: string; grade: string; contact: Contact }

/* ───────────── Тіркелгендер ───────────── */

/** Тіркелген бір оқушы. nick бос болса, оқушы рейтингтегі автоматты атын өзгертпеген. */
export interface LeadRow {
  id: string; userId: string; name: string | null; nick: string | null; grade: string; registeredAt: number; lastAt: number | null;
  /** status — қоңырау шалынды ма, verdict — сөйлескеннен кейінгі түсініктеме */
  status: LeadStatus; verdict: Verdict | null;
  updatedAt: number; source: string;
  /** Жарамды сертификаттарының саны мен үздік нәтижесі */
  certs: { n: number; got: number; max: number } | null;
  /** Видеосабақтар мен ойындар қашан ашылды. null — менеджер рұқсат бермеген не рұқсат жабылған */
  access: number | null;
  /** Қазір қай құрылғыда ашық, соңғы 30 күнде неше құрылғыдан кірген. null — бұл ереже қосылғалы әлі кірмеген */
  device: DeviceInfo | null;
  /** Оқушының видео үстіндегі жеке коды: жазып алынған көшірменің иесі осымен табылады */
  mark: string;
  managerId: string | null; manager: string | null; note: string; callbackAt: number | null; calledAt: number | null;
  contact: Contact;
}
export interface LeadEvent { at: number; kind: string; page: string | null; ref: string | null; source: string | null; detail: string | null; by: string | null }
export interface LeadDetail { row: LeadRow; events: LeadEvent[]; managers: { id: string; name: string }[] }
export const LEAD_EVENT: Record<string, string> = {
  apply: "Курсқа қосылу батырмасын басты", consent: "Хабарласуға келісім берді", withdraw: "Келісімін қайтарып алды", status: "Қоңырау күйі өзгерді", verdict: "Түсініктеме таңдалды", note: "Жазба қосылды", callback: "Кейін хабарласу уақыты", assign: "Менеджер тағайындалды", call: "Нөмірін ашты", access: "Сабақтар мен ойындарға рұқсат",
};

/* ───────────── Аналитика ───────────── */

export interface Filters { from: string; to: string; grade: string | null; course: string | null; lesson: string | null; week: string | null; source: string | null; manager: string | null }
export type StepKey = "registered" | "started" | "finished" | "tasks" | "applied" | "enrolled";
export const STEP_TITLE: Record<StepKey, string> = { registered: "Тіркелді", started: "Видео бастады", finished: "Видеоны аяқтады", tasks: "Тапсырма орындады", applied: "Курсқа қосылу батырмасын басты", enrolled: "Курсты алды" };
export interface Analytics {
  filters: Filters; total: number;
  /** Кезеңде тіркелгендердің ішінде: курсқа қосылу батырмасын басқандар мен менеджер «Алды» деп белгілегендер */
  applied: number; enrolled: number;
  /** Әр сатыда алдыңғы сатылардың бәрінен өткендер ғана */
  funnel: { key: StepKey; n: number }[];
  /** Батырма қай бетте басылды: бір оқушы бір жерден бір рет саналады. direct — алдыңғы сатыларды түгел өтпей, тікелей келгендер */
  from: { key: LeadFrom; n: number; direct: number }[];
  sources: { key: string; name: string; n: number; applied: number; enrolled: number }[];
  lessons: { id: string; title: string; opened: number; started: number; finished: number; watch: number | null }[];
  options: { courses: { id: string; title: string }[]; lessons: { id: string; title: string }[]; weeks: { id: string; title: string }[]; sources: { key: string; name: string }[]; managers: { id: string; name: string }[] };
}
/** Алдыңғы сан нөл болса, пайыз жоқ: «Дерек жоқ» деп көрсетіледі. */
export const rate = (n: number, of: number): number | null => (of > 0 ? Math.round((n * 1000) / of) / 10 : null);
export const rateText = (n: number, of: number) => { const r = rate(n, of); return r === null ? "Дерек жоқ" : `${String(r).replace(".", ",")}%`; };

/** Excel ашатын CSV: BOM мен нүктелі үтір. = + - @ таңбасынан басталған мәтін формула болып кетпесін. */
export function toCsv(head: string[], rows: (string | number | null)[][]) {
  const cell = (x: string | number | null) => {
    const s = x === null ? "" : typeof x === "string" && /^[=+\-@\t\r]/.test(x) ? `'${x}` : String(x);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n")}`;
}
