import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { COURSE } from "@/lib/course";
import { activeAccess } from "@/server/access";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { ACCESS_END, ENTER, SWAP, dailyReceipts, kaspiLink } from "@/server/pay";
import { checkReset, finishReset } from "@/server/reset";
import { onTelegram } from "@/server/telegram";
import { BTN } from "@/server/tg-dialog";
import { UNSET, authenticate, deleteUser, hashPassword, insertUser } from "@/server/users";

const PASS = "uzyn-qupiya-soz", LINK = "https://pay.kaspi.kz/pay/synaq", ADMIN = 900, MANAGER = 901;
interface Sent { method: string; chat_id: number; text?: string; photo?: string; document?: string; caption?: string; message_id?: number; reply_markup?: { inline_keyboard?: { text: string; callback_data: string }[][] } }
interface Reply { method: string; text: string; show_alert?: boolean; reply_markup: { keyboard?: { text: string }[][] } }

/* Telegram-ның жергілікті еліктегіші: бот өзі жіберген хабарларды жинайды. */
let sent: Sent[] = [], tgDown = false, msgId = 100;
const server = createServer(async (req, res) => {
  let raw = ""; for await (const c of req) raw += c;
  if (!tgDown) sent.push({ method: req.url!.split("/").at(-1)!, ...JSON.parse(raw) });
  res.writeHead(tgDown ? 502 : 200).end(JSON.stringify({ ok: true, result: { message_id: ++msgId } }));
});

