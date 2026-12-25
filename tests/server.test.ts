import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { seed } from "@/content";
import { actRoom, createRoom, viewRoom } from "@/server/arena";
import { dailyFor, dropItem, loadAll, loadLive, saveItem, saveSettings, seedContent } from "@/server/content";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError, body, route } from "@/server/http";
import { CAP, TTL, countOnline, ping, pingSchema, sweep } from "@/server/online";
import { buy, buySchema, wear, wearSchema } from "@/server/shop";
import { spent, wallet, wornIds } from "@/lib/shop";
import { answersSchema, dayOf, readProfile, report, runSchema, saveProfile, saveRun } from "@/server/progress";
import { type Me, authenticate, checkPassword, findUser, hashPassword, accountSchema, createUser, limit, listUsers, setRole } from "@/server/users";

const T = Date.UTC(2026, 11, 16, 12);
let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
const right = (n: number, era = "e1") => seed.questions.filter((q) => q.era === era).slice(0, n).map((q) => ({ t: "q" as const, id: q.id, v: q.answer }));
const run = (x: object) => ({ id: randomUUID(), mode: "quiz", answers: right(3), ms: 9000, ...x });

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  assert.ok((await seedContent(db)) > 400);
  for (const [login, role] of [["admin.one", "admin"], ["teacher", "teacher"], ["aru", "student"], ["dana", "student"]] as const) {
    const id = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: "11-сынып" }), role);
    who[login] = (await findUser(db, id))!;
  }
});

test("дерекқордағы контент бастапқы контентпен бірдей", async () => {
  const c = await loadAll(db);
  for (const k of Object.keys(seed) as (keyof typeof seed)[]) if (k !== "settings") assert.deepEqual(c[k], JSON.parse(JSON.stringify(seed[k])), k);
  assert.deepEqual(c.settings, seed.settings);
  assert.equal(await seedContent(db), 0);
});

test("ТЗ-дағы барлық кесте бар", async () => {
  const r = await db.execute(sql`select table_name from information_schema.tables where table_schema = 'public'`) as unknown as { rows: { table_name: string }[] };
  const have = new Set(r.rows.map((x) => x.table_name));
  for (const t of ["users", "profiles", "historical_eras", "chapters", "lessons", "questions", "answers", "historical_people", "historical_events", "game_modes", "game_sessions", "attempts", "user_progress", "review_queue", "achievements", "user_achievements", "arena_rooms", "arena_matches", "daily_challenges", "xp_transactions", "content_sources"]) assert.ok(have.has(t), t);
});

test("құпиясөз ашық сақталмайды, кіру тексеріледі", async () => {
  const h = await hashPassword("бір-екі-үш-төрт");
  assert.ok(!h.includes("бір")); assert.ok(await checkPassword("бір-екі-үш-төрт", h)); assert.ok(!(await checkPassword("бір-екі-үш", h)));
  assert.equal((await authenticate(db, "ARU", "uzyn-qupiya-soz"))?.id, who.aru.id);
  assert.equal(await authenticate(db, "aru", "qate-qupiya-soz"), null);
  assert.equal(await authenticate(db, "joq-adam", "uzyn-qupiya-soz"), null);
  await assert.rejects(createUser(db, accountSchema.parse({ login: "Aru", password: "basqa-qupiya-soz", nick: "Ару", grade: "9-сынып" })), is(409));
  for (const x of [{ login: "a" }, { password: "qysqa" }, { nick: "a@b.kz" }, { password: "login123-xx", login: "login123" }]) assert.ok(!accountSchema.safeParse({ login: "jana", password: "uzyn-qupiya-soz", nick: "Жаңа", grade: "9-сынып", ...x }).success, JSON.stringify(x));
});

test("ойын нәтижесін сервер есептейді, қайталанған сұрау екі рет саналмайды", async () => {
  const x = run({ mode: "lesson", lesson: "e1c1l1" });
  const a = await saveRun(db, who.aru.id, x, T);
  assert.ok(a.xp > seed.settings.xpLesson); assert.equal(a.sessions.length, 1); assert.equal(a.lessons.e1c1l1, T);
  assert.deepEqual(await saveRun(db, who.aru.id, x, T + 5000), a);
  assert.deepEqual(await readProfile(db, who.aru.id), a);
  assert.equal(Object.values(a.xpDays).reduce((n, v) => n + v, 0), a.xp);
  await assert.rejects(saveRun(db, who.dana.id, x, T), is(409));
});

