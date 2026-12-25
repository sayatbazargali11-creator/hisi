import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { type Terms, coverage, fold, terms, tsQuery } from "@/lib/ai/text";
import { type Db, schema as s } from "../db";
import type { Me } from "../users";
import { searchable } from "./docs";
import { embed, vec, vectorOn } from "./embed";

/** Кітаптан табылған үзінді. */
export interface Hit { chunkId: number; docId: string; title: string; grade: string; page: number; label: string | null; heading: string | null; text: string; score: number }

const rows = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));

interface Cand { id: number; doc_id: string; page: number; heading: string | null; text: string; norm: string; rank: number; sim: number }

async function fts(db: Db, docs: string[], q: string, n: number): Promise<Cand[]> {
  const ids = sql.join(docs.map((d) => sql`${d}::uuid`), sql`, `);
  return rows<Cand>(await db.execute(sql`
    select c.id, c.doc_id, c.page, c.heading, c.text, c.norm, ts_rank_cd(to_tsvector('simple', c.norm), q, 1)::float8 as rank, 0::float8 as sim
    from ai_document_chunks c, to_tsquery('simple', ${q}) q
    where c.doc_id in (${ids}) and to_tsvector('simple', c.norm) @@ q
    order by rank desc limit ${n}`));
}

async function semantic(db: Db, docs: string[], query: string, n: number): Promise<Cand[]> {
  const [v] = await embed([query], "query");
  const ids = sql.join(docs.map((d) => sql`${d}::uuid`), sql`, `);
  return rows<Cand>(await db.execute(sql`
    select c.id, c.doc_id, c.page, c.heading, c.text, c.norm, 0::float8 as rank, (1 - (e.embedding <=> ${vec(v)}::vector))::float8 as sim
    from ai_embeddings e join ai_document_chunks c on c.id = e.chunk_id
    where e.doc_id in (${ids})
    order by e.embedding <=> ${vec(v)}::vector limit ${n}`));
}

/** Қайта сұрыптау: толық мәтінді іздеу рейтингі, терминдердің қамтылуы, мағыналық жақындық, тақырыпқа сәйкестік. */
export function rerank(t: Terms, cands: Cand[]): (Cand & { score: number })[] {
  const maxRank = Math.max(1e-6, ...cands.map((c) => c.rank));
  return cands.map((c) => {
    const cov = coverage(t, c.norm);
    const head = c.heading ? fold(c.heading) : "";
    const inHead = t.stems.some((x) => head.split(" ").some((w) => w.startsWith(x))) ? 0.08 : 0;
    const num = t.numbers.length && t.numbers.some((n) => c.norm.split(" ").includes(n)) ? 0.07 : 0;
    const score = 0.4 * (c.rank / maxRank) + 0.35 * cov + 0.25 * c.sim + inHead + num;
    return { ...c, score };
  }).filter((c) => c.score >= 0.18 && (c.rank > 0 || c.sim >= 0.45)).sort((a, b) => b.score - a.score);
}

/**
 * Кітаптардан іздеу: толық мәтін (қазақ жалғауларын ескеретін түбірлер, нұсқа атаулар, жылдар) және,
 * Voyage кілті мен pgvector болса, мағыналық іздеу. Нәтиже қайта сұрыпталып, бір беттен екі үзіндіден артық алынбайды.
 */
export async function searchBooks(db: Db, me: Me, query: string, o: { scope?: string[]; limit?: number } = {}): Promise<Hit[]> {
  const docs = await searchable(db, o.scope ?? []);
  if (!docs.length) return [];
  const t = terms(query);
  const limit = o.limit ?? 8;
  const seen = new Map<number, Cand>();
  const add = (xs: Cand[]) => { for (const x of xs) { const old = seen.get(x.id); seen.set(x.id, old ? { ...old, rank: Math.max(old.rank, x.rank), sim: Math.max(old.sim, x.sim) } : x); } };
  const strict = tsQuery(t, true);
  if (strict) add(await fts(db, docs, strict, 30));
  const loose = tsQuery(t, false);
  if (loose && seen.size < limit * 2) add(await fts(db, docs, loose, 40));
  if (await vectorOn(db)) {
    try { add(await semantic(db, docs, query, 20)); } catch (e) { console.error("[ai] мағыналық іздеу", e instanceof Error ? e.message : e); }
  }
  const ranked = rerank(t, [...seen.values()]);
  const perPage = new Map<string, number>();
  const picked = ranked.filter((c) => { const k = `${c.doc_id}:${c.page}`; const n = perPage.get(k) ?? 0; perPage.set(k, n + 1); return n < 2; }).slice(0, limit);
  if (!picked.length) return [];
  const meta = await db.select({ id: s.aiDocuments.id, title: s.aiDocuments.title, grade: s.aiDocuments.grade }).from(s.aiDocuments).where(inArray(s.aiDocuments.id, [...new Set(picked.map((c) => c.doc_id))]));
  const labels = await db.select({ docId: s.aiDocumentPages.docId, n: s.aiDocumentPages.n, label: s.aiDocumentPages.label }).from(s.aiDocumentPages)
    .where(sql`(${s.aiDocumentPages.docId}, ${s.aiDocumentPages.n}) in (${sql.join(picked.map((c) => sql`(${c.doc_id}::uuid, ${c.page})`), sql`, `)})`);
  return picked.map((c) => {
    const m = meta.find((x) => x.id === c.doc_id);
    return { chunkId: Number(c.id), docId: c.doc_id, title: m?.title ?? "Кітап", grade: m?.grade ?? "", page: c.page, label: labels.find((l) => l.docId === c.doc_id && l.n === c.page)?.label ?? null, heading: c.heading, text: c.text, score: Math.round(c.score * 1000) / 1000 };
  });
}

/** Оқушы кітаптан белгілеп жіберген үзінді: беті мен мәтіні дерекқордағымен салыстырылады. */
export async function quoteHit(db: Db, me: Me, docId: string, page: number, text: string): Promise<Hit | null> {
  const ok = (await searchable(db)).includes(docId);
  if (!ok) return null;
  const [p] = await db.select({ text: s.aiDocumentPages.text, label: s.aiDocumentPages.label, heading: s.aiDocumentPages.heading }).from(s.aiDocumentPages).where(and(eq(s.aiDocumentPages.docId, docId), eq(s.aiDocumentPages.n, page)));
  const [d] = await db.select({ title: s.aiDocuments.title, grade: s.aiDocuments.grade }).from(s.aiDocuments).where(eq(s.aiDocuments.id, docId));
  if (!p || !d) return null;
  // Белгіленген мәтін шынымен сол бетте бар ма (біріздендірілген түрде)
  const inPage = fold(p.text).includes(fold(text).slice(0, 60));
  return { chunkId: -page, docId, title: d.title, grade: d.grade, page, label: p.label, heading: p.heading, text: inPage ? text : p.text.slice(0, 1500), score: 1 };
}
