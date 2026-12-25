import "server-only";
import { and, asc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { chunkPages } from "@/lib/ai/text";
import type { DocItem, DocStatus, PageMeta } from "@/lib/ai/types";
import { type Db, schema as s } from "../db";
import { HttpError, logError } from "../http";
import type { Me } from "../users";
import { embedReady } from "./config";
import { EMBED_MODEL, VoyageError, embed, vec, vectorTable, voyageNote } from "./embed";

/** Voyage-ке бір сұрау; лимит (429), сервер қатесі не желі үзілсе, 15 секундтан соң бір рет қайталайды. */
async function embedRetry(input: string[]): Promise<number[][]> {
  try {
    return await embed(input, "document");
  } catch (e) {
    const code = e instanceof VoyageError ? e.status : 0;
    if (code !== 429 && code < 500 && code !== 0) throw e;
    await new Promise((r) => setTimeout(r, 15_000));
    return await embed(input, "document");
  }
}
import { MAX_FILE, blobPath, blobSize, diskSize, removeFile, storageMode } from "./files";

type Doc = typeof s.aiDocuments.$inferSelect;

/**
 * Оқушының жеке файлын жүктеу мен индекстеу өшірілген (2026-12-24): HiSi AI платформаның өз оқулықтарынан ғана жауап береді.
 * Бұрын жүктелген файлдар өшірілмейді: иесі ескі жауаптың дереккөзін аша алады, бірақ жаңа іздеуге олар кірмейді.
 */
export const NO_OWN_FILES = "Жеке файл жүктеу өшірілген. HiSi AI платформаның оқулықтарынан жауап береді.";

const rows = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));

export const metaSchema = z.object({
  title: z.string().trim().min(2, "Кітаптың атауын жаз.").max(200),
  author: z.string().trim().max(200).default(""),
  publisher: z.string().trim().max(200).default(""),
  year: z.number().int().min(1900).max(2100).nullable().default(null),
  grade: z.string().trim().max(40).default(""),
  subject: z.string().trim().max(80).default(""),
  lang: z.enum(["kk", "ru", "en"]).default("kk"),
});

export const createSchema = z.object({
  library: z.boolean(),
  meta: metaSchema,
  size: z.number().int().min(1).max(MAX_FILE),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  pages: z.number().int().min(1).max(3000),
});

export const pagesSchema = z.object({
  status: z.enum(["ocr", "indexing"]).optional(),
  pages: z.array(z.object({
    n: z.number().int().min(1).max(3000),
    label: z.string().trim().max(16).nullable(),
    heading: z.string().trim().max(200).nullable(),
    text: z.string().max(30_000),
    ocr: z.boolean(),
  })).max(40),
});

export const coverSchema = z.string().max(160_000).regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/, "Мұқаба суреті дұрыс емес.");

/* ───────────── Рұқсат ───────────── */

/**
 * Құжатқа рұқсат. Оқушының файлын тек иесі көреді (бөтенге «табылмады» деп жауап беріледі: бар екені де білінбейді).
 * Кітапхана кітабын бәрі оқиды (қосулы әрі дайын болса), өзгертетін тек әкімші.
 */
export async function docFor(db: Db, me: Me, id: string, write = false): Promise<Doc> {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Құжат табылмады.");
  const [d] = await db.select().from(s.aiDocuments).where(eq(s.aiDocuments.id, id));
  if (!d) throw new HttpError(404, "Құжат табылмады.");
  if (d.ownerId) { if (d.ownerId !== me.id) throw new HttpError(404, "Құжат табылмады."); if (write) throw new HttpError(410, NO_OWN_FILES); return d; }
  if (write) { if (me.role !== "admin") throw new HttpError(403, "Кітапхананы тек әкімші өзгертеді."); return d; }
  if (me.role !== "admin" && (!d.enabled || d.status !== "ready")) throw new HttpError(404, "Құжат табылмады.");
  return d;
}