test("қатар келген екі нәтиже бір-бірін жоймайды", async () => {
  await Promise.all([saveRun(db, who.dana.id, run({ answers: right(4, "e2") }), T), saveRun(db, who.dana.id, run({ answers: right(4, "e3") }), T + 1)]);
  const p = await readProfile(db, who.dana.id);
  assert.equal(p.sessions.length, 2); assert.equal(Object.keys(p.items).length, 8); assert.equal(p.xp, p.sessions.reduce((n, x) => n + x.xp, 0));
});

test("қате жауап қайталау кезегіне түседі, сынақ нәтижесі сақталады", async () => {
  const q = seed.questions.filter((x) => x.era === "e5").slice(0, 6).map((x, i) => ({ t: "q" as const, id: x.id, v: i < 2 ? -1 : x.answer }));
  const p = await saveRun(db, who.aru.id, run({ mode: "ubt", answers: q }), T + 10_000);
  assert.equal(p.ubt[0].correct, 4); assert.equal(p.ubt[0].passed, false); assert.equal(p.sessions[0].wrong.length, 2); assert.equal(p.items[q[0].id].miss, 1);
});

test("күн тапсырмасы контент өзгерсе де бекітілген күйінде қалады", async () => {
  const day = dayOf(T); assert.equal(day, "2026-12-16"); assert.equal(dayOf(Date.UTC(2026, 11, 16, 19, 30)), "2026-12-17");
  const c = await loadLive(db); const ids = await dailyFor(db, day, c);
  assert.deepEqual(await dailyFor(db, day, { ...c, questions: c.questions.slice(50) }), ids);
});

test("рөлдер: оқушы өзгерте алмайды, мұғалім жариялай алмайды, әкімші бәрін істейді", async () => {
  const item = { ...seed.questions[0], id: "qnew1", status: "published" as const };
  await assert.rejects(saveItem(db, who.aru, "questions", item), is(403));
  await assert.rejects(saveItem(db, who.teacher, "questions", item), is(403));
  await saveItem(db, who.teacher, "questions", { ...item, status: "review" });
  assert.ok((await loadAll(db)).questions.some((q) => q.id === "qnew1")); assert.ok(!(await loadLive(db)).questions.some((q) => q.id === "qnew1"));
  await saveItem(db, who["admin.one"], "questions", item);
  assert.deepEqual((await loadLive(db)).questions.find((q) => q.id === "qnew1")?.options, item.options);
  await saveItem(db, who.teacher, "questions", { ...item, verified: true });
  assert.equal((await loadLive(db)).questions.find((q) => q.id === "qnew1")?.verified, true);
  await assert.rejects(dropItem(db, who.teacher, "questions", "qnew1"), is(403));
  await dropItem(db, who["admin.one"], "questions", "qnew1");
  await assert.rejects(dropItem(db, who["admin.one"], "eras", "e1"), is(409));
  await assert.rejects(saveItem(db, who["admin.one"], "questions", { ...item, chapter: "joq" }), is(400));
  await assert.rejects(saveItem(db, who["admin.one"], "questions", { ...item, answer: 9 }), is(400));
});

test("дәуір жарияланымнан алынса, оның бүкіл материалы жасырылады", async () => {
  const e6 = seed.eras[5];
  await saveItem(db, who["admin.one"], "eras", { ...e6, status: "draft" });
  const c = await loadLive(db);
  assert.equal(c.eras.length, 5); for (const k of ["questions", "events", "people", "pairs", "places", "cases", "puzzles"] as const) assert.ok(!(c[k] as { era: string }[]).some((x) => x.era === "e6"), k);
  await saveItem(db, who["admin.one"], "eras", e6);
  assert.equal((await loadLive(db)).eras.length, 6);
});

test("баптау: тек әкімші және рұқсат етілген аралықта", async () => {
  await assert.rejects(saveSettings(db, who.teacher, { ubtCount: 25 }), is(403));
  await assert.rejects(saveSettings(db, who["admin.one"], { ubtCount: 9999 }), is(400));
  await assert.rejects(saveSettings(db, who["admin.one"], { hack: 1 }), is(400));
  await saveSettings(db, who["admin.one"], { ubtCount: 25 });
  const c = await loadLive(db); assert.equal(c.settings.ubtCount, 25); assert.equal(c.settings.xpFirst, seed.settings.xpFirst);
});

