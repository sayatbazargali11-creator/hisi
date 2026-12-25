import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { HOME } from "@/lib/cert";
import { POLICY } from "@/lib/consent";
import { COURSE } from "@/lib/course";
import { showPhone, toPhone } from "@/lib/phone";
import { activeAccess } from "./access";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { cardOf, giveCall } from "./leads";
import { logAdmin } from "./rating";
import { readSetting, writeSetting } from "./settings";
import { canPush, tgCall } from "./tg-api";
import { type Me, UNSET, insertUser, limit, newLogin, newNick, seal } from "./users";

/*
 * Боттағы төлем, қолмен тексеріледі: оқушы Kaspi сілтемесімен төлейді → чегін ботқа жібереді → чек менеджерлерге батырмаларымен барады → менеджер «Доступ беру» дегенде аккаунт пен доступ ашылады.
 * Сату әкімші ботқа төлем сілтемесін жазғанда ғана қосылады (/link), сондықтан дайын болмай тұрып оқушыларға көрінбейді.
 * Чектің өзі біздің серверде сақталмайды, тек Telegram-дағы файлының белгісі жазылады.
 */

export const PRICE = 990;
/** Доступ бәріне бірдей осы сәтте жабылады: 2027 жылғы 1 шілде, Алматы уақыты. Одан кейін сатылмайды. */
export const ACCESS_END = Date.parse("2027-07-01T00:00:00+05:00");
/** Сол мерзімнің жазылуы: боттың хабарында да, лендингтегі билетте де осы тұрады. */
export const ACCESS_UNTIL = "2027 жылғы 1 шілдеге дейін";
export const ENTER = "Сайтқа кіру", SWAP = "Чекті ауыстыру";

const O = s.tgOrders, W = s.tgStaff;
type Order = typeof O.$inferSelect;
const LINK_LIFE = 86_400_000, DAY = 86_400_000;

export interface Say { text: string; markup: object }
export interface Receipt { kind: "photo" | "document"; id: string; key: string }
const HIDE = { remove_keyboard: true };
const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? HOME).replace(/\/$/, "");
const plain = (text: string): Say => ({ text, markup: HIDE });

/* ───────────── Төлем сілтемесі ───────────── */

const saleSchema = z.object({ link: z.string().nullable() });
const saleLink = async (db: Db) => (await readSetting(db, "tg_sale", saleSchema, { link: null })).link;
/** Төлем сілтемесі тек Kaspi-дің өз мекенжайы бола алады. */
export function kaspiLink(x: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(x) ? x : `https://${x}`);
    return u.protocol === "https:" && !u.username && /(^|\.)kaspi\.kz$/.test(u.hostname) && u.pathname.length > 1 ? u.href : null;
  } catch { return null; }
}
/** Бот оқушыға тіркелу мен төлемді ұсына ма. */
export const saleOn = async (db: Db) => canPush() && !!(await saleLink(db));

/* ───────────── Доступ ───────────── */

/** Доступ ашылған соңғы хабар. Аккаунтты бот ашқан болса, құпиясөз қоятын бір реттік сілтеме беріледі, әйтпесе жай кіру беті. */
async function opened(db: Db, phone: string, head: string, now: number): Promise<Say> {
  const markup = { keyboard: [[{ text: ENTER }]], resize_keyboard: true };
  const [u] = await db.select({ hash: s.users.passwordHash }).from(s.users).where(eq(s.users.phone, phone));
  if (u?.hash !== UNSET) return { text: `${head}\n\nСайтқа телефон нөміріңмен және құпиясөзіңмен кір:\n${site()}/login`, markup };
  const ticket = randomBytes(32).toString("base64url");
  await db.insert(s.passwordResets).values({ ticketHash: seal(ticket), phone, verified: true, expiresAt: new Date(now + LINK_LIFE) });
  // Билет # белгісінен кейін тұрады: ол серверге де, журналға да түспейді
  return { text: `${head}\n\nСайтқа кіру үшін мына сілтемені ашып, өзіңе құпиясөз қой:\n${site()}/login#set=${ticket}\n\nСілтемені ешкімге жіберме. Ол бір тәулік жарайды, кейін «${ENTER}» дегенді басып, жаңасын аласың.`, markup };
}
const PAID = "Төлемің расталды, HiSi саған ашылды!";
const REJECTED = "Менеджер чегіңді қабылдамады. Дұрыс чекті осы чатқа қайта жібер: онда төленген сома мен уақыты анық көрінсін.";

