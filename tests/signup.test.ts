import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { CALL, POLICY } from "@/lib/consent";
import { isAutoNick } from "@/lib/kz";
import { showPhone, toPhone } from "@/lib/phone";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError, route } from "@/server/http";
import { claimSignUp, confirmSignUp, requestSignUp, resendCode } from "@/server/signup";
import { fromTelegram, onTelegram } from "@/server/telegram";
import { authenticate, createUser, deleteUser, findUser, listUsers, registerSchema } from "@/server/users";
import { startMobizon } from "./mobizon";

const MIN = 60_000, PASS = "uzyn-qupiya-soz";
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);
let n = 0;
/** Әр тестке жаңа Tele2 нөмірі. */
const fresh = () => `+7 707 ${String(1_000_000 + ++n)}`;
const RAW = { firstName: "Сынақова Аружан", phone: "87071234567", grade: "9-сынып", password: PASS, agree: POLICY };
const form = (x: object = {}) => registerSchema.parse({ ...RAW, phone: fresh(), ...x });
let db: Db, sms: Awaited<ReturnType<typeof startMobizon>>;
const last = () => sms.got.at(-1)!;
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
/** Минуттық үзіліс пен тәуліктік шекті тестте күтпеу үшін. */
const rested = () => db.delete(s.rateLimits);
const quiet = async (fn: () => Promise<unknown>) => { const log = console.error; const lines: string[] = []; console.error = (...a) => lines.push(a.join(" ")); try { await fn(); } finally { console.error = log; } return lines.join("\n"); };
const pending = (phone: string) => db.select().from(s.pendingUsers).where(eq(s.pendingUsers.phone, phone));
const userOf = async (phone: string) => (await db.select().from(s.users).where(eq(s.users.phone, phone)))[0];

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  sms = await startMobizon();
  Object.assign(process.env, { MOBIZON_URL: sms.url, MOBIZON_API_KEY: "test-key", AUTH_SECRET: "test-secret" });
});
beforeEach(() => { sms.fail = 0; sms.slow = false; process.env.MOBIZON_API_KEY = "test-key"; for (const k of ["MOBIZON_SENDER", "SMS_DAILY_LIMIT", "TELEGRAM_BOT", "TELEGRAM_SECRET"]) delete process.env[k]; });
after(() => sms.close());

test("нөмірдің әр жазылуы бір түрге келеді, бөтен нөмір өтпейді", () => {
  for (const x of ["87071234567", "+7 (707) 123-45-67", "707 123 45 67", "77071234567"]) assert.equal(toPhone(x), "77071234567", x);
  assert.equal(toPhone("7771234567"), "77771234567"); assert.equal(showPhone("77071234567"), "+7 707 123 45 67");
  for (const x of ["", "12345", "+7 903 123 45 67", "+7 727 250 00 00", "+996 700 123 456", "+1 707 123 4567", "8 800 080 76 72", "+7 760 123 45 67", "87071234567;87070000000", "8707123456a"]) assert.equal(toPhone(x), null, x);
});

test("код терілмейінше аккаунт ашылмайды, терілген соң телефон нөмірімен кіреді", async () => {
  const r = await requestSignUp(db, form({ phone: "8 (707) 555-44-33" }));
  const m = last();
  assert.equal(r.slow, false); assert.equal(m.to, "77075554433"); assert.equal(m.query.get("apiKey"), "test-key"); assert.equal(m.text, `HiSi коды: ${m.code}. Ешкімге айтпа.`); assert.ok(m.text.length <= 70); assert.match(m.code, /^\d{6}$/);
  assert.equal(m.body.get("from"), null); assert.equal(m.body.get("params[validity]"), "60");
  assert.equal((await listUsers(db)).length, 0); assert.equal(await authenticate(db, "87075554433", PASS), null);
  assert.deepEqual(await confirmSignUp(db, r.ticket, m.code), { created: true }, "ішкі атауы бетке жіберілмейді");
  for (const name of ["87075554433", "+7 707 555 44 33", " 7075554433 "]) assert.ok(await authenticate(db, name, PASS), name);
  assert.equal(await authenticate(db, "87075554433", "basqa-qupiya-soz"), null);
  await assert.rejects(confirmSignUp(db, r.ticket, m.code), is(410));
  assert.ok(!JSON.stringify(await listUsers(db)).includes("7075554433"));
});

