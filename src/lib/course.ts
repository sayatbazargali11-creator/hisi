/**
 * HISTORICA курсына шақыру, WhatsApp пен Telegram сілтемелері және менеджердің белгілері. Таза модуль: сервер де, экран да осыны қолданады.
 * Доступы жоқ оқушыға курсты алатын Telegram батырмасы, доступы ашылған оқушыға сабақ бетінде менеджердің WhatsApp батырмасы шығады.
 * Видеосабақтар мен ойындар курс алған оқушыға ғана ашылады: рұқсатты менеджер береді. Тіркелу мен «Тегін диагностика» бәріне ашық.
 * Ұсыныстың мәтіні мен AI шегін әкімші «Курс» бөлімінде өзгертеді, мұндағысы — бастапқы мәні.
 */
import { z } from "zod";
import { CALL, type CallState } from "./consent";
import { toPhone } from "./phone";
import { sourceSchema } from "./source";

/** Қазіргі жалғыз курс. Топтар мен құқықтар осы id-ге байланған, басқа курс қосылса, courses кестесіне жол қосылады. */
export const COURSE = "historica";
/** Рұқсаты жоқ оқушының сұрауына сервердің жауабы. */
export const MEMBER_ONLY = "Видеосабақтар мен ойындар менеджер рұқсат берген соң ашылады.";

