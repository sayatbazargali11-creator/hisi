/**
 * Бөлек қосылатын бөлімдер (feature flag). Әкімші «Баптау → Бөлімдер» бетінде әрқайсысын жеке қосып-өшіреді, мәні settings кестесінде тұрады («sections»).
 * Өшірулі бөлімнің сілтемелері жасырылады, беті ашылмайды, API-і де жауап бермейді. Коды мен оқушының тарихы сақталады.
 * Таза модуль: сервер де, экран да осыны қолданады.
 */
import { z } from "zod";

export const SECTIONS = [
  { id: "journey", title: "Саяхат", text: "Дәуірлер картасы мен мәтіндік сабақтар", roots: ["journey", "lesson"] },
  { id: "review", title: "Қайталау", text: "Қателерді аралықпен қайталау кезегі", roots: ["review"] },
  { id: "library", title: "Білім базасы", text: "Тұлғалар, оқиғалар, терминдер. HiSi AI оқулықтарына әсер етпейді", roots: ["library"] },
  { id: "arena", title: "Арена", text: "Бір құрылғыдағы сайыс пен бөлме коды", roots: ["arena"] },
  { id: "games", title: "Басқа ойындар", text: "Уақыт машинасы, Мен кіммін?, Сәйкестендіру, Детектив, Білім сынағы, Дұрыс-бұрыс, Пазл, Boss Level, Күн тапсырмасы", roots: [] },
  { id: "duel", title: "Дуэль", text: "Екі ойыншының онлайн сайысы", roots: ["duel"] },
  { id: "cards", title: "Тарих карточкасы", text: "2–5 ойыншы бірге ойнайтын ойын: бір әріп, бес санат", roots: [] },
  { id: "ai", title: "HiSi AI", text: "Оқушы беті, басты беттегі сұрақ, «Неге?» түсіндірмесі. Кітапханасы басқару панелінде қала береді", roots: ["hisi-ai"] },
  { id: "olympiad", title: "Олимпиада", text: "Олимпиадалар, рейтингі мен дипломы", roots: ["olympiad"] },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];
export type Sections = Record<SectionId, boolean>;

/** Бастапқы мәні: бәрі өшірулі. */
export const SECTIONS_OFF: Sections = { journey: false, review: false, library: false, arena: false, games: false, duel: false, cards: false, ai: false, olympiad: false };
export const sectionsSchema = z.object({ journey: z.boolean(), review: z.boolean(), library: z.boolean(), arena: z.boolean(), games: z.boolean().default(false), duel: z.boolean(), cards: z.boolean().default(false), ai: z.boolean(), olympiad: z.boolean() });

const ROOT = new Map<string, SectionId>(SECTIONS.flatMap((s) => (s.roots as readonly string[]).map((r) => [r, s.id] as const)));

/** «Тарих карточкасы»: мекенжайы /duel-мен басталса да, бөлек бөлім. */
export const isCards = (href: string) => /^\/duel\/(cards|c)(?:[/?#]|$)/.test(href);
/** «Ойындар» бетінде әрқашан төрт жаттығу тұрады: даталар, карта, контекст, тұлғалар. Мына режимдер «games» бөлімі қосылса ғана ашылады. */
export const OTHER_GAMES: readonly string[] = ["timeline", "who", "match", "detective", "quiz", "truth", "puzzle", "boss", "daily"];
const parts = (href: string) => href.split(/[?#]/)[0].split("/");
const isOtherGame = (href: string) => { const [, root, mode] = parts(href); return root === "play" && OTHER_GAMES.includes(mode); };
/** Жол (мысалы «/duel/bot?x=1») қай бөлімдікі. Ешқайсысына жатпаса, null. */
export const sectionOf = (href: string): SectionId | null => isCards(href) ? "cards" : isOtherGame(href) ? "games" : ROOT.get(parts(href)[1] ?? "") ?? null;
/** Осы күймен жол жабық па. */
export const offIn = (on: Sections, href: string) => { const s = sectionOf(href); return !!s && !on[s]; };
/**
 * Ойындар мен жаттығулардың беттері: менеджер рұқсат берген оқушыға ғана ашылады. «Ойындар» бетінің өзі ашық, онда бәріне арналған Тегін диагностика тұр.
 * Видеосабақтар мен материалдар да жабық, бірақ олардың беті атауларын көрсетіп тұрады.
 */
const MEMBER_ROOTS = ["play", "duel", "arena", "review", "journey", "lesson", "library"];
export const isMemberPath = (href: string) => { const [, root, sub] = parts(href); return MEMBER_ROOTS.includes(root) && (root !== "play" || !!sub); };
/** Осы бөлімдердің API-іне де рұқсат керек. */
export const MEMBER_SECTIONS: readonly SectionId[] = ["journey", "review", "library", "arena", "games", "duel", "cards"];
export const SECTION_OFF = "Бұл бөлім уақытша жабық.";