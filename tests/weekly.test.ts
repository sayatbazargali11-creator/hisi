import assert from "node:assert/strict";
import { before, test } from "node:test";
import { and, desc, eq, isNull } from "drizzle-orm";
import { FIXED, GRACE_MS, type Task, answeredOf, cellDone, cellsOf, countOf, viewOf } from "@/lib/olympiad";
import { DAY, weekStart } from "@/lib/week";
import { type WeekMeta, shiftWeek, statusText, weakTopics, weekBody, weekEvents } from "@/lib/weekly";
import { certByCode, certForOwner, nameCert } from "@/server/cert";
import { leadList } from "@/server/sales";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { certSheet, certificates, studentDetail } from "@/server/report";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";
import { createYoutubeVideo, saveCollection } from "@/server/videos";
import { adminWeek, adminWeeks, answerWeek, eventsWeek, finishWeek, moveWeek, reviewWeek, saveWeek, startWeek, weekList, weekLog, weekView } from "@/server/weekly";

/* Апталық ҰБТ сынағы: сұрақтары — тек тексеруге арналған сынақ мәтіндері. Уақыт әр шақыруға беріледі, нақты сағатқа тәуелді емес. */

const MIN = 60_000, HOUR = 60 * MIN;
const T = Date.parse("2026-12-23T10:00:00+05:00");
let db: Db, lesson1 = "", lesson2 = "";
const who: Record<string, Me> = {};
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);
const dev = { a: "device-aaaaaaaaaaaa", b: "device-bbbbbbbbbbbb" };

const TASKS: Task[] = [
  { kind: "quiz", points: 2, q: "Бірінші сынақ сұрағы", options: ["Дұрыс", "Қате 1", "Қате 2", "Қате 3"], right: 0, explain: "ҚҰПИЯ ТҮСІНДІРМЕ" },
  { kind: "source", points: 1, title: "Сынақ дереккөзі", text: "Контекстік мәтін: тек тексеруге арналған.", origin: "", items: [{ q: "Екінші", options: ["x", "y"], right: 1 }, { q: "Үшінші", options: ["p", "q", "r"], right: 0 }] },
  { kind: "match", points: 3, q: "Сәйкестендір", rows: [["а", "1"], ["ә", "2"], ["б", "3"]] },
];
const meta = (x: Partial<WeekMeta> = {}): WeekMeta => ({ title: "Сынақ аптасы", note: "", week: weekStart(T), openAt: T, closeAt: T + 3 * DAY, minutes: 60, attempts: 1, grades: [], ...x });
async function publish(x: Partial<WeekMeta> = {}, tasks = TASKS) {
  const id = await saveWeek(db, who.bas, null, { meta: meta(x), tasks, topics: { 0: { title: "Қазақ хандығы", video: lesson1 }, 1: { title: "Дереккөзбен жұмыс" }, 2: { title: "Мәдениет", video: lesson2 } } });
  await moveWeek(db, who.bas, id, "publish", T - HOUR);
  return id;
}
const attempt = async (weekId: string, me: Me) => (await db.select().from(s.ubtAttempts).where(and(eq(s.ubtAttempts.weekId, weekId), eq(s.ubtAttempts.userId, me.id))).orderBy(desc(s.ubtAttempts.no)))[0];
/** Дұрыс жауаптың экрандағы реті оқушының өз нұсқасынан алынады (реті сақталған сынақта да, бұрынғы араласқанында да). */
async function good(weekId: string, me: Me): Promise<[number, number[]]> {
  const v = viewOf(TASKS, (await attempt(weekId, me)).seed), quiz = v.find((x) => x.n === 0)!, src = v.find((x) => x.n === 1)!;
  if (quiz.kind !== "quiz" || src.kind !== "source") throw new Error("тапсырма түрі");
  return [quiz.options.indexOf("Дұрыс"), [src.items[0].options.indexOf("y"), src.items[1].options.indexOf("p")]];
}
const solve = async (weekId: string, me: Me, device: string, n: 0 | 1, now: number) => answerWeek(db, me, weekId, device, n, (await good(weekId, me))[n], now);
const xpOf = async (me: Me) => (await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, me.id)))[0].xp;

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  const names = ["aru", "dana", "erlan", "aigul", "sanzhar", "madi", "togzhan"];
  for (const [login, role] of [["bas", "admin"], ["menedzher", "manager"], ["ustaz", "teacher"], ...names.map((x) => [x, "student"])] as [string, "admin" | "manager" | "teacher" | "student"][]) {
    who[login] = (await findUser(db, await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: login === "madi" ? "9-сынып" : "11-сынып" }), role)))!;
  }
  const c = (await saveCollection(db, who.bas, null, { title: "Сынақ тобы", description: "", info: "", tone: "orange", ai: false, status: "published", n: 0 })).id;
  const mk = async (i: number) => (await createYoutubeVideo(db, who.bas, { collectionId: c, title: `${i}-сабақ`, description: "", era: null, status: "published", duration: 100, portrait: false, chapters: [], url: `https://youtu.be/Apta_Synaq${i}`, n: i }, async () => ({ title: "Сынақ", author: "Арна", portrait: false }))).id;
  lesson1 = await mk(1); lesson2 = await mk(2);
});

