import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { COURSE, LEAD_STATUS, LEAD_STATUSES, type LeadStatus, VERDICT, VERDICTS, type Verdict } from "@/lib/course";
import { kzWhen } from "@/lib/olympiad";
import { isAutoNick } from "@/lib/kz";
import { type LeadEvent, type LeadRow, PHONE_WHY, toCsv } from "@/lib/report";
import { sourceName } from "@/lib/source";
import { accessOf, activeAccess, activeNow } from "./access";
import { type Db, schema as s } from "./db";
import { devicesOf, videoMark } from "./device";
import { HttpError } from "./http";
import { logAdmin } from "./rating";
import { contactsOf, needSales, seenBy } from "./report";
import { type Me, limit } from "./users";

/*
 * Сату бөлімі: менеджер мен әкімшінің «Тіркелгендер» беті. Әр оқушыға бір жол: тіркелгенде жазған деректері, сабақтар мен ойындарға рұқсаты, сертификаты, қоңырау күйі, түсініктемесі.
 * Курсқа қызыққандар менеджерге WhatsApp-та өзі жазады, сондықтан мұнда бөлек тізім болып шықпайды.
 * Келісімі жоқ не оны қайтарып алған оқушы тізімде қалады, бірақ нөмірі мен қоңырау батырмасы жабық.
 */

const A = s.courseAccess, L = s.leads, H = s.leadEvents, U = s.users, PR = s.profiles, Q = s.ubtCertificates, G = s.gameSessions, T = s.ubtAttempts;
const isUuid = (id: string) => z.uuid().safeParse(id).success;
const staffName = sql<string>`coalesce(${U.firstName}, ${PR.nick})`;

export async function managers(db: Db): Promise<{ id: string; name: string }[]> {
  return db.select({ id: U.id, name: staffName }).from(U).innerJoin(PR, eq(PR.userId, U.id)).where(and(inArray(U.role, ["manager", "admin"]), eq(U.disabled, false))).orderBy(asc(PR.nick));
}

/** Карточкасы жоқ оқушыға карточка ашады: бұл нұсқаға дейін тіркелгендер де, басқа рөлден оқушыға ауысқандар да тізімге түседі. */
const fillCards = (db: Db) => db.execute(sql`insert into leads (user_id, course_id, created_at, updated_at) select u.id, ${COURSE}, u.created_at, u.created_at from users u
  where u.role = 'student' and not exists (select 1 from leads l where l.user_id = u.id and l.course_id = ${COURSE} and l.closed_at is null) on conflict do nothing`);

async function rows(db: Db, one?: string): Promise<LeadRow[]> {
  const list = await db.select({ l: L, name: sql<string | null>`coalesce(${U.fullName}, ${U.firstName})`, nick: PR.nick, grade: PR.grade, source: U.source, at: U.createdAt, seen: U.lastSeenAt })
    .from(L).innerJoin(U, eq(U.id, L.userId)).innerJoin(PR, eq(PR.userId, U.id))
    .where(and(eq(U.role, "student"), eq(L.courseId, COURSE), isNull(L.closedAt), one ? eq(L.id, one) : undefined)).orderBy(desc(U.createdAt)).limit(20_000);
  if (!list.length) return [];
  const contacts = await contactsOf(db, [...new Set(list.map((x) => x.l.userId))]);
  const names = new Map((await managers(db)).map((m) => [m.id, m.name]));
  const ev = new Map((await db.select({ id: H.leadId, call: sql<string | null>`max(${H.createdAt}) filter (where ${H.kind} = 'call')` })
    .from(H).where(one ? eq(H.leadId, one) : undefined).groupBy(H.leadId)).map((x) => [x.id, x]));
  const best = sql`${G.correct}::float / nullif(${G.total}, 0) desc nulls last`;
  const certs = new Map((await db.select({ id: Q.userId, n: sql<number>`count(*)::int`, got: sql<number>`(array_agg(${G.correct} order by ${best}))[1]`, max: sql<number>`(array_agg(${G.total} order by ${best}))[1]` })
    .from(Q).innerJoin(G, eq(G.id, Q.sessionId)).leftJoin(T, eq(T.sessionId, Q.sessionId)).where(and(isNull(G.hiddenAt), sql`coalesce(${T.review}, 'none') <> 'dq'`, one ? eq(Q.userId, list[0].l.userId) : undefined)).groupBy(Q.userId)).map(({ id, ...x }) => [id, x]));
  const access = await accessOf(db, one ? [list[0].l.userId] : undefined);
  const devices = await devicesOf(db, list.map((x) => x.l.userId));
  return list.map(({ l, ...x }) => {
    const e = ev.get(l.id);
    return {
      id: l.id, userId: l.userId, name: x.name, nick: isAutoNick(x.nick) ? null : x.nick, grade: x.grade, registeredAt: x.at.getTime(), lastAt: x.seen?.getTime() ?? null,
      status: l.status as LeadStatus, verdict: l.verdict as Verdict | null, updatedAt: l.updatedAt.getTime(),
      source: sourceName(x.source), certs: certs.get(l.userId) ?? null, access: access.get(l.userId) ?? null, device: devices.get(l.userId) ?? null, mark: videoMark(l.userId), managerId: l.managerId, manager: l.managerId ? names.get(l.managerId) ?? "Бұрынғы қызметкер" : null,
      note: l.note, callbackAt: l.callbackAt?.getTime() ?? null, calledAt: e?.call ? new Date(e.call).getTime() : null, contact: contacts.get(l.userId)!,
    };
  });
}