test("соңғы әкімшіні төмендетуге болмайды, рөл бірден күшіне енеді", async () => {
  await assert.rejects(setRole(db, who.teacher, who.aru.id, "admin"), is(403));
  await assert.rejects(setRole(db, who["admin.one"], who["admin.one"].id, "student"), is(409));
  await assert.rejects(setRole(db, who["admin.one"], randomUUID(), "teacher"), is(404));
  await setRole(db, who["admin.one"], who.dana.id, "teacher"); assert.equal((await findUser(db, who.dana.id))?.role, "teacher");
  await setRole(db, who["admin.one"], who.dana.id, "student");
  await db.update(s.users).set({ disabled: true }).where(eq(s.users.id, who.dana.id));
  assert.equal(await findUser(db, who.dana.id), null); assert.equal(await authenticate(db, "dana", "uzyn-qupiya-soz"), null);
  await db.update(s.users).set({ disabled: false }).where(eq(s.users.id, who.dana.id));
  const list = await listUsers(db, "ar%"); assert.equal(list.length, 0); assert.equal((await listUsers(db, "aru"))[0].sessions, 2);
  assert.ok(!JSON.stringify(await listUsers(db)).includes("scrypt"));
});

test("Арена: бөлме, сервердің бағалауы, бөтен адамға жабық", async () => {
  const r = await createRoom(db, who.aru.id, { topic: "e3", count: 5 });
  assert.deepEqual(r.ids, []); assert.equal(r.host, true);
  await assert.rejects(viewRoom(db, who.dana.id, r.code), is(403));
  await assert.rejects(actRoom(db, who.aru.id, r.code, { action: "start" }), is(409));
  await actRoom(db, who.dana.id, r.code.toLowerCase(), { action: "join" });
  await assert.rejects(actRoom(db, who.dana.id, r.code, { action: "start" }), is(403));
  const live = await actRoom(db, who.aru.id, r.code, { action: "start" });
  assert.equal(live.ids.length, 5);
  await assert.rejects(actRoom(db, who.teacher.id, r.code, { action: "join" }), is(409));
  const good = live.ids.map((id) => ({ t: "q" as const, id, v: seed.questions.find((q) => q.id === id)!.answer }));
  await actRoom(db, who.aru.id, r.code, { action: "submit", answers: [...good, ...good, ...right(5)], ms: 1 });
  await assert.rejects(actRoom(db, who.aru.id, r.code, { action: "submit", answers: good, ms: 1 }), is(409));
  const end = await actRoom(db, who.dana.id, r.code, { action: "submit", answers: good.map((a, i) => (i ? a : { ...a, v: -1 })), ms: 5000 });
  assert.equal(end.status, "done"); assert.deepEqual(end.players.map((p) => p.score), [5, 4]); assert.ok(end.players[0].ms! >= 1000);
  assert.deepEqual(Object.keys(end.players[0]).sort(), ["me", "ms", "nick", "score"]);
  await assert.rejects(viewRoom(db, who.aru.id, "ZZZZZZ"), is(404));
});

test("профиль мен аналитика", async () => {
  const p = await saveProfile(db, who.aru.id, { nick: "Ару-2", goalXp: 90 });
  assert.equal(p.nick, "Ару-2"); assert.equal(p.goalXp, 90); assert.equal(p.grade, "11-сынып");
  const r = await report(db);
  assert.equal(r.users, 4); assert.equal(r.sessions, 4); assert.equal(r.answers, 17); assert.equal(r.accuracy, 88); assert.equal(r.hard.length, 2);
  assert.ok(!JSON.stringify(r).includes("Ару"));
});

test("жиілік шегі", async () => {
  for (let i = 0; i < 3; i++) await limit(db, "k", 3, 60);
  await assert.rejects(limit(db, "k", 3, 60), is(429));
  await db.update(s.rateLimits).set({ resetAt: 1 }); await limit(db, "k", 3, 60);
});