test("жарияланбаған сынақ оқушыға көрінбейді, автоматты сынақ құрастырылмайды", async () => {
  const id = await saveWeek(db, who.bas, null, { meta: meta(), tasks: TASKS, topics: {} });
  assert.deepEqual(await weekList(db, who.aru, T), { now: T, list: [], current: false });
  await assert.rejects(weekView(db, who.aru, id, T), is(404)); await assert.rejects(startWeek(db, who.aru, id, dev.a, T), is(404));
  for (const me of [who.aru, who.ustaz, who.menedzher]) {
    await assert.rejects(saveWeek(db, me, null, { meta: meta(), tasks: TASKS, topics: {} }), is(403)); await assert.rejects(moveWeek(db, me, id, "publish", T), is(403));
    await assert.rejects(adminWeeks(db, me), is(403)); await assert.rejects(adminWeek(db, me, id, T), is(403));
  }
  assert.equal((await adminWeeks(db, who.bas)).find((x) => x.id === id)?.status, "draft");
  await moveWeek(db, who.bas, id, "remove", T);
});

test("бос, дұрыс жауабы жоқ не мерзімі қате сынақ жарияланбайды", async () => {
  const id = await saveWeek(db, who.bas, null, { meta: meta(), tasks: [], topics: {} });
  await assert.rejects(moveWeek(db, who.bas, id, "publish", T), is(422, "Бос сынақ"));
  const bad = { ...TASKS[0], right: undefined } as unknown as Task;
  assert.equal(weekBody.safeParse({ meta: meta(), tasks: [bad], topics: {} }).success, false, "сақтауда да өтпейді");
  await db.update(s.ubtWeeks).set({ tasks: [TASKS[0], bad] }).where(eq(s.ubtWeeks.id, id));
  await assert.rejects(moveWeek(db, who.bas, id, "publish", T), is(422, "2-тапсырма"));
  await db.update(s.ubtWeeks).set({ tasks: TASKS, closeAt: T - HOUR }).where(eq(s.ubtWeeks.id, id));
  await assert.rejects(moveWeek(db, who.bas, id, "publish", T), is(422, "Аяқталу уақыты"));
  await db.update(s.ubtWeeks).set({ openAt: T - 2 * DAY, closeAt: T - DAY }).where(eq(s.ubtWeeks.id, id));
  await assert.rejects(moveWeek(db, who.bas, id, "publish", T), is(422, "өтіп кеткен"));
  for (const x of [{ closeAt: T }, { week: "2026-12-24" }, { minutes: 0 }, { attempts: 0 }, { title: "" }]) assert.equal(weekBody.safeParse({ meta: meta(x), tasks: TASKS, topics: {} }).success, false, JSON.stringify(x));
  await moveWeek(db, who.bas, id, "remove", T);
});

