import assert from "node:assert/strict";
import { before, test } from "node:test";
import { and, eq, like } from "drizzle-orm";
import { CARD_XP, CARD_XP_REASON, CATEGORIES, type CardView, DEFAULT_CARD_RULES, FIELDS, GATHER_MS, INTRO_MS, SHOW_MS, accepted, checkAnswer, dealCards, fold, known, placesOf } from "@/lib/cards";
import { saveCardRules, actRoom, searchRoom, startCardBot, viewRoom } from "@/server/cards";
import { seedContent } from "@/server/content";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { search } from "@/server/duel";
import { HttpError } from "@/server/http";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
const T = Date.UTC(2026, 11, 16, 12);
/** Санатқа осы әріппен басталатын сөздіктегі сөз */
const word = (cat: string, key: string | null) => CATEGORIES.find((c) => c.id === cat)!.words.find((w) => !key || fold(w).startsWith(key))!;
const xpOf = async (u: Me) => (await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, u.id)))[0].xp;

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  await seedContent(db);
  for (const [login, role] of [["boss", "admin"], ["aru", "student"], ["dana", "student"], ["erlan", "student"], ["zhan", "student"], ["mira", "student"], ["timur", "student"]] as const) {
    const id = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: "11-сынып" }), role);
    who[login] = (await findUser(db, id))!;
  }
});

/* ───────────── Таза ережелер ───────────── */

test("жауапты тексеру: әріп (қазақ әрпі жұбымен), бос, әдепсіз сөз; сөздік «батыр» сөзін елемейді", () => {
  assert.equal(checkAnswer("Қабанбай", "к"), "ok");
  assert.equal(checkAnswer("кабанбай", "к"), "ok");
  assert.equal(checkAnswer("Әбілқайыр", "а"), "ok");
  assert.equal(checkAnswer("Бөгенбай", "к"), "letter");
  assert.equal(checkAnswer("   ", "к"), "empty");
  assert.equal(checkAnswer("сука", "с"), "rude");
  assert.equal(checkAnswer("Есік", "е"), "ok");
  assert.equal(checkAnswer("Ақтөбе", null), "ok");
  assert.ok(known("batyr", "Қабанбай батыр"));
  assert.ok(known("batyr", "КАБАНБАЙ"));
  assert.ok(known("city", "Нұр Сұлтан") === false);
  assert.ok(!known("batyr", "Қабан"));
});

test("карточкалар: әріптер қайталанбайды, әр санатта осы әріпке белгілі жауап бар", () => {
  const cards = dealCards("seed-1", 5, true);
  assert.equal(new Set(cards.map((c) => c.key)).size, 5);
  for (const c of cards) {
    assert.equal(c.cats.length, FIELDS);
    for (const id of c.cats) assert.ok(word(id, c.key), `${id} ${c.key}`);
  }
  assert.deepEqual(dealCards("seed-1", 5, true), cards);
  const free = dealCards("seed-2", 2, false);
  assert.equal(free[0].key, null);
  assert.equal(free[0].cats.length, FIELDS);
});

test("дауыс пен орын: тең дауыс қабылданады, бірінші орынды бөліскен — тең ойын, шыққан — соңында", () => {
  assert.ok(accepted(0, 0)); assert.ok(accepted(1, 1)); assert.ok(!accepted(0, 1));
  assert.deepEqual(placesOf([{ seat: 0, score: 30, left: false }, { seat: 1, score: 50, left: true }, { seat: 2, score: 10, left: false }]).map((x) => [x.seat, x.place, x.result]), [[0, 1, "win"], [2, 2, "loss"], [1, 3, "loss"]]);
  assert.deepEqual(placesOf([{ seat: 0, score: 20, left: false }, { seat: 1, score: 20, left: false }, { seat: 2, score: 0, left: false }]).map((x) => x.result), ["draw", "draw", "loss"]);
});

/* ───────────── Бөлме ───────────── */