test("логин мен бүркеншік ат сұралмайды: рейтингте автоматты ат тұрады, есімі де, нөмірі де шықпайды", async () => {
  const u = await userOf("77075554433"), [p] = await db.select().from(s.profiles).where(eq(s.profiles.userId, u.id));
  assert.deepEqual([u.firstName, u.role, p.grade], ["Сынақова Аружан", "student", "9-сынып"]); assert.match(p.nick, /^Тарихшы \d{4,5}$/); assert.ok(isAutoNick(p.nick));
  assert.match(u.login, /^u[0-9a-f]{20}$/); assert.ok(!u.login.includes("707555"), "ішкі атауы нөмірден шығарылмайды");
  // Бетте артық өріс жіберілсе де, сервер оны елемейді: рөл де, ат та сырттан қойылмайды
  const x = registerSchema.parse({ ...RAW, login: "bas", nick: "Аружан Сынақова", role: "admin", age: 12 });
  assert.deepEqual(Object.keys(x).sort(), ["agree", "firstName", "grade", "password", "phone"]);
});

test("сыныбы тек 9, 10 не 11: мұғалім мен ҰБТ тапсырушы таңдауы жоқ", () => {
  for (const grade of ["9-сынып", "10-сынып", "11-сынып"]) assert.ok(registerSchema.safeParse({ ...RAW, grade }).success, grade);
  for (const grade of ["Мұғалім", "ҰБТ тапсырушы", "8-сынып", "", undefined]) assert.ok(!registerSchema.safeParse({ ...RAW, grade }).success, String(grade));
});

test("дерекқорда билет те, код та жоқ, басқа билетке ол код жарамайды, мерзімі өткені өшеді", async () => {
  const dana = form(), r = await requestSignUp(db, dana);
  const { code } = last();
  const rows = JSON.stringify(await pending(dana.phone));
  assert.ok(!rows.includes(r.ticket)); assert.ok(!rows.includes(code)); assert.ok(!rows.includes(PASS));
  const other = await requestSignUp(db, form());
  assert.notEqual(last().code, code);
  await assert.rejects(confirmSignUp(db, other.ticket, code), is(400));
  await assert.rejects(confirmSignUp(db, "x".repeat(43), code), is(410));
  await assert.rejects(confirmSignUp(db, r.ticket, code, Date.now() + 31 * MIN), is(410));
  await requestSignUp(db, form(), Date.now() + 31 * MIN);
  assert.equal((await pending(dana.phone)).length, 0);
});

test("қате код бес рет қана теріледі, кейін дұрысы да, қайта жіберу де өтпейді, жаңа өтінімнің коды басқа", async () => {
  const x = form();
  const r = await requestSignUp(db, x); const { code } = last();
  for (let i = 4; i > 0; i--) await assert.rejects(confirmSignUp(db, r.ticket, wrong(code)), is(400, `Тағы ${i} рет`));
  await assert.rejects(confirmSignUp(db, r.ticket, wrong(code)), is(410)); await assert.rejects(confirmSignUp(db, r.ticket, code), is(410));
  await rested(); await assert.rejects(resendCode(db, r.ticket), is(410));
  const q = await requestSignUp(db, x);
  assert.notEqual(q.ticket, r.ticket); assert.notEqual(last().code, code);
  assert.equal((await confirmSignUp(db, q.ticket, last().code)).created, true);
});
test("қатар жіберілген қате кодтар да шектен аспайды", async () => {
  const r = await requestSignUp(db, form()); const { code } = last();
  const all = await Promise.allSettled(Array.from({ length: 12 }, () => confirmSignUp(db, r.ticket, wrong(code))));
  assert.equal(all.filter((x) => x.status === "rejected" && x.reason.status === 400).length, 4);
  await assert.rejects(confirmSignUp(db, r.ticket, code), is(410));
});