test("жоспарланған сынақ уақыты келгенде ашылады, сыныбы серверде тексеріледі", async () => {
  const id = await publish({ openAt: T + HOUR });
  assert.equal(statusText({ status: "published", openAt: T + HOUR, closeAt: T + DAY }, T), "Жоспарланған");
  await assert.rejects(startWeek(db, who.aru, id, dev.a, T), is(409, "әлі ашылған жоқ"));
  assert.equal((await weekList(db, who.aru, T)).current, true);
  await startWeek(db, who.aru, id, dev.a, T + HOUR); await moveWeek(db, who.bas, id, "close", T + HOUR); await assert.rejects(startWeek(db, who.dana, id, dev.a, T + HOUR), is(409, "жабылды"));
  const grade = await publish({ grades: ["11-сынып"], title: "Он бірінші сынып" });
  await assert.rejects(startWeek(db, who.madi, grade, dev.a, T), is(403, "11-сынып")); assert.equal((await weekView(db, who.madi, grade, T)).blocked, "grade");
  await moveWeek(db, who.bas, grade, "close", T);
});

let main = "";
test("басталған әрекетке нұсқа мен уақыт бекітіледі, жауап кілті клиентке жіберілмейді", async () => {
  main = await publish({ title: "Негізгі сынақ" });
  const p = await startWeek(db, who.aru, main, dev.a, T);
  const sent = JSON.stringify(p);
  assert.ok(!sent.includes("ҚҰПИЯ ТҮСІНДІРМЕ")); assert.ok(!/"right"|"explain"|"rows"/.test(sent)); assert.ok(sent.includes("Контекстік мәтін"));
  assert.deepEqual([p.startAt, p.minutes, p.size, p.max], [T, 60, 4, 7], "мәтіннің екі сұрағы бөлек саналады");
  // Реті әкімші енгізгендей: тапсырмалар да, нұсқалар да. Сәйкестендірудің оң жағы ғана араласады
  const seen = p.tasks ?? [];
  assert.deepEqual(seen.map((t) => t.kind), ["quiz", "source", "match"]);
  assert.deepEqual(seen[0].kind === "quiz" && seen[0].options, ["Дұрыс", "Қате 1", "Қате 2", "Қате 3"]); assert.deepEqual(seen[1].kind === "source" && seen[1].items.map((x) => x.options), [["x", "y"], ["p", "q", "r"]]);
  // Екі рет басылса, бір әрекет; екінші құрылғыда да уақыт қайта басталмайды
  await Promise.all([startWeek(db, who.aru, main, dev.a, T + MIN), startWeek(db, who.aru, main, dev.a, T + MIN)]);
  assert.equal((await db.select().from(s.ubtAttempts).where(eq(s.ubtAttempts.weekId, main))).length, 1);
  await solve(main, who.aru, dev.a, 0, T + 2 * MIN);
  // Әкімші сұрақты түзетеді: арудың нұсқасы өзгермейді, жаңа бастаған оқушы жаңасын алады
  const fixed: Task[] = [{ ...TASKS[0], q: "ТҮЗЕТІЛГЕН сұрақ" } as Task, TASKS[1], TASKS[2]];
  await saveWeek(db, who.bas, main, { meta: meta({ title: "Негізгі сынақ" }), tasks: fixed, topics: { 0: { title: "Қазақ хандығы", video: lesson1 } } });
  assert.ok(JSON.stringify(await startWeek(db, who.aru, main, dev.a, T + 3 * MIN)).includes("Бірінші сынақ сұрағы"));
  const q = await startWeek(db, who.dana, main, dev.a, T + 3 * MIN); assert.ok(JSON.stringify(q).includes("ТҮЗЕТІЛГЕН сұрақ"));
  assert.equal((await adminWeek(db, who.bas, main, T + 3 * MIN)).version, 2);
  await assert.rejects(moveWeek(db, who.bas, main, "draft", T + 3 * MIN), is(409)); await assert.rejects(moveWeek(db, who.bas, main, "remove", T + 3 * MIN), is(409));
});

test("интернет үзілсе, сақталған жауаптары мен қалған уақыты тұрады, үзіліс — техникалық оқиға", async () => {
  await eventsWeek(db, who.aru, main, weekEvents.parse({ device: dev.a, list: [{ kind: "offline", ms: 8 * MIN }] }), T + 12 * MIN);
  const p = await startWeek(db, who.aru, main, dev.a, T + 12 * MIN);
  assert.equal(p.startAt, T); assert.equal(p.startAt + p.minutes * MIN, T + HOUR, "мерзімі ұзармайды"); assert.deepEqual(p.answers, { 0: (await good(main, who.aru))[0] });
  const e = await attempt(main, who.aru); assert.equal(e.flags, 0, "байланыс үзілуі белгіге саналмайды");
  assert.deepEqual((await weekLog(db, who.bas, e.id)).map((x) => [x.kind, x.at, x.ms]), [["offline", T + 12 * MIN, 8 * MIN]]);
  await assert.rejects(weekLog(db, who.menedzher, e.id), is(403));
  assert.equal(weekEvents.safeParse({ device: dev.a, list: [{ kind: "camera" }] }).success, false, "камера не микрофон оқиғасы жоқ");
  await assert.rejects(answerWeek(db, who.aru, main, dev.a, 9, 0, T + 13 * MIN), is(422)); await assert.rejects(answerWeek(db, who.aru, main, dev.a, 0, 99, T + 13 * MIN), is(422));
});