test("үш адам 15 секундта бөлмеге жиналады, жауап жазады, бір-біріне дауыс береді, жеңімпаз XP алады", async () => {
  const [aru, dana, erlan] = [who.aru, who.dana, who.erlan];
  const r1 = await searchRoom(db, aru, "ip-a", T);
  assert.ok("waiting" in r1 && r1.found === 1);
  await searchRoom(db, dana, "ip-d", T + 1_000);
  const r3 = await searchRoom(db, erlan, "ip-e", T + 2_000);
  assert.ok("waiting" in r3 && r3.found === 3 && r3.oldest === T);
  for (const t of [T + 5_000, T + 10_000]) for (const [u, ip] of [[aru, "ip-a"], [dana, "ip-d"], [erlan, "ip-e"]] as const) assert.ok("waiting" in (await searchRoom(db, u, ip, t)));
  const made = await searchRoom(db, aru, "ip-a", T + GATHER_MS);
  assert.ok("roomId" in made);
  const id = made.roomId;
  const again = await searchRoom(db, dana, "ip-d", T + GATHER_MS + 100);
  assert.ok("roomId" in again && again.roomId === id);

  // Таныстыру кезінде әріп пен санаттар әлі ашылмайды
  const intro = await viewRoom(db, aru, id, T + GATHER_MS + 200);
  assert.equal(intro.stage, "intro");
  assert.equal(intro.card, null);
  assert.equal(intro.seats.length, 3);
  const start = T + GATHER_MS + INTRO_MS + 1_500;
  assert.equal(intro.startAt, start);

  let v = await viewRoom(db, aru, id, start + 100);
  assert.equal(v.stage, "write");
  assert.equal(v.rules.seconds, DEFAULT_CARD_RULES.seconds);
  assert.ok(v.card && v.card.cats.length === FIELDS);
  const room = (await db.select().from(s.cardRooms).where(eq(s.cardRooms.id, id)))[0];
  const card = room.cards[0];
  const w = (i: number) => word(card.cats[i], card.key);

  await actRoom(db, aru, id, { action: "write", round: 0, answers: [w(0), w(1), w(2), "", ""] }, start + 3_000);
  v = await actRoom(db, aru, id, { action: "write", round: 0, answers: [w(0), w(1), w(2), "", ""], ready: true }, start + 5_000);
  assert.deepEqual(v.mine, [w(0), w(1), w(2), "", ""]);
  await actRoom(db, dana, id, { action: "write", round: 0, answers: [w(0), "Ырғыз", "", "", ""], ready: true }, start + 6_000);
  // Жазу кезінде басқалардың жауабы көрінбейді, тек қанша өріс толтырғаны
  v = await viewRoom(db, erlan, id, start + 6_500);
  assert.equal(v.board, null);
  assert.equal(v.seats.find((x) => x.nick === "dana")!.filled, 2);
  assert.ok(v.seats.find((x) => x.nick === "dana")!.ready);
  v = await actRoom(db, erlan, id, { action: "write", round: 0, answers: ["сука", w(1), "", "", ""], ready: true }, start + 7_000);
  // Бәрі «Дайын» басты: дауыс беру бірден басталады
  assert.equal(v.stage, "vote");
  assert.equal(v.stageAt, start + 7_000);
  const seat = (nick: string) => v.seats.find((x) => x.nick === nick)!.seat;
  const [A, D, E] = [seat("aru"), seat("dana"), seat("erlan")];
  assert.equal(v.board!.rows[0].find((c) => c.seat === E)!.text, "•••");
  assert.equal(v.board!.rows[1].find((c) => c.seat === D)!.status, "letter");
  // Өз жауабына, әдепсіз не әріпке сай емес жауапқа дауыс беруге болмайды
  await assert.rejects(actRoom(db, aru, id, { action: "vote", round: 0, seat: A, cat: 0, ok: true }, start + 8_000), is(400));
  await assert.rejects(actRoom(db, dana, id, { action: "vote", round: 0, seat: E, cat: 0, ok: true }, start + 8_000), is(400));
  await assert.rejects(actRoom(db, aru, id, { action: "vote", round: 0, seat: D, cat: 1, ok: true }, start + 8_000), is(400));
  await actRoom(db, dana, id, { action: "vote", round: 0, seat: A, cat: 0, ok: false }, start + 8_100);
  await actRoom(db, erlan, id, { action: "vote", round: 0, seat: A, cat: 0, ok: true }, start + 8_200);
  await actRoom(db, aru, id, { action: "vote", round: 0, seat: D, cat: 0, ok: false }, start + 8_300);
  await actRoom(db, erlan, id, { action: "vote", round: 0, seat: D, cat: 0, ok: true }, start + 8_400);
  // Дауысты өзгертуге болады
  await actRoom(db, erlan, id, { action: "vote", round: 0, seat: D, cat: 0, ok: false }, start + 8_500);
  v = await actRoom(db, aru, id, { action: "vote", round: 0, seat: E, cat: 1, ok: true }, start + 8_600);
  // Басқалардың дауысы дауыс біткенше көрінбейді
  assert.equal(v.board!.rows[0].find((c) => c.seat === A)!.yes, null);
  assert.equal(v.board!.rows[0].find((c) => c.seat === D)!.vote, false);
  for (const [u, t] of [[aru, 9_000], [dana, 9_100], [erlan, 9_200]] as const) v = await actRoom(db, u, id, { action: "ready", round: 0, stage: "vote" }, start + t);
  assert.equal(v.stage, "show");
  const cell = (cat: number, st: number) => v.board!.rows[cat].find((c) => c.seat === st)!;
  assert.deepEqual([cell(0, A).yes, cell(0, A).no, cell(0, A).accepted], [1, 1, true]);
  assert.deepEqual([cell(0, D).yes, cell(0, D).no, cell(0, D).accepted], [0, 2, false]);
  assert.equal(cell(1, A).accepted, true);
  assert.equal(cell(1, E).accepted, true);
  assert.equal(cell(0, E).accepted, false);
  assert.deepEqual(v.seats.map((x) => [x.seat, x.score]).sort(), [[A, 30], [D, 0], [E, 10]].sort());

  // Келесі раундтарда ешкім жазбайды: дауыс кезеңі өткізіліп, ойын өз уақытымен аяқталады
  const before = await Promise.all([aru, dana, erlan].map(xpOf));
  let t = start + 9_200;
  for (let i = 0; i < 40 && v.stage !== "done"; i++) {
    t += 8_000;
    for (const u of [dana, erlan]) await viewRoom(db, u, id, t);
    v = await viewRoom(db, aru, id, t);
    if (v.stage === "vote") assert.fail("бос раундта дауыс кезеңі болмауы керек");
  }
  assert.equal(v.stage, "done");
  assert.equal(v.review!.length, 3);
  const me = v.seats.find((x) => x.me)!;
  assert.deepEqual([me.place, me.result, me.xp], [1, "win", 3 * CARD_XP.answer + CARD_XP.win]);
  const after = await Promise.all([aru, dana, erlan].map(xpOf));
  assert.deepEqual(after.map((x, i) => x - before[i]), [3 * CARD_XP.answer + CARD_XP.win, 0, CARD_XP.answer]);
  // Қайта сұраса да XP екі рет жазылмайды
  await viewRoom(db, aru, id, t + 1_000);
  assert.equal(await xpOf(aru), after[0]);
});