test("қайта жібергенде сол код келеді, мерзімі ұзарады, аккаунт біреу ғана", async () => {
  const x = form(), r = await requestSignUp(db, x); const { code } = last();
  await assert.rejects(resendCode(db, r.ticket), is(429)); await rested();
  assert.deepEqual(await resendCode(db, r.ticket, Date.now() + 20 * MIN), { ticket: r.ticket, sms: true, slow: false });
  assert.equal(last().code, code); assert.equal(last().to, x.phone);
  await assert.rejects(resendCode(db, "x".repeat(43)), is(410));
  const all = await Promise.allSettled([confirmSignUp(db, r.ticket, code, Date.now() + 40 * MIN), confirmSignUp(db, r.ticket, code, Date.now() + 40 * MIN)]);
  assert.equal(all.filter((y) => y.status === "fulfilled" && y.value.created).length, 1);
  assert.equal((await db.select().from(s.users).where(eq(s.users.phone, x.phone))).length, 1);
});
test("SMS модерацияда тұрса, сайт оның кешігетінін біледі", async () => {
  sms.slow = true;
  assert.equal((await requestSignUp(db, form())).slow, true);
});
test("тіркелген нөмір туралы код терілмейінше айтылмайды, терген иесі телефонымен кіреді", async () => {
  const r = await requestSignUp(db, form({ phone: "87075554433", firstName: "Басқа Біреу" }));
  assert.deepEqual(Object.keys(r).sort(), ["slow", "sms", "ticket"]);
  assert.deepEqual(await confirmSignUp(db, r.ticket, last().code), { created: false });
  assert.equal((await userOf("77075554433")).firstName, "Сынақова Аружан", "бұрынғы аккаунт өзгермейді"); assert.equal((await db.select().from(s.users).where(eq(s.users.phone, "77075554433"))).length, 1);
});
test("Beeline: жеке атау болмаса, SMS жіберілмей ескертіледі, болса кетеді", async () => {
  const x = form({ phone: "87771112233" }), sent = sms.got.length;
  await assert.rejects(requestSignUp(db, x), is(422, "Beeline")); assert.equal(sms.got.length, sent);
  process.env.MOBIZON_SENDER = "HISTORICA";
  await requestSignUp(db, x); assert.equal(last().body.get("from"), "HISTORICA");
});
test("код кетпесе, өтінім қалмайды және журналға нөмір мен код жазылмайды", async () => {
  sms.fail = 1;
  const x = form();
  const log = await quiet(() => assert.rejects(requestSignUp(db, x), is(502)));
  assert.equal(log, "[sms] 1"); assert.equal((await pending(x.phone)).length, 0);
  const url = process.env.MOBIZON_URL; process.env.MOBIZON_URL = "http://127.0.0.1:9/"; await rested();
  await quiet(() => assert.rejects(requestSignUp(db, x), is(502))); process.env.MOBIZON_URL = url;
});

test("шектер: нөмірге минутына 1, сағатына 5 код, бүкіл сайтқа тәуліктік шек", async () => {
  await rested();
  const x = form();
  for (let i = 0; i < 5; i++) { await requestSignUp(db, x); await db.delete(s.rateLimits).where(eq(s.rateLimits.key, (await db.select().from(s.rateLimits)).find((r) => r.key.startsWith("sms:gap:"))!.key)); }
  const sent = sms.got.length;
  await assert.rejects(requestSignUp(db, x), is(429, "Бір сағаттан")); assert.equal(sms.got.length, sent);
  assert.ok(!JSON.stringify(await db.select().from(s.rateLimits)).includes(x.phone.slice(1)));
  process.env.SMS_DAILY_LIMIT = "5"; await assert.rejects(requestSignUp(db, form()), is(503)); assert.equal(sms.got.length, sent);
  await rested();
});

test("бот та, SMS кілті де болмаса, тіркелу жабық", async () => {
  delete process.env.MOBIZON_API_KEY;
  await quiet(() => assert.rejects(requestSignUp(db, form()), is(503)));
  process.env.MOBIZON_API_KEY = "test-key";
});

test("тіркелу пішіні: бөтен нөмір, бос есім және нөмірі бар құпиясөз өтпейді", () => {
  assert.ok(registerSchema.safeParse(RAW).success);
  for (const x of [{ firstName: "" }, { firstName: "Аружан" }, { firstName: "Ару 7071234567" }, { phone: "" }, { phone: "+7 903 123 45 67" }, { password: "qysqa" }, { password: "qupiya7071234567" }]) assert.ok(!registerSchema.safeParse({ ...RAW, ...x }).success, JSON.stringify(x));
});