test("реті сақталған әрекет: сәйкестендіру дайын тұрмайды, ескі әрекеттің араласқан нұсқасы өзгермейді", async () => {
  for (let i = 0; i < 40; i++) {
    const v = viewOf(TASKS, `${FIXED}${i}`), m = v[2]; assert.deepEqual(v.map((x) => x.n), [0, 1, 2]);
    assert.ok(m.kind === "match" && (await attempt(main, who.aru)).seed.startsWith(FIXED)); assert.notDeepEqual(m.kind === "match" && m.cols[0], ["1", "2", "3"], "дұрыс жұптар қатар тұрмайды");
  }
  // Бұрынғы seed (белгісіз) бұрынғыша араластырады
  const old = new Set(Array.from({ length: 40 }, (_, i) => viewOf(TASKS, `ескі${i}`).map((x) => x.n).join()));
  assert.ok(old.size > 1);
  // Ұяшықтар: мәтіннің әр сұрағы бөлек; жартылай жауап берілген мәтін де дұрыс саналады
  const cells = cellsOf(viewOf(TASKS, FIXED), true); assert.deepEqual(cells.map((x) => [x.t.n, x.j]), [[0, null], [1, 0], [1, 1], [2, null]]); assert.equal(cellsOf(viewOf(TASKS, FIXED), false).length, 3);
  assert.equal(countOf(TASKS), 4); assert.equal(answeredOf(TASKS, { 0: 1, 1: [-1, 2] }), 2); assert.equal(answeredOf(TASKS, {}), 0);
  assert.deepEqual(cells.map((x) => cellDone(x, x.t.n === 1 ? [-1, 0] : undefined)), [false, false, true, false]);
});

test("уақыт біткенде сақталған жауаптар бір-ақ рет қорытындыланады, кеш жауап қабылданбайды", async () => {
  const end = T + HOUR, xp = await xpOf(who.aru);
  await solve(main, who.aru, dev.a, 1, end - 1000);
  await assert.rejects(answerWeek(db, who.aru, main, dev.a, 2, [0, 1, 2], end + GRACE_MS), is(409, "аяқталды")); await assert.rejects(finishWeek(db, who.aru, main, dev.a, end + GRACE_MS), is(409));
  const views = await Promise.all([weekView(db, who.aru, main, end + 6000), weekView(db, who.aru, main, end + 6000), weekList(db, who.aru, end + 6000)]);
  const m = views[0].mine[0]; assert.deepEqual([m.done, m.got, m.max, m.answered, m.review, m.ms], [true, 4, 7, 3, "ok", HOUR]);
  const sessions = await db.select().from(s.gameSessions).where(eq(s.gameSessions.userId, who.aru.id)), certs = await db.select().from(s.ubtCertificates).where(eq(s.ubtCertificates.userId, who.aru.id));
  assert.equal(sessions.filter((x) => x.id === m.session).length, 1); assert.equal(certs.filter((x) => x.sessionId === m.session).length, 1);
  assert.equal(await xpOf(who.aru), xp + 20, "XP бір рет беріледі");
  await weekView(db, who.aru, main, end + DAY); assert.equal(await xpOf(who.aru), xp + 20);
  // Әлсіз тақырып және қолжетімді сабаққа сілтеме; дұрыс жауаптар сынақ жабылғанша берілмейді
  assert.deepEqual(views[0].weak.map((x) => [x.title, x.got, x.max, x.lesson?.id ?? null, x.lesson?.open ?? null]), [["Мәдениет", 0, 3, lesson2, false]]);
  assert.equal(views[0].review, undefined); assert.ok((await weekView(db, who.aru, main, T + 3 * DAY + MIN)).review);
  await assert.rejects(startWeek(db, who.aru, main, dev.a, end + HOUR), is(409, "бір-ақ рет"));
  // Бастап, жауап бермеген оқушыға нәтиже де, сертификат та жасалмайды
  assert.equal((await weekView(db, who.dana, main, T + 2 * HOUR)).mine[0].session, null); assert.equal((await db.select().from(s.ubtCertificates).where(eq(s.ubtCertificates.userId, who.dana.id))).length, 0);
});

