import assert from "node:assert/strict";
import { before, test } from "node:test";
import { and, eq, sql } from "drizzle-orm";
import { BACK_MS, type DuelView, PAIR_LIMIT, QUEUE_TTL, REVEAL_MS, VS_MS, advance, awardFor, compareStanding, firstClock, leagueOf, leftText, monthOf, points, weekOf } from "@/lib/duel";
import { SECTIONS_OFF } from "@/lib/sections";
import { seedContent } from "@/server/content";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { actMatch, cancelSearch, claimMission, createInvite, joinInvite, overview, saveRules, search, startBot, viewMatch, voidMatch } from "@/server/duel";
import { HttpError } from "@/server/http";
import { allTimeRp, closePeriods, fame, leaderboard, listNotifications } from "@/server/rating";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";
import { csv, xlsx } from "@/server/xlsx";

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;
/** Сәрсенбі, 2026-12-16 17:00 Алматы уақыты */
const T = Date.UTC(2026, 11, 16, 12);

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

test("ұпай: 100 + жылдамдық бонусы, қате не жауапсыз — 0", () => {
  assert.equal(points(true, 0, 15), 150);
  assert.equal(points(true, 2_000, 15), 100 + Math.floor((50 * 13) / 15));
  assert.equal(points(true, 15_000, 15), 100);
  assert.equal(points(true, 16_000, 15), 100);
  assert.equal(points(false, 1_000, 15), 0);
});

test("уақыт желісі: екеуі жауап берсе сұрақ бірден жабылады, әйтпесе 15 секундта", () => {
  const r = { count: 3, seconds: 15 };
  const c0 = firstClock(1_000);
  const none = () => [null, null];
  assert.equal(advance(c0, r, none, 5_000).closeAt, null);
  assert.equal(advance(c0, r, none, 16_000).closeAt, 16_000);
  const both = advance(c0, r, () => [3_000, 4_000], 4_100);
  assert.equal(both.closeAt, 4_000);
  const next = advance(c0, r, (q) => (q === 0 ? [3_000, 4_000] : [null, null]), 4_000 + REVEAL_MS);
  assert.deepEqual([next.q, next.openAt, next.closeAt], [1, 4_000 + REVEAL_MS, null]);
  assert.equal(advance(c0, r, none, 1_000 + 3 * (15_000 + REVEAL_MS)).done, true);
});

test("лигалар мен кезеңдер Алматы уақытымен", () => {
  assert.equal(leagueOf(0).name, "Қола");
  assert.equal(leagueOf(1640).name, "Алтын");
  assert.equal(leagueOf(1640).left, 360);
  assert.equal(leagueOf(5000).name, "Аңыз");
  // Дүйсенбі 00:00 Алматы = жексенбі 19:00 UTC
  const w = weekOf(T);
  assert.equal(w.id, "w:2026-W51");
  assert.equal(w.start, Date.UTC(2026, 11, 13, 19));
  assert.equal(w.end, Date.UTC(2026, 11, 20, 19));
  assert.equal(weekOf(w.end - 1).id, "w:2026-W51");
  assert.equal(weekOf(w.end).id, "w:2026-W52");
  const m = monthOf(T);
  assert.equal(m.id, "m:2026-12");
  assert.equal(m.start, Date.UTC(2026, 10, 30, 19));
  assert.equal(monthOf(Date.UTC(2026, 11, 31, 19)).id, "m:2027-01");
  assert.equal(leftText(2 * 86_400_000 + 14 * 3_600_000 + 32 * 60_000), "02 күн 14 сағат 32 минут");
});

test("тең RP: жеңіс, дұрыс пайызы, орташа уақыт, ертерек жеткен", () => {
  const a = { userId: "a", rp: 100, wins: 4, answered: 40, correct: 30, correctMs: 90_000, reachedAt: 5 };
  assert.ok(compareStanding(a, { ...a, userId: "b", wins: 3 }) < 0);
  assert.ok(compareStanding(a, { ...a, userId: "b", correct: 31, correctMs: 93_000 }) > 0);
  assert.ok(compareStanding(a, { ...a, userId: "b", correctMs: 80_000 }) > 0);
  assert.ok(compareStanding(a, { ...a, userId: "b", reachedAt: 9 }) < 0);
  assert.equal(awardFor("week", 1)?.title, "Апта чемпионы");
  assert.equal(awardFor("month", 7)?.title, "Айдың үздік ойыншысы");
  assert.equal(awardFor("week", 11), null);
});

