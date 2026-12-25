import assert from "node:assert/strict";
import { before, test } from "node:test";
import { and, eq } from "drizzle-orm";
import {
  type Task, DEFAULT_TH, GRACE_MS, degreeOf, endOf, fitAnswer, isBlank, lateOf, kmBetween, lessonListSchema, markTask, maxOf, maxScore, perm, phaseOf, placeIn, prizeSchema, promoSchema, taskSchema, tasksSchema, totalOf, viewOf, viewTask,
} from "@/lib/olympiad";
import { canBuy, canWear, itemOf } from "@/lib/shop";
import { seedContent } from "@/server/content";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import {
  adminGet, checkPromo, createOlymp, diplomaByCode, finalize, finish, join, leave, listOlympiads, moveOlymp, myDiploma, olympView, reviewEntry, saveAnswer, saveEvents, saveOlymp, start, usePromo,
} from "@/server/olympiad";
import { dayOf, readProfile } from "@/server/progress";
import { listNotifications } from "@/server/rating";
import { wear } from "@/server/shop";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
const MIN = 60_000;
/** Жексенбі, 2026-12-20 15:00 Алматы уақыты */
const T = Date.UTC(2026, 11, 20, 10);

const TASKS: Task[] = [
  { kind: "quiz", points: 2, q: "Сынақ сұрағы: А нұсқасы дұрыс", options: ["А", "Ә", "Б", "В"], right: 0 },
  { kind: "order", points: 4, q: "Ретке келтір", items: ["бірінші", "екінші", "үшінші", "төртінші"] },
  { kind: "match", points: 3, q: "Сәйкестендір", rows: [["а", "1"], ["ә", "2"], ["б", "3"]] },
  { kind: "map", points: 1, q: "Нүктені тап", pins: [{ name: "Түркістан", lon: 68.27, lat: 43.3 }, { name: "Тараз", lon: 71.37, lat: 42.9 }, { name: "Отырар", lon: 68.3, lat: 42.85 }], right: 2 },
  { kind: "source", points: 1, title: "Сынақ дереккөзі", text: "Бұл тек тексеруге арналған мәтін, тарихи дерек емес.", origin: "", items: [{ q: "Бірінші", options: ["x", "y"], right: 1 }, { q: "Екінші", options: ["p", "q", "r"], right: 0 }] },
];
const META = { title: "Сынақ олимпиадасы", note: "", startAt: T, minutes: 30, late: 10 };
const PRIZE = prizeSchema.parse({ th: { i: 90, ii: 75, iii: 60 }, off: { i: 30, ii: 20, iii: 15, part: 5 }, days: 30 });

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  await seedContent(db);
  const people = [["boss", "admin", "11-сынып"], ["teach", "teacher", "Мұғалім"], ["aru", "student", "11-сынып"], ["dana", "student", "11-сынып"], ["erlan", "student", "9-сынып"], ["zhan", "student", "9-сынып"], ["mira", "student", "11-сынып"], ["late", "student", "10-сынып"]] as const;
  for (const [login, role, grade] of people) {
    const id = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade }), role);
    who[login] = (await findUser(db, id))!;
  }
});

/* ───────────── Таза ережелер ───────────── */

test("тапсырма тексеріледі: дұрыс жауап нұсқалардан тыс болмайды, сәйкестендіруде жолдар тең", () => {
  for (const t of TASKS) assert.ok(taskSchema.safeParse(t).success, t.kind);
  assert.equal(taskSchema.safeParse({ ...TASKS[0], right: 4 }).success, false);
  assert.equal(taskSchema.safeParse({ ...TASKS[0], options: ["А", "а"] }).success, false);
  assert.equal(taskSchema.safeParse({ kind: "match", points: 1, q: "x", rows: [["а", "1"], ["ә", "2", "x"], ["б", "3"]] }).success, false);
  assert.equal(prizeSchema.safeParse({ ...PRIZE, th: { i: 60, ii: 75, iii: 50 } }).success, false);
  assert.equal(maxScore(TASKS), 2 + 4 + 3 + 1 + 2);
});