test("бір әрекетке бір сертификат: аты-жөні бір рет жазылады, телефон жоқ, нөмірі бірегей", async () => {
  const id = (await weekView(db, who.aru, main, T + DAY)).mine[0].session!;
  assert.equal((await certForOwner(db, who.aru.id, id)).state, "name");
  await assert.rejects(certForOwner(db, who.dana.id, id), is(404));
  const own = await nameCert(db, who.aru.id, id, "Сынақ Аружан"); assert.equal(own.state, "ready");
  if (own.state !== "ready") return;
  assert.match(own.cert.code, /^HST-2026-/); assert.equal(own.cert.title, "Негізгі сынақ"); assert.deepEqual([own.cert.correct, own.cert.total, own.name], [4, 7, "Сынақ Аружан"]);
  const again = await certForOwner(db, who.aru.id, id); assert.ok(again.state === "ready" && again.cert.code === own.cert.code);
  await assert.rejects(nameCert(db, who.aru.id, id, "Басқа Адам"), is(409));
  const open = JSON.stringify(await certByCode(db, own.cert.code)); assert.ok(!open.includes("Сынақ Аружан")); assert.ok(!/phone|login/.test(open));
  assert.equal((await certSheet(db, who.menedzher, own.cert.code)).name, "Сынақ Аружан"); await assert.rejects(certSheet(db, who.aru, own.cert.code), is(403));
});

test("қатар ашылған сессия тіркеледі, бірақ ұпай да, сертификат та әкімшінің растауынсыз бірден беріледі", async () => {
  const id = await publish({ title: "Екі құрылғы" });
  await startWeek(db, who.erlan, id, dev.a, T); await solve(id, who.erlan, dev.a, 0, T + MIN);
  await startWeek(db, who.erlan, id, dev.b, T + 2 * MIN);
  await assert.rejects(answerWeek(db, who.erlan, id, dev.a, 0, 1, T + 3 * MIN), is(409, "басқа құрылғыда"));
  await solve(id, who.erlan, dev.b, 1, T + 4 * MIN);
  const v = await finishWeek(db, who.erlan, id, dev.b, T + 20 * MIN), m = v.mine[0];
  const e = await attempt(id, who.erlan);
  assert.ok(e.sessionId); assert.deepEqual([m.review, m.got, m.session], ["ok", 4, e.sessionId]);
  assert.deepEqual((await weekLog(db, who.bas, e.id)).map((x) => x.kind), ["device", "parallel"]);
  // Бұрынғы нұсқада растау күтіп қалған әрекет те енді ашық
  await db.update(s.ubtAttempts).set({ review: "pending" }).where(eq(s.ubtAttempts.id, e.id)); assert.equal((await certForOwner(db, who.erlan.id, e.sessionId!)).state, "name");
  const [{ code }] = await db.select({ code: s.ubtCertificates.code }).from(s.ubtCertificates).where(eq(s.ubtCertificates.sessionId, e.sessionId!)); assert.equal((await certByCode(db, code))?.correct, 4);
  assert.equal((await nameCert(db, who.erlan.id, e.sessionId!, "Сынақ Ерлан")).state, "ready"); assert.equal((await certificates(db, who.menedzher)).find((x) => x.code === code)?.ready, true);
  // Күшін тек әкімші жояды және қайтарады, оқушыға хабар барады
  await assert.rejects(reviewWeek(db, who.menedzher, e.id, "dq", "Себебі"), is(403)); await assert.rejects(reviewWeek(db, who.ustaz, e.id, "dq", "Себебі"), is(403));
  const certsOf = async () => (await leadList(db, who.menedzher)).list.find((x) => x.userId === who.erlan.id)!.certs, had = await certsOf(); assert.ok(had && had.n >= 1 && had.max > 0);
  await reviewWeek(db, who.bas, e.id, "dq", "Тексеріп көру"); assert.equal((await certsOf())?.n ?? 0, had.n - 1, "менеджердің тізімінде де саналмайды"); assert.equal(await certByCode(db, code), null, "күші жойылған нөмір жарамсыз"); assert.equal((await certificates(db, who.menedzher)).find((x) => x.code === code)?.ready, false);
  await reviewWeek(db, who.bas, e.id, "ok", "Телефоннан компьютерге ауысқан");
  assert.equal((await weekView(db, who.erlan, id, T + HOUR)).mine[0].session, e.sessionId); assert.equal((await certForOwner(db, who.erlan.id, e.sessionId!)).state, "ready"); assert.ok(await certByCode(db, code));
  assert.ok((await db.select().from(s.notifications).where(eq(s.notifications.userId, who.erlan.id))).some((x) => x.text.includes("қайтарылды")));
  assert.ok((await db.select().from(s.adminLogs).where(eq(s.adminLogs.target, e.id))).some((x) => x.action === "Апталық сынақ: нәтиже күші" && JSON.stringify(x.detail).includes("Телефоннан")));
  // Сату бөліміне прокторинг оқиғалары мен себебі берілмейді
  const seen = JSON.stringify([await certificates(db, who.menedzher), await studentDetail(db, who.menedzher, who.erlan.id)]);
  assert.ok(!/parallel|қатар ашық|Телефоннан|flags/i.test(seen));
});

