import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { COURSE } from "@/lib/course";
import type { PostDraft } from "@/lib/post";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { NEWS_BUY, NEWS_NOTE, NEWS_OFF, createPost, postSchema, postsState, runPost, stopPost, tryPost } from "@/server/posts";
import { onTelegram } from "@/server/telegram";
import { type Me, deleteUser, hashPassword, insertUser } from "@/server/users";

const PASS = "uzyn-qupiya-soz", JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64")}`;
interface Hit { method: string; chat: number; text: string; photo?: string; file: boolean; markup: { inline_keyboard: { text: string; url?: string; callback_data?: string }[][] } }
interface Reply { method: string; text: string; show_alert?: boolean }

/* Telegram-ның жергілікті еліктегіші. answer: чат → [күй, жауап]; қалғанына 200. */
let hits: Hit[] = [], answer = new Map<number, [number, object][]>(), down = false, hook: ((h: Hit) => Promise<unknown>) | null = null;
const server = createServer(async (req, res) => {
  const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer);
  const raw = Buffer.concat(parts).toString("latin1"), form = !!req.headers["content-type"]?.startsWith("multipart/");
  const f = (k: string) => raw.match(new RegExp(`name="${k}"\r\n\r\n([^\r]*)`))?.[1];
  const j = form ? {} : JSON.parse(Buffer.concat(parts).toString("utf8"));
  const h: Hit = { method: req.url!.split("/").at(-1)!, chat: Number(form ? f("chat_id") : j.chat_id), text: form ? Buffer.from(raw.match(/name="caption"\r\n\r\n([^]*?)\r\n--/)![1], "latin1").toString("utf8") : (j.text ?? j.caption ?? ""), photo: j.photo, file: form && /name="photo"; filename="hisi.jpg"/.test(raw), markup: form ? JSON.parse(Buffer.from(f("reply_markup")!, "latin1").toString("utf8")) : j.reply_markup };
  hits.push(h); await hook?.(h);
  const [code, out] = down ? [502, {}] : (answer.get(h.chat)?.shift() ?? [200, { ok: true, result: { message_id: hits.length, ...(h.method === "sendPhoto" ? { photo: [{ file_id: "s" }, { file_id: "FILE" }] } : {}) } }]) as [number, object];
  res.writeHead(code).end(JSON.stringify(out));
});

let db: Db, me: Me, n = 0;
const uid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const draft = (x: Partial<PostDraft> = {}): PostDraft => ({ text: "Жаңа сабақ шықты", photo: null, button: { kind: "none" }, audience: "all", ...x });
const tg = (id: number, x: object) => onTelegram(db, { message: { chat: { id, type: "private" }, from: { id }, ...x } }) as Promise<Reply>;
const share = (id: number, phone: string) => tg(id, { contact: { phone_number: phone, user_id: id } });
const press = (id: number, data: string) => onTelegram(db, { callback_query: { id: "q", from: { id }, data, message: { message_id: 1, chat: { id } } } }) as Promise<Reply>;
const contact = async (id: number) => (await db.select().from(s.tgContacts).where(eq(s.tgContacts.tgUser, id)))[0];
const post = async (id: string) => (await db.select().from(s.tgPosts).where(eq(s.tgPosts.id, id)))[0];
const people = (ids: number[], phone?: string) => db.insert(s.tgContacts).values(ids.map((tgUser) => ({ tgUser, phone })));
const quiet = async <T,>(fn: () => Promise<T>) => { const log = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = log; } };
const go = async (x: Partial<PostDraft> = {}, id = uid()) => { await createPost(db, me, id, draft(x)); await runPost(db, id, { pace: 0 }); return post(id); };
const to = () => hits.map((h) => h.chat).sort((a, b) => a - b);
const person = async (login: string, phone: string) => (await db.transaction(async (tx) => insertUser(tx, { login, phone, passwordHash: await hashPassword(PASS), nick: login, grade: "9-сынып" })))!;

before(async () => {
  db = await connect("pglite:memory"); await migrateDb(db, "pglite:memory");
  await db.insert(s.courses).values({ id: COURSE, title: "Т" }).onConflictDoNothing();
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  Object.assign(process.env, { TELEGRAM_API: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, TELEGRAM_BOT: "b", TELEGRAM_SECRET: "x", TELEGRAM_TOKEN: "1:qupiya" });
  const id = await person("bastyq", "77079000000"); await db.update(s.users).set({ role: "admin" }).where(eq(s.users.id, id)); me = { id, role: "admin", nick: "bastyq" };
});
beforeEach(async () => { hits = []; answer = new Map(); down = false; hook = null; process.env.TELEGRAM_TOKEN = "1:qupiya"; await db.delete(s.tgPosts); await db.delete(s.tgContacts); await db.delete(s.rateLimits); });
after(() => server.close());