/* ───────────── Келісім және аккаунтты өшіру ───────────── */

test("белгісіз не ескі мәтінге келісіп тіркелуге болмайды", () => {
  const say = (agree?: unknown) => { const r = registerSchema.safeParse({ ...RAW, agree }); return r.success ? "" : r.error.issues[0].message; };
  assert.equal(say(POLICY), "");
  for (const x of [undefined, false, true, "2020-01-01"]) assert.match(say(x), /саясатымен келіс/, String(x));
});

test("бір белгі екі келісімді жазады: дерек өңдеу мен менеджердің хабарласуы, уақыты мен елін сервер қояды", async () => {
  const now = Date.now(), x = form({ consent: { at: "1999-01-01", place: "KZ" } }), r = await requestSignUp(db, x, now);
  assert.equal((await db.select().from(s.contactConsents)).filter((k) => k.givenAt.getTime() === now).length, 0, "нөмір расталғанша жазылмайды");
  await confirmSignUp(db, r.ticket, last().code);
  const u = await userOf(x.phone); assert.deepEqual(u.consent, { v: POLICY, by: "self", place: "DE", at: new Date(now).toISOString() });
  const [k] = await db.select().from(s.contactConsents).where(eq(s.contactConsents.userId, u.id)); assert.deepEqual([k.version, k.purpose, k.text, k.withdrawnAt], [CALL.v, CALL.purpose, CALL.text, null]);
  process.env.DATA_PLACE = "KZ";
  const y = form(), q = await requestSignUp(db, y); delete process.env.DATA_PLACE;
  await confirmSignUp(db, q.ticket, last().code); assert.equal((await userOf(y.phone)).consent?.place, "KZ");
});
test("аккаунт тек өз құпиясөзімен өшеді, ізі қалмайды, ол нөмірмен қайта тіркелуге болады", async () => {
  const x = form(), r = await requestSignUp(db, x); await confirmSignUp(db, r.ticket, last().code);
  const me = (await authenticate(db, x.phone, PASS))!, all = async () => (await listUsers(db)).length, n = await all();
  await db.insert(s.gameSessions).values({ id: crypto.randomUUID(), userId: me.id, mode: "quiz", total: 5, correct: 4, xp: 40, ms: 1000 });
  const code = "OSHIRU"; await db.insert(s.arenaRooms).values({ code, hostId: me.id, topic: "all", count: 5, items: [], expiresAt: new Date(Date.now() + MIN) }); await db.insert(s.arenaMatches).values({ room: code, userId: me.id });
  await rested(); await requestSignUp(db, x).catch(() => null); await rested(); await requestSignUp(db, x);
  await assert.rejects(deleteUser(db, me, "basqa-qupiya-soz"), is(400, "Құпиясөз қате")); assert.equal(await all(), n);
  await deleteUser(db, me, PASS);
  assert.equal(await all(), n - 1); assert.equal(await findUser(db, me.id), null); assert.equal(await authenticate(db, x.phone, PASS), null);
  for (const q of [sql`select 1 from profiles where user_id = ${me.id}`, sql`select 1 from game_sessions where user_id = ${me.id}`, sql`select 1 from arena_rooms where host_id = ${me.id}`, sql`select 1 from arena_matches where user_id = ${me.id}`, sql`select 1 from pending_users where phone = ${x.phone}`, sql`select 1 from leads where user_id = ${me.id}`, sql`select 1 from contact_consents where user_id = ${me.id}`]) assert.equal(((await db.execute(q)) as { rows: unknown[] }).rows.length, 0);
  await rested(); const q = await requestSignUp(db, x); assert.equal((await confirmSignUp(db, q.ticket, last().code)).created, true);
});

