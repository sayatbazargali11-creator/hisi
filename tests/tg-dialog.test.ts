import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { POLICY } from "@/lib/consent";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { claimSignUp, requestSignUp } from "@/server/signup";
import { botLink, onTelegram } from "@/server/telegram";
import { BTN } from "@/server/tg-dialog";
import { authenticate, deleteUser, hashPassword, insertUser, registerSchema } from "@/server/users";

const DAY = 86_400_000, PASS = "uzyn-qupiya-soz";
type Reply = { text: string; reply_markup: { keyboard?: { text: string; request_contact?: boolean }[][]; remove_keyboard?: boolean } };
let db: Db;
const tg = (id: number, x: object, now?: number) => onTelegram(db, { update_id: 1, message: { message_id: 1, date: 1, chat: { id, type: "private" }, from: { id, is_bot: false, first_name: "А" }, ...x } }, now) as Promise<Reply>;
const type = (id: number, text: string, now?: number) => tg(id, { text }, now);
const share = (id: number, phone: string, owner = id) => tg(id, { contact: { phone_number: phone, first_name: "А", user_id: owner } });
const draft = async (id: number) => (await db.select().from(s.tgDrafts).where(eq(s.tgDrafts.tgUser, id)))[0];
const labels = (r: Reply) => r.reply_markup.keyboard?.flat().map((k) => k.text) ?? [];
/** Нөмір сұралатын жерге дейін. */
const toPhoneStep = async (id: number) => { await type(id, "/start"); await type(id, BTN.agree); await type(id, "Сынақова Аружан"); return type(id, "10-сынып"); };

before(async () => { db = await connect("pglite:memory"); await migrateDb(db, "pglite:memory"); await db.insert(s.settings).values({ key: "tg_sale", value: { link: "https://pay.kaspi.kz/pay/x" } }); });
beforeEach(() => { Object.assign(process.env, { TELEGRAM_BOT: "historica_test_bot", TELEGRAM_SECRET: "hook-secret", TELEGRAM_TOKEN: "1:t", AUTH_SECRET: "test-secret" }); });

test("толық жол: келісім, аты-жөні, сыныбы, нөмірі, тексеру; аккаунт пен доступ ашылмайды", async () => {
  const hi = await type(1, "/start");
  assert.match(hi.text, /\/privacy/); assert.deepEqual(labels(hi), [BTN.agree]); assert.equal(await draft(1), undefined, "келісімге дейін ештеңе сақталмайды");
  const name = await type(1, BTN.agree); assert.match(name.text, /^1\/3/); assert.equal(name.reply_markup.remove_keyboard, true);
  const grade = await type(1, "  Сынақова   Аружан "); assert.match(grade.text, /^2\/3/); assert.deepEqual(labels(grade), ["9-сынып", "10-сынып", "11-сынып"]);
  const phone = await type(1, "11-сынып"); assert.match(phone.text, /^3\/3/); assert.equal(phone.reply_markup.keyboard![0][0].request_contact, true);
  const check = await share(1, "+77071234567");
  assert.match(check.text, /Сынақова Аружан\nСыныбы: 11-сынып\nНөмірі: \+7 707 123 45 67/); assert.deepEqual(labels(check), [BTN.ok, BTN.redo]);
  assert.match((await type(1, BTN.ok)).text, /қабылданды/);
  const d = await draft(1); assert.deepEqual([d.step, d.fullName, d.grade, d.phone, d.consent.v, d.consent.place], ["done", "Сынақова Аружан", "11-сынып", "77071234567", POLICY, "DE"]);
  assert.match((await type(1, "/start")).text, /pay\.kaspi\.kz/);
  assert.equal((await db.select().from(s.users)).length, 0); assert.equal((await db.select().from(s.courseAccess)).length, 0);
});

test("сайттағы билетпен келген адам (/start kurs): жаңасына тіркелу, тіркеліп қойғанына төлем шығады", async () => {
  const link = botLink("kurs"); assert.equal(link, "https://t.me/historica_test_bot?start=kurs");
  assert.deepEqual(labels(await type(41, "/start kurs")), [BTN.agree]); await toPhoneStep(41);
  assert.match((await type(41, "/start kurs")).text, /^3\/3/, "жарты жолда қалса, сол сұрағынан жалғасады");
  await share(41, "+77071234541"); await type(41, BTN.ok); assert.match((await type(41, "/start kurs")).text, /990 ₸[\s\S]*pay\.kaspi\.kz/);
});