/** Аккаунт пен доступ ашады. Транзакция ішінде, өтінім жолы құлыпталған күйде шақырылады. */
async function grant(tx: Db, o: Order, staff: Me, now: number): Promise<string> {
  const at = new Date(now), phone = o.phone!;
  const find = async () => (await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.phone, phone)).for("update"))[0]?.id;
  let id = await find();
  if (!id) {
    // Құпиясөзі әлі жоқ аккаунт: оқушы оны боттың сілтемесімен қояды
    id = (await insertUser(tx, { login: newLogin(), phone, passwordHash: UNSET, nick: newNick(), grade: o.grade!, firstName: o.fullName, consent: o.consent })) ?? (await find());
    if (!id) throw new Error("pay: аккаунт ашылмады");
    await giveCall(tx, id, { page: "telegram" }, now);
  }
  if (!(await activeAccess(tx, id, COURSE, now))) {
    await tx.insert(s.courseAccess).values({ userId: id, courseId: COURSE, startsAt: at, endsAt: new Date(ACCESS_END), note: `Telegram чегі: ${o.amount} ₸`, grantedBy: staff.id });
    await tx.insert(s.notifications).values({ userId: id, title: "Сабақтарың ашылды", text: "Видеосабақтар мен ойындар енді саған ашық. Сәттілік!", href: "/videos" });
  }
  const card = await cardOf(tx, id, COURSE, at);
  await tx.insert(s.leadEvents).values({ leadId: card.id, kind: "access", page: "telegram", ref: o.id, detail: `Чек расталды: ${o.amount} ₸`, by: staff.id, createdAt: at });
  await logAdmin(tx, staff.id, "Telegram чегі: доступ берілді", id, { order: o.id, amount: o.amount });
  return id;
}

/** Шешімді өтінім иесіне бір рет хабарлайды. Хабар кетпесе, тәуліктік cron қайталайды. */
async function notify(db: Db, id: string, now: number): Promise<boolean> {
  const [o] = await db.update(O).set({ notifiedAt: new Date(now) }).where(and(eq(O.id, id), inArray(O.status, ["paid", "rejected"]), isNull(O.notifiedAt))).returning();
  if (!o) return true;
  const say = o.status === "paid" && o.phone ? await opened(db, o.phone, PAID, now) : plain(REJECTED);
  const ok = await tgCall("sendMessage", { chat_id: o.tgUser, text: say.text, reply_markup: say.markup, link_preview_options: { is_disabled: true } });
  if (!ok) await db.update(O).set({ notifiedAt: null }).where(eq(O.id, id));
  return !!ok;
}

/* ───────────── Оқушы ───────────── */

const offer = (link: string): Say => plain(`HiSi-дің видеосабақтары, ойындары мен материалдары ${ACCESS_UNTIL} ашылады. Бағасы: ${PRICE} ₸, бір рет төленеді.\n\n1. Мына сілтемемен ${PRICE} ₸ төле:\n${link}\n\n2. Kaspi-дегі чекті осы чатқа жібер: PDF файл не скриншот.\n\nМенеджер чекті қарап, доступ ашады, сол кезде осында жазамын.\n\nДеректеріңнің бір жері қате болса, төлемей тұрып /restart деп жаз.`);
/** Чек менеджерде тұр. Екінші чек тек осы батырма арқылы өтеді. */
const wait = (head: string): Say => ({ text: `${head} Доступ ашылғанда осында жазамын.\n\nҚате чек жіберіп қойсаң, «${SWAP}» дегенді бас.`, markup: { keyboard: [[{ text: SWAP }]], resize_keyboard: true } });
const WAIT = "Чегің менеджерде, тексеріліп жатыр.";
const SEND_NEW = "Енді дұрыс чекті жібер: PDF файл не скриншот.\n\nЖаңасы келген сәтте алдыңғысының күші жойылады. Жаңасын жібермесең, алдыңғысы қала береді.";