export async function leadList(db: Db, me: Me) {
  needSales(me);
  await seenBy(db, me, "Лидтерді қарау");
  await fillCards(db);
  return { list: await rows(db), managers: await managers(db), me: me.id };
}

async function oneRow(db: Db, id: string): Promise<LeadRow> {
  const [r] = isUuid(id) ? await rows(db, id) : [];
  if (!r) throw new HttpError(404, "Оқушы табылмады.");
  return r;
}

export async function leadDetail(db: Db, me: Me, id: string): Promise<{ row: LeadRow; events: LeadEvent[]; managers: { id: string; name: string }[] }> {
  needSales(me);
  const row = await oneRow(db, id);
  const events = await db.select({ at: H.createdAt, kind: H.kind, page: H.page, ref: H.ref, source: H.source, detail: H.detail, by: sql<string | null>`coalesce(${U.firstName}, ${PR.nick})` }).from(H).leftJoin(U, eq(U.id, H.by)).leftJoin(PR, eq(PR.userId, H.by)).where(eq(H.leadId, id)).orderBy(desc(H.createdAt), desc(H.id)).limit(200);
  return { row, events: events.map((e) => ({ ...e, at: e.at.getTime(), source: e.source ? sourceName(e.source) : null })), managers: await managers(db) };
}

export const leadPatch = z.object({
  status: z.enum(LEAD_STATUSES).optional(), verdict: z.enum(VERDICTS).nullable().optional(), note: z.string().trim().max(1000, "Түсініктеме 1000 таңбадан аспасын.").optional(),
  callbackAt: z.number().int().positive().nullable().optional(), managerId: z.uuid().nullable().optional(),
});

/** Қоңырау күйі, түсініктеме, кейін хабарласу уақыты, менеджер. Әр өзгеріс тарихқа жазылады. */
export async function patchLead(db: Db, me: Me, id: string, x: z.infer<typeof leadPatch>, now = Date.now()) {
  needSales(me);
  await oneRow(db, id);
  const at = new Date(now);
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [l] = await tx.select().from(L).where(eq(L.id, id)).for("update");
    if (!l) throw new HttpError(404, "Оқушы табылмады.");
    const set: Partial<typeof L.$inferInsert> = {};
    const ev: { kind: string; detail: string }[] = [];
    if (x.callbackAt !== undefined && x.callbackAt !== (l.callbackAt?.getTime() ?? null)) {
      if (x.callbackAt !== null && x.callbackAt <= now) throw new HttpError(400, "Кейін хабарласу уақыты болашақта болсын.");
      if (x.callbackAt !== null && (await contactsOf(tx, [l.userId])).get(l.userId)?.why) throw new HttpError(409, "Қоңырауға рұқсат жоқ: қайта хабарласу уақыты қойылмайды.");
      set.callbackAt = x.callbackAt === null ? null : new Date(x.callbackAt);
      ev.push({ kind: "callback", detail: x.callbackAt === null ? "Уақыты алынды" : kzWhen(x.callbackAt) });
    }
    if (x.managerId !== undefined && x.managerId !== l.managerId) {
      const m = x.managerId && (await managers(tx)).find((k) => k.id === x.managerId);
      if (x.managerId && !m) throw new HttpError(400, "Менеджер табылмады.");
      set.managerId = x.managerId;
      ev.push({ kind: "assign", detail: m ? m.name : "Менеджерсіз" });
    }
    if (x.note !== undefined && x.note !== l.note) { set.note = x.note; ev.push({ kind: "note", detail: x.note.slice(0, 1000) || "Түсініктеме өшірілді" }); }
    if (x.status && x.status !== l.status) {
      set.status = x.status;
      ev.push({ kind: "status", detail: x.status });
    }
    if (x.verdict !== undefined && x.verdict !== l.verdict) { set.verdict = x.verdict; ev.push({ kind: "verdict", detail: x.verdict ?? "" }); }
    if (!ev.length) return;
    await tx.update(L).set({ ...set, updatedAt: at }).where(eq(L.id, id));
    await tx.insert(H).values(ev.map((e) => ({ leadId: id, ...e, by: me.id, createdAt: at })));
    await logAdmin(tx, me.id, "Лидті өзгерту", id, { kinds: ev.map((e) => e.kind), ...(x.status ? { status: x.status } : {}), ...(x.verdict !== undefined ? { verdict: x.verdict } : {}) });
  });
  return leadDetail(db, me, id);
}

