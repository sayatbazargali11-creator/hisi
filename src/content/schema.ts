/** Контентті тексеру ережелері. Редактор да, API да осы бір схеманы қолданады. */
import { z } from "zod";
import type { Collection, ItemOf, Settings } from "./types";

const id = z.string().regex(/^[a-z0-9]{1,40}$/, "id тек латын әрпі мен саннан тұрады");
const text = (max: number, label = "Бұл өріс") => z.string().trim().min(1, `${label} бос болмауы керек`).max(max, `${max} таңбадан аспауы керек`);
const opt = (max: number) => z.string().trim().max(max).default("");
const status = z.enum(["draft", "review", "published"]);
const base = { id, status, verified: z.boolean().optional(), sources: z.array(id).max(20).optional() };
const httpUrl = z.string().trim().max(500).refine((x) => !x || /^https:\/\//.test(x), "Сілтеме https:// деп басталуы керек").optional();

const choice = <T extends { options: string[]; answer: number }>(x: T, ctx: z.core.$RefinementCtx<T>) => {
  if (x.answer >= x.options.length) ctx.addIssue({ code: "custom", path: ["answer"], message: "Дұрыс жауапты белгіле" });
  if (new Set(x.options.map((o) => o.toLowerCase())).size !== x.options.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Жауап нұсқалары қайталанбауы керек" });
};

export const schemas = {
  eras: z.object({ ...base, n: z.number().int().min(1).max(99), title: text(80, "Атауы"), span: text(80, "Мерзімі"), short: text(200), intro: text(800), topics: z.array(text(80)).max(20) }),
  chapters: z.object({ ...base, era: id, n: z.number().int().min(1).max(99), title: text(120, "Атауы"), span: text(80, "Мерзімі"), summary: text(300) }),
  lessons: z.object({ ...base, chapter: id, n: z.number().int().min(1).max(99), title: text(120, "Атауы"), minutes: z.number().int().min(1).max(90), lead: text(600), blocks: z.array(z.object({ h: text(120, "Тақырыпша"), p: text(3000, "Мәтін") })).min(1, "Кемінде бір бөлім қос").max(20), events: z.array(id).max(30), people: z.array(id).max(30) }),
  questions: z.object({ ...base, era: id, chapter: id, kind: z.enum(["mcq", "tf", "context"]), tag: z.enum(["date", "person", "event", "term", "state"]), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), q: text(500, "Сұрақ"), ctx: z.string().trim().max(3000).optional(), options: z.array(text(240, "Нұсқа")).min(2).max(6), answer: z.number().int().min(0), explain: text(1500, "Түсіндірме") })
    .superRefine(choice).superRefine((x, ctx) => { if (x.kind === "context" && !x.ctx) ctx.addIssue({ code: "custom", path: ["ctx"], message: "Контекстік тапсырмаға мәтін керек" }); }),
  events: z.object({ ...base, era: id, chapter: id, year: z.number().min(-1_000_000).max(2100), label: text(60, "Датаның жазылуы"), title: text(160, "Оқиға"), note: text(800, "Түсіндірме") }),
  people: z.object({ ...base, era: id, chapter: id, name: text(80, "Аты-жөні"), life: opt(60), role: text(160, "Қызметі"), clues: z.array(text(240, "Белгі")).min(2, "Кемінде екі белгі керек").max(8), bio: text(1500, "Өмірбаяны") }),
  pairs: z.object({ ...base, era: id, chapter: id, kind: z.enum(["term", "capital", "deed"]), a: text(120, "Сол жағы"), b: text(200, "Оң жағы"), explain: text(800, "Түсіндірме") }),
  places: z.object({ ...base, era: id, kind: z.enum(["city", "capital", "geo", "region"]), name: text(80, "Атауы"), lon: z.number().min(44, "Бойлық 44 пен 90 аралығында").max(90), lat: z.number().min(39, "Ендік 39 бен 57 аралығында").max(57), rx: z.number().min(0.5).max(12).optional(), ry: z.number().min(0.5).max(8).optional(), q: text(300, "Сұрақ"), note: text(800, "Түсіндірме") }),
  cases: z.object({ ...base, era: id, title: text(120, "Атауы"), brief: text(500), docs: z.array(z.object({ kind: z.enum(["fact", "source", "fiction"]), title: text(80, "Айғақ атауы"), text: text(1200, "Айғақ мәтіні") })).min(2, "Кемінде екі айғақ керек").max(8), options: z.array(text(160, "Нұсқа")).min(2).max(6), answer: z.number().int().min(0), explain: text(1500, "Түсіндірме") }).superRefine(choice),
  puzzles: z.object({ ...base, era: id, title: text(120, "Атауы"), rows: z.array(z.tuple([text(60, "Дата"), text(160, "Оқиға"), text(160, "Нәтиже")])).length(3, "Пазлда дәл үш жол болады"), explain: text(800, "Түсіндірме") }),
  sources: z.object({ id, status, title: text(240, "Атауы"), kind: z.enum(["book", "primary", "web", "law"]), note: opt(400), url: httpUrl }),
  achievements: z.object({ id, status, title: text(60, "Атауы"), text: text(200, "Сипаттамасы"), metric: z.enum(["lessons", "games", "mastered", "xp", "eras", "finals", "daily", "reviews", "perfect", "arena", "modes", "people"]), goal: z.number().int().min(1).max(1_000_000) }),
  modes: z.object({ id, status, n: text(4), title: text(60, "Атауы"), text: text(200, "Сипаттамасы"), skill: text(40, "Дағды"), size: z.number().int().min(1).max(50) }),
} satisfies { [C in Collection]: z.ZodType };

export const settingsSchema = z.object({
  xpFirst: z.number().int().min(1).max(100), xpReview: z.number().int().min(0).max(100), xpLesson: z.number().int().min(0).max(500), xpFinal: z.number().int().min(0).max(1000), xpDaily: z.number().int().min(0).max(500),
  finalPass: z.number().int().min(10).max(100), ubtCount: z.number().int().min(5).max(120), ubtMinutes: z.number().int().min(5).max(240), ubtPass: z.number().int().min(1).max(120), ubtContext: z.number().int().min(0).max(60), ubtNote: z.string().trim().min(10).max(400),
});
export const settingsPatch = settingsSchema.partial().strict();

export const COLLECTIONS = Object.keys(schemas) as Collection[];

export function parseItem<C extends Collection>(k: C, x: unknown): { ok: true; item: ItemOf<C> } | { ok: false; errors: Record<string, string> } {
  const r = (schemas[k] as z.ZodType).safeParse(x);
  if (r.success) return { ok: true, item: r.data as ItemOf<C> };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) { const key = String(i.path[0] ?? ""); errors[key] ??= i.code === "custom" || i.code === "too_small" || i.code === "too_big" || i.code === "invalid_format" ? i.message : "Мәнін тексер"; }
  return { ok: false, errors };
}

export function parseSettings(x: unknown): { ok: true; settings: Partial<Settings> } | { ok: false } {
  const r = settingsPatch.safeParse(x);
  return r.success ? { ok: true, settings: r.data } : { ok: false };
}
