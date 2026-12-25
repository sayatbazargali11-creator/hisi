import "server-only";
import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Attach, type Bookmark, type ConvItem, type Msg, type MsgStatus, type Mode, NOTE_KINDS, type Note, type NoteKind, type Source, type Style } from "@/lib/ai/types";
import { type Db, schema as s } from "../db";
import { HttpError } from "../http";
import { dayOf } from "../progress";
import type { Me } from "../users";
import { rowToSource } from "./chat";
import { docFor } from "./docs";
import { removeFile } from "./files";

const uuid = (id: string, what = "Чат табылмады.") => { if (!z.uuid().safeParse(id).success) throw new HttpError(404, what); return id; };
const like = (q: string) => `%${q.trim().slice(0, 80).replace(/[%_\\]/g, "\\$&")}%`;

/* ───────────── Чаттар ───────────── */

/** Оқушының чаттары. q берілсе, атауы мен хабарларының ішінен ізделеді. */
export async function listConversations(db: Db, me: Me, q = ""): Promise<ConvItem[]> {
  const c = s.aiConversations;
  const where = q.trim().length >= 2
    ? and(eq(c.userId, me.id), or(ilike(c.title, like(q)), inArray(c.id, db.select({ id: s.aiMessages.conversationId }).from(s.aiMessages).where(and(eq(s.aiMessages.userId, me.id), ilike(s.aiMessages.text, like(q)))))))
    : eq(c.userId, me.id);
  const r = await db.select({ id: c.id, title: c.title, pinned: c.pinned, at: c.updatedAt, scope: c.scope }).from(c).where(where).orderBy(desc(c.pinned), desc(c.updatedAt)).limit(300);
  return r.map((x) => ({ ...x, at: x.at.getTime() }));
}

async function own(db: Db, me: Me, id: string) {
  uuid(id);
  const [c] = await db.select().from(s.aiConversations).where(eq(s.aiConversations.id, id));
  if (!c || c.userId !== me.id) throw new HttpError(404, "Чат табылмады.");
  return c;
}

/** Чаттың барлық хабары дереккөздерімен және оқушының бағасымен. */
export async function conversation(db: Db, me: Me, id: string): Promise<{ conv: ConvItem; messages: Msg[] }> {
  const c = await own(db, me, id);
  const ms = await db.select().from(s.aiMessages).where(eq(s.aiMessages.conversationId, id)).orderBy(asc(s.aiMessages.createdAt)).limit(400);
  const ids = ms.map((m) => m.id);
  const src = ids.length ? await db.select().from(s.aiSources).where(inArray(s.aiSources.messageId, ids)).orderBy(asc(s.aiSources.n)) : [];
  const votes = ids.length ? await db.select({ id: s.aiFeedback.messageId, v: s.aiFeedback.value }).from(s.aiFeedback).where(and(inArray(s.aiFeedback.messageId, ids), eq(s.aiFeedback.userId, me.id))) : [];
  const docIds = [...new Set(src.map((x) => x.docId).filter((x): x is string => !!x))];
  const grades = docIds.length ? await db.select({ id: s.aiDocuments.id, grade: s.aiDocuments.grade }).from(s.aiDocuments).where(inArray(s.aiDocuments.id, docIds)) : [];
  return {
    conv: { id: c.id, title: c.title, pinned: c.pinned, at: c.updatedAt.getTime(), scope: c.scope },
    messages: ms.map((m) => ({
      id: m.id, role: m.role as Msg["role"], text: m.text, mode: m.mode as Mode, style: m.style as Style, status: m.status as MsgStatus,
      sources: src.filter((x) => x.messageId === m.id).map((x) => rowToSource(x, grades.find((g) => g.id === x.docId)?.grade ?? "")),
      attach: m.attach as Attach[], at: m.createdAt.getTime(), ms: m.ms, vote: votes.find((v) => v.id === m.id)?.v ?? null,
    })),
  };
}

export const convPatch = z.object({ title: z.string().trim().min(1, "Атауын жаз.").max(80).optional(), pinned: z.boolean().optional() });