/** Іздеуге кіретін құжаттар: қосулы әрі дайын оқулықтар. scope берілсе, солардың ішінен ғана. */
export async function searchable(db: Db, scope: string[] = []): Promise<string[]> {
  const r = await db.select({ id: s.aiDocuments.id }).from(s.aiDocuments).where(and(eq(s.aiDocuments.status, "ready"), isNull(s.aiDocuments.ownerId), eq(s.aiDocuments.enabled, true)));
  const ids = r.map((x) => x.id);
  return scope.length ? ids.filter((id) => scope.includes(id)) : ids;
}

const item = (d: Doc, me: Me): DocItem => ({
  id: d.id, title: d.title, author: d.author, publisher: d.publisher, year: d.year, grade: d.grade, subject: d.subject, lang: d.lang,
  status: d.status as DocStatus, error: d.error, enabled: d.enabled, pages: d.pages, ocrPages: d.ocrPages, chunks: d.chunks,
  hasFile: !!d.file && !!d.storage, hasCover: !!d.cover, mine: d.ownerId === me.id, at: d.createdAt.getTime(),
});

export async function docView(db: Db, me: Me, id: string): Promise<DocItem> {
  return item(await docFor(db, me, id), me);
}

/** Кітапхана: оқушыға — тек дайын кітаптар, әкімшіге all=true болса, бәрі. */
export async function listDocs(db: Db, me: Me, all = false): Promise<DocItem[]> {
  const lib = all && me.role === "admin" ? isNull(s.aiDocuments.ownerId) : and(isNull(s.aiDocuments.ownerId), eq(s.aiDocuments.enabled, true), eq(s.aiDocuments.status, "ready"));
  const r = await db.select().from(s.aiDocuments).where(lib).orderBy(asc(s.aiDocuments.grade), asc(s.aiDocuments.title)).limit(500);
  const items = r.map((d) => item(d, me));
  if (!(all && me.role === "admin")) return items;
  // Әкімшіге ескерту: беттердің көбінде мәтін бірдей болса (сандарсыз), кітаптың өз мәтіні емес, тек су белгісі не колонтитул оқылған
  const ids = items.filter((d) => !d.mine && d.status === "ready" && d.pages >= 10).map((d) => d.id);
  if (!ids.length) return items;
  const same = new Set((await db.select({ id: s.aiDocumentPages.docId })
    .from(s.aiDocumentPages)
    .where(inArray(s.aiDocumentPages.docId, ids))
    .groupBy(s.aiDocumentPages.docId)
    .having(sql`count(distinct regexp_replace(${s.aiDocumentPages.text}, '[0-9\\s]+', '', 'g')) <= count(*) * 0.2`)).map((x) => x.id));
  return items.map((d) => (same.has(d.id) ? { ...d, sameText: true } : d));
}

/* ───────────── Жүктеу ───────────── */

/** Жаңа құжат. Кітапханаға тек әкімші қосады, бір кітап екі рет жүктелмейді (sha256). */
export async function createDoc(db: Db, me: Me, x: z.infer<typeof createSchema>): Promise<{ id: string; storage: string | null }> {
  if (!x.library) throw new HttpError(410, NO_OWN_FILES);
  if (me.role !== "admin") throw new HttpError(403, "Кітапханаға кітапты тек әкімші қосады.");
  const [dup] = await db.select({ id: s.aiDocuments.id, title: s.aiDocuments.title }).from(s.aiDocuments).where(and(isNull(s.aiDocuments.ownerId), eq(s.aiDocuments.sha256, x.sha256)));
  if (dup) throw new HttpError(409, `Бұл файл кітапханада бар: «${dup.title}».`);
  const storage = storageMode();
  const [d] = await db.insert(s.aiDocuments).values({ ...x.meta, pages: x.pages, size: x.size, sha256: x.sha256, storage: storage === "none" ? null : storage, createdBy: me.id }).returning({ id: s.aiDocuments.id });
  await db.insert(s.adminLogs).values({ userId: me.id, action: "ai.doc.create", target: d.id, detail: { title: x.meta.title, pages: x.pages } });
  return { id: d.id, storage: storage === "none" ? null : storage };
}