let db: Db;
const tg = (id: number, x: object, now?: number) => onTelegram(db, { update_id: 1, message: { message_id: 1, date: 1, chat: { id, type: "private" }, from: { id, is_bot: false, first_name: "А" }, ...x } }, now) as Promise<Reply>;
const say = (id: number, text: string, now?: number) => tg(id, { text }, now);
const share = (id: number, phone: string) => tg(id, { contact: { phone_number: phone, first_name: "А", user_id: id } });
const photo = (id: number, key: string) => tg(id, { photo: [{ file_id: `${key}-s`, file_unique_id: `${key}s` }, { file_id: `${key}-big`, file_unique_id: key }] });
const pdf = (id: number, key: string, mime = "application/pdf") => tg(id, { document: { file_id: `${key}-doc`, file_unique_id: key, mime_type: mime } });
const press = (id: number, data: string, now?: number) => onTelegram(db, { update_id: 1, callback_query: { id: "q", from: { id }, data, message: { message_id: 5, chat: { id }, caption: "Жаңа чек" } } }, now) as Promise<Reply>;
const buyer = async (id: number, phone: string) => { for (const t of ["/start", BTN.agree, "Сынақова Аружан", "10-сынып"]) await say(id, t); await share(id, phone); return say(id, BTN.ok); };
const orders = (id: number) => db.select().from(s.tgOrders).where(eq(s.tgOrders.tgUser, id)).orderBy(s.tgOrders.createdAt);
const userOf = async (phone: string) => (await db.select().from(s.users).where(eq(s.users.phone, phone)))[0];
const access = (userId: string) => db.select().from(s.courseAccess).where(eq(s.courseAccess.userId, userId));
const ticketOf = (text = "") => text.match(/\/login#set=([\w-]{43})/)?.[1];
const to = (id: number) => sent.filter((x) => x.chat_id === id);
const quiet = async <T,>(fn: () => Promise<T>) => { const log = console.error, lines: string[] = []; console.error = (...a) => lines.push(a.join(" ")); try { return { out: await fn(), log: lines.join("\n") }; } finally { console.error = log; } };
const person = async (login: string, phone: string, role: "admin" | "manager" | "student") => {
  const passwordHash = await hashPassword(PASS), id = (await db.transaction((tx) => insertUser(tx, { login, phone, passwordHash, nick: login, grade: "9-сынып" })))!;
  await db.update(s.users).set({ role }).where(eq(s.users.id, id)); return id;
};

before(async () => {
  db = await connect("pglite:memory"); await migrateDb(db, "pglite:memory");
  await db.insert(s.courses).values({ id: COURSE, title: "Т" }).onConflictDoNothing();
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  Object.assign(process.env, { TELEGRAM_API: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, TELEGRAM_BOT: "b", TELEGRAM_SECRET: "x", TELEGRAM_TOKEN: "1:qupiya", AUTH_SECRET: "test-secret" });
  await person("bastyq", "77079000000", "admin"); await person("menedjer", "77079000001", "manager");
});
beforeEach(async () => { tgDown = false; sent = []; process.env.TELEGRAM_TOKEN = "1:qupiya"; await db.delete(s.rateLimits); });
after(() => server.close());

test("сату әкімші сілтеме қойғанда ғана қосылады; менеджер мен бөтен адам сілтемені өзгерте алмайды", async () => {
  assert.match((await say(1, "/start")).text, /Алдымен сайтта/);
  assert.match((await say(1, `/link ${LINK}`)).text, /Алдымен сайтта/); assert.match((await say(1, "/kezek")).text, /Алдымен сайтта/);
  await say(1, "/manager"); assert.match((await share(1, "77070000001")).text, /аккаунты жоқ/); assert.equal((await db.select().from(s.tgStaff)).length, 0);
  for (const [id, phone] of [[ADMIN, "77079000000"], [MANAGER, "77079000001"]] as const) { assert.match((await say(id, "/manager")).text, /Нөміріңді жібер/); assert.match((await share(id, phone)).text, /чектері осында келеді/); }
  assert.match((await say(MANAGER, `/link ${LINK}`)).text, /тек әкімші/);
  assert.match((await say(ADMIN, "/link https://kaspi.kz.evil.com/pay")).text, /Kaspi сілтемесі емес/); assert.match((await say(1, "/start")).text, /Алдымен сайтта/);
  assert.match((await say(ADMIN, `/link ${LINK}`)).text, /Сақталды/); assert.match((await say(1, "/start")).text, /^Сәлем/);
});

test("толық жол: сілтеме → чек → менеджер батырмасы → аккаунт, доступ, құпиясөз қойып кіру", async () => {
  const hi = await buyer(2, "+77070000002"); assert.match(hi.text, /990 ₸/); assert.ok(hi.text.includes(LINK));
  assert.match((await say(2, "төледім")).text, /чекті осы чатқа жібер/); assert.match((await pdf(2, "v1", "video/mp4")).text, /PDF файл не скриншот/); assert.equal(sent.length, 0);
  assert.match((await photo(2, "chek2")).text, /қабылданды/);
  assert.deepEqual(sent.map((x) => [x.method, x.chat_id, x.photo]).sort(), [["sendPhoto", ADMIN, "chek2-big"], ["sendPhoto", MANAGER, "chek2-big"]]);
  assert.match(sent[0].caption!, /Сынақова Аружан\n10-сынып\n\+7 707 000 00 02/); assert.equal(await userOf("77070000002"), undefined, "менеджерге дейін доступ жоқ");
  const [ok] = sent[0].reply_markup!.inline_keyboard![0].map((b) => b.callback_data);
  assert.match((await press(2, ok)).text, /менеджерлеріне ғана/); assert.equal(await userOf("77070000002"), undefined, "оқушы өзіне доступ аша алмайды");
  sent = []; const both = await Promise.all([press(MANAGER, ok), press(ADMIN, ok)]);
  assert.deepEqual(both.map((r) => r.method), ["answerCallbackQuery", "answerCallbackQuery"]); assert.equal(both.filter((r) => r.text === "Доступ ашылды").length, 1);
  const u = await userOf("77070000002"), a = await access(u.id);
  assert.equal(a.length, 1); assert.equal(a[0].endsAt!.toISOString(), "2027-06-30T19:00:00.000Z"); assert.ok(a[0].grantedBy); assert.equal(u.firstName, "Сынақова Аружан"); assert.equal(u.passwordHash, UNSET);
  assert.equal(await activeAccess(db, u.id, COURSE, ACCESS_END), false);
  assert.equal(to(2).length, 1, "хабар бір рет кетеді"); assert.match(sent.find((x) => x.method === "editMessageCaption")!.caption!, /^Жаңа чек\n\n.*Доступ бері/);
  const t = ticketOf(to(2)[0].text)!; assert.equal((await checkReset(db, t)).state, "ready"); await finishReset(db, t, PASS); assert.ok(await authenticate(db, "87070000002", PASS));
  assert.equal(ticketOf((await say(2, ENTER)).text), undefined, "құпиясөзі бар адамға оны ауыстыратын сілтеме берілмейді");
  sent = []; assert.match((await photo(2, "chek2b")).text, /ашылды/); assert.equal(sent.length, 0, "доступы бар адамның чегі менеджерге бармайды");
});

test("қабылданбаған чектен соң қайта жіберуге болады; бір оқушыдан бір ғана ашық чек; қайталанған чек белгіленеді", async () => {
  await buyer(3, "77070000003"); await pdf(3, "chek3"); assert.equal(sent[0].method, "sendDocument");
  const id = (await orders(3))[0].id; sent = []; await pdf(3, "chek3"); assert.equal(sent.length, 0, "сол файл екі рет бармайды");
  assert.match((await photo(3, "chek3b")).text, /екіншісі қабылданбады/); assert.deepEqual((await orders(3)).map((o) => [o.id, o.fileKey]), [[id, "chek3"]]);
  sent = []; assert.equal((await press(MANAGER, `no:${id}`)).text, "Чек қабылданбады"); assert.match(to(3)[0].text!, /қабылдамады/); assert.equal(await userOf("77070000003"), undefined);
  assert.match((await press(ADMIN, `ok:${id}`)).text, /қаралып қойған/); assert.equal(await userOf("77070000003"), undefined);
  sent = []; await photo(3, "chek2"); assert.match(sent[0].caption!, /бұрын да жіберілген/); assert.equal((await orders(3)).length, 2);
  sent = []; assert.match((await say(MANAGER, "/kezek")).text, /чек: 1/); assert.equal(to(MANAGER).length, 1); assert.equal(to(ADMIN).length, 0);
});

test("чек тек батырмамен ауысады: алғашқысының күші жойылады, менеджердегі батырмасы алынады", async () => {
  await buyer(20, "77070000020"); const first = await photo(20, "a20"); assert.deepEqual(first.reply_markup.keyboard, [[{ text: SWAP }]]); const [a] = await orders(20); assert.equal(a.messages.length, 2);
  sent = []; await photo(20, "b20"); assert.equal(sent.length, 0); assert.equal((await orders(20)).length, 1, "батырмасыз екінші чек өтпейді");
  assert.match((await say(20, SWAP)).text, /дұрыс чекті жібер/); assert.equal((await orders(20))[0].status, "pending", "жаңасы келмейінше ескісі күшінде");
  assert.match((await photo(20, "a20")).text, /алдыңғы чектің өзі/); assert.equal(sent.length, 0);
  assert.match((await pdf(20, "b20")).text, /күші жойылды/);
  const edits = sent.filter((x) => x.method === "editMessageCaption"); assert.deepEqual(edits.map((x) => [x.chat_id, x.message_id]).sort(), a.messages.slice().sort()); assert.ok(edits.every((x) => /Күші жойылды/.test(x.caption!) && !x.reply_markup));
  assert.match(sent.find((x) => x.method === "sendDocument")!.caption!, /^Ауыстырылған чек/);
  assert.match((await press(MANAGER, `ok:${a.id}`)).text, /ауыстырған/); assert.equal(await userOf("77070000020"), undefined, "ескі чекпен доступ ашылмайды");
  assert.match((await photo(20, "c20")).text, /екіншісі қабылданбады/, "әр ауыстыруға батырма қайта басылады");
  const b = (await orders(20)).find((o) => o.status === "pending")!; assert.equal(b.fileKey, "b20"); assert.equal((await press(MANAGER, `ok:${b.id}`)).text, "Доступ ашылды");
});

test("альбом болып келген екі суреттің біріншісі ғана тіркеледі; менеджер үлгеріп қараған чек ауыспайды", async () => {
  await buyer(21, "77070000021"); await Promise.all([photo(21, "a21"), photo(21, "b21")]); assert.equal((await orders(21)).length, 1);
  await say(21, SWAP); await press(ADMIN, `ok:${(await orders(21))[0].id}`); assert.match((await photo(21, "c21")).text, /ашылды/); assert.deepEqual((await orders(21)).map((o) => o.status), ["paid"]);
});

test("бұрынғы аккаунттың құпиясөзі өзгермейді; доступы жабылса, қайта сатылмайды; аккаунт өшсе, дерегі тазарады", async () => {
  const id = await person("bar4", "77070000004", "student");
  await buyer(4, "77070000004"); await photo(4, "chek4"); const [o] = await orders(4); sent = []; await press(ADMIN, `ok:${o.id}`);
  assert.equal((await access(id)).length, 1); assert.equal(ticketOf(to(4)[0].text), undefined); assert.ok(await authenticate(db, "77070000004", PASS));
  await buyer(5, "77070000004"); assert.match((await say(5, "/start")).text, /төлеудің қажеті жоқ/);
  await db.update(s.courseAccess).set({ revokedAt: new Date(Date.now() - 1000) }).where(eq(s.courseAccess.userId, id)); assert.match((await say(4, "/start")).text, /менеджерден сұра/);
  await photo(5, "chek5"); await deleteUser(db, (await authenticate(db, "bar4", PASS))!, PASS);
  const [left] = await orders(4); assert.deepEqual([left.status, left.phone, left.fullName, left.fileId, left.userId], ["paid", null, null, null, null]);
  assert.match((await press(ADMIN, `ok:${(await orders(5))[0].id}`)).text, /аккаунтын өшірген/); await dailyReceipts(db); assert.equal((await orders(5)).length, 0);
});

test("хабар кетпесе, менеджер біледі, cron қайталайды; токен журналға түспейді; тексерілмеген чек еске салынады", async () => {
  await buyer(6, "77070000006"); await photo(6, "chek6"); const [o] = await orders(6); tgDown = true;
  const { out, log } = await quiet(() => press(MANAGER, `ok:${o.id}`)); assert.match(out.text, /хабар кетпеді/); assert.ok(!log.includes("qupiya"));
  assert.ok(await userOf("77070000006")); assert.equal((await orders(6))[0].notifiedAt, null);
  tgDown = false; sent = []; await dailyReceipts(db); assert.equal(to(6).length, 1); assert.match(to(MANAGER)[0].text!, /Тексерілмеген чек: 1/);
  sent = []; await dailyReceipts(db); assert.equal(to(6).length, 0);
});

test("рөлі алынған менеджердің батырмасы істемейді; сату тоқтаса, жолда қалған чек бәрібір қаралады", async () => {
  await buyer(7, "77070000007"); await photo(7, "chek7"); const [o] = await orders(7);
  await db.update(s.users).set({ role: "student" }).where(eq(s.users.phone, "77079000001")); assert.match((await press(MANAGER, `ok:${o.id}`)).text, /менеджерлеріне ғана/);
  await buyer(8, "77070000008"); assert.match((await say(8, "/start", ACCESS_END)).text, /сатылмайды/);
  assert.match((await say(ADMIN, "/link off")).text, /тоқтатылды/); assert.match((await photo(8, "chek8")).text, /қабылданбайды/); assert.match((await say(99, "/start")).text, /Алдымен сайтта/);
  assert.equal((await press(ADMIN, `ok:${o.id}`)).text, "Доступ ашылды");
});

test("сілтеме тек Kaspi мекенжайы бола алады", () => {
  assert.equal(kaspiLink("pay.kaspi.kz/pay/abc"), "https://pay.kaspi.kz/pay/abc");
  for (const x of ["", "salem", "https://kaspi.kz.evil.com/x", "http://pay.kaspi.kz/x", "https://evilkaspi.kz/x", "https://a@pay.kaspi.kz/x", "https://kaspi.kz/"]) assert.equal(kaspiLink(x), null, x);
});