test("ботқа жазған адам тізімге түседі, хабарландыру туралы бір рет ескертіледі", async () => {
  assert.match((await tg(1, { text: "/start" })).text, new RegExp(NEWS_NOTE.slice(0, 30)));
  assert.doesNotMatch((await tg(1, { text: "сәлем" })).text, /хабарландырулар да/);
  assert.equal((await contact(1)).phone, null);
  await share(1, "+7 707 111 22 33"); assert.equal((await contact(1)).phone, "77071112233");
  await tg(1, { contact: { phone_number: "77079999999", user_id: 555 } }); assert.equal((await contact(1)).phone, "77071112233", "бөтен контакт нөмірді ауыстырмайды");
  // Сайттың сілтемесін ашу әлі келісім емес
  await tg(2, { text: `/start ${"a".repeat(43)}` }); assert.equal(await contact(2), undefined);
  await onTelegram(db, { message: { chat: { id: -5, type: "group" }, from: { id: 3 }, text: "сәлем" } }); assert.equal(await contact(3), undefined);
});

test("/stop пен батырма хабарландыруды тоқтатады, /news қайта қосады", async () => {
  await people([1, 2, 3], "77071112233");
  assert.match((await tg(1, { text: "/stop" })).text, /тоқтатылды/); assert.equal((await press(2, NEWS_OFF)).show_alert, true);
  assert.equal((await contact(1)).phone, null, "бас тартқан адамның нөмірі қалмайды");
  await go(); assert.deepEqual(to(), [3]);
  await tg(1, { text: "рахмет" }); assert.ok((await contact(1)).mutedAt, "жай хат қайта қоспайды");
  await share(1, "77071112233"); assert.equal((await contact(1)).phone, null);
  assert.match((await tg(1, { text: "/news" })).text, /қосулы/); hits = [];
  await go(); assert.deepEqual(to(), [1, 3]);
});

test("алушылар: бәрі, курс алмағандар, курс алғандар", async () => {
  const id = await person("aluwy", "77070000001");
  await db.insert(s.courseAccess).values({ userId: id, courseId: COURSE, startsAt: new Date(0) });
  await people([1], "77070000001"); await people([2], "77070000002"); await people([3]);
  const st = await postsState(db, me); assert.deepEqual(st.counts, { all: 3, new: 2, member: 1 });
  await go({ audience: "member" }); assert.deepEqual(to(), [1]); hits = [];
  await go({ audience: "new" }); assert.deepEqual(to(), [2, 3]);
  await db.update(s.courseAccess).set({ revokedAt: new Date() }).where(eq(s.courseAccess.userId, id));
  assert.deepEqual((await postsState(db, me)).counts, { all: 3, new: 3, member: 0 });
  await deleteUser(db, { id, role: "student", nick: "aluwy" }, PASS); assert.equal(await contact(1), undefined, "аккаунтпен бірге тізімнен шығады");
});

test("бір хабарландыру әр адамға бір-ақ рет барады, кезегі біткен соң өшеді", async () => {
  await people(Array.from({ length: 45 }, (_, i) => i + 1)); const id = uid();
  await Promise.all([createPost(db, me, id, draft()), createPost(db, me, id, draft())]);
  await Promise.all([runPost(db, id, { pace: 0 }), runPost(db, id, { pace: 0 })]); await runPost(db, id, { pace: 0 });
  await createPost(db, me, id, draft({ text: "Басқа" })); await runPost(db, id, { pace: 0 });
  assert.equal(hits.length, 45); assert.equal(new Set(to()).size, 45);
  const p = await post(id); assert.deepEqual([p.status, p.total, p.ok, p.text], ["done", 45, 45, "Жаңа сабақ шықты"]);
  assert.equal(await db.$count(s.tgSends), 0);
  assert.equal(hits[0].markup.inline_keyboard.at(-1)![0].callback_data, NEWS_OFF);
});

test("сурет бір рет жүктеледі, қалғандарына белгісі кетеді, соңында өшіріледі", async () => {
  await people([1, 2, 3, 4]); const p = await go({ text: "Бірінші жол\nекінші жол", photo: JPEG, button: { kind: "link", label: "Ашу", url: "https://example.com/a" } });
  assert.equal(hits.filter((h) => h.file).length, 1); assert.equal(hits.filter((h) => h.photo === "FILE").length, 3); assert.ok(hits.every((h) => h.text === "Бірінші жол\nекінші жол"), "жол ауысымы өзгермейді");
  assert.deepEqual(hits[0].markup.inline_keyboard[0], [{ text: "Ашу", url: "https://example.com/a" }]);
  assert.deepEqual([p.ok, p.photo, p.fileId, p.hasPhoto], [4, null, null, true]);
});

