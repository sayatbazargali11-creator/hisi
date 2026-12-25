import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { type AiSettings, DEFAULT_AI_SETTINGS } from "@/lib/ai/types";
import { type Db, schema as s } from "../db";

/** Claude моделі. Әдепкі — claude-opus-5-5. Арзанырақ модельге ауысу шешімі — сайт иесінікі (HISI_AI_MODEL). */
export const MODEL = process.env.HISI_AI_MODEL?.trim() || "claude-opus-5-5";

/** Кілт серверде ғана: клиентке тек «қосылған/қосылмаған» деген белгі беріледі. */
export const aiReady = () => !!process.env.ANTHROPIC_API_KEY?.trim() || aiClientOverride !== null;

/** Модель бағасы, АҚШ доллары / 1 млн токен (Anthropic API-дің ресми бағасы, 2026). */
const PRICE: Record<string, { in: number; out: number; read: number; write: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, read: 0.2, write: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1, write: 2.5 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, read: 0.01, write: 0.125 },
  "claude-fable-5-2": { in: 8, out: 40, read: 0.2, write: 10 },
};
/** Интернеттен бір іздеу: $10 / 1000. */
const SEARCH_MICRO = 10_000;

export interface Usage { in: number; out: number; read: number; write: number; searches: number }
export const noUsage = (): Usage => ({ in: 0, out: 0, read: 0, write: 0, searches: 0 });

/** API жауабындағы usage өрісін жинақтайды. */
export function addUsage(u: Usage, x: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null; server_tool_use?: { web_search_requests?: number | null } | null } | null | undefined) {
  if (!x) return;
  u.in += x.input_tokens ?? 0;
  u.out += x.output_tokens ?? 0;
  u.read += x.cache_read_input_tokens ?? 0;
  u.write += x.cache_creation_input_tokens ?? 0;
  u.searches += x.server_tool_use?.web_search_requests ?? 0;
}

/** Шығын, микродоллар. Бағасы белгісіз модель Opus бағасымен есептеледі (артығымен). */
export function costOf(u: Usage, model = MODEL): number {
  const p = PRICE[model] ?? PRICE["claude-opus-5-5"];
  return Math.round(u.in * p.in + u.out * p.out + u.read * p.read + u.write * p.write) + u.searches * SEARCH_MICRO;
}

/* ───────────── Claude клиенті ───────────── */

/** Тесттерде нақты API-дің орнына қойылатын клиент. */
let aiClientOverride: Anthropic | null = null;
export function setAiClient(c: Anthropic | null) { aiClientOverride = c; }

let client: Anthropic | null = null;
export function ai(): Anthropic {
  if (aiClientOverride) return aiClientOverride;
  // SDK 429 мен 5xx қателерін өзі екі рет қайталайды
  return (client ??= new Anthropic({ maxRetries: 2, timeout: 150_000 }));
}

/** Claude API қатесі (оқушы тоқтатқаны емес). */
export const isApiError = (e: unknown): e is InstanceType<typeof Anthropic.APIError> => e instanceof Anthropic.APIError && !(e instanceof Anthropic.APIUserAbortError);

/**
 * Claude API қатесін түсінікті мәтінге айналдырады. Әкімшіге себебі мен не істеу керегі нақты айтылады,
 * оқушыға — тегін іздеуді қолдануға кеңес. Ең жиі себеп: Claude Console есебінде қаражат жоқ.
 */
export function aiErrorText(e: unknown, admin: boolean): string {
  if (e instanceof Anthropic.APIError && /credit balance/i.test(e.message)) {
    return admin
      ? "Claude Console есебінде қаражат жоқ (credit balance too low): platform.claude.com → Billing бөлімінде толтыр. Оған дейін тек «Тегін іздеу» жұмыс істейді."
      : "HiSi AI уақытша жұмыс істемей тұр. Әзірге «Тегін іздеу» режимін қолдан: ол кітаптан керек бетті тауып береді.";
  }
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return admin ? "Claude API кілті жарамсыз не рұқсаты жоқ: Vercel-дегі ANTHROPIC_API_KEY мәнін тексер." : "HiSi AI-дың серверге қосылуында ақау бар. Әкімшіге хабарла.";
  }
  if (e instanceof Anthropic.RateLimitError) return "Қазір сұрақ көп. Бір минуттан соң қайталап көр.";
  return "HiSi AI уақытша жауап бере алмады. Біраздан соң қайталап көр.";
}

/* ───────────── Баптаулар ───────────── */

const host = z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}(\/[\w./-]*)?$/, "Сайт атауы дұрыс емес: мысалы, e-history.kz");
export const settingsSchema = z.object({
  web: z.boolean(),
  books: z.boolean(),
  daily: z.number().int().min(0).max(500),
  quizDaily: z.number().int().min(0).max(100),
  budget: z.number().min(0).max(10_000),
  trusted: z.array(host).max(60),
  onlyTrusted: z.boolean(),
});

/**
 * Интернеттен іздеу. Сайт иесінің шешімі (2026-12-20): HiSi AI тек кітаптан жауап береді, сондықтан әдепкіде өшірулі
 * және әкімші панеліндегі баптау оны қоса алмайды. Қайта керек болса, серверде HISI_AI_WEB=1 қойылады.
 */
export const webEnabled = () => process.env.HISI_AI_WEB?.trim() === "1";

export async function aiSettings(db: Pick<Db, "select">): Promise<AiSettings> {
  const [r] = await db.select({ value: s.settings.value }).from(s.settings).where(eq(s.settings.key, "ai"));
  const x = settingsSchema.partial().safeParse(r?.value ?? {});
  const v = { ...DEFAULT_AI_SETTINGS, ...(x.success ? x.data : {}) };
  return { ...v, web: webEnabled() && v.web };
}

export async function saveAiSettings(db: Db, v: AiSettings) {
  await db.insert(s.settings).values({ key: "ai", value: v, updatedAt: new Date() }).onConflictDoUpdate({ target: s.settings.key, set: { value: v, updatedAt: new Date() } });
}

/** Voyage AI кілті болса ғана мағыналық (векторлық) іздеу қосылады. */
export const embedReady = () => !!process.env.VOYAGE_API_KEY?.trim();
