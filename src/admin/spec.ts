import type { Collection, Content, ItemOf, Status } from "@/content/types";
import { uid } from "@/lib/store";

/** Редактор өрістерінің сипаттамасы. Жаңа өріс қосу үшін код емес, осы тізім ғана өзгереді. */
export type FieldSpec = { key: string; label: string; hint?: string; wide?: boolean; when?: (x: Record<string, unknown>) => boolean } & (
  | { kind: "text" | "area" | "number" | "era" | "chapter" | "lines" | "blocks" | "docs" | "rows" | "options" | "events" | "people" | "point" }
  | { kind: "select"; options: [string | number, string][] }
);

export interface CollectionSpec {
  title: string;
  one: string;
  text: string;
  fields: FieldSpec[];
  name: (x: never) => string;
  meta: (x: never, c: Content) => string;
  blank: (c: Content) => Record<string, unknown>;
}

export const STATUS: Record<Status, string> = { draft: "Жоба", review: "Тексеруде", published: "Жарияланған" };
export const STATUS_TONE: Record<Status, "mist" | "soft" | "ok"> = { draft: "mist", review: "soft", published: "ok" };

const eraName = (c: Content, id: string) => c.eras.find((e) => e.id === id)?.title ?? "Дәуірсіз";
const first = (c: Content) => ({ era: c.eras[0]?.id ?? "", chapter: c.chapters.find((x) => x.era === c.eras[0]?.id)?.id ?? "" });
const fresh = (p: string) => ({ id: `${p}${uid()}`, status: "draft" as const });
const spec = <C extends Collection>(x: { title: string; one: string; text: string; fields: FieldSpec[]; name: (x: ItemOf<C>) => string; meta: (x: ItemOf<C>, c: Content) => string; blank: (c: Content) => ItemOf<C> }) => x as unknown as CollectionSpec;

const era: FieldSpec = { key: "era", label: "Дәуір", kind: "era" };
const chapter: FieldSpec = { key: "chapter", label: "Тарау", kind: "chapter" };
const explain: FieldSpec = { key: "explain", label: "Түсіндірме", kind: "area", wide: true, hint: "Оқушы жауап бергеннен кейін көреді" };