test("бұғаттағандар белгіленеді, 429 күтіліп қайталанады, Telegram істемесе тоқтайды", async () => {
  await people([1, 2, 3]);
  answer.set(1, [[403, { ok: false, description: "Forbidden: bot was blocked by the user" }]]); answer.set(2, [[429, { ok: false, parameters: { retry_after: 0.01 } }]]); answer.set(3, [[502, {}]]);
  const p = await quiet(() => go()); assert.deepEqual([p.status, p.ok, p.gone, p.fail], ["done", 2, 1, 0]);
  assert.ok((await contact(1)).blockedAt); assert.deepEqual((await postsState(db, me)).counts.all, 2);
  await tg(1, { text: "сәлем" }); assert.equal((await contact(1)).blockedAt, null, "қайта жазса, тізімге оралады");
  await people(Array.from({ length: 60 }, (_, i) => i + 10)); down = true;
  const q = await quiet(() => go()); assert.equal(q.status, "stopped"); assert.equal(q.fail, 20);
});

test("тоқтату мен үзілген жіберуді жалғастыру", async () => {
  await people(Array.from({ length: 50 }, (_, i) => i + 1)); const id = uid(); await createPost(db, me, id, draft());
  // Уақыты бірінші топтан кейін бітеді: кезек сақталады, екінші шақыру жалғастырады
  await runPost(db, id, { ms: 400, pace: 500 }); assert.equal(hits.length, 20); assert.equal((await post(id)).status, "sending");
  await new Promise((r) => setTimeout(r, 600)); assert.equal((await postsState(db, me)).posts[0].idle, true);
  hook = async (h) => { if (hits.length === 21) await stopPost(db, me, id); void h; };
  await runPost(db, id, { pace: 0 }); const p = await post(id); assert.deepEqual([p.status, p.ok, hits.length], ["stopped", 40, 40]);
  // Функция құлап қалған: кетіп бара жатқан дана екінші рет жіберілмейді
  hook = null; hits = []; const two = uid(); await createPost(db, me, two, draft()); await db.update(s.tgSends).set({ status: "busy" }).where(eq(s.tgSends.tgUser, 7));
  await runPost(db, two, { pace: 0 }); assert.equal(to().includes(7), false); assert.deepEqual([(await post(two)).ok, (await post(two)).fail], [49, 1]);
});

test("байқау тек әкімшінің өзіне барады, «Курсты алу» сату қосулы кезде ғана", async () => {
  await people([1]); await assert.rejects(tryPost(db, me, draft()), /\/manager/);
  await db.insert(s.tgStaff).values({ tgUser: 900, userId: me.id }); await tryPost(db, me, draft()); assert.deepEqual(to(), [900]);
  await assert.rejects(createPost(db, me, uid(), draft({ button: { kind: "kurs" } })), /сату қосылмаған/);
  await db.insert(s.settings).values({ key: "tg_sale", value: { link: "https://pay.kaspi.kz/pay/x" } }); hits = [];
  await go({ button: { kind: "kurs" } }); assert.equal(hits[0].markup.inline_keyboard[0][0].callback_data, NEWS_BUY);
  const r = await press(1, NEWS_BUY); assert.equal(r.method, "sendMessage"); assert.match(r.text, /Осы жерде видеосабақтар/); assert.ok(hits.some((h) => h.method === "answerCallbackQuery"));
  await assert.rejects(createPost(db, me, uid(), draft({ audience: "member" })), /адам жоқ/); assert.equal(await db.$count(s.tgPosts), 1);
  delete process.env.TELEGRAM_TOKEN; await assert.rejects(createPost(db, me, uid(), draft()), /қосылмаған/);
});

test("мәтін, сурет пен сілтеме тексеріледі", () => {
  const bad = (x: object) => assert.equal(postSchema.safeParse({ ...draft(), ...x }).success, false, JSON.stringify(x).slice(0, 80));
  assert.equal(postSchema.safeParse(draft({ photo: JPEG })).success, true);
  bad({ text: "  " }); bad({ text: "а".repeat(3501) }); bad({ text: "а".repeat(1001), photo: JPEG }); bad({ photo: "data:image/png;base64,iVBORw0KGgo=" }); bad({ audience: "x" });
  for (const url of ["http://a.kz", "javascript:alert(1)", "https://", "tg://x"]) bad({ button: { kind: "link", label: "А", url } });
});