/** Беттердің мәтінін қабылдайды (браузер PDF-тен шығарып, керек болса OCR жасап жібереді). */
export async function savePages(db: Db, me: Me, id: string, x: z.infer<typeof pagesSchema>) {
  const d = await docFor(db, me, id, true);
  if (d.status === "ready") throw new HttpError(409, "Құжат дайын. Қайта жүктеу үшін оны өшіріп, жаңадан қос.");
  for (const p of x.pages) if (p.n > d.pages) throw new HttpError(422, "Бет нөмірі қате.");
  if (x.pages.length) {
    await db.insert(s.aiDocumentPages).values(x.pages.map((p) => ({ docId: id, n: p.n, label: p.label || null, heading: p.heading || null, text: p.text.replace(/\u0000/g, ""), ocr: p.ocr })))
      .onConflictDoUpdate({ target: [s.aiDocumentPages.docId, s.aiDocumentPages.n], set: { label: sql`excluded.label`, heading: sql`excluded.heading`, text: sql`excluded.text`, ocr: sql`excluded.ocr` } });
  }
  await db.update(s.aiDocuments).set({ status: x.status ?? d.status, error: null, updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
}

export const labelsSchema = z.object({ labels: z.array(z.object({ n: z.number().int().min(1).max(3000), label: z.string().trim().min(1).max(16) })).max(1000) });

/** Беттердің баспа нөмірлері (барлық бет оқылған соң анықталады). */
export async function saveLabels(db: Db, me: Me, id: string, x: z.infer<typeof labelsSchema>) {
  const d = await docFor(db, me, id, true);
  if (d.status === "ready") throw new HttpError(409, "Құжат дайын.");
  if (!x.labels.length) return;
  const values = sql.join(x.labels.map((l) => sql`(${l.n}::int, ${l.label}::text)`), sql`, `);
  await db.execute(sql`update ai_document_pages p set label = v.label from (values ${values}) as v(n, label) where p.doc_id = ${id}::uuid and p.n = v.n`);
}

/** Түпнұсқа PDF қоймаға толық жүктелгенін тексеріп, құжатқа жазады. */
export async function confirmFile(db: Db, me: Me, id: string) {
  const d = await docFor(db, me, id, true);
  if (d.ownerId) throw new HttpError(400, "Оқушының файлы серверде сақталмайды.");
  if (d.storage === "disk") {
    if ((await diskSize(id)) !== d.size) throw new HttpError(409, "Файл толық жүктелмеді. Қайта жүктеп көр.");
    await db.update(s.aiDocuments).set({ file: `${id}.pdf`, updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
  } else if (d.storage === "blob") {
    const size = await blobSize(blobPath(id));
    if (size !== d.size) throw new HttpError(409, "Файл қоймаға толық жүктелмеді. Қайта жүктеп көр.");
    await db.update(s.aiDocuments).set({ file: blobPath(id), updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
  } else throw new HttpError(409, "Файл қоймасы қосылмаған.");
}

export async function setCover(db: Db, me: Me, id: string, cover: string | null) {
  await docFor(db, me, id, true);
  await db.update(s.aiDocuments).set({ cover, updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
}

export async function failDoc(db: Db, me: Me, id: string, message: string) {
  await docFor(db, me, id, true);
  await db.update(s.aiDocuments).set({ status: "error", error: message.slice(0, 300), updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
}

/**
 * Беттерді үзінділерге бөліп, іздеу индексін жасайды. Vектор қосулы болса, күйі «indexing» болып қалады:
 * векторлар embedStep арқылы бөліктеп есептеледі (бір сұрау ұзаққа созылмасын).
 */
export async function indexDoc(db: Db, me: Me, id: string): Promise<{ status: DocStatus; left: number }> {
  const d = await docFor(db, me, id, true);
  const pages = await db.select().from(s.aiDocumentPages).where(eq(s.aiDocumentPages.docId, id)).orderBy(asc(s.aiDocumentPages.n));
  const chunks = chunkPages(pages.map((p) => ({ n: p.n, text: p.text, heading: p.heading })));
  if (!chunks.length) {
    await db.update(s.aiDocuments).set({ status: "error", error: "Файлдан мәтін табылмады. Сапалы сканерленген не мәтіні бар PDF жүкте.", updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
    throw new HttpError(422, "Файлдан мәтін табылмады. Сапалы сканерленген не мәтіні бар PDF жүкте.");
  }
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await tx.delete(s.aiDocumentChunks).where(eq(s.aiDocumentChunks.docId, id));
    for (let i = 0; i < chunks.length; i += 200) await tx.insert(s.aiDocumentChunks).values(chunks.slice(i, i + 200).map((c) => ({ docId: id, page: c.page, heading: c.heading, text: c.text, norm: c.norm })));
  });
  const vector = embedReady() && (await vectorTable(db));
  const status: DocStatus = vector ? "indexing" : "ready";
  await db.update(s.aiDocuments).set({ status, error: null, chunks: chunks.length, ocrPages: pages.filter((p) => p.ocr).length, indexedAt: new Date(), updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
  if (!d.ownerId) await db.insert(s.adminLogs).values({ userId: me.id, action: "ai.doc.index", target: id, detail: { pages: pages.length, chunks: chunks.length } });
  return { status, left: vector ? chunks.length : 0 };
}

/** Келесі 64 үзіндінің векторын есептейді. Бәрі біткенде құжат «Дайын» болады. */
export async function embedStep(db: Db, me: Me, id: string): Promise<{ status: DocStatus; left: number; note?: string }> {
  const d = await docFor(db, me, id, true);
  if (!(embedReady() && (await vectorTable(db)))) {
    await db.update(s.aiDocuments).set({ status: "ready", updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
    return { status: "ready", left: 0 };
  }
  const todo = rows<{ id: number; text: string; heading: string | null }>(await db.execute(sql`select c.id, c.text, c.heading from ai_document_chunks c where c.doc_id = ${id} and not exists (select 1 from ai_embeddings e where e.chunk_id = c.id) order by c.id limit 64`));
  if (todo.length) {
    const input = todo.map((c) => `${c.heading ? `${c.heading}\n` : ""}${c.text}`);
    let vs: number[][];
    try {
      vs = await embedRetry(input);
    } catch (e) {
      // Voyage істемесе де кітап жоғалмайды: толық мәтінмен іздеу дайын, тек мағыналық индекс толмай қалады
      const code = e instanceof VoyageError ? e.status : 0;
      logError("[ai] Voyage векторлары", e instanceof Error ? e.message : e);
      const note = voyageNote(code);
      await db.update(s.aiDocuments).set({ status: "ready", updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
      if (!d.ownerId) await db.insert(s.adminLogs).values({ userId: me.id, action: "ai.doc.embed_error", target: id, detail: { status: code } });
      return { status: "ready", left: 0, note };
    }
    const values = sql.join(todo.map((c, i) => sql`(${c.id}, ${id}::uuid, ${EMBED_MODEL()}, ${vec(vs[i])}::vector)`), sql`, `);
    await db.execute(sql`insert into ai_embeddings (chunk_id, doc_id, model, embedding) values ${values} on conflict (chunk_id) do nothing`);
  }
  const [{ left }] = rows<{ left: number }>(await db.execute(sql`select count(*)::int as left from ai_document_chunks c where c.doc_id = ${id} and not exists (select 1 from ai_embeddings e where e.chunk_id = c.id)`));
  const status: DocStatus = left === 0 ? "ready" : "indexing";
  if (left === 0) await db.update(s.aiDocuments).set({ status, updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
  return { status, left };
}

/* ───────────── Өзгерту, өшіру ───────────── */

export const patchSchema = z.object({ meta: metaSchema.partial().optional(), enabled: z.boolean().optional() });

export async function patchDoc(db: Db, me: Me, id: string, x: z.infer<typeof patchSchema>) {
  const d = await docFor(db, me, id, true);
  if (d.ownerId && x.enabled !== undefined) throw new HttpError(400, "Бұл баптау тек кітапханаға арналған.");
  await db.update(s.aiDocuments).set({ ...(x.meta ?? {}), ...(x.enabled === undefined ? {} : { enabled: x.enabled }), updatedAt: new Date() }).where(eq(s.aiDocuments.id, id));
  if (!d.ownerId) await db.insert(s.adminLogs).values({ userId: me.id, action: "ai.doc.edit", target: id, detail: x });
}

/** Құжатты бүкіл беттерімен, үзінділерімен, векторларымен және файлымен бірге өшіреді. Бұрынғы жеке файлын иесі өзі өшіре алады. */
export async function deleteDoc(db: Db, me: Me, id: string) {
  const d = await docFor(db, me, id);
  if (!d.ownerId && me.role !== "admin") throw new HttpError(403, "Кітапхананы тек әкімші өзгертеді.");
  await db.delete(s.aiDocuments).where(eq(s.aiDocuments.id, id));
  await removeFile(d.storage, d.file, id);
  if (!d.ownerId) await db.insert(s.adminLogs).values({ userId: me.id, action: "ai.doc.delete", target: id, detail: { title: d.title } });
}

/* ───────────── Оқу ───────────── */

/** Қарау терезесіне: беттердің баспа нөмірлері мен тақырыптары. */
export async function pageMetas(db: Db, id: string): Promise<PageMeta[]> {
  return db.select({ n: s.aiDocumentPages.n, label: s.aiDocumentPages.label, heading: s.aiDocumentPages.heading }).from(s.aiDocumentPages).where(eq(s.aiDocumentPages.docId, id)).orderBy(asc(s.aiDocumentPages.n));
}

export async function pageTexts(db: Db, id: string, from: number, to: number) {
  return db.select({ n: s.aiDocumentPages.n, label: s.aiDocumentPages.label, heading: s.aiDocumentPages.heading, text: s.aiDocumentPages.text }).from(s.aiDocumentPages)
    .where(and(eq(s.aiDocumentPages.docId, id), sql`${s.aiDocumentPages.n} between ${from} and ${to}`)).orderBy(asc(s.aiDocumentPages.n));
}

/** Кітаптың ішінен іздеу: сөз кездесетін беттер және айналасындағы мәтін. */
export async function findInDoc(db: Db, id: string, q: string) {
  const term = q.trim().slice(0, 80);
  if (term.length < 2) return [];
  const r = await db.select({ n: s.aiDocumentPages.n, label: s.aiDocumentPages.label, text: s.aiDocumentPages.text }).from(s.aiDocumentPages)
    .where(and(eq(s.aiDocumentPages.docId, id), ilike(s.aiDocumentPages.text, `%${term.replace(/[%_\\]/g, "\\$&")}%`))).orderBy(asc(s.aiDocumentPages.n)).limit(60);
  const low = term.toLowerCase();
  return r.map((p) => {
    const i = p.text.toLowerCase().indexOf(low);
    const a = Math.max(0, i - 70);
    return { n: p.n, label: p.label, snippet: `${a > 0 ? "…" : ""}${p.text.slice(a, i + term.length + 90).replace(/\s+/g, " ").trim()}…` };
  });
}

export async function coverOf(db: Db, id: string): Promise<string | null> {
  const [d] = await db.select({ cover: s.aiDocuments.cover }).from(s.aiDocuments).where(eq(s.aiDocuments.id, id));
  return d?.cover ?? null;
}