/* ───────────── Кезек ───────────── */

const IP = { a: "ip-a", b: "ip-b", c: "ip-c", d: "ip-d" };

test("кездейсоқ қарсылас: екі адам бір матчқа түседі, үшінші күте береді", async () => {
  const a = await search(db, who.aru, IP.a, T);
  assert.ok("waiting" in a);
  const b = await search(db, who.dana, IP.b, T + 1_000);
  assert.ok("matchId" in b);
  const again = await search(db, who.aru, IP.a, T + 1_500);
  assert.deepEqual(again, b);
  const c = await search(db, who.erlan, IP.c, T + 1_600);
  assert.ok("waiting" in c);
  // Ойнап жатқан адам бот матчын да, екінші матчты да аша алмайды
  assert.deepEqual(await startBot(db, who.aru, IP.a, T + 1_700), b);
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, b.matchId));
  assert.equal(m.kind, "ranked");
  assert.equal(m.rated, true);
  await cancelSearch(db, who.erlan);
  assert.equal((await db.select().from(s.matchmakingQueue)).length, 0);
});

test("ескі кезек тазарады, бір желіден ойнау рейтингке есептелмейді", async () => {
  const t = T + 10_000;
  assert.ok("waiting" in (await search(db, who.erlan, IP.c, t)));
  assert.ok("waiting" in (await search(db, who.zhan, IP.d, t + QUEUE_TTL + 1)));
  assert.deepEqual((await db.select({ u: s.matchmakingQueue.userId }).from(s.matchmakingQueue)).map((x) => x.u), [who.zhan.id]);
  await cancelSearch(db, who.zhan);
  assert.ok("waiting" in (await search(db, who.zhan, "same", t + 20_000)));
  const r = await search(db, who.erlan, "same", t + 20_500);
  assert.ok("matchId" in r);
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, r.matchId));
  assert.equal(m.rated, false);
  await actMatch(db, who.erlan, r.matchId, { action: "leave" }, "same", t + 21_000);
  const [after] = await db.select().from(s.matches).where(eq(s.matches.id, r.matchId));
  assert.equal(after.status, "done");
  assert.equal(await allTimeRp(db, who.zhan.id), 0);
  assert.equal((await db.select().from(s.ratingTransactions).where(eq(s.ratingTransactions.matchId, r.matchId))).length, 0);
});

/* ───────────── Синхронды ойын ───────────── */

let first = "";