test("біреуі шығып кетсе, қалғаны жеңеді; бот бөлмесінде XP тек сөздіктегі жауапқа; карточкада отырған адам дуэльге кірмейді", async () => {
  const T2 = T + 3_600_000;
  const [zhan, mira, timur] = [who.zhan, who.mira, who.timur];
  await searchRoom(db, zhan, "ip-z", T2);
  for (const t of [T2 + 1_000, T2 + 6_000, T2 + 11_000]) { await searchRoom(db, mira, "ip-m", t); await searchRoom(db, zhan, "ip-z", t); }
  const made = await searchRoom(db, zhan, "ip-z", T2 + GATHER_MS);
  assert.ok("roomId" in made);
  const start = T2 + GATHER_MS + INTRO_MS + 1_500;
  const x0 = await xpOf(zhan);
  let v: CardView = await actRoom(db, mira, made.roomId, { action: "leave" }, start + 1_000);
  assert.equal(v.status, "done");
  v = await viewRoom(db, zhan, made.roomId, start + 2_000);
  const me = v.seats.find((x) => x.me)!;
  assert.equal(me.result, "win");
  assert.ok(v.seats.find((x) => x.nick === "mira")!.left);
  assert.equal((await xpOf(zhan)) - x0, CARD_XP.win);

  // Бір раундтық бот ойыны
  await saveCardRules(db, who.boss, { ...DEFAULT_CARD_RULES, rounds: 1 });
  const logs = await db.select().from(s.adminLogs).where(eq(s.adminLogs.target, "cards"));
  assert.equal(logs.length, 1);
  const T3 = T2 + 600_000;
  const { roomId } = await startCardBot(db, timur, "ip-t", T3);
  await assert.rejects(search(db, timur, "ip-t", T3 + 500), is(409));
  const room = (await db.select().from(s.cardRooms).where(eq(s.cardRooms.id, roomId)))[0];
  assert.equal(room.rounds, 1);
  const card = room.cards[0];
  const b = room.startAt;
  const odd = `${(card.key ?? "м").toUpperCase()}зықпызық`;
  v = await actRoom(db, timur, roomId, { action: "write", round: 0, answers: [word(card.cats[0], card.key), odd, "", "", ""], ready: true }, b + 4_000);
  assert.ok(v.seats.some((x) => x.bot && x.nick === "Бүркіт-бот"));
  if (v.stage === "vote") v = await actRoom(db, timur, roomId, { action: "ready", round: 0, stage: "vote" }, b + 5_000);
  assert.equal(v.stage, "show");
  const mine = (cat: number) => v.board!.rows[cat].find((c) => c.mine)!;
  // Бот білетін жауапқа «Дұрыс» дейді, білмейтінін ойыншыға қалдырады
  assert.deepEqual([mine(0).yes, mine(0).accepted], [1, true]);
  assert.deepEqual([mine(1).yes, mine(1).no, mine(1).accepted], [0, 0, true]);
  const x1 = await xpOf(timur);
  v = await viewRoom(db, timur, roomId, b + 5_000 + SHOW_MS + 100);
  assert.equal(v.stage, "done");
  assert.equal((await xpOf(timur)) - x1, CARD_XP.answer);
  const tx = await db.select().from(s.xpTransactions).where(and(eq(s.xpTransactions.userId, timur.id), like(s.xpTransactions.reason, `${CARD_XP_REASON}%`)));
  assert.equal(tx.length, 1);
});
