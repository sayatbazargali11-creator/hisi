import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { POLICY } from "@/lib/consent";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { checkReset, confirmReset, finishReset, requestReset, resendReset } from "@/server/reset";
import { requestSignUp } from "@/server/signup";
import { onTelegram } from "@/server/telegram";
import { authenticate, deleteUser, findUser, hashPassword, insertUser, limit, registerSchema, stampOf, trace } from "@/server/users";
import { startMobizon } from "./mobizon";

const MIN = 60_000, OLD = "eski-qupiya-soz", NEW = "jana-qupiya-soz-2";
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);
let db: Db, sms: Awaited<ReturnType<typeof startMobizon>>, n = 0;
/** Әр тестке жаңа Tele2 нөмірі (77XXXXXXXXX). */
const fresh = () => `7707${String(2_000_000 + ++n)}`;
const last = () => sms.got.at(-1)!;
const rested = () => db.delete(s.rateLimits);
const rows = (phone: string) => db.select().from(s.passwordResets).where(eq(s.passwordResets.phone, phone));
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const quiet = async (fn: () => Promise<unknown>) => { const log = console.error; console.error = () => {}; try { await fn(); } finally { console.error = log; } };

/** Телефонымен тіркелген аккаунт. */
async function account(login: string, phone = fresh()) {
  const passwordHash = await hashPassword(OLD);
  await db.transaction((tx) => insertUser(tx, { login, phone, passwordHash, nick: "Ару", grade: "9-сынып" }));
  return phone;
}

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  sms = await startMobizon();
  Object.assign(process.env, { MOBIZON_URL: sms.url, MOBIZON_API_KEY: "test-key", AUTH_SECRET: "test-secret" });
});
beforeEach(async () => { sms.fail = 0; sms.slow = false; process.env.MOBIZON_API_KEY = "test-key"; for (const k of ["MOBIZON_SENDER", "SMS_DAILY_LIMIT", "TELEGRAM_BOT", "TELEGRAM_SECRET", "OWNER_NAME", "OWNER_CONTACT"]) delete process.env[k]; await rested(); });
after(() => sms.close());

/* ───────────── SMS ───────────── */

test("SMS: код терілген соң жаңа құпиясөз қойылады, ескісі жарамайды, билет бір рет қана жарайды", async () => {
  const phone = await account("aru");
  const r = await requestReset(db, phone);
  assert.deepEqual(Object.keys(r).sort(), ["slow", "sms", "ticket"]); assert.equal(last().to, phone); assert.match(last().code, /^\d{6}$/);
  assert.deepEqual(await checkReset(db, r.ticket), { state: "wait" });
  await assert.rejects(finishReset(db, r.ticket, NEW), is(410)); // нөмір расталмай тұрып болмайды
  assert.deepEqual(await confirmReset(db, r.ticket, last().code), { state: "ready", login: "aru" });
  assert.deepEqual(await checkReset(db, r.ticket), { state: "ready", login: "aru" });
  assert.deepEqual(await finishReset(db, r.ticket, NEW), { login: "aru" });
  assert.equal(await authenticate(db, "aru", OLD), null); assert.equal((await authenticate(db, phone, NEW))?.nick, "Ару");
  await assert.rejects(finishReset(db, r.ticket, "taghy-bir-qupiya"), is(410)); await assert.rejects(checkReset(db, r.ticket), is(410));
  assert.equal((await rows(phone)).length, 0);
});

test("SMS: аккаунты жоқ нөмірге жауап бірдей, бірақ SMS кетпейді, кез келген код қате", async () => {
  const phone = fresh(), sent = sms.got.length;
  const r = await requestReset(db, phone);
  assert.deepEqual(Object.keys(r).sort(), ["slow", "sms", "ticket"]); assert.equal(r.sms, true); assert.equal(sms.got.length, sent);
  await assert.rejects(confirmReset(db, r.ticket, "123456"), is(400));
  await rested(); await resendReset(db, r.ticket); assert.equal(sms.got.length, sent);
});

test("SMS: қате код бес рет қана, қайта жібергенде сол код, тіркелу кодымен шатаспайды", async () => {
  const phone = await account("bes");
  const r = await requestReset(db, phone), { code } = last();
  await assert.rejects(resendReset(db, r.ticket), is(429)); await rested();
  await resendReset(db, r.ticket); assert.equal(last().code, code);
  for (let i = 4; i > 0; i--) await assert.rejects(confirmReset(db, r.ticket, wrong(code)), is(400, `Тағы ${i} рет`));
  await assert.rejects(confirmReset(db, r.ticket, wrong(code)), is(410)); await assert.rejects(confirmReset(db, r.ticket, code), is(410));
  await assert.rejects(checkReset(db, r.ticket), is(410));
  // Бір нөмірге тіркелу өтінімі де ашылса, оның коды бұл жерге жарамайды
  await rested(); const q = await requestReset(db, phone), qc = last().code;
  await rested(); await requestSignUp(db, registerSchema.parse({ phone, password: "uzyn-qupiya-soz", firstName: "Сынақова Аружан", grade: "9-сынып", agree: POLICY }));
  if (last().code !== qc) await assert.rejects(confirmReset(db, q.ticket, last().code), is(400));
  assert.equal((await confirmReset(db, q.ticket, qc)).state, "ready");
});