test("бір матч басынан соңына дейін: бірдей сұрақтар, жауап құлыпталады, дұрыс жауап тек жабылғанда", async () => {
  const [p] = await db.select().from(s.matchPlayers).where(and(eq(s.matchPlayers.userId, who.aru.id), eq(s.matchPlayers.live, true)));
  first = p.matchId;
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, first));
  assert.ok(m.startAt >= T + 1_000 + VS_MS);
  const vs = await viewMatch(db, who.aru, first, true, m.startAt - 1_000);
  assert.equal(vs.phase, "vs");
  assert.equal(vs.question, null);
  assert.equal(vs.cards?.[1].nick, "dana");
  assert.equal(vs.cards?.[1].region, null);

  const t0 = m.startAt;
  const a = await viewMatch(db, who.aru, first, false, t0 + 500);
  const b = await viewMatch(db, who.dana, first, false, t0 + 600);
  assert.equal(a.phase, "question");
  assert.deepEqual(a.question, b.question);
  assert.equal(a.reveal, null);
  // Дұрыс жауап ашық сұрақтың жауабында жоқ
  assert.ok(!JSON.stringify(a).includes('"right"'));
  const [qr] = await db.select().from(s.matchQuestions).where(and(eq(s.matchQuestions.matchId, first), eq(s.matchQuestions.n, 0)));

  const x = await actMatch(db, who.aru, first, { action: "answer", n: 0, choice: qr.right }, IP.a, t0 + 2_000);
  assert.equal(x.myChoice, qr.right);
  assert.equal(x.reveal, null);
  // Сұрақ жабылғанша ұпай да, дұрыс жауап саны да көрінбейді
  assert.equal(x.me.score, 0);
  assert.equal(x.me.correct, 0);
  assert.equal(x.me.answered, 1);
  // Екінші рет басу ештеңе өзгертпейді
  const y = await actMatch(db, who.aru, first, { action: "answer", n: 0, choice: (qr.right + 1) % 4 }, IP.a, t0 + 2_100);
  assert.equal(y.myChoice, qr.right);
  assert.equal(y.me.score, x.me.score);
  const d = await viewMatch(db, who.dana, first, false, t0 + 2_200);
  assert.equal(d.oppAnswered, true);
  assert.equal(d.opp.score, 0);
  assert.equal(d.opp.correct, 0);

  const z = await actMatch(db, who.dana, first, { action: "answer", n: 0, choice: (qr.right + 1) % 4 }, IP.b, t0 + 3_000);
  assert.equal(z.phase, "reveal");
  assert.equal(z.reveal?.right, qr.right);
  assert.equal(z.reveal?.theirs, qr.right);
  assert.equal(z.me.score, 0);
  // Жабылған соң: 2 секундта дұрыс жауап = 100 + floor(50 × 13 / 15)
  assert.equal(z.opp.score, 100 + Math.floor((50 * 13) / 15));
  assert.equal(z.opp.correct, 1);
  assert.equal(z.reveal?.theirPoints, 143);

  // Келесі сұрақ түсіндірмеден кейін ашылады, кешіккен жауап бұрынғы сұраққа жазылмайды
  const late = await actMatch(db, who.dana, first, { action: "answer", n: 0, choice: qr.right }, IP.b, t0 + 3_200);
  assert.equal(late.me.score, 0);
  const n1 = await viewMatch(db, who.aru, first, false, t0 + 3_000 + REVEAL_MS + 10);
  assert.equal(n1.q, 1);
  assert.equal(n1.phase, "question");

  // Қалған сұрақтар: Әру әрдайым дұрыс, Дана үнсіз, бірақ байланыста
  let now = n1.openAt;
  let v: DuelView = n1;
  for (let n = 1; n < m.count; n++) {
    const [q] = await db.select().from(s.matchQuestions).where(and(eq(s.matchQuestions.matchId, first), eq(s.matchQuestions.n, n)));
    v = await actMatch(db, who.aru, first, { action: "answer", n, choice: q.right }, IP.a, now + 1_000);
    assert.equal(v.myChoice, q.right, `сұрақ ${n}`);
    // Дана 15 секунд ішінде жауап бермейді
    await viewMatch(db, who.dana, first, false, now + 8_000);
    v = await viewMatch(db, who.aru, first, false, now + 15_000 + 10);
    assert.equal(v.phase, "reveal");
    now = now + 15_000 + REVEAL_MS;
  }
  const fin = await viewMatch(db, who.aru, first, false, now + 50);
  assert.equal(fin.status, "done");
  assert.equal(fin.result?.result, "win");
  assert.equal(fin.result?.rpDelta, 25);
  assert.equal(fin.result?.review.length, m.count);
  assert.ok((fin.result?.xp ?? 0) > 0);
  const lost = await viewMatch(db, who.dana, first, false, now + 60);
  assert.equal(lost.result?.result, "loss");
  assert.equal(lost.result?.rpDelta, 0);
  assert.equal(await allTimeRp(db, who.aru.id), 25);

  // Нәтиже екі рет есептелмейді
  const xp1 = (await db.select().from(s.xpTransactions).where(eq(s.xpTransactions.userId, who.aru.id))).length;
  await viewMatch(db, who.aru, first, false, now + 5_000);
  assert.equal((await db.select().from(s.xpTransactions).where(eq(s.xpTransactions.userId, who.aru.id))).length, xp1);
  const scores = await db.select().from(s.ratingScores).where(eq(s.ratingScores.userId, who.aru.id));
  assert.deepEqual(scores.map((r) => r.period).sort(), ["all", "m:2026-12", "w:2026-W51"]);
  assert.ok(scores.every((r) => r.rp === 25 && r.wins === 1 && r.games === 1));
  assert.equal((await db.select().from(s.matchPlayers).where(eq(s.matchPlayers.live, true))).length, 0);
});