export async function patchConversation(db: Db, me: Me, id: string, x: z.infer<typeof convPatch>) {
  await own(db, me, id);
  await db.update(s.aiConversations).set({ ...(x.title ? { title: x.title } : {}), ...(x.pinned === undefined ? {} : { pinned: x.pinned }) }).where(eq(s.aiConversations.id, id));
}

export async function deleteConversation(db: Db, me: Me, id: string) {
  await own(db, me, id);
  await db.delete(s.aiConversations).where(eq(s.aiConversations.id, id));
}

/* ───────────── Баға ───────────── */

export const feedbackSchema = z.object({ messageId: z.uuid(), value: z.union([z.literal(1), z.literal(-1), z.literal(0)]), reason: z.string().trim().max(300).optional() });

export async function feedback(db: Db, me: Me, x: z.infer<typeof feedbackSchema>) {
  const [m] = await db.select({ userId: s.aiMessages.userId, role: s.aiMessages.role }).from(s.aiMessages).where(eq(s.aiMessages.id, x.messageId));
  if (!m || m.userId !== me.id || m.role !== "assistant") throw new HttpError(404, "Жауап табылмады.");
  if (x.value === 0) { await db.delete(s.aiFeedback).where(and(eq(s.aiFeedback.messageId, x.messageId), eq(s.aiFeedback.userId, me.id))); return; }
  await db.insert(s.aiFeedback).values({ messageId: x.messageId, userId: me.id, value: x.value, reason: x.reason ?? null })
    .onConflictDoUpdate({ target: [s.aiFeedback.messageId, s.aiFeedback.userId], set: { value: x.value, reason: x.reason ?? null, createdAt: new Date() } });
}

/* ───────────── Сақталғандар мен конспектілер ───────────── */

const sourceSchema = z.union([
  z.object({ n: z.number().int(), kind: z.literal("book"), docId: z.string(), title: z.string().max(300), grade: z.string().max(40), page: z.number().int(), label: z.string().max(16).nullable(), heading: z.string().max(200).nullable(), quote: z.string().max(1500) }),
  z.object({ n: z.number().int(), kind: z.literal("web"), url: z.url().max(2000), title: z.string().max(300), domain: z.string().max(200), age: z.string().max(60).nullable(), quote: z.string().max(800), trusted: z.boolean() }),
]);

export const noteSchema = z.object({
  kind: z.enum(NOTE_KINDS),
  title: z.string().trim().min(1, "Атауын жаз.").max(160),
  body: z.string().max(40_000),
  sources: z.array(sourceSchema).max(40).default([]),
  messageId: z.uuid().nullable().default(null),
  docId: z.uuid().nullable().default(null),
  page: z.number().int().min(1).max(3000).nullable().default(null),
});
export const notePatch = z.object({ title: z.string().trim().min(1).max(160).optional(), body: z.string().max(40_000).optional() });

const noteOf = (n: typeof s.aiNotes.$inferSelect): Note => ({ id: n.id, kind: n.kind as NoteKind, title: n.title, body: n.body, sources: n.sources as Source[], docId: n.docId, page: n.page, at: n.createdAt.getTime(), updated: n.updatedAt.getTime() });

export async function listNotes(db: Db, me: Me, kind?: NoteKind): Promise<Note[]> {
  const r = await db.select().from(s.aiNotes).where(and(eq(s.aiNotes.userId, me.id), kind ? eq(s.aiNotes.kind, kind) : undefined)).orderBy(desc(s.aiNotes.updatedAt)).limit(500);
  return r.map(noteOf);
}

export async function createNote(db: Db, me: Me, x: z.infer<typeof noteSchema>): Promise<Note> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.aiNotes).where(eq(s.aiNotes.userId, me.id));
  if (n >= 500) throw new HttpError(409, "Сақталғандар тым көп (500). Ескілерін өшіріп, қайталап көр.");
  if (x.messageId) {
    const [m] = await db.select({ userId: s.aiMessages.userId }).from(s.aiMessages).where(eq(s.aiMessages.id, x.messageId));
    if (!m || m.userId !== me.id) throw new HttpError(404, "Жауап табылмады.");
  }
  if (x.docId) await docFor(db, me, x.docId);
  const [r] = await db.insert(s.aiNotes).values({ userId: me.id, ...x }).returning();
  return noteOf(r);
}