test("белгі көп болса да нәтиже бірден қабылданады; күші жойылған әрекеттің сертификаты жарамсыз", async () => {
  const id = await publish({ title: "Белгілер" });
  const go = async (me: Me, marks: number) => {
    await startWeek(db, me, id, dev.a, T);
    for (const n of [0, 1] as const) await solve(id, me, dev.a, n, T + MIN);
    for (let i = 0; i < marks; i++) await eventsWeek(db, me, id, { device: dev.a, list: [{ kind: i % 2 ? "fullscreen" : "hidden", ms: 5000 }] }, T + 2 * MIN);
    return (await finishWeek(db, me, id, dev.a, T + 20 * MIN)).mine[0];
  };
  assert.equal((await go(who.aigul, 1)).review, "ok");
  const m = await go(who.sanzhar, 6), e = await attempt(id, who.sanzhar); assert.deepEqual([m.review, m.got, m.session, e.flags], ["ok", 4, e.sessionId, 6]);
  await reviewWeek(db, who.bas, e.id, "dq", "Басқа адам тапсырған");
  const v = await weekView(db, who.sanzhar, id, T + HOUR); assert.equal(v.best, null); assert.equal(v.mine[0].got, 4); assert.equal(v.mine[0].session, null);
  await assert.rejects(certForOwner(db, who.sanzhar.id, e.sessionId!), is(404, "күші жойылған"));
  // Аяқталмаған әрекетке қойылмайды
  await startWeek(db, who.togzhan, id, dev.a, T); await assert.rejects(reviewWeek(db, who.bas, (await attempt(id, who.togzhan)).id, "ok", "Себебі"), is(409));
});

test("тым тез бітірген әрекет те бірден қабылданады, әрекет саны мен XP шектеледі", async () => {
  const id = await publish({ title: "Екі әрекет", attempts: 2 }), xp = await xpOf(who.madi);
  await startWeek(db, who.madi, id, dev.a, T); await solve(id, who.madi, dev.a, 0, T + 1000); await solve(id, who.madi, dev.a, 1, T + 2000);
  assert.equal((await finishWeek(db, who.madi, id, dev.a, T + 3000)).mine[0].review, "ok"); assert.equal(await xpOf(who.madi), xp + 20);
  await startWeek(db, who.madi, id, dev.a, T + MIN); await solve(id, who.madi, dev.a, 0, T + 2 * MIN); await finishWeek(db, who.madi, id, dev.a, T + 10 * MIN);
  assert.equal(await xpOf(who.madi), xp + 20, "екінші әрекетке XP берілмейді"); await assert.rejects(startWeek(db, who.madi, id, dev.a, T + HOUR), is(409, "Барлық 2 әрекетті"));
  assert.equal((await db.select().from(s.ubtAttempts).where(and(eq(s.ubtAttempts.weekId, id), isNull(s.ubtAttempts.score)))).length, 0);
});