/** Диалогты аяқтаған адамның төлемі. Диалогы аяқталмаса, null қайтады. file: чек; "bad" — фото да, PDF те емес файл. */
export async function onDesk(db: Db, tgUser: number, x: { text?: string; file?: Receipt | "bad" }, now = Date.now()): Promise<Say | null> {
  const [d] = await db.select().from(s.tgDrafts).where(eq(s.tgDrafts.tgUser, tgUser));
  if (d?.step !== "done" || d.consent.v !== POLICY || !d.phone || !d.fullName || !d.grade || x.text?.trim() === "/restart") return null;
  const { phone, fullName, grade, consent } = d;
  const mine = and(eq(O.tgUser, tgUser), eq(O.phone, phone));
  const [last] = await db.select().from(O).where(mine).orderBy(desc(O.createdAt)).limit(1);
  const [u] = await db.select({ id: s.users.id, disabled: s.users.disabled }).from(s.users).where(eq(s.users.phone, phone));

  if (u?.disabled) return plain("Бұл нөмірдегі аккаунт бұғатталған. Сайт әкімшісіне хабарлас.");
  if (u && (await activeAccess(db, u.id, COURSE, now))) return opened(db, phone, last?.status === "paid" ? PAID : "Сабақтарың ашық тұр, төлеудің қажеті жоқ.", now);
  if (last?.status === "paid") return plain("Чегің расталған, бірақ қазір доступ жабық. Себебін менеджерден сұра.");
  if (now >= ACCESS_END) return plain("Қазір HiSi-ге доступ сатылмайды.");
  const link = await saleLink(db);
  if (!link) return plain("Төлем қазір қабылданбайды. Кейінірек қайталап көр.");

  if (x.file === "bad") return plain("Чекті PDF файл не скриншот түрінде жібер.");
  const waiting = last?.status === "pending" ? last : null;
  if (!x.file) {
    if (!waiting) return offer(link);
    if (x.text?.trim() !== SWAP) return wait(WAIT);
    await db.update(O).set({ swapAt: new Date(now) }).where(and(eq(O.id, waiting.id), eq(O.status, "pending")));
    return plain(SEND_NEW);
  }
  const file = x.file;
  if (waiting && !waiting.swapAt) return wait("Бір чегің менеджерде тұр, екіншісі қабылданбады.");
  if (waiting?.fileKey === file.key) return plain(`Бұл алдыңғы чектің өзі. ${SEND_NEW}`);
  try { await limit(db, `tg:receipt:${tgUser}`, 8, 3600); } catch (e) { if (e instanceof HttpError) return plain("Чек тым көп жіберілді. Бір сағаттан соң қайталап көр."); throw e; }

  const row = { tgUser, phone, fullName, grade, consent, amount: PRICE, kind: file.kind, fileId: file.id, fileKey: file.key, createdAt: new Date(now) };
  const r = await db.transaction(async (tx) => {
    // Алдыңғы чек құлыпталады: менеджер дәл осы сәтте шешім қабылдап қойса, жаңасы тіркелмейді
    if (waiting) {
      const [old] = await tx.update(O).set({ status: "replaced" }).where(and(eq(O.id, waiting.id), eq(O.status, "pending"))).returning();
      if (!old) return null;
      const [o] = await tx.insert(O).values(row).returning();
      return { o, old };
    }
    // Екі файл қатар келсе (мысалы альбом), біріншісі ғана тіркеледі
    const [o] = await tx.insert(O).values(row).onConflictDoNothing().returning();
    return o ? { o, old: null } : null;
  });
  if (!r) return onDesk(db, tgUser, {}, now);
  if (r.old) await annul(r.old);
  await sendReceipt(db, r.o, await reviewers(db), r.old ? "Ауыстырылған чек (алдыңғысы жарамайды)" : undefined);
  return wait(r.old ? "Чегің ауыстырылды, алдыңғысының күші жойылды. Жаңасын менеджер тексереді." : "Чегің қабылданды, менеджер тексереді.");
}

/* ───────────── Менеджер ───────────── */

/** Чек алатын қызметкерлер. Рөлі алынған не бұғатталған адам тізімнен өзі шығады. */
async function reviewers(db: Db, tgUser?: number): Promise<{ tgUser: number; me: Me }[]> {
  const rows = await db.select({ tgUser: W.tgUser, id: s.users.id, role: s.users.role, nick: s.profiles.nick, name: s.users.firstName }).from(W).innerJoin(s.users, eq(s.users.id, W.userId)).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id))
    .where(and(inArray(s.users.role, ["admin", "manager"]), eq(s.users.disabled, false), tgUser === undefined ? undefined : eq(W.tgUser, tgUser)));
  return rows.map((r) => ({ tgUser: r.tgUser, me: { id: r.id, role: r.role, nick: r.name ?? r.nick } }));
}

const about = (o: Order, head = "Жаңа чек") => `${head}\n\n${o.fullName}\n${o.grade}\n${o.phone && showPhone(o.phone)}`;