test("HTTP қабаты: бөтен сайт, қате JSON, ішкі қате", async () => {
  const h = route(async (req) => { await body(req, runSchema); });
  const post = (headers: Record<string, string>, text = "{}") => h(new Request("http://x.kz/api", { method: "POST", headers: { host: "x.kz", ...headers }, body: text }), undefined);
  assert.equal((await post({ origin: "https://evil.kz" })).status, 403); assert.equal((await post({ "sec-fetch-site": "cross-site", origin: "http://x.kz" })).status, 403); assert.equal((await post({})).status, 403);
  assert.equal((await post({ origin: "http://x.kz" }, "{")).status, 400); assert.equal((await post({ origin: "http://x.kz" })).status, 400); assert.equal((await post({ origin: "http://x.kz" }, `"${"a".repeat(300_000)}"`)).status, 413);
  const log = console.error; console.error = () => undefined;
  const r = await route(async () => { throw new Error("postgres://secret"); })(new Request("http://x.kz/api"), undefined);
  console.error = log;
  assert.equal(r.status, 500); assert.ok(!(await r.text()).includes("secret"));
  assert.ok(!answersSchema.safeParse([{ t: "q", id: "e1c1q1; drop table", v: 0 }]).success);
});
test("онлайн санағыш: бір браузер бір рет саналады, ескі белгі саналмайды, бір IP-ден шектеулі", async () => {
  const t0 = 4_000_000_000_000;
  const id = (p: string, i = 0) => `${p}${String(i).padStart(21, "0")}`;
  assert.equal(await ping(db, id("a"), "ip1", t0), 1);
  assert.equal(await ping(db, id("a"), "ip1", t0 + 1000), 1);
  assert.equal(await ping(db, id("b"), "ip2", t0 + 2000), 2);
  assert.equal(await countOnline(db, t0 + 2000 + TTL), 0);
  for (let i = 0; i < CAP + 5; i++) await ping(db, id("c", i), "ip3", t0 + 3000);
  assert.equal(await countOnline(db, t0 + 3000), CAP + 2);
  await sweep(db, t0 + 3000 + 11 * 60_000);
  assert.equal((await db.select().from(s.presence)).length, 0);
  assert.equal(pingSchema.safeParse({ id: "<script>" }).success, false);
  assert.equal(pingSchema.safeParse({ id: id("d") }).success, true);
});

test("дүкен: бағаны сервер тексереді, бір XP екі рет жұмсалмайды, деңгей азаймайды", async () => {
  const id = await createUser(db, accountSchema.parse({ login: "dukenshi", password: "uzyn-qupiya-soz", nick: "Дүкенші", grade: "10-сынып" }));
  await assert.rejects(buy(db, id, "armor", T), is(409));
  await assert.rejects(buy(db, id, "joq", T), is(409));
  assert.equal(buySchema.safeParse({ item: "<b>" }).success, false);
  await db.update(s.profiles).set({ xp: 400 }).where(eq(s.profiles.userId, id));
  // 300 + 350 > 400: қатар келген екі сатып алудың біреуі ғана өтеді
  const r = await Promise.allSettled([buy(db, id, "borik", T), buy(db, id, "boots", T + 1)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  const p = await readProfile(db, id);
  assert.equal(p.xp, 400); assert.equal(Object.keys(p.shop).length, 1);
  assert.equal(wallet(p), 400 - spent(p));
  await assert.rejects(buy(db, id, Object.keys(p.shop)[0], T + 2), is(409));
  await assert.rejects(buy(db, id, "tee", T + 2), is(409));
  await db.update(s.profiles).set({ xp: 800 }).where(eq(s.profiles.userId, id));
  const q = await buy(db, id, "tee", T + 3);
  assert.equal(wallet(q), 800 - spent(q));
  assert.equal(q.shop.tee.xp, 150); assert.deepEqual(await readProfile(db, id), q);
});

test("бүркітке кию: тек өз заты, бір бөлікте бір зат, шешуге болады", async () => {
  const id = await createUser(db, accountSchema.parse({ login: "kiinushi", password: "uzyn-qupiya-soz", nick: "Киінуші", grade: "9-сынып" }));
  await db.update(s.profiles).set({ xp: 3000 }).where(eq(s.profiles.userId, id));
  await assert.rejects(wear(db, id, "tee", true), is(409));
  await assert.rejects(wear(db, id, "joq", true), is(409));
  assert.equal(wearSchema.safeParse({ item: "tee", on: "yes" }).success, false);
  for (const [i, x] of ["tee", "sweater", "cap", "saber"].entries()) await buy(db, id, x, T + i);
  await wear(db, id, "tee", true);
  await wear(db, id, "cap", true);
  const a = await wear(db, id, "sweater", true);
  assert.deepEqual(wornIds(a), ["cap", "sweater"]);
  assert.deepEqual(await readProfile(db, id), a);
  const b = await wear(db, id, "cap", false);
  assert.deepEqual(wornIds(b), ["sweater"]);
  assert.equal("worn" in b.shop.cap, false);
  assert.deepEqual(await readProfile(db, id), b);
  // Кию әмиянды өзгертпейді
  assert.equal(wallet(b), 3000 - spent(b));
});