test("қате жауапта сол сұрақ қалады, себебі айтылады", async () => {
  assert.match((await type(2, "Сынақова Аружан")).text, /^Сәлем/); assert.equal(await draft(2), undefined);
  await type(2, BTN.agree);
  assert.match((await type(2, "Аружан")).text, /Тегің мен атыңды толық/); assert.match((await type(2, "Аружан 2009")).text, /тек әріптен/);
  assert.match((await type(2, BTN.agree)).text, /^1\/3/); assert.match((await tg(2, { sticker: {} })).text, /^1\/3/);
  await type(2, "Сынақова Аружан");
  for (const x of ["8-сынып", "мұғалім", "12"]) assert.match((await type(2, x)).text, /үш батырманың/, x);
  assert.match((await type(2, "9")).text, /^3\/3/); assert.equal((await draft(2)).grade, "9-сынып");
  assert.match((await type(2, "87071112233")).text, /қолмен жазбай/);
  assert.match((await share(2, "77071112233", 999)).text, /сенің нөмірің емес/);
  assert.match((await share(2, "+79031234567")).text, /Қазақстанның ұялы нөмірі емес/);
  assert.equal((await draft(2)).phone, null);
});

test("тоқтаған жерінен жалғасады, «Қайта толтыру» мен /restart басынан бастайды", async () => {
  await toPhoneStep(3); assert.match((await type(3, "/start")).text, /^3\/3/);
  await share(3, "77073334455"); assert.match((await type(3, "иә")).text, /Бәрі дұрыс па/);
  assert.match((await type(3, BTN.redo)).text, /^1\/3/);
  const d = await draft(3); assert.deepEqual([d.step, d.fullName, d.grade, d.phone], ["name", null, null, null]);
  await type(3, "Басқа Аты"); assert.match((await type(3, "/restart")).text, /^1\/3/);
});

test("саясат жаңарса, келісім қайта сұралады, жазғаны сақталады; аяқталмағаны бір аптадан соң өшеді", async () => {
  await toPhoneStep(4);
  await db.update(s.tgDrafts).set({ consent: { v: "2020-01-01", by: "self", place: "DE", at: "" } }).where(eq(s.tgDrafts.tgUser, 4));
  assert.match((await type(4, "/start")).text, /^Сәлем/); assert.match((await type(4, BTN.agree)).text, /^3\/3/); assert.equal((await draft(4)).fullName, "Сынақова Аружан");
  await type(5, BTN.agree, Date.now() + 8 * DAY);
  assert.equal(await draft(4), undefined); assert.equal((await draft(1)).step, "done", "аяқталғаны қалады");
});

test("бұрынғы аккаунт пен ашық доступ айтылады, аккаунт өшсе, өтінімі де өшеді", async () => {
  const passwordHash = await hashPassword(PASS), phone = "77075556677";
  const id = await db.transaction((tx) => insertUser(tx, { login: "bar", phone, passwordHash, nick: "Ару", grade: "9-сынып" }));
  await toPhoneStep(6); assert.match((await share(6, phone)).text, /бұрыннан ашылған/);
  await db.insert(s.courses).values({ id: "history", title: "Т" }).onConflictDoNothing();
  const { COURSE } = await import("@/lib/course");
  await db.insert(s.courseAccess).values({ userId: id!, courseId: COURSE, startsAt: new Date(Date.now() - 1000) });
  await type(6, BTN.redo); await type(6, "Сынақова Аружан"); await type(6, "9"); assert.match((await share(6, phone)).text, /қазірдің өзінде ашық/);
  await deleteUser(db, (await authenticate(db, "bar", PASS))!, PASS); assert.equal(await draft(6), undefined);
});

test("сайттағы тіркелумен шатаспайды: контакт соңғы сұралған жерге барады", async () => {
  const up = (phone: string) => requestSignUp(db, registerSchema.parse({ phone, password: PASS, firstName: "Сынақов Сынақ", grade: "9-сынып", agree: POLICY }));
  const go = (link?: string) => `/start ${new URL(link!).searchParams.get("start")}`;
  await toPhoneStep(7);
  const a = await up("87076660001"); assert.match((await type(7, go(a.link))).text, /тіркеліп жатсың ба/);
  assert.match((await share(7, "77076660001")).text, /расталды/); assert.deepEqual(await claimSignUp(db, a.ticket), { created: true }); assert.equal((await draft(7)).step, "phone");
  const b = await up("87076660002"); await type(7, go(b.link)); await type(7, "/start");
  assert.match((await share(7, "77076660002")).text, /Тексеріп шық/); assert.deepEqual(await claimSignUp(db, b.ticket), { created: null });
  assert.match((await share(8, "77076660003")).text, /уақыты өтті/, "диалогы жоқ адамның контактісі");
});

test("токен қойылмаса, бот бұрынғыдай тек нөмір растайды", async () => {
  delete process.env.TELEGRAM_TOKEN;
  assert.match((await type(9, "/start")).text, /Алдымен сайтта/); assert.match((await type(9, BTN.agree)).text, /Алдымен сайтта/); assert.equal(await draft(9), undefined);
});