async function ownNote(db: Db, me: Me, id: string) {
  uuid(id, "Жазба табылмады.");
  const [n] = await db.select({ userId: s.aiNotes.userId }).from(s.aiNotes).where(eq(s.aiNotes.id, id));
  if (!n || n.userId !== me.id) throw new HttpError(404, "Жазба табылмады.");
}

export async function patchNote(db: Db, me: Me, id: string, x: z.infer<typeof notePatch>) {
  await ownNote(db, me, id);
  await db.update(s.aiNotes).set({ ...x, updatedAt: new Date() }).where(eq(s.aiNotes.id, id));
}

export async function deleteNote(db: Db, me: Me, id: string) {
  await ownNote(db, me, id);
  await db.delete(s.aiNotes).where(eq(s.aiNotes.id, id));
}

/* ───────────── Бетбелгілер ───────────── */

export async function bookmarks(db: Db, me: Me, docId: string): Promise<Bookmark[]> {
  await docFor(db, me, docId);
  const r = await db.select().from(s.aiBookmarks).where(and(eq(s.aiBookmarks.userId, me.id), eq(s.aiBookmarks.docId, docId))).orderBy(asc(s.aiBookmarks.page));
  return r.map((b) => ({ docId: b.docId, page: b.page, note: b.note, at: b.createdAt.getTime() }));
}

export const bookmarkSchema = z.object({ docId: z.uuid(), page: z.number().int().min(1).max(3000), on: z.boolean(), note: z.string().trim().max(200).default("") });

export async function setBookmark(db: Db, me: Me, x: z.infer<typeof bookmarkSchema>) {
  await docFor(db, me, x.docId);
  if (!x.on) { await db.delete(s.aiBookmarks).where(and(eq(s.aiBookmarks.userId, me.id), eq(s.aiBookmarks.docId, x.docId), eq(s.aiBookmarks.page, x.page))); return; }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.aiBookmarks).where(eq(s.aiBookmarks.userId, me.id));
  if (n >= 400) throw new HttpError(409, "Бетбелгі тым көп.");
  await db.insert(s.aiBookmarks).values({ userId: me.id, docId: x.docId, page: x.page, note: x.note })
    .onConflictDoUpdate({ target: [s.aiBookmarks.userId, s.aiBookmarks.docId, s.aiBookmarks.page], set: { note: x.note } });
}

/* ───────────── Барлық деректі өшіру ───────────── */

/** Оқушының HiSi AI-дағы бүкіл дерегі: чаттар, сақталғандар, тесттер, бетбелгілер, өз файлдары. Шығын журналы иесіз қалады (аналитика үшін). */
export async function wipe(db: Db, me: Me) {
  const docs = await db.select({ id: s.aiDocuments.id, storage: s.aiDocuments.storage, file: s.aiDocuments.file }).from(s.aiDocuments).where(eq(s.aiDocuments.ownerId, me.id));
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await tx.delete(s.aiQuizzes).where(eq(s.aiQuizzes.userId, me.id));
    await tx.delete(s.aiNotes).where(eq(s.aiNotes.userId, me.id));
    await tx.delete(s.aiBookmarks).where(eq(s.aiBookmarks.userId, me.id));
    await tx.delete(s.aiFeedback).where(eq(s.aiFeedback.userId, me.id));
    await tx.delete(s.aiConversations).where(eq(s.aiConversations.userId, me.id));
    await tx.delete(s.aiDocuments).where(eq(s.aiDocuments.ownerId, me.id));
    // Бүгінгі сұраулар есепте қалады: тарихты өшіріп, шекті жаңартуға болмайды (апталық есеп ai_requests кестесінде, ол да қалады)
    await tx.update(s.aiUsage).set({ userId: null }).where(and(eq(s.aiUsage.userId, me.id), ne(s.aiUsage.day, dayOf(Date.now()))));
  });
  for (const d of docs) await removeFile(d.storage, d.file, d.id);
}