test("байланыс 15 секундтан аз үзілсе матч жалғасады, көп үзілсе шыққан адам жеңіледі (−15 RP)", async () => {
  const t = T + 200_000;
  await search(db, who.aru, IP.a, t);
  const r = await search(db, who.mira, IP.d, t + 500);
  assert.ok("matchId" in r);
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, r.matchId));
  await viewMatch(db, who.aru, r.matchId, false, m.startAt + 1_000);
  await viewMatch(db, who.mira, r.matchId, false, m.startAt + 1_000);
  // Мира 10 секундқа жоғалып, қайта оралады
  const back = await viewMatch(db, who.aru, r.matchId, false, m.startAt + 11_000);
  assert.equal(back.status, "playing");
  assert.equal((await viewMatch(db, who.mira, r.matchId, false, m.startAt + 11_500)).status, "playing");
  // Енді Әру жоғалады
  await viewMatch(db, who.mira, r.matchId, false, m.startAt + 20_000);
  const end = await viewMatch(db, who.mira, r.matchId, false, m.startAt + 11_500 + BACK_MS + 1);
  assert.equal(end.status, "done");
  assert.equal(end.result?.result, "win");
  assert.equal(end.result?.reason, "leave");
  assert.equal(await allTimeRp(db, who.aru.id), 10);
  assert.equal(await allTimeRp(db, who.mira.id), 25);
  const gone = await viewMatch(db, who.aru, r.matchId, false, m.startAt + 40_000);
  assert.equal(gone.result?.result, "loss");
  assert.equal(gone.result?.rpDelta, -15);
});

test("бір жұп тәулігіне 3 рейтингтік матчтан артық ойнай алмайды", async () => {
  let t = T + 400_000;
  for (let i = 0; i < PAIR_LIMIT + 1; i++) {
    await search(db, who.zhan, IP.c, t);
    const r = await search(db, who.timur, IP.d, t + 100);
    assert.ok("matchId" in r);
    const [m] = await db.select().from(s.matches).where(eq(s.matches.id, r.matchId));
    assert.equal(m.rated, i < PAIR_LIMIT, `матч ${i + 1}`);
    await actMatch(db, who.timur, r.matchId, { action: "leave" }, IP.d, t + 200);
    t += 60_000;
  }
});

test("бот матчы рейтингке әсер етпейді, бот өзі жауап береді", async () => {
  const before = await allTimeRp(db, who.dana.id);
  const { matchId } = await startBot(db, who.dana, IP.b, T + 900_000);
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, matchId));
  assert.equal(m.kind, "bot");
  assert.equal(m.rated, false);
  const v = await viewMatch(db, who.dana, matchId, true, m.startAt + 14_000);
  assert.equal(v.opp.bot, true);
  assert.equal(v.cards?.[1].bot, true);
  let end = v;
  for (let t = m.startAt; end.status === "playing" && t < m.startAt + 20 * 60_000; t += 4_000) end = await viewMatch(db, who.dana, matchId, false, t);
  assert.equal(end.status, "done");
  assert.ok(end.opp.answered > 0);
  assert.equal(end.result?.rpDelta, null);
  assert.equal(await allTimeRp(db, who.dana.id), before);
});

test("досқа код: екеуі достар тізіміне қосылады, матч рейтингсіз; қайта ойнау ұсынысы", async () => {
  const t = T + 3_000_000;
  const { code } = await createInvite(db, who.erlan, t);
  await assert.rejects(joinInvite(db, who.erlan, code, IP.c, t + 100), is(400));
  const { matchId } = await joinInvite(db, who.zhan, code.toLowerCase(), IP.d, t + 200);
  await assert.rejects(joinInvite(db, who.mira, code, IP.a, t + 300), is(404));
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, matchId));
  assert.equal(m.kind, "friend");
  assert.equal(m.rated, false);
  assert.equal((await db.select().from(s.friendships).where(eq(s.friendships.userId, who.zhan.id))).length, 1);
  await actMatch(db, who.zhan, matchId, { action: "leave" }, IP.d, m.startAt + 1_000);
  const offer = await actMatch(db, who.erlan, matchId, { action: "rematch" }, IP.c, m.startAt + 2_000);
  assert.equal(offer.rematch?.from, "me");
  const seen = await viewMatch(db, who.zhan, matchId, false, m.startAt + 3_000);
  assert.equal(seen.rematch?.from, "opp");
  const ok = await actMatch(db, who.zhan, matchId, { action: "accept" }, IP.d, m.startAt + 4_000);
  assert.equal(ok.rematch?.state, "started");
  const [next] = await db.select().from(s.matches).where(eq(s.matches.id, ok.rematch!.matchId!));
  assert.equal(next.kind, "friend");
  await actMatch(db, who.erlan, next.id, { action: "leave" }, IP.c, next.startAt + 1_000);
});