/** Чекті менеджерлерге жібереді. Осы файл бұрын басқа өтінімде келген болса, ескертеді. */
async function sendReceipt(db: Db, o: Order, to: { tgUser: number }[], head?: string): Promise<void> {
  if (!o.fileId || !o.fileKey) return;
  // Оқушының өзі ауыстырған чегіне қайта оралуы күмән тудырмайды
  const [seen] = await db.select({ id: O.id }).from(O).where(and(eq(O.fileKey, o.fileKey), ne(O.id, o.id), or(ne(O.tgUser, o.tgUser), ne(O.status, "replaced")))).limit(1);
  const caption = `${about(o, head)}\n\nСомасы ${o.amount} ₸ болуы керек.${seen ? "\n\n⚠️ Дәл осы чек бұрын да жіберілген!" : ""}\n\nЧекті қолдан жасауға болады. Алдымен Kaspi-де ақшаның түскенін қара.`;
  const markup = { inline_keyboard: [[{ text: "Доступ беру", callback_data: `ok:${o.id}` }, { text: "Қабылдамау", callback_data: `no:${o.id}` }]] };
  const ids = await Promise.all(to.map(async (w) => [w.tgUser, (await tgCall(o.kind === "photo" ? "sendPhoto" : "sendDocument", { chat_id: w.tgUser, [o.kind]: o.fileId, caption, reply_markup: markup }))?.message_id] as const));
  const got = ids.filter((x) => x[1] !== undefined);
  if (got.length) await db.update(O).set({ messages: sql`${O.messages} || ${JSON.stringify(got)}::jsonb` }).where(eq(O.id, o.id));
}

/** Ауыстырылған чектің менеджерлердегі хабарлары белгіленеді, батырмалары алынады. */
async function annul(o: Order): Promise<void> {
  const caption = `${about(o, "Чек")}\n\n🚫 Күші жойылды: оқушы басқа чек жіберді.`;
  await Promise.all(o.messages.map(([chat_id, message_id]) => tgCall("editMessageCaption", { chat_id, message_id, caption })));
}

/** Менеджер чектің астындағы батырманы басты. note — батырма басқан адамға шығатын жауап, done — чектің астына жазылатын нәтиже. */
export async function decide(db: Db, tgUser: number, data: string, now = Date.now()): Promise<{ note: string; done?: string }> {
  const [w] = await reviewers(db, tgUser);
  if (!w) return { note: "Бұл батырма HiSi менеджерлеріне ғана арналған." };
  const m = data.match(/^(ok|no):([0-9a-f-]{36})$/);
  if (!m) return { note: "Батырма танылмады." };
  const yes = m[1] === "ok", at = new Date(now);
  const r = await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    // Өтінім құлыпталады: екі менеджер қатар басса, біріншісінікі ғана өтеді
    const [o] = await tx.select().from(O).where(eq(O.id, m[2])).for("update");
    if (!o) return { note: "Өтінім табылмады." };
    if (o.status === "replaced") return { note: "Оқушы бұл чекті ауыстырған. Жаңасын қара.", done: "🚫 Күші жойылды: оқушы басқа чек жіберді." };
    if (o.status !== "pending") { const x = o.status === "paid" ? "Доступ берілген" : "Қабылданбаған"; return { note: `Бұл чек қаралып қойған: ${x.toLowerCase()}.`, done: x }; }
    if (!o.phone || !o.grade) return { note: "Оқушы аккаунтын өшірген, доступ берілмейді." };
    const userId = yes ? await grant(tx, o, w.me, now) : null;
    if (!yes) await logAdmin(tx, w.me.id, "Telegram чегі: қабылданбады", o.id);
    await tx.update(O).set({ status: yes ? "paid" : "rejected", userId, decidedBy: w.me.id, decidedAt: at }).where(eq(O.id, o.id));
    return { fresh: true, note: yes ? "Доступ ашылды" : "Чек қабылданбады", done: `${yes ? "✅ Доступ берілді" : "❌ Қабылданбады"}: ${w.me.nick}` };
  });
  if ("fresh" in r && !(await notify(db, m[2], now))) return { note: `${r.note}, бірақ оқушыға хабар кетпеді. Өзің хабарлас.`, done: r.done };
  return { note: r.note, done: r.done };
}

const HELP = "/kezek — тексерілмеген чектер\n/link <сілтеме> — Kaspi төлем сілтемесін қою (әкімші)\n/link off — сатуды тоқтату (әкімші)";

