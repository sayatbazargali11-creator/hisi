import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { CALL, type CallState } from "@/lib/consent";
import { COURSE, type applySchema } from "@/lib/course";
import type { Source } from "@/lib/source";
import { activeAccess, courseRow, isStaff } from "./access";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { logAdmin } from "./rating";
import { dataPlace } from "./site";
import { type Me, limit } from "./users";

/*
 * Байланысқа келісім және курсқа өтінім.
 * Келісім: contact_consents, күшіндегісі — withdrawn_at бос жол. Тіркелген әр оқушыға бір карточка (leads), барлық қызығушылық көзі lead_events тарихында.
 * Өтінім жібермеген оқушының карточкасында applied_at бос болады.
 */

const K = s.contactConsents, L = s.leads, H = s.leadEvents;
type Read = Pick<Db, "select">;

const live = (userId: string) => and(eq(K.userId, userId), eq(K.purpose, CALL.purpose), isNull(K.withdrawnAt));

export async function callState(db: Read, userId: string): Promise<CallState> {
  const [r] = await db.select({ at: K.givenAt }).from(K).where(live(userId));
  return { on: !!r, at: r?.at.getTime() ?? null };
}

const openCard = (userId: string, courseId: string) => and(eq(L.userId, userId), eq(L.courseId, courseId), isNull(L.closedAt));

/** Ашық карточканы табады не ашады. Транзакция ішінде шақырылады: ішінара бірегей индекс екінші карточканы болдырмайды. */
export async function cardOf(tx: Db, userId: string, courseId: string, at: Date) {
  await tx.insert(L).values({ userId, courseId, createdAt: at, updatedAt: at }).onConflictDoNothing({ target: [L.userId, L.courseId], where: sql`closed_at is null` });
  const [r] = await tx.select().from(L).where(openCard(userId, courseId)).for("update");
  return r;
}

type From = { page: string; ref?: string | null; source?: Source | null };

/** Келісімді жазады. Бұрын берілген келісім күшінде болса, мәтіні ескірмесе, өзгермейді. */
export async function giveCall(tx: Db, userId: string, from: From, now = Date.now()) {
  const at = new Date(now);
  const [had] = await tx.select().from(K).where(live(userId)).for("update");
  if (had?.version === CALL.v) return;
  if (had) await tx.update(K).set({ withdrawnAt: at, withdrawnFrom: "жаңартылды" }).where(eq(K.id, had.id));
  await tx.insert(K).values({ userId, purpose: CALL.purpose, version: CALL.v, text: CALL.text, by: "self", place: dataPlace(), givenAt: at });
  await logAdmin(tx, userId, "Қоңырауға келісім берілді", userId, { version: CALL.v, page: from.page });
  const card = await cardOf(tx, userId, COURSE, at);
  await tx.insert(H).values({ leadId: card.id, kind: "consent", page: from.page, ref: from.ref, source: from.source, detail: CALL.v, createdAt: at });
}

/** Келісімді қайтарып алу: нөмір, қоңырау, кезек және экспорт сол сәттен жабылады (олар әр сұрауда осы жолды тексереді). */
export async function withdrawCall(db: Db, userId: string, from: string, now = Date.now()): Promise<CallState> {
  const at = new Date(now);
  await db.transaction(async (tx) => {
    const rows = await tx.update(K).set({ withdrawnAt: at, withdrawnFrom: from }).where(live(userId)).returning({ id: K.id });
    if (!rows.length) return;
    await logAdmin(tx, userId, "Қоңырауға келісім қайтарылды", userId, { page: from });
    const cards = await tx.update(L).set({ callbackAt: null, updatedAt: at }).where(and(eq(L.userId, userId), isNull(L.closedAt))).returning({ id: L.id });
    if (cards.length) await tx.insert(H).values(cards.map((c) => ({ leadId: c.id, kind: "withdraw", page: from, createdAt: at })));
  });
  return callState(db, userId);
}

export async function saveCall(db: Db, me: Me, from: From, now = Date.now()): Promise<CallState> {
  await limit(db, `call:${me.id}`, 20, 3600);
  await db.transaction((tx) => giveCall(tx as unknown as Db, me.id, from, now));
  return callState(db, me.id);
}

export async function openLead(db: Read, userId: string, courseId = COURSE): Promise<{ at: number } | null> {
  const [r] = await db.select({ at: L.appliedAt }).from(L).where(openCard(userId, courseId));
  return r?.at ? { at: r.at.getTime() } : null;
}


/**
 * Оқушы курсқа қосылу батырмасын басты (Telegram не WhatsApp ашылады): қай бетте басқаны ғана жазылады. Батырма қайта басылса, сол key келеді: тарихқа екінші жол түспейді.
 * Ашық карточка болса, жаңасы ашылмайды, тек қызығушылық көзі тарихқа қосылады.
 */
export async function apply(db: Db, me: Me, x: z.infer<typeof applySchema>, now = Date.now()) {
  if (isStaff(me)) throw new HttpError(409, "Өтінім оқушы аккаунтынан беріледі.");
  await limit(db, `apply:${me.id}`, 12, 3600);
  const course = await courseRow(db, x.courseId);
  if (!course.active) throw new HttpError(409, "Бұл курсқа қазір өтінім қабылданбайды.");
  if (await activeAccess(db, me.id, COURSE, now)) throw new HttpError(409, "Сабақтарың ашық, өтінім берудің қажеті жоқ.");
  const at = new Date(now);
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    // Екі құрылғыдан қатар келген өтінім кезекпен өңделеді
    await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.id, me.id)).for("update");
    const [dup] = await tx.select({ id: H.id, owner: L.userId }).from(H).innerJoin(L, eq(L.id, H.leadId)).where(eq(H.key, x.key));
    if (dup) { if (dup.owner !== me.id) throw new HttpError(409, "Өтінім қабылданбады. Бетті жаңартып, қайталап көр."); return; }
    if (x.call) await giveCall(tx, me.id, { page: x.from, ref: x.ref, source: x.source as Source | undefined }, now);
    const card = await cardOf(tx, me.id, x.courseId, at);
    await tx.update(L).set({ appliedAt: card.appliedAt ?? at, updatedAt: at }).where(eq(L.id, card.id));
    await tx.insert(H).values({ leadId: card.id, kind: "apply", key: x.key, page: x.from, ref: x.ref, source: x.source as Source | undefined, createdAt: at });
  });
  return openLead(db, me.id, x.courseId);
}

/** Оқушының жеке карточкасына: барлық келісімі мен өтінім тарихы. */
export async function contactHistory(db: Read, userId: string) {
  const consents = await db.select().from(K).where(eq(K.userId, userId)).orderBy(desc(K.givenAt));
  const cards = await db.select().from(L).where(eq(L.userId, userId)).orderBy(desc(L.createdAt));
  return { consents, cards };
}