export const SPEC: Record<Collection, CollectionSpec> = {
  eras: spec<"eras">({ title: "Тарихи дәуірлер", one: "дәуір", text: "Саяхаттың негізгі бөлімдері", name: (x) => x.title, meta: (x) => x.span, blank: (c) => ({ ...fresh("e"), n: c.eras.length + 1, title: "", span: "", short: "", intro: "", topics: [] }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, { key: "span", label: "Мерзімі", kind: "text" }, { key: "n", label: "Реті", kind: "number" }, { key: "short", label: "Карточкадағы қысқа мәтін", kind: "area", wide: true }, { key: "intro", label: "Кіріспе", kind: "area", wide: true }, { key: "topics", label: "Тақырыптары", kind: "lines", wide: true, hint: "Әр жолға бір тақырып" }] }),
  chapters: spec<"chapters">({ title: "Тараулар", one: "тарау", text: "Дәуір ішіндегі тақырыптар", name: (x) => x.title, meta: (x, c) => `${eraName(c, x.era)} · ${x.span}`, blank: (c) => ({ ...fresh("c"), era: first(c).era, n: 1, title: "", span: "", summary: "" }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, era, { key: "span", label: "Мерзімі", kind: "text" }, { key: "n", label: "Реті", kind: "number" }, { key: "summary", label: "Қысқаша мазмұны", kind: "area", wide: true }] }),
  lessons: spec<"lessons">({ title: "Сабақтар", one: "сабақ", text: "Теория бөлімдері, даталар және тұлғалар", name: (x) => x.title, meta: (x, c) => `${c.chapters.find((y) => y.id === x.chapter)?.title ?? "Тараусыз"} · ${x.minutes} минут`, blank: (c) => ({ ...fresh("l"), chapter: first(c).chapter, n: 1, title: "", minutes: 7, lead: "", blocks: [{ h: "", p: "" }], events: [], people: [] }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, chapter, { key: "minutes", label: "Ұзақтығы, минут", kind: "number" }, { key: "n", label: "Реті", kind: "number" }, { key: "lead", label: "Кіріспе сөйлем", kind: "area", wide: true }, { key: "blocks", label: "Теория бөлімдері", kind: "blocks", wide: true }, { key: "events", label: "Негізгі даталар", kind: "events", wide: true }, { key: "people", label: "Тұлғалар", kind: "people", wide: true }] }),
  questions: spec<"questions">({ title: "Сұрақтар", one: "сұрақ", text: "Тест, «Дұрыс немесе бұрыс» және контекстік тапсырмалар", name: (x) => x.q, meta: (x, c) => `${{ mcq: "Тест", tf: "Дұрыс немесе бұрыс", context: "Контекст" }[x.kind]} · ${eraName(c, x.era)}`, blank: (c) => ({ ...fresh("q"), ...first(c), kind: "mcq", tag: "event", level: 1, q: "", options: ["", "", "", ""], answer: 0, explain: "" }),
    fields: [{ key: "kind", label: "Түрі", kind: "select", options: [["mcq", "Төрт нұсқалы тест"], ["tf", "Дұрыс немесе бұрыс"], ["context", "Контекстік тапсырма"]] }, { key: "level", label: "Қиындығы", kind: "select", options: [[1, "Жеңіл"], [2, "Орташа"], [3, "Күрделі"]] }, era, chapter, { key: "tag", label: "Санаты", kind: "select", options: [["event", "Оқиға"], ["date", "Дата"], ["person", "Тұлға"], ["term", "Термин"], ["state", "Мемлекет, мәдениет"]] }, { key: "ctx", label: "Контекст мәтіні", kind: "area", wide: true, when: (x) => x.kind === "context" }, { key: "q", label: "Сұрақ", kind: "area", wide: true }, { key: "options", label: "Жауап нұсқалары", kind: "options", wide: true, hint: "Дұрыс жауапты дөңгелекпен белгіле. Ойында нұсқалар араласады." }, explain] }),
  events: spec<"events">({ title: "Даталар мен оқиғалар", one: "оқиға", text: "Уақыт машинасы мен сабақтарда қолданылады", name: (x) => `${x.label}. ${x.title}`, meta: (x, c) => eraName(c, x.era), blank: (c) => ({ ...fresh("ev"), ...first(c), year: 1465, label: "", title: "", note: "" }),
    fields: [{ key: "title", label: "Оқиға", kind: "text", wide: true }, { key: "label", label: "Датаның жазылуы", kind: "text", hint: "Мысалы: 1465–1466" }, { key: "year", label: "Реттеу жылы", kind: "number", hint: "Б.з.б. жылдар теріс санмен. Бір жылдағы оқиғаларды реттеу үшін бөлшек жаз: 1991.9" }, era, chapter, { key: "note", label: "Түсіндірме", kind: "area", wide: true }] }),
  people: spec<"people">({ title: "Тарихи тұлғалар", one: "тұлға", text: "«Мен кіммін?» ойыны мен білім базасы", name: (x) => x.name, meta: (x, c) => `${x.role} · ${eraName(c, x.era)}`, blank: (c) => ({ ...fresh("p"), ...first(c), name: "", life: "", role: "", clues: ["", ""], bio: "" }),
    fields: [{ key: "name", label: "Аты-жөні", kind: "text" }, { key: "life", label: "Өмір сүрген жылдары", kind: "text" }, { key: "role", label: "Қызметі", kind: "text", wide: true }, era, chapter, { key: "clues", label: "Белгілер", kind: "lines", wide: true, hint: "Әр жолға бір белгі. Қиынынан оңайына қарай жаз." }, { key: "bio", label: "Қысқаша өмірбаяны", kind: "area", wide: true }] }),
  pairs: spec<"pairs">({ title: "Жұптар", one: "жұп", text: "Сәйкестендіру: термин, астана, тұлға ісі", name: (x) => `${x.a} — ${x.b}`, meta: (x, c) => `${{ term: "Термин", capital: "Мемлекет және астана", deed: "Тұлға және ісі" }[x.kind]} · ${eraName(c, x.era)}`, blank: (c) => ({ ...fresh("t"), ...first(c), kind: "term", a: "", b: "", explain: "" }),
    fields: [{ key: "kind", label: "Түрі", kind: "select", options: [["term", "Термин және анықтама"], ["capital", "Мемлекет және астана"], ["deed", "Тұлға және ісі"]] }, era, chapter, { key: "a", label: "Сол жағы", kind: "text" }, { key: "b", label: "Оң жағы", kind: "text" }, explain] }),
  places: spec<"places">({ title: "Карта нысандары", one: "нысан", text: "Қалалар, астаналар, география және шамамен алынған аймақтар", name: (x) => x.name, meta: (x, c) => `${{ city: "Қала не ескерткіш", capital: "Астана", geo: "Географиялық нысан", region: "Аймақ" }[x.kind]} · ${eraName(c, x.era)}`, blank: (c) => ({ ...fresh("pl"), era: first(c).era, kind: "city", name: "", lon: 68.3, lat: 43.3, q: "", note: "" }),
    fields: [{ key: "name", label: "Атауы", kind: "text" }, { key: "kind", label: "Түрі", kind: "select", options: [["city", "Қала не ескерткіш"], ["capital", "Астана"], ["geo", "Географиялық нысан"], ["region", "Шамамен алынған аймақ"]] }, era, { key: "lon", label: "Картадағы орны", kind: "point", wide: true, hint: "Картадан басып көрсет: координат өзі жазылады" }, { key: "rx", label: "Аймақ ені, градус", kind: "number", when: (x) => x.kind === "region" }, { key: "ry", label: "Аймақ биіктігі, градус", kind: "number", when: (x) => x.kind === "region" }, { key: "q", label: "Сұрақ", kind: "area", wide: true }, { key: "note", label: "Түсіндірме", kind: "area", wide: true }] }),
  cases: spec<"cases">({ title: "Детектив істері", one: "іс", text: "Айғақтар мен қорытынды", name: (x) => x.title, meta: (x, c) => `${x.docs.length} айғақ · ${eraName(c, x.era)}`, blank: (c) => ({ ...fresh("cs"), era: first(c).era, title: "", brief: "", docs: [{ kind: "fact", title: "", text: "" }, { kind: "fact", title: "", text: "" }], options: ["", "", "", ""], answer: 0, explain: "" }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, era, { key: "brief", label: "Тапсырма", kind: "area", wide: true }, { key: "docs", label: "Айғақтар", kind: "docs", wide: true, hint: "Ойдан шығарылған мәтінді міндетті түрде «Көркем реконструкция» деп белгіле" }, { key: "options", label: "Қорытынды нұсқалары", kind: "options", wide: true }, explain] }),
  puzzles: spec<"puzzles">({ title: "Пазлдар", one: "пазл", text: "Дата, оқиға, нәтиже", name: (x) => x.title, meta: (x, c) => eraName(c, x.era), blank: (c) => ({ ...fresh("pz"), era: first(c).era, title: "", rows: [["", "", ""], ["", "", ""], ["", "", ""]], explain: "" }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, era, { key: "rows", label: "Үш жол", kind: "rows", wide: true }, explain] }),
  modes: spec<"modes">({ title: "Ойын режимдері", one: "режим", text: "Атауы, сипаттамасы, тапсырма саны және қолжетімділігі", name: (x) => x.title, meta: (x) => `${x.skill} · ${x.size} тапсырма`, blank: () => ({ ...fresh("m"), n: "", title: "", text: "", skill: "", size: 5 }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, { key: "skill", label: "Дағды", kind: "text" }, { key: "size", label: "Тапсырма саны", kind: "number" }, { key: "text", label: "Сипаттамасы", kind: "area", wide: true }] }),
  sources: spec<"sources">({ title: "Дереккөздер", one: "дереккөз", text: "Материалдарда сілтеме жасалатын еңбектер", name: (x) => x.title, meta: (x) => ({ book: "Кітап", primary: "Тарихи дереккөз", web: "Сайт", law: "Заң" })[x.kind], blank: () => ({ ...fresh("s"), title: "", kind: "book", note: "" }),
    fields: [{ key: "title", label: "Атауы", kind: "text", wide: true }, { key: "kind", label: "Түрі", kind: "select", options: [["book", "Кітап"], ["primary", "Тарихи дереккөз"], ["web", "Сайт"], ["law", "Заң"]] }, { key: "url", label: "Сілтеме", kind: "text", hint: "https:// деп басталады, міндетті емес" }, { key: "note", label: "Ескертпе", kind: "area", wide: true }] }),
  achievements: spec<"achievements">({ title: "Жетістіктер", one: "жетістік", text: "Шарты мен шегі", name: (x) => x.title, meta: (x) => x.text, blank: () => ({ ...fresh("a"), title: "", text: "", metric: "games", goal: 5 }),
    fields: [{ key: "title", label: "Атауы", kind: "text" }, { key: "goal", label: "Шегі", kind: "number" }, { key: "metric", label: "Не саналады", kind: "select", options: [["lessons", "Аяқталған сабақ"], ["games", "Аяқталған ойын"], ["mastered", "Дұрыс орындалған тапсырма"], ["people", "Танылған тұлға"], ["modes", "Түрлі режим"], ["perfect", "Қатесіз ойын"], ["finals", "Өткен Boss Level"], ["daily", "Күн тапсырмасы"], ["reviews", "Мерзімінде қайталау"], ["arena", "Арена сайысы"], ["xp", "XP"]] }, { key: "text", label: "Сипаттамасы", kind: "area", wide: true }] }),
};