test("бір нөмірге сағатына 6 өтінім; SMS жолында Beeline мен кілтсіз сайт жабық", async () => {
  const phone = await account("shek");
  bot();
  for (let i = 0; i < 6; i++) await requestReset(db, phone);
  await assert.rejects(requestReset(db, phone), is(429, "Бір сағаттан"));
  for (const k of ["TELEGRAM_BOT", "TELEGRAM_SECRET"]) delete process.env[k];
  await assert.rejects(requestReset(db, "77771112233"), is(422, "Beeline"));
  delete process.env.MOBIZON_API_KEY; await quiet(() => assert.rejects(requestReset(db, fresh()), is(503)));
});

test("мерзімі өткен өтінім жарамайды және келесі өтінімде өшеді", async () => {
  const phone = await account("merzim");
  const r = await requestReset(db, phone), { code } = last();
  await assert.rejects(confirmReset(db, r.ticket, code, Date.now() + 31 * MIN), is(410));
  await assert.rejects(checkReset(db, r.ticket, Date.now() + 31 * MIN), is(410));
  await confirmReset(db, r.ticket, code);
  await assert.rejects(finishReset(db, r.ticket, NEW, Date.now() + 31 * MIN), is(410));
  await rested(); await requestReset(db, fresh(), Date.now() + 31 * MIN);
  assert.equal((await rows(phone)).length, 0);
});

/* ───────────── Жаңа құпиясөз ───────────── */