/** WhatsApp-тың өз мекенжайлары ғана: басқа сайттың сілтемесі «WhatsApp-қа жазу» батырмасына қойылмайды. */
const WA_HOSTS = ["wa.me", "api.whatsapp.com", "chat.whatsapp.com", "whatsapp.com", "www.whatsapp.com", "wa.link"];
/** Әкімші нөмір де, дайын сілтеме де қоя алады. Нөмір 77XXXXXXXXX, сілтеме https түрінде сақталады, жарамсызы — null. */
export function toWhatsapp(raw: string): string | null {
  const x = raw.trim(), phone = toPhone(x);
  if (!x || phone) return phone ?? "";
  try {
    const u = new URL(/^https?:\/\//i.test(x) ? x.replace(/^http:/i, "https:") : `https://${x}`);
    if (!WA_HOSTS.includes(u.hostname) || u.port || u.username || (u.pathname === "/" && !u.search)) return null;
    if (u.hostname === "wa.me") u.pathname = u.pathname.replace(/^\/(\+|%2B)/i, "/");
    u.hash = "";
    return u.href;
  } catch { return null; }
}

export const offerSchema = z.object({
  title: z.string().trim().min(3, "Ұсыныстың тақырыбын жаз.").max(80),
  text: z.string().trim().min(3, "Ұсыныстың мәтінін жаз.").max(400),
  /** Менеджердің WhatsApp-ы: доступы ашылған оқушыға сабақ бетінде шығады. Telegram-да сатып алу мүмкін болмаса, доступы жоқ оқушыға да осы көрсетіледі. */
  whatsapp: z.string().trim().max(2000, "WhatsApp сілтемесі тым ұзын.").transform((x, ctx) => toWhatsapp(x) ?? (ctx.addIssue({ code: "custom", message: "WhatsApp сілтемесін https://wa.me/77071234567 түрінде не нөмірді +7 707 123 45 67 түрінде жаз." }), z.NEVER)),
  /** Курсты сатып алатын басқа чат не арна. Бос болса, батырма HiSi ботына апарады. «+» белгісінен басталатыны — жабық арнаның шақыру сілтемесі. */
  telegram: z.string().trim().transform((x) => x.replace(/^(https?:\/\/)?t\.me\//, "").replace(/^@/, "")).pipe(z.string().regex(/^$|^[A-Za-z][A-Za-z0-9_]{4,31}$|^\+[\w-]{10,40}$/, "Telegram мекенжайын @hisi_arna не https://t.me/hisi_arna түрінде жаз.")),
  /** Оқушының HiSi AI-ға бір күнтізбелік аптада жіберетін хабары */
  aiWeekly: z.number().int().min(0).max(200),
});
export type Offer = z.infer<typeof offerSchema>;

export const DEFAULT_OFFER: Offer = {
  title: "HISTORICA курсына қосыл",
  text: "Тарихқа жүйелі дайындалғың келсе, менеджерге жаз: курс туралы толық айтып береді.",
  whatsapp: "", telegram: "", aiWeekly: 5,
};

/** Батырма Telegram-ға апарғанда шығатын мәтін. Әкімші мәтінді өзі өзгертсе, соныкі қалады. */
export const BUY_TEXT = "Telegram-ға өтіп, төлеміңді жасайсың да, чегін жібересің. Менеджер оны тексерген соң, видеосабақтар, жаттығулар мен материалдар ашылады.";

/** Курсты сатып алатын жер. price мен until тек HiSi ботының өз сатуында болады. */
export interface Buy { href: string; price: number | null; until: string | null }

/* ───────────── Курсқа қосылу ───────────── */

/** Курсқа қосылу батырмасы қай бетте басылды. Аналитикада әр бет бөлек саналады. */
export const LEAD_FROM = { home: "Басты бет", lesson: "Видеосабақ", tasks: "Тапсырма нәтижесі", ai: "HiSi AI", ubt: "Апталық ҰБТ сынағы", materials: "Материалдар", game: "Ойындар", profile: "Профиль" } as const;
export type LeadFrom = keyof typeof LEAD_FROM;
const FROM = Object.keys(LEAD_FROM) as [LeadFrom, ...LeadFrom[]];

/** Бұрынғы өтінімдерде оқушы таңдаған уақыт. 2026-12-24 бастап сұралмайды, менеджерге ескі жазбада ғана көрінеді. */
export const PREFER = { any: "Кез келген уақыт", morning: "09:00–12:00", day: "12:00–17:00", evening: "17:00–20:00" } as const;
export type Prefer = keyof typeof PREFER;
/** Нақты уақыт таңдалған ескі өтінім болмаса, null. */
export const preferText = (x: string | null | undefined) => (x && x !== "any" ? PREFER[x as Prefer] ?? null : null);

/** Менеджердің екі белгісі бар: қоңырау күйі мен сөйлескеннен кейінгі түсініктемесі. */
export const LEAD_STATUS = { new: "Қоңырау шалынбады", contacted: "Қоңырау шалынды" } as const;
export type LeadStatus = keyof typeof LEAD_STATUS;
export const LEAD_STATUSES = Object.keys(LEAD_STATUS) as [LeadStatus, ...LeadStatus[]];
export const VERDICT = { thinking: "Ойлану үстінде", maybe: "Алуы мүмкін", bought: "Алды", has: "Курсы бар", other: "Басқа" } as const;
export type Verdict = keyof typeof VERDICT;
export const VERDICTS = Object.keys(VERDICT) as [Verdict, ...Verdict[]];


export const applySchema = z.object({
  /** Бетке бір белгі: батырма қайта басылса да, бір рет саналады */
  key: z.uuid(),
  courseId: z.string().regex(/^[a-z0-9-]{2,40}$/).default(COURSE),
  from: z.enum(FROM),
  /** Сабақтың не сынақтың id-і, ойынның түрі */
  ref: z.string().regex(/^[a-z0-9-]{1,40}$/i).nullish(),
  /** Бұрын ашылып қалған беттегі өтінім терезесінен келеді */
  call: z.literal(CALL.v, "Келісім мәтіні жаңарды. Бетті жаңартып, қайталап көр.").nullish(),
  source: sourceSchema.nullish(),
});
export type ApplyInput = z.input<typeof applySchema>;

export interface CourseState {
  /** Мұғалім, менеджер не әкімші */
  staff: boolean;
  /** Курсқа шақыру көрсетіледі: қызметкерге және сабақтары ашылған оқушыға шықпайды */
  invite: boolean;
  course: { id: string; title: string };
  offer: Offer;
  /** Доступы жоқ оқушыға ғана келеді. null болса, шақыру WhatsApp-қа апарады */
  buy: Buy | null;
  /** Батырма алғаш басылған уақыт. Бұл мен me қазір экранда жоқ, бұрын ашылып қалған беттер үшін тұр */
  lead: { at: number } | null;
  me: { name: string | null; phone: string | null };
  call: CallState;
  /** Саясаттың жаңа нұсқасына келісім сұралады (бұрын тіркелген оқушы) */
  policy: boolean;
}

/** Менеджердің WhatsApp-ына апаратын сілтеме, хаттың басы дайын тұрады. Әкімші сілтемеге өз мәтінін қосса не ол топтың сілтемесі болса, өзгермейді. */
export function whatsappLink(to: string, text: string): string | null {
  const q = `text=${encodeURIComponent(text)}`;
  if (!to) return null;
  if (/^\d+$/.test(to)) return `https://wa.me/${to}?${q}`;
  const u = new URL(to);
  const direct = u.hostname === "wa.me" ? /^\/\d+\/?$/.test(u.pathname) : u.hostname === "api.whatsapp.com" && u.searchParams.has("phone");
  return direct && !u.searchParams.has("text") ? `${u.href}${u.search ? "&" : "?"}${q}` : u.href;
}

export { endOfDay, nextWeek, weekStart } from "./week";