test("жалғыз әкімші аккаунтын өшіре алмайды, екіншісі тағайындалса, өшіреді", async () => {
  const admin = async (login: string) => { await createUser(db, { login, password: PASS, nick: "Бас", grade: "Мұғалім" }, "admin"); return (await authenticate(db, login, PASS))!; };
  const a = await admin("bas.bir");
  await assert.rejects(deleteUser(db, a, PASS), is(409, "жалғыз әкімші"));
  const b = await admin("bas.eki");
  const both = await Promise.allSettled([deleteUser(db, a, PASS), deleteUser(db, b, PASS)]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
});

test("мерзімі өткен шектеу іздері келесі тіркелуде тазаланады", async () => {
  await db.insert(s.rateLimits).values([{ key: "eski", hits: 1, resetAt: Date.now() - 1 }, { key: "jana", hits: 1, resetAt: Date.now() + MIN }]);
  await requestSignUp(db, form());
  const keys = (await db.select().from(s.rateLimits)).map((x) => x.key); assert.ok(!keys.includes("eski")); assert.ok(keys.includes("jana"));
});

/* ───────────── Telegram ───────────── */

const bot = () => Object.assign(process.env, { TELEGRAM_BOT: "historica_test_bot", TELEGRAM_SECRET: "hook-secret" });
type Reply = { method: string; chat_id: number; text: string; reply_markup: { keyboard?: { request_contact: boolean }[][]; remove_keyboard?: boolean } };
const tg = (id: number, x: object, now?: number, type = "private") => onTelegram(db, { update_id: 1, message: { message_id: 1, date: 1, chat: { id, type }, from: { id, is_bot: false, first_name: "А" }, ...x } }, now) as Promise<Reply>;
const startOf = (link?: string) => `/start ${new URL(link!).searchParams.get("start")}`;
const card = (user: number, phone: string) => ({ contact: { phone_number: phone, first_name: "А", user_id: user } });

test("Telegram: өз нөмірін жіберген соң ғана аккаунт ашылады, SMS кетпейді, Beeline де өтеді", async () => {
  bot();
  const sent = sms.got.length, r = await requestSignUp(db, form({ phone: "8 777 900 11 22", firstName: "Сынақов Сынақ" }));
  assert.equal(sms.got.length, sent); assert.equal(r.sms, false); assert.match(r.link!, /^https:\/\/t\.me\/historica_test_bot\?start=[\w-]{43}$/); assert.ok(!r.link!.includes(r.ticket));
  assert.deepEqual(await claimSignUp(db, r.ticket), { created: null });
  const hi = await tg(501, { text: startOf(r.link) });
  assert.equal(hi.method, "sendMessage"); assert.equal(hi.chat_id, 501); assert.match(hi.text, /«Сынақов Сынақ» деген атпен/); assert.ok(!/логин/i.test(hi.text)); assert.equal(hi.reply_markup.keyboard?.[0][0].request_contact, true);
  assert.deepEqual(await claimSignUp(db, r.ticket), { created: null });
  assert.match((await tg(501, card(501, "+77779001122"))).text, /расталды/);
  assert.equal(await userOf("77779001122"), undefined);
  const all = await Promise.all([claimSignUp(db, r.ticket), claimSignUp(db, r.ticket)]);
  assert.deepEqual(all, [{ created: true }, { created: true }]);
  assert.deepEqual(await claimSignUp(db, r.ticket), { created: true }); // жауап жолда жоғалса, қайта сұрауға болады
  assert.ok(await authenticate(db, "87779001122", PASS));
  await assert.rejects(claimSignUp(db, r.ticket, Date.now() + 31 * MIN), is(410));
});

test("Telegram: бөтен контакт, басқа нөмір, бөтен адам мен ескі сілтеме өтпейді", async () => {
  bot();
  const r = await requestSignUp(db, form({ phone: "87071110000" })), go = startOf(r.link);
  assert.match((await tg(601, card(601, "77071110000"))).text, /уақыты өтті/); // сілтемесіз
  await tg(601, { text: go });
  const fake = await tg(601, card(999, "77071110000")); assert.match(fake.text, /сенің нөмірің емес/); assert.ok(fake.reply_markup.keyboard);
  assert.match((await tg(601, { contact: { phone_number: "77071110000", first_name: "А" } })).text, /сенің нөмірің емес/);
  const other = await tg(601, card(601, "77019998877")); assert.match(other.text, /басқа/); assert.ok(!/111/.test(other.text));
  assert.match((await tg(602, card(602, "77071110000"))).text, /уақыты өтті/);
  assert.deepEqual(await claimSignUp(db, r.ticket), { created: null });
  assert.match((await tg(601, { text: go }, Date.now() + 31 * MIN)).text, /уақыты өтті/);
  assert.match((await tg(601, card(601, "77071110000"), Date.now() + 31 * MIN)).text, /уақыты өтті/);
  assert.match((await tg(601, { text: `/start ${"x".repeat(43)}` })).text, /уақыты өтті/);
  await assert.rejects(claimSignUp(db, go.slice(7)), is(410)); // сілтемедегі із билет орнына жүрмейді
  assert.deepEqual(await claimSignUp(db, r.ticket), { created: null });
});

test("Telegram: бір адамда соңғы ашқан өтінімі ғана расталады", async () => {
  bot();
  const x = { phone: "87072220000" }, a = await requestSignUp(db, form({ ...x, firstName: "Бірінші Оқушы" })), b = await requestSignUp(db, form({ ...x, firstName: "Екінші Оқушы" }));
  await tg(701, { text: startOf(a.link) }); await tg(701, { text: startOf(b.link) }); await tg(701, card(701, "77072220000"));
  assert.deepEqual(await claimSignUp(db, a.ticket), { created: null });
  assert.deepEqual(await claimSignUp(db, b.ticket), { created: true }); assert.equal((await userOf("77072220000")).firstName, "Екінші Оқушы");
});

test("Telegram: тіркелген нөмірдің иесіне аккаунты бар екені айтылады, құпиясөзі өзгермейді", async () => {
  bot();
  const r = await requestSignUp(db, form({ phone: "87075554433", password: "basqa-qupiya-soz" }));
  assert.deepEqual(Object.keys(r).sort(), ["link", "slow", "sms", "ticket"]);
  await tg(801, { text: startOf(r.link) }); await tg(801, card(801, "+77075554433"));
  assert.deepEqual(await claimSignUp(db, r.ticket), { created: false });
  assert.equal(await authenticate(db, "87075554433", "basqa-qupiya-soz"), null); assert.ok(await authenticate(db, "87075554433", PASS));
});

test("Telegram жоқ болса, сол өтініммен SMS сұрауға болады, Beeline мен кілтсіз сайтта болмайды", async () => {
  bot(); await rested();
  const r = await requestSignUp(db, form()); assert.equal(r.sms, true);
  assert.deepEqual(await resendCode(db, r.ticket), { ticket: r.ticket, sms: true, slow: false });
  assert.deepEqual(await confirmSignUp(db, r.ticket, last().code), { created: true });
  const b = await requestSignUp(db, form({ phone: "87053334455" })); assert.equal(b.sms, false); await assert.rejects(resendCode(db, b.ticket), is(422));
  delete process.env.MOBIZON_API_KEY;
  const n = await requestSignUp(db, form()); assert.equal(n.sms, false);
  await quiet(() => assert.rejects(resendCode(db, n.ticket), is(503)));
});

test("Telegram сұрауы құпиямен танылады, түсініксіз хабар елемей қалады", async () => {
  const h = (x?: string) => new Headers(x === undefined ? {} : { "X-Telegram-Bot-Api-Secret-Token": x });
  assert.equal(fromTelegram(h("")), false); assert.equal(fromTelegram(h()), false); // бот бапталмаған
  bot();
  assert.equal(fromTelegram(h("hook-secret")), true);
  for (const x of [undefined, "", "hook-secre", "basqa"]) assert.equal(fromTelegram(h(x)), false);
  for (const x of [null, {}, { update_id: 1 }, { message: { text: "x" } }, "x"]) assert.equal(await onTelegram(db, x), null);
  assert.equal(await tg(901, { text: "/start" }, undefined, "group"), null);
  assert.match((await tg(901, { text: "/start" })).text, /Алдымен сайтта/); assert.match((await tg(901, { text: "сәлем" })).text, /Алдымен сайтта/);
});

test("дерекқор қатесінің журналында телефон көрінбейді", async () => {
  const log = await quiet(async () => {
    const r = await route(async () => db.execute(sql`select ${"77071234567"}::int from joq_keste`))(new Request("http://x/api/register", { method: "POST", headers: { "sec-fetch-site": "same-origin" } }), {});
    assert.equal(r.status, 500); assert.ok(!(await r.text()).includes("joq_keste"));
  });
  assert.match(log, /joq_keste/); assert.ok(!log.includes("77071234567"));
});