test("жабу, мұрағат, келесі аптаға көшіру", async () => {
  const id = await publish({ title: "Көшірме" });
  await startWeek(db, who.togzhan, id, dev.a, T); await solve(id, who.togzhan, dev.a, 0, T + MIN);
  await assert.rejects(moveWeek(db, who.bas, id, "archive", T + MIN), is(409)); await moveWeek(db, who.bas, id, "close", T + 2 * MIN);
  // Бастап қойған оқушы өз уақытын аяқтайды, жаңа әрекет ашылмайды
  await solve(id, who.togzhan, dev.a, 1, T + 5 * MIN); await assert.rejects(startWeek(db, who.dana, id, dev.a, T + 5 * MIN), is(409));
  const { id: copy } = await moveWeek(db, who.bas, id, "copy", T + HOUR), w = await adminWeek(db, who.bas, copy, T + HOUR);
  assert.deepEqual([w.status, w.meta.week, w.meta.openAt, w.meta.closeAt, w.tasks.length, w.entries.length], ["draft", "2026-12-28", T + 7 * DAY, T + 10 * DAY, 3, 0]);
  assert.equal(shiftWeek(meta(), T + 20 * DAY).openAt, T + 21 * DAY, "ескі сынақ болашаққа көшеді");
  await moveWeek(db, who.bas, id, "archive", T + 4 * DAY); await assert.rejects(weekView(db, who.togzhan, id, T + 4 * DAY), is(404)); await assert.rejects(moveWeek(db, who.bas, id, "publish", T), is(409));
  assert.equal((await adminWeek(db, who.bas, id, T + 4 * DAY)).entries[0].got, 4, "мұрағатта да нәтиже сақталады");
  assert.deepEqual(weakTopics([{ title: "а", video: null, got: 7, max: 10 }, { title: "ә", video: null, got: 1, max: 10 }, { title: "б", video: null, got: 6, max: 10 }]).map((x) => x.title), ["ә", "б"]);
});

/* ───────────── Мұрағатқа жасыру ───────────── */

test("мұрағатқа жасырылған сынақ пен сертификат еш бетте көрінбейді, XP мен дерек орнында қалады, қайтаруға болады", async () => {
  const id = await publish({ title: "Ескі пробный" }), me = who.togzhan;
  await startWeek(db, me, id, dev.a, T); await solve(id, me, dev.a, 0, T + MIN); const v = await finishWeek(db, me, id, dev.a, T + 2 * MIN), run = v.mine[0].session!;
  await nameCert(db, me.id, run, "Сынақ Тоғжан");
  const [c] = await db.select().from(s.ubtCertificates).where(eq(s.ubtCertificates.sessionId, run)), xp = await xpOf(me);
  const seen = async () => [(await weekList(db, me, T + DAY)).list.some((w) => w.id === id), (await adminWeeks(db, who.bas)).some((w) => w.id === id), (await certificates(db, who.bas)).some((x) => x.code === c.code), (await certByCode(db, c.code)) !== null, JSON.stringify(await studentDetail(db, who.menedzher, me.id)).includes("Ескі пробный")];
  assert.deepEqual(await seen(), [true, true, true, true, true]);
  const hide = async (at: Date | null) => { await db.update(s.ubtWeeks).set({ hiddenAt: at }).where(eq(s.ubtWeeks.id, id)); await db.update(s.gameSessions).set({ hiddenAt: at }).where(eq(s.gameSessions.id, run)); };
  await hide(new Date());
  assert.deepEqual(await seen(), [false, false, false, false, false]);
  await assert.rejects(weekView(db, me, id, T + DAY), is(404)); await assert.rejects(startWeek(db, me, id, dev.a, T + DAY), is(404)); await assert.rejects(certForOwner(db, me.id, run), is(404)); await assert.rejects(certSheet(db, who.bas, c.code), is(409));
  assert.equal(await xpOf(me), xp, "XP сақталады"); assert.equal((await db.select().from(s.ubtCertificates).where(eq(s.ubtCertificates.code, c.code))).length, 1, "дерек өшпейді");
  await hide(null); assert.deepEqual(await seen(), [true, true, true, true, true]);
});