/**
 * «Рұқсат беру» мен «Рұқсатты жабу»: видеосабақтар мен ойындарды осы ғана ашады не жабады. Менеджер де, әкімші де істейді, әр әрекет тарих пен журналға жазылады.
 * Жабылғанда оқушының прогресі, XP-і мен сертификаттары сақталады: қайта ашылса, сол жерден жалғастырады.
 */
export async function setAccess(db: Db, me: Me, id: string, on: boolean, now = Date.now()) {
  needSales(me);
  await oneRow(db, id);
  const at = new Date(now);
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    // Карточка құлыпталады: екі менеджер қатар басса да, екі рұқсат ашылмайды
    const [l] = await tx.select({ user: L.userId }).from(L).where(eq(L.id, id)).for("update");
    if (!l) throw new HttpError(404, "Оқушы табылмады.");
    if ((await activeAccess(tx, l.user, COURSE, now)) === on) return;
    if (on) {
      await tx.insert(A).values({ userId: l.user, courseId: COURSE, startsAt: at, grantedBy: me.id });
      await tx.insert(s.notifications).values({ userId: l.user, title: "Сабақтарың ашылды", text: "Видеосабақтар мен ойындар енді саған ашық. Сәттілік!", href: "/videos" });
    } else await tx.update(A).set({ revokedAt: at, revokedBy: me.id }).where(and(eq(A.userId, l.user), activeNow(COURSE, now)));
    await tx.update(L).set({ updatedAt: at }).where(eq(L.id, id));
    await tx.insert(H).values({ leadId: id, kind: "access", detail: on ? "Ашылды" : "Жабылды", by: me.id, createdAt: at });
    await logAdmin(tx, me.id, on ? "Сабақтарға рұқсат беру" : "Сабақтарға рұқсатты жабу", l.user);
  });
  return leadDetail(db, me, id);
}

/** «Қоңырау шалу». Әр басқанда келісім мен расталған нөмір қайта тексеріледі, нөмір тек осы сәтте рұқсат болса беріледі. */
export async function callLead(db: Db, me: Me, user: string, now = Date.now()): Promise<{ phone: string; tel: string; guardian: string | null }> {
  needSales(me);
  if (!isUuid(user)) throw new HttpError(404, "Оқушы табылмады.");
  await limit(db, `sales:call:${me.id}`, 300, 3600);
  const c = (await contactsOf(db, [user])).get(user);
  if (!c?.phone) throw new HttpError(409, c?.why === "consent" ? "Оқушы қоңырауға келісім бермеген не оны қайтарып алған. Қоңырау шалуға болмайды." : "Оқушының расталған нөмірі жоқ.");
  const [card] = await db.select({ id: L.id }).from(L).where(and(eq(L.userId, user), isNull(L.closedAt))).orderBy(desc(L.createdAt)).limit(1);
  if (card) {
    await db.insert(H).values({ leadId: card.id, kind: "call", by: me.id, createdAt: new Date(now) });
    await db.update(L).set({ updatedAt: new Date(now) }).where(eq(L.id, card.id));
  }
  await logAdmin(db, me.id, "Қоңырау шалу", user, { lead: card?.id ?? null });
  return { phone: c.phone, tel: `tel:${c.phone.replace(/[^\d+]/g, "")}`, guardian: c.guardian };
}

const day = (t: number | null) => (t === null ? "" : new Date(t + 5 * 3_600_000).toISOString().slice(0, 16).replace("T", " "));

/** Экспорт экрандағы құқықпен шығады: келісімі жоқ оқушының нөмірі файлға түспейді. ids — экрандағы сүзгіден өткен жолдар. */
export async function exportLeads(db: Db, me: Me, ids: string[]): Promise<string> {
  needSales(me);
  const on = new Set(ids);
  const list = (await rows(db)).filter((r) => on.has(r.id));
  await logAdmin(db, me.id, "Лидтер экспорты", "leads", { n: list.length });
  return toCsv(["Аты", "Телефон", "Сыныбы", "Тіркелген уақыты", "Қоңырау", "Түсініктеме", "Жазба", "Сабақтар мен ойындар", "Сертификат саны", "Үздік ұпайы", "Ең жоғары ұпай", "Келу көзі", "Менеджер", "Кейін хабарласу"],
    list.map((r) => [r.name ?? r.nick, r.contact.phone ?? PHONE_WHY[r.contact.why ?? "none"], r.grade, day(r.registeredAt), LEAD_STATUS[r.status], r.verdict ? VERDICT[r.verdict] : "", r.note, r.access ? "Ашық" : "Жабық", r.certs?.n ?? 0, r.certs?.got ?? "", r.certs?.max ?? "", r.source, r.manager, day(r.callbackAt)]));
}