test("жаңа құпиясөзде логин мен телефон болмайды, қатар екі сұраудың біреуі ғана өтеді", async () => {
  const phone = await account("berik");
  const r = await requestReset(db, phone); await confirmReset(db, r.ticket, last().code);
  await assert.rejects(finishReset(db, r.ticket, "BERIK-12345678"), is(400, "аккаунтыңның аты"));
  await assert.rejects(finishReset(db, r.ticket, `qupiya${phone.slice(1)}`), is(400, "телефон"));
  const both = await Promise.allSettled([finishReset(db, r.ticket, NEW), finishReset(db, r.ticket, "basqa-jana-soz-3")]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  assert.ok((await authenticate(db, "berik", NEW)) || (await authenticate(db, "berik", "basqa-jana-soz-3")));
});

test("құпиясөз ауысқан соң ескі кірулер жабылады, шектелген кіру ашылады", async () => {
  const phone = await account("kiru");
  const me = (await authenticate(db, "kiru", OLD))!;
  assert.equal(me.stamp.length, 16); assert.ok(await findUser(db, me.id, me.stamp)); assert.ok(await findUser(db, me.id));
  for (let i = 0; i < 21; i++) await limit(db, `in:user:${trace("kiru")}`, 20, 900).catch(() => null);
  const r = await requestReset(db, phone); await confirmReset(db, r.ticket, last().code); await finishReset(db, r.ticket, NEW);
  assert.equal(await findUser(db, me.id, me.stamp), null); // басқа құрылғыдағы ескі токен
  const again = (await authenticate(db, "kiru", NEW))!;
  assert.notEqual(again.stamp, me.stamp); assert.ok(await findUser(db, me.id, again.stamp));
  assert.ok(await findUser(db, me.id)); // белгісі жоқ ескі токен әзірге жарайды
  assert.equal((await db.select().from(s.rateLimits).where(eq(s.rateLimits.key, `in:user:${trace("kiru")}`))).length, 0);
  assert.equal(stampOf("a"), stampOf("a")); assert.notEqual(stampOf("a"), stampOf("b"));
});

test("бұғатталған аккаунтқа құпиясөз қойылмайды, өшірілген аккаунттың өтінімі де өшеді", async () => {
  const phone = await account("buqau");
  await db.update(s.users).set({ disabled: true }).where(eq(s.users.login, "buqau"));
  const r = await requestReset(db, phone); await confirmReset(db, r.ticket, last().code);
  await assert.rejects(finishReset(db, r.ticket, NEW), is(403));
  const p2 = await account("oshiru"); const me = (await authenticate(db, "oshiru", OLD))!;
  await rested(); await requestReset(db, p2); assert.equal((await rows(p2)).length, 1);
  await deleteUser(db, me, OLD); assert.equal((await rows(p2)).length, 0);
});

/* ───────────── Telegram ───────────── */

const bot = () => Object.assign(process.env, { TELEGRAM_BOT: "historica_test_bot", TELEGRAM_SECRET: "hook-secret" });
type Reply = { text: string; reply_markup: { keyboard?: { request_contact: boolean }[][] } };
const tg = (id: number, x: object, now?: number) => onTelegram(db, { update_id: 1, message: { message_id: 1, date: 1, chat: { id, type: "private" }, from: { id, is_bot: false, first_name: "А" }, ...x } }, now) as Promise<Reply>;
const startOf = (link?: string) => `/start ${new URL(link!).searchParams.get("start")}`;
const card = (user: number, phone: string) => ({ contact: { phone_number: phone, first_name: "А", user_id: user } });

test("Telegram: өз нөмірін жіберген соң жаңа құпиясөз қоюға болады, SMS кетпейді", async () => {
  bot();
  const phone = await account("tg.aru"), sent = sms.got.length;
  const r = await requestReset(db, phone);
  assert.equal(sms.got.length, sent); assert.match(r.link!, /^https:\/\/t\.me\/historica_test_bot\?start=r_[\w-]{43}$/); assert.ok(!r.link!.includes(r.ticket));
  const hi = await tg(1501, { text: startOf(r.link) });
  assert.match(hi.text, /құпиясөзіңді жаңартып/); assert.ok(!hi.text.includes("tg.aru")); assert.equal(hi.reply_markup.keyboard?.[0][0].request_contact, true);
  assert.deepEqual(await checkReset(db, r.ticket), { state: "wait" });
  const ok = await tg(1501, card(1501, `+${phone}`));
  assert.match(ok.text, /расталды/); assert.ok(!ok.text.includes("tg.aru"), "ішкі атауы көрсетілмейді");
  assert.deepEqual(await checkReset(db, r.ticket), { state: "ready", login: "tg.aru" });
  await finishReset(db, r.ticket, NEW); assert.ok(await authenticate(db, "tg.aru", NEW));
});

test("Telegram: бөтен контакт, басқа нөмір мен ескі сілтеме өтпейді, аккаунты жоқ нөмірге «none»", async () => {
  bot();
  const phone = await account("tg.qorgau"), r = await requestReset(db, phone), go = startOf(r.link);
  await tg(1601, { text: go });
  assert.match((await tg(1601, card(999, phone))).text, /сенің нөмірің емес/);
  const other = await tg(1601, card(1601, "77019998877")); assert.match(other.text, /басқа/); assert.ok(!other.text.includes("tg.qorgau"));
  assert.deepEqual(await checkReset(db, r.ticket), { state: "wait" });
  assert.match((await tg(1601, { text: go }, Date.now() + 31 * MIN)).text, /уақыты өтті/);
  assert.match((await tg(1601, { text: `/start r_${"x".repeat(43)}` })).text, /уақыты өтті/);
  await assert.rejects(checkReset(db, go.slice(9)), is(410)); // сілтемедегі із билет орнына жүрмейді
  const none = fresh(), q = await requestReset(db, none);
  await tg(1602, { text: startOf(q.link) });
  assert.match((await tg(1602, card(1602, none))).text, /аккаунты ашылмаған/);
  assert.deepEqual(await checkReset(db, q.ticket), { state: "none" });
  await assert.rejects(finishReset(db, q.ticket, NEW), is(404));
});

test("Telegram: бір адамда соңғы ашқан өтінімі ғана расталады, тіркелу мен құпиясөз шатаспайды", async () => {
  bot();
  const phone = await account("tg.eki");
  const up = await requestSignUp(db, registerSchema.parse({ phone, password: "uzyn-qupiya-soz", firstName: "Сынақова Аружан", grade: "9-сынып", agree: POLICY }));
  const r = await requestReset(db, phone);
  await tg(1701, { text: startOf(up.link) }); await tg(1701, { text: startOf(r.link) });
  assert.match((await tg(1701, card(1701, phone))).text, /жаңа құпиясөз жазасың/);
  assert.equal((await checkReset(db, r.ticket)).state, "ready");
  assert.equal((await db.select().from(s.pendingUsers).where(eq(s.pendingUsers.phone, phone)))[0].verified, false);
  // Керісінше: соңғысы тіркелу болса, құпиясөз өтінімі расталмайды
  const r2 = await requestReset(db, phone), up2 = await requestSignUp(db, registerSchema.parse({ phone, password: "uzyn-qupiya-soz", firstName: "Сынақова Аружан", grade: "9-сынып", agree: POLICY }));
  await tg(1702, { text: startOf(r2.link) }); await tg(1702, { text: startOf(up2.link) }); await tg(1702, card(1702, phone));
  assert.deepEqual(await checkReset(db, r2.ticket), { state: "wait" });
  assert.match((await tg(1703, { text: "сәлем" })).text, /құпиясөзді ұмытқанда/);
});