/** Қызметкер командалары. Қызметкерге қатысы жоқ хабарға null қайтады. */
export async function onStaff(db: Db, tgUser: number, x: { text?: string; contact?: string }, now = Date.now()): Promise<Say | null> {
  if (!canPush()) return null;
  if (x.contact !== undefined) {
    // Контакт /manager-ден кейін ғана осында тиесілі: ондай адамның жолында аккаунт әлі жазылмаған
    const [w] = await db.select().from(W).where(and(eq(W.tgUser, tgUser), isNull(W.userId)));
    if (!w) return null;
    const phone = toPhone(x.contact);
    const [u] = phone ? await db.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.phone, phone), inArray(s.users.role, ["admin", "manager"]), eq(s.users.disabled, false))) : [];
    if (!u) { await db.delete(W).where(eq(W.tgUser, tgUser)); return plain("Бұл нөмірде менеджер не әкімші аккаунты жоқ. Алдымен сайтта рөл берілуі керек."); }
    await db.update(W).set({ userId: u.id }).where(eq(W.tgUser, tgUser));
    await logAdmin(db, u.id, "Telegram-да чек қабылдауға қосылды", u.id);
    return plain(`Дайын. Енді оқушылардың чектері осында келеді.\n\n${HELP}\n\nТөлем сілтемесі: ${(await saleLink(db)) ?? "әлі қойылмаған, сондықтан бот оқушыларға төлем ұсынбайды"}`);
  }
  const text = (x.text ?? "").trim();
  if (!/^\/(manager|kezek|link)(\s|$)/.test(text)) return null;
  const [w] = await reviewers(db, tgUser);
  if (!w) {
    if (text !== "/manager") return null;
    await db.insert(W).values({ tgUser, createdAt: new Date(now) }).onConflictDoUpdate({ target: W.tgUser, set: { userId: null } });
    return { text: "Бұл бөлім HiSi менеджерлеріне арналған. Нөміріңді жібер: сайттағы рөліңді тексеремін.", markup: { keyboard: [[{ text: "Нөмірімді жіберу", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } };
  }
  if (text === "/manager") return plain(`Сен чек қабылдауға қосулысың.\n\n${HELP}\n\nТөлем сілтемесі: ${(await saleLink(db)) ?? "қойылмаған"}`);
  if (text.startsWith("/kezek")) {
    const list = await db.select().from(O).where(eq(O.status, "pending")).orderBy(asc(O.createdAt)).limit(10);
    for (const o of list) await sendReceipt(db, o, [w]);
    return plain(list.length ? `Тексерілмеген чек: ${list.length}${list.length === 10 ? " (ең ескілері)" : ""}.` : "Тексерілмеген чек жоқ.");
  }
  if (w.me.role !== "admin") return plain("Төлем сілтемесін тек әкімші өзгертеді.");
  const arg = text.slice(5).trim();
  if (!arg) return plain(`Төлем сілтемесі: ${(await saleLink(db)) ?? "қойылмаған"}\n\n${HELP}`);
  const link = arg === "off" ? null : kaspiLink(arg);
  if (arg !== "off" && !link) return plain("Бұл Kaspi сілтемесі емес. Ол мынадай болады: https://pay.kaspi.kz/pay/…");
  await writeSetting(db, w.me, "tg_sale", { link }, "Telegram ботының төлем сілтемесі");
  return plain(link ? `Сақталды. Бот енді оқушыларға осы сілтемені береді:\n${link}\n\nӨзің ашып, ақша дұрыс жерге баратынын тексер.` : "Сату тоқтатылды. Бот жаңа оқушыларға төлем ұсынбайды.");
}

/** Тәуліктік cron: кетпей қалған хабарларды қайталайды, тексерілмеген чектерді менеджерлердің есіне салады, қабылданбаған не ауыстырылған ескі чектерді өшіреді. */
export async function dailyReceipts(db: Db, now = Date.now()): Promise<number> {
  // Иесі аккаунтын өшірген тексерілмеген чек те керек емес
  await db.delete(O).where(or(and(inArray(O.status, ["rejected", "replaced"]), lt(O.createdAt, new Date(now - 30 * DAY))), and(eq(O.status, "pending"), isNull(O.phone))));
  if (!canPush()) return 0;
  const mute = await db.select({ id: O.id }).from(O).where(and(inArray(O.status, ["paid", "rejected"]), isNull(O.notifiedAt), gt(O.decidedAt, new Date(now - 3 * DAY)))).limit(200);
  for (const o of mute) await notify(db, o.id, now);
  const n = await db.$count(O, eq(O.status, "pending"));
  if (n) for (const w of await reviewers(db)) await tgCall("sendMessage", { chat_id: w.tgUser, text: `Тексерілмеген чек: ${n}. Көру үшін /kezek деп жаз.` });
  return n;
}
