import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "../db";
import { embedReady } from "./config";

/**
 * Мағыналық іздеу үшін Voyage AI векторлары (Anthropic өз embedding моделін ұсынбайды, ресми құжаты Voyage-ді атайды).
 * VOYAGE_API_KEY қойылмаса не дерекқорда pgvector жоқ болса, іздеу тек толық мәтінмен жүреді.
 */
const URL = () => process.env.VOYAGE_API_URL?.trim() || "https://ai.mongodb.com/v1/embeddings";

/** Voyage API қатесі (status 0 — желі не уақыт бітті). */
export class VoyageError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Voyage қатесінің әкімшіге түсінікті себебі. */
export function voyageNote(status: number): string {
  if (status === 401 || status === 403) return "Voyage кілті қабылданбады: VOYAGE_API_KEY мәнін тексер. Кілт pa- деп басталса, VOYAGE_API_URL=https://api.voyageai.com/v1/embeddings керек.";
  if (status === 402) return "Voyage есебінде төлем не қаражат жоқ.";
  if (status === 429) return "Voyage лимиті бітті (минутына сұрау/токен шегі). Voyage есебіне төлем әдісін қосса, шегі артады.";
  return "Voyage сервері жауап бермеді.";
}
export const EMBED_MODEL = () => process.env.VOYAGE_MODEL?.trim() || "voyage-4";

export async function embed(texts: string[], kind: "document" | "query"): Promise<number[][]> {
  let r: Response;
  try {
    r = await fetch(URL(), {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ input: texts, model: EMBED_MODEL(), input_type: kind, output_dimension: 1024 }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    // Желі үзілді не уақыт бітті
    throw new VoyageError(0, `Voyage API: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!r.ok) throw new VoyageError(r.status, `Voyage API: ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
  const j = (await r.json()) as { data?: { index: number; embedding: number[] }[] };
  if (!j.data?.length || j.data.length !== texts.length) throw new VoyageError(502, "Voyage API: жауапта векторлар жоқ");
  return j.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

const g = globalThis as unknown as { __hisiVector?: boolean };

/** ai_embeddings кестесі бар ма (миграция pgvector болғанда ғана ашады). */
export async function vectorTable(db: Db): Promise<boolean> {
  if (g.__hisiVector !== undefined) return g.__hisiVector;
  try {
    const r = await db.execute(sql`select to_regclass('ai_embeddings')::text as t`);
    const rows = ((r as unknown as { rows?: { t: string | null }[] }).rows ?? (r as unknown as { t: string | null }[]));
    g.__hisiVector = !!rows[0]?.t;
  } catch { g.__hisiVector = false; }
  return g.__hisiVector;
}

export const vectorOn = async (db: Db) => embedReady() && (await vectorTable(db));

/** Postgres vector мәтіні: [0.1,0.2,…] */
export const vec = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(6) : "0")).join(",")}]`;