test("оқушыға дұрыс жауап жіберілмейді, рет әр оқушыда әртүрлі, бірақ тұрақты", () => {
  const v = viewOf(TASKS, "seed-a");
  const text = JSON.stringify(v);
  assert.ok(!text.includes("right") && !text.includes("Түркістан"), "жауап не нүкте аты кетіп қалды");
  assert.deepEqual(viewOf(TASKS, "seed-a"), v);
  assert.deepEqual(v.map((x) => x.n).sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual(perm("a", "k", 6), perm("a", "k", 6));
  const order = viewTask(TASKS[1], 1, "seed-a");
  assert.ok(order.kind === "order" && order.items.join() !== "бірінші,екінші,үшінші,төртінші", "хронология дайын ретпен шықпайды");
});

test("ұпай: тест толық не 0, хронология мен сәйкестендіру бөлшекпен, дереккөз әр сұраққа", () => {
  const seed = "seed-b";
  const q = markTask(TASKS[0], 0, seed, undefined);
  assert.equal(markTask(TASKS[0], 0, seed, q.key).got, 2);
  assert.equal(markTask(TASKS[0], 0, seed, ((q.key as number) + 1) % 4).got, 0);
  const o = markTask(TASKS[1], 1, seed, undefined);
  const key = o.key as number[];
  assert.equal(markTask(TASKS[1], 1, seed, key).got, 4);
  const swapped = [key[1], key[0], key[2], key[3]];
  assert.equal(markTask(TASKS[1], 1, seed, swapped).got, 2);
  const m = markTask(TASKS[2], 2, seed, undefined);
  const mk = m.key as number[][];
  assert.equal(markTask(TASKS[2], 2, seed, mk).got, 3);
  assert.equal(markTask(TASKS[2], 2, seed, [mk[0], [-1], [-1]]).got, 1);
  const src = markTask(TASKS[4], 4, seed, undefined);
  assert.equal(src.max, 2);
  assert.equal(markTask(TASKS[4], 4, seed, [(src.key as number[])[0], -1]).got, 1);
  assert.equal(fitAnswer(TASKS[1], [0, 0, 1, 2]), null, "қайталанған орын қабылданбайды");
  assert.equal(fitAnswer(TASKS[0], 7), null);
  assert.ok(isBlank([[-1], [-1]]) && !isBlank(0));
  const all = Object.fromEntries(TASKS.map((t, n) => [n, markTask(t, n, seed, undefined).key]));
  assert.deepEqual(totalOf(TASKS, seed, all), { got: 12, max: 12, answered: 5 });
});

const Q = (q: string, right = 0) => ({ q, options: ["А", "Ә", "Б"], right });
/** Видеосабақтың қосымша ойындары (сынақ деректері). */
const GAMES: Task[] = lessonListSchema.parse([
  { kind: "truth", points: 1, q: "Сынақ тұжырымы", right: true, explain: "Құпия түсіндірме" },
  { kind: "who", points: 3, clues: ["Бірінші белгі", "Екінші белгі"], options: ["Дұрыс тұлға", "Басқа", "Үшінші"], right: 0 },
  { kind: "case", points: 2, title: "Сынақ ісі", brief: "Кіріспе", docs: [{ kind: "fact", title: "Құжат 1", text: "Мәтін" }, { kind: "fiction", title: "Құжат 2", text: "Мәтін" }], q: "Кім?", options: ["Дұрыс жауап", "Қате"], right: 0 },
  { kind: "puzzle", points: 3, q: "Жина", rows: [["а1", "а2", "а3"], ["ә1", "ә2", "ә3"], ["б1", "б2", "б3"]] },
  { kind: "boss", points: 1, title: "Сынақ боссы", items: [Q("1"), Q("2"), Q("3")] },
  { kind: "daily", points: 1, title: "Сынақ бестігі", items: [Q("1"), Q("2"), Q("3"), Q("4"), Q("5")] },
  { kind: "point", points: 2, q: "Отырар қайда?", name: "Құпия қала", lon: 68.3, lat: 42.85, km: 100 },
]) as Task[];

test("сабақ ойындары: олимпиадаға қосылмайды, босс соңында, жауап пен түсіндірме алдын ала жіберілмейді", () => {
  for (const t of GAMES) assert.equal(tasksSchema.safeParse([t]).success, false, t.kind);
  assert.ok(tasksSchema.safeParse(TASKS).success, "олимпиаданың ескі бес түрі сол күйі");
  const unset = lessonListSchema.safeParse([{ ...GAMES[6], lon: 0, lat: 0 }]);
  assert.match(unset.error?.issues[0].message ?? "", /картадан көрсет/, "нүкте қойылмаса айтылады");
  assert.equal(lessonListSchema.safeParse([{ ...GAMES[5], items: [Q("1")] }]).success, false, "Daily дәл бес сұрақ");
  const v = viewOf([GAMES[4], ...GAMES.slice(0, 4), ...GAMES.slice(5)], "seed-g");
  assert.equal(v.at(-1)?.kind, "boss");
  const text = JSON.stringify(viewOf(GAMES, "seed-g"));
  for (const x of ["right", "Құпия", "68.3", "42.85"]) assert.ok(!text.includes(x), `${x} оқушыға кетіп қалды`);
  assert.equal(maxScore(GAMES), 1 + 3 + 2 + 3 + 3 + 5 + 2);
  assert.equal(viewOf(GAMES, "seed-g").reduce((n, t) => n + maxOf(t), 0), maxScore(GAMES), "оқушы көретін ең жоғары ұпай да сол");
});

test("сабақ ойындары: дұрыс жауап толық ұпай, қате жауап аз, түсіндірме тек тексерілген соң", () => {
  const seed = "seed-g";
  GAMES.forEach((t, n) => {
    const key = markTask(t, n, seed, undefined).key;
    const kept = fitAnswer(t, key);
    assert.notEqual(kept, null, `${t.kind}: дұрыс жауап қабылданады`);
    const m = markTask(t, n, seed, kept!);
    assert.equal(m.got, m.max, t.kind);
    assert.equal(m.max, maxOf(t), t.kind);
  });
  assert.equal(markTask(GAMES[0], 0, seed, 1).got, 0, "«Бұрыс» қате");
  assert.equal(markTask(GAMES[0], 0, seed, 1).note, "Құпия түсіндірме");
  const boss = markTask(GAMES[4], 4, seed, undefined).key as number[];
  assert.equal(markTask(GAMES[4], 4, seed, [boss[0], (boss[1] + 1) % 3, boss[2]]).got, 2, "боссқа үш соққының екеуі тиді");
  assert.equal(fitAnswer(GAMES[4], [0, 0]), null);
  // «Картадан тап»: рұқсат етілген қашықтық ішінде ғана
  assert.ok(Math.abs(kmBetween({ lon: 71.45, lat: 51.17 }, { lon: 76.95, lat: 43.25 }) - 975) < 25, "Астана мен Алматы арасы ≈ 970 км");
  const near = markTask(GAMES[6], 6, seed, { lon: 68.9, lat: 43.1 }), far = markTask(GAMES[6], 6, seed, { lon: 76.9, lat: 43.2 });
  assert.equal(near.got, 2);
  assert.equal(far.got, 0);
  assert.ok((far.km ?? 0) > 600, "қанша шақырым қателескені айтылады");
  assert.equal(fitAnswer(GAMES[6], 1), null);
});

test("дәреже бүтін санмен: 89,99% — II дәреже; орын сынып ішінде, тең болса жылдамы жоғары", () => {
  assert.equal(degreeOf(8999, 10000, DEFAULT_TH), "ii");
  assert.equal(degreeOf(9, 10, DEFAULT_TH), "i");
  assert.equal(degreeOf(5, 10, DEFAULT_TH), "part");
  const r = placeIn([{ group: "9", got: 5, ms: 10 }, { group: "11", got: 8, ms: 50 }, { group: "11", got: 8, ms: 40 }, { group: "11", got: 3, ms: 1 }, { group: "9", got: 5, ms: 10 }]);
  const g11 = r.filter((x) => x.group === "11").map((x) => [x.ms, x.place, x.of]);
  assert.deepEqual(g11, [[40, 1, 3], [50, 2, 3], [1, 3, 3]]);
  assert.deepEqual(r.filter((x) => x.group === "9").map((x) => x.place), [1, 1]);
  const o = { startAt: 1000 * MIN, minutes: 30, late: 10 };
  assert.equal(phaseOf(o, 999 * MIN), "soon");
  assert.equal(phaseOf(o, 1005 * MIN), "open");
  assert.equal(phaseOf(o, 1015 * MIN), "live");
  assert.equal(phaseOf(o, 1030 * MIN), "ended");
  assert.equal(promoSchema.safeParse("ol-abcd-2345").success, true);
  assert.equal(promoSchema.safeParse("OL-ABCD-I234").success, false);
});

/* ───────────── Сервер: толық жол ───────────── */

let id = "";
const dev = { a: "device-aaaaaaaaaaaaaaaa", b: "device-bbbbbbbbbbbbbbbb", c: "device-cccccccccccccccc" };
const seedOf = async (userId: string) => (await db.select({ seed: s.olympEntries.seed }).from(s.olympEntries).where(and(eq(s.olympEntries.olympId, id), eq(s.olympEntries.userId, userId))))[0].seed;
const keys = async (userId: string) => { const seed = await seedOf(userId); return TASKS.map((t, n) => markTask(t, n, seed, undefined).key); };

test("мұғалім жоба жазады, оқушы оны көрмейді, тек әкімші жариялайды", async () => {
  const now = T - 3 * 86_400_000;
  id = await createOlymp(db, who.teach, META, TASKS);
  await assert.rejects(olympView(db, who.aru, id, now), is(404));
  assert.equal((await listOlympiads(db, who.aru, now)).list.length, 0);
  await moveOlymp(db, who.teach, id, "submit", undefined, now);
  await assert.rejects(moveOlymp(db, who.teach, id, "publish", PRIZE, now), is(403));
  await moveOlymp(db, who.boss, id, "publish", PRIZE, now);
  await assert.rejects(saveOlymp(db, who.teach, id, META, TASKS, now), is(403));
  await saveOlymp(db, who.boss, id, { ...META, note: "Сынақ" }, TASKS, now);
  const card = (await listOlympiads(db, who.aru, now)).list[0];
  assert.equal(card.id, id);
  assert.equal(card.size, 5);
  assert.equal(card.max, 12);
  assert.equal(card.mine, null);
});

test("тіркелу, бас тарту; басталмай тұрып тапсырма берілмейді", async () => {
  const now = T - 60 * MIN;
  for (const u of ["aru", "dana", "erlan", "zhan", "mira"]) await join(db, who[u], id, now);
  const v = await leave(db, who.mira, id, now);
  assert.equal(v.mine, null);
  await join(db, who.mira, id, now);
  assert.equal((await olympView(db, who.aru, id, now)).count, 5);
  await assert.rejects(start(db, who.aru, id, dev.a, now), is(409));
  assert.equal((await olympView(db, who.aru, id, now)).tasks, undefined);
});

test("олимпиада кезінде: жауап сақталады, басқа құрылғы ауысса — жазылады, кешіккен кіре алмайды", async () => {
  const now = T + 2 * MIN;
  const v = await start(db, who.aru, id, dev.a, now);
  assert.equal(v.tasks?.length, 5);
  assert.ok(!JSON.stringify(v).includes("right"));
  const k = await keys(who.aru.id);
  for (let n = 0; n < 5; n++) await saveAnswer(db, who.aru, id, dev.a, n, k[n], now + n * 2_000);
  await assert.rejects(saveAnswer(db, who.aru, id, dev.a, 0, 9, now), is(422));
  // Дана: екі құрылғы
  await start(db, who.dana, id, dev.b, now);
  const kd = await keys(who.dana.id);
  await saveAnswer(db, who.dana, id, dev.b, 0, kd[0], now);
  await start(db, who.dana, id, dev.c, now + MIN);
  await assert.rejects(saveAnswer(db, who.dana, id, dev.b, 1, kd[1], now + MIN), is(409));
  await saveAnswer(db, who.dana, id, dev.c, 1, kd[1], now + 2 * MIN);
  await saveEvents(db, who.dana, id, { device: dev.c, list: [{ kind: "hidden", ms: 40_000 }, { kind: "copy" }] }, now + 3 * MIN);
  // Ерлан (9-сынып): бәрі дұрыс, бірақ баяу; Жан: жартысы
  await start(db, who.erlan, id, dev.a, now);
  const ke = await keys(who.erlan.id);
  for (let n = 0; n < 5; n++) await saveAnswer(db, who.erlan, id, dev.a, n, ke[n], now + 10 * MIN);
  await start(db, who.zhan, id, dev.a, now);
  const kz = await keys(who.zhan.id);
  await saveAnswer(db, who.zhan, id, dev.a, 0, kz[0], now + MIN);
  await saveAnswer(db, who.zhan, id, dev.a, 1, kz[1], now + MIN);
  // Мира тіркелді, бірақ бастамайды. «late» 11-минутта кірмек болады
  await assert.rejects(start(db, who.late, id, dev.a, T + 11 * MIN), is(409));
  assert.equal((await olympView(db, who.aru, id, now + 5 * MIN)).tasks, undefined, "жүріп жатқанда GET тапсырма бермейді");
  // Ару 12 секундта тапсырады: енді жауап өзгермейді
  await finish(db, who.aru, id, dev.a, now + 12_000);
  await assert.rejects(saveAnswer(db, who.aru, id, dev.a, 0, 0, T + 6 * MIN), is(409));
  await assert.rejects(saveAnswer(db, who.zhan, id, dev.a, 2, kz[2], endOf({ ...META }) + GRACE_MS + 1), is(409));
  assert.ok(lateOf(META) === T + 10 * MIN);
});

test("біткен соң: алдын ала нәтиже, дұрыс жауаптар, кесте; мұғалім қатысушыларды көрмейді", async () => {
  const now = endOf(META) + GRACE_MS + 1_000;
  const v = await olympView(db, who.aru, id, now);
  assert.equal(v.result?.got, 12);
  assert.equal(v.result?.prelim, true);
  assert.equal(v.result?.degree, "i");
  assert.equal(v.result?.place, 1);
  assert.equal(v.result?.promo, null);
  assert.equal(v.review?.length, 5);
  assert.equal(v.tasks?.length, 5);
  const g11 = v.board?.find((g) => g.grade === "11-сынып");
  assert.deepEqual(g11?.rows.map((r) => r.nick), ["aru", "dana"]);
  assert.equal(v.board?.[0].grade, "9-сынып", "сыныптар ретімен");
  const t = await adminGet(db, who.teach, id, now);
  assert.equal(t.entries, undefined);
  assert.equal(t.started, 4);
  assert.equal(t.stats.length, 5);
  const a = await adminGet(db, who.boss, id, now);
  const dana = a.entries!.find((e) => e.nick === "dana")!;
  assert.deepEqual(dana.kinds, { device: 1, hidden: 1, copy: 1 });
  assert.equal(dana.flags, 3);
  const aru = a.entries!.find((e) => e.nick === "aru")!;
  assert.equal(aru.kinds.fast, 1, "5 тапсырма 12 секундта — тым жылдам");
  const again = await adminGet(db, who.boss, id, now + MIN);
  assert.equal(again.entries!.find((e) => e.nick === "aru")!.flags, 1, "ұпай бір-ақ рет есептеледі");
});

test("тексеру және бекіту: диплом, промокод, XP, медаль, хабарлама; екінші рет бекітілмейді", async () => {
  // Әкімші нәтижені екі күннен кейін бекітеді
  const now = endOf(META) + 2 * 24 * 60 * MIN;
  await assert.rejects(reviewEntry(db, who.teach, id, who.dana.id, "dq", null), (e) => e instanceof HttpError);
  await reviewEntry(db, who.boss, id, who.dana.id, "dq", "екі құрылғы");
  await reviewEntry(db, who.boss, id, who.aru.id, "ok", null);
  const xp0 = (await readProfile(db, who.aru.id)).xp;
  const r = await finalize(db, who.boss, id, now);
  assert.equal(r.placed, 3);
  assert.equal(r.promos, 3);
  await assert.rejects(finalize(db, who.boss, id, now), is(409));
  const v = await olympView(db, who.aru, id, now);
  assert.equal(v.status, "final");
  assert.equal(v.result?.prelim, false);
  assert.equal(v.result?.degree, "i");
  assert.equal(v.result?.xp, 200);
  assert.equal(v.result?.promo?.off, 30);
  assert.match(v.result!.diploma!, /^HST-\d{4}-/);
  const p = await readProfile(db, who.aru.id);
  assert.equal(p.xp, xp0 + 200);
  const [tx] = await db.select().from(s.xpTransactions).where(and(eq(s.xpTransactions.userId, who.aru.id), eq(s.xpTransactions.amount, 200)));
  assert.equal(tx.day, dayOf(T), "XP олимпиада өткен күнге жазылады, бекіткен күнге емес");
  assert.notEqual(dayOf(now), dayOf(T));
  assert.ok(p.shop.medalgold, "алтын медаль берілді");
  assert.equal(canBuy(p, "medalsilver").ok, false);
  assert.equal(canWear(p, "medalgold").ok, true);
  const worn = await wear(db, who.aru.id, "medalgold", true);
  assert.equal(worn.shop.medalgold.worn, true);
  assert.equal(itemOf("medalgold")?.slot, "neck");
  const d = await olympView(db, who.dana, id, now);
  assert.equal(d.result?.dq, true);
  assert.equal(d.result?.diploma, null);
  const z = await olympView(db, who.zhan, id, now);
  assert.equal(z.result?.place, 2);
  assert.equal(z.result?.degree, "part");
  assert.equal(z.result?.promo?.off, 5);
  const e = await olympView(db, who.erlan, id, now);
  assert.equal(e.result?.place, 1);
  assert.equal(e.result?.degree, "i");
  const mira = await olympView(db, who.mira, id, now);
  assert.equal(mira.result, undefined, "бастамаған қатысушыға нәтиже жоқ");
  const note = (await listNotifications(db, who.aru.id))[0];
  assert.match(note.title, /Олимпиада/);
  assert.match((await listNotifications(db, who.dana.id))[0].text, /есепке алынбады/);
  const dip = await myDiploma(db, who.aru, id);
  assert.equal(dip.place, 1);
  assert.equal((await diplomaByCode(db, dip.code))?.nick, "aru");
  await assert.rejects(myDiploma(db, who.dana, id), is(404));
  // Промокод: бір-ақ рет
  const code = v.result!.promo!.code;
  assert.equal((await checkPromo(db, code, now)).usedAt, null);
  const used = await usePromo(db, who.boss, code, now);
  assert.equal(used.usedAt, now);
  await assert.rejects(usePromo(db, who.boss, code, now), is(409));
  await assert.rejects(checkPromo(db, "OL-2222-2222", now), is(404));
});