test("рейтинг кестесі, менің орным, өңір тек рұқсатпен көрінеді", async () => {
  await db.update(s.profiles).set({ region: "Алматы", showRegion: false }).where(eq(s.profiles.userId, who.mira.id));
  const lb = await leaderboard(db, who.aru.id, "week", "all", T + 4_000_000);
  assert.equal(lb.period.id, "w:2026-W51");
  assert.ok(lb.rows.length >= 4);
  assert.ok(lb.rows.every((r, i) => r.place === i + 1 && !("userId" in r)));
  assert.ok(lb.rows.every((r, i) => i === 0 || lb.rows[i - 1].rp >= r.rp));
  assert.equal(lb.rows.find((r) => r.nick === "mira")?.region, null);
  assert.equal(lb.me?.place, lb.rows.find((r) => r.me)?.place);
  await db.update(s.profiles).set({ showRegion: true }).where(eq(s.profiles.userId, who.mira.id));
  const again = await leaderboard(db, who.mira.id, "week", "region", T + 4_000_000);
  assert.deepEqual(again.rows.map((r) => r.nick), ["mira"]);
  assert.equal(again.rows[0].region, "Алматы");
  const friends = await leaderboard(db, who.zhan.id, "week", "friends", T + 4_000_000);
  assert.ok(friends.rows.every((r) => ["zhan", "erlan"].includes(r.nick)));
});

test("күнделікті тапсырма: XP бір-ақ рет беріледі", async () => {
  const o = await overview(db, who.aru, T + 4_000_000);
  const play = o.missions.find((x) => x.id === "play3")!;
  assert.equal(play.value, 2);
  await assert.rejects(claimMission(db, who.aru, "play3", T + 4_000_000), is(409));
  await assert.rejects(claimMission(db, who.aru, "win2", T + 4_000_000), is(409));
  const timur = await overview(db, who.timur, T + 4_000_000);
  assert.equal(timur.missions.find((x) => x.id === "play3")?.value, 3);
  const xp0 = (await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, who.timur.id)))[0].xp;
  await claimMission(db, who.timur, "play3", T + 4_000_000);
  const list = await claimMission(db, who.timur, "play3", T + 4_000_000);
  assert.equal(list.find((x) => x.id === "play3")?.claimed, true);
  assert.equal((await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, who.timur.id)))[0].xp, xp0 + 30);
  assert.equal(o.recent[0].opp.length > 0, true);
});

test("күнделікті тапсырма: HiSi AI-ға сұрақ (тек сәтті жауап саналады, XP бір рет)", async () => {
  const at = T + 4_000_000;
  const ai = (o: { missions: { id: string; value: number; claimed: boolean }[] }) => o.missions.find((x) => x.id === "ai1")!;
  // Бөлімі жабық кезде тапсырмасы да берілмейді, сыйы да алынбайды
  assert.equal(ai(await overview(db, who.dana, at)), undefined); await assert.rejects(claimMission(db, who.dana, "ai1", at));
  await db.insert(s.settings).values({ key: "sections", value: { ...SECTIONS_OFF, ai: true } }).onConflictDoUpdate({ target: s.settings.key, set: { value: { ...SECTIONS_OFF, ai: true } } });
  assert.equal(ai(await overview(db, who.dana, at)).value, 0);
  await assert.rejects(claimMission(db, who.dana, "ai1", at), is(409));
  const [conv] = await db.insert(s.aiConversations).values({ userId: who.dana.id, title: "Тест", updatedAt: new Date(at) }).returning({ id: s.aiConversations.id });
  const msg = (status: string, when: number) => ({ conversationId: conv.id, userId: who.dana.id, role: "assistant", text: "…", mode: "books", style: "short", status, createdAt: new Date(when) });
  // Бас тарту (тарихқа қатыссыз сұрақ) мен кешегі жауап саналмайды
  await db.insert(s.aiMessages).values([msg("refusal", at), msg("done", at - 86_400_000)]);
  assert.equal(ai(await overview(db, who.dana, at)).value, 0);
  await db.insert(s.aiMessages).values(msg("done", at));
  assert.equal(ai(await overview(db, who.dana, at)).value, 1);
  const xp0 = (await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, who.dana.id)))[0].xp;
  await claimMission(db, who.dana, "ai1", at);
  const list = await claimMission(db, who.dana, "ai1", at);
  assert.equal(list.find((x) => x.id === "ai1")?.claimed, true);
  assert.equal((await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, who.dana.id)))[0].xp, xp0 + 20);
});

test("матчты жою рейтингті қайта есептейді және журналға жазылады", async () => {
  const before = await allTimeRp(db, who.mira.id);
  const [p] = await db.select({ id: s.matchPlayers.matchId }).from(s.matchPlayers).innerJoin(s.matches, eq(s.matches.id, s.matchPlayers.matchId)).where(and(eq(s.matchPlayers.userId, who.mira.id), eq(s.matches.rated, true)));
  await voidMatch(db, who.boss, p.id, "Тексеру: бір сыныптан келісіп ойнаған");
  assert.equal(await allTimeRp(db, who.mira.id), before - 25);
  assert.equal(await allTimeRp(db, who.aru.id), 25);
  await assert.rejects(voidMatch(db, who.boss, p.id, "қайта"), is(409));
  const logs = await db.select().from(s.adminLogs);
  assert.ok(logs.some((l) => l.action === "Матч жойылды" && l.target === p.id));
  await saveRules(db, who.boss, { count: 8, seconds: 20 });
  assert.equal((await db.select().from(s.adminLogs)).length, logs.length + 1);
});

test("апта жабылады: мұрағат, ТОП-10 жүлдесі, хабарлама; қайта жабу ештеңені қайталамайды", async () => {
  const end = weekOf(T).end;
  const before = await db.select().from(s.leaderboardSnapshots);
  assert.equal(before.length, 0);
  const closed = await closePeriods(db, end + 60_000, true);
  assert.ok(closed.includes("w:2026-W51"));
  assert.ok(!closed.includes("m:2026-12"));
  const snap = await db.select().from(s.leaderboardSnapshots).where(eq(s.leaderboardSnapshots.period, "w:2026-W51"));
  assert.ok(snap.length >= 4);
  const rewards = await db.select().from(s.rewards);
  assert.equal(rewards.length, snap.length);
  assert.equal(rewards.find((r) => r.place === 1)?.title, "Апта чемпионы");
  const xp = await db.select({ n: sql<number>`count(*)::int` }).from(s.xpTransactions);
  assert.deepEqual(await closePeriods(db, end + 120_000, true), []);
  assert.equal((await db.select().from(s.rewards)).length, rewards.length);
  assert.deepEqual(await db.select({ n: sql<number>`count(*)::int` }).from(s.xpTransactions), xp);
  const champ = snap.find((x) => x.place === 1)!;
  const note = await listNotifications(db, champ.userId!);
  assert.ok(note.some((n) => n.title === "Апта чемпионы"));
  const f = await fame(db, "week");
  assert.equal(f.period?.id, "w:2026-W51");
  assert.equal(f.top[0].nick, champ.nick);
  // Жаңа апта нөлден басталады, барлық уақыт сақталады
  const fresh = await leaderboard(db, who.aru.id, "week", "all", end + 60_000);
  assert.equal(fresh.period.id, "w:2026-W52");
  assert.equal(fresh.rows.length, 0);
  assert.ok((await leaderboard(db, who.aru.id, "all", "all", end + 60_000)).rows.length >= 4);
});

test("Excel мен CSV экспорты", () => {
  const rows = [["Орын", "Ойыншы"], [1, "=HYPERLINK(1)"], [2, 'Ә"ру;']];
  const c = csv(rows);
  assert.ok(c.startsWith("﻿Орын;Ойыншы"));
  assert.ok(c.includes("'=HYPERLINK(1)"));
  assert.ok(c.includes('"Ә""ру;"'));
  const x = xlsx("Рейтинг", rows);
  assert.deepEqual([...x.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.ok(Buffer.from(x).toString("utf8").includes("Ойыншы"));
});
