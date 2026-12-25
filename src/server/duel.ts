import "server-only";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Content } from "@/content/types";
import {
  BACK_MS, BOT_NAME, type Clock, DEFAULT_RULES, type DuelRules, GRACE_MS, KZ_OFFSET, MISSIONS, type MissionId, PAIR_LIMIT, type Phase, QUEUE_TTL, RP, type Result,
  type Card, type DuelView, type Side, VS_MS, XP_RESULT, advance, botMove, cleanCode, inviteCode, kzDay, leagueOf, optionOrder, phaseOf, points, resultOf, rpRange, weekOf,
} from "@/lib/duel";
import { levelOf, pick, rng } from "@/lib/engine";
import { loadLive } from "./content";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { countOnline } from "./online";
import { cardRules } from "./cards";
import { dayOf, saveRun } from "./progress";
import { allTimeRp, applyRating, closePeriods, ensurePeriods, logAdmin, placeOf, rebuildRatings } from "./rating";
import { readSections } from "./settings";
import { type Me, trace } from "./users";

type Match = typeof s.matches.$inferSelect;
type Player = typeof s.matchPlayers.$inferSelect;
type Ans = typeof s.matchAnswers.$inferSelect;
type Kind = Match["kind"];

const DAY = 86_400_000;

/* ───────────── Баптау ───────────── */

export const rulesSchema = z.object({ count: z.number().int().min(5).max(20), seconds: z.number().int().min(10).max(30) });

export async function duelRules(db: Db): Promise<DuelRules> {
  const [r] = await db.select().from(s.settings).where(eq(s.settings.key, "duel"));
  const v = rulesSchema.safeParse(r?.value);
  return v.success ? v.data : DEFAULT_RULES;
}

export async function saveRules(db: Db, me: Me, x: DuelRules) {
  await db.insert(s.settings).values({ key: "duel", value: x }).onConflictDoUpdate({ target: s.settings.key, set: { value: x, updatedAt: new Date() } });
  await logAdmin(db, me.id, "Дуэль баптауы", "duel", x);
}

/** IP ашық сақталмайды: күн сайын ауысатын із қана жазылады. Бір желідегі екі аккаунт рейтинг үшін бір-бірімен ойнай алмайды. */
export const duelIp = (h: Headers, now = Date.now()) => trace(`duel|${kzDay(now)}|${h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local"}`);

/** Ойын нәтижесі қайталанса да бір рет есептелуі үшін матч пен орыннан шығатын тұрақты uuid. */
function uuidFrom(x: string) {
  const h = createHash("sha256").update(x).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Матч ашатын барлық жол осы құлыппен кезекке тұрады: бір адам екі матчқа бір уақытта түсіп кетпейді. */
const lock = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(771301)`);

/** Карточка ойынында отырған адам дуэльге кіре алмайды: бір адам бір уақытта бір ойында. */
async function inCards(db: Db, userId: string) {
  const [r] = await db.select({ id: s.cardPlayers.roomId }).from(s.cardPlayers).where(and(eq(s.cardPlayers.userId, userId), eq(s.cardPlayers.live, true))).limit(1);
  return r?.id ?? null;
}

async function liveMatchOf(db: Db, userId: string): Promise<string | null> {
  const [r] = await db.select({ id: s.matchPlayers.matchId }).from(s.matchPlayers).where(and(eq(s.matchPlayers.userId, userId), eq(s.matchPlayers.live, true))).limit(1);
  return r?.id ?? null;
}

/** Соңғы тәулікте осы екеуі ойнаған рейтингтік матч саны. */
async function pairCount(db: Db, a: string, b: string, now: number): Promise<number> {
  const r = (await db.execute(sql`select count(*)::int as n from ${s.matches} m join ${s.matchPlayers} x on x.match_id = m.id and x.user_id = ${a} join ${s.matchPlayers} y on y.match_id = m.id and y.user_id = ${b} where m.rated and m.created_at > ${new Date(now - DAY)}`)) as unknown as { rows: { n: number }[] };
  return Number(r.rows[0]?.n ?? 0);
}

/* ───────────── Матч ашу ───────────── */

/** Дуэльге тек төрт нұсқалы тест сұрақтары алынады: 15 секундта оқып үлгеретін. */
function pickQuestions(c: Content, seed: string, n: number) {
  const pool = c.questions.filter((q) => q.kind === "mcq" && q.options.length === 4 && q.answer >= 0 && q.answer < 4).sort((a, b) => (a.id < b.id ? -1 : 1));
  return pick(pool, n, rng(`duel${seed}`));
}

interface SeatIn { userId: string | null; ip?: string | null }

async function createMatch(tx: Db, c: Content, kind: Kind, seats: [SeatIn, SeatIn], rated: boolean, now: number): Promise<string> {
  const rules = await duelRules(tx);
  for (const x of seats) if (x.userId && ((await liveMatchOf(tx, x.userId)) || (await inCards(tx, x.userId)))) throw new HttpError(409, "Ойыншылардың бірі басқа матчта ойнап жатыр.");
  const id = randomUUID();
  const qs = pickQuestions(c, id, rules.count);
  if (qs.length < 5) throw new HttpError(503, "Дуэльге сұрақ жеткіліксіз. Әкімші сұрақ қосуы керек.");
  // Екінші ойыншы матчты келесі сұрауында біледі, сондықтан VS экранына сәл артық уақыт беріледі
  const startAt = now + VS_MS + 1_500;
  await tx.insert(s.matches).values({ id, kind, rated, count: qs.length, seconds: rules.seconds, seed: id, startAt, openAt: startAt });
  for (const [seat, x] of seats.entries()) {
    if (!x.userId) { await tx.insert(s.matchPlayers).values({ matchId: id, seat, bot: true, nick: BOT_NAME, seenAt: now }); continue; }
    const [p] = await tx.select({ nick: s.profiles.nick, region: s.profiles.region, show: s.profiles.showRegion }).from(s.profiles).where(eq(s.profiles.userId, x.userId));
    await tx.insert(s.matchPlayers).values({ matchId: id, seat, userId: x.userId, nick: p?.nick ?? "Ойыншы", region: p?.show ? p.region : null, rp: await allTimeRp(tx, x.userId), ip: x.ip ?? null, seenAt: now });
  }
  await tx.insert(s.matchQuestions).values(qs.map((q, n) => {
    const order = optionOrder(id, n, 4);
    return { matchId: id, n, questionId: q.id, q: q.q, options: order.map((i) => q.options[i]), right: order.indexOf(q.answer), explain: q.explain, verified: !!q.verified };
  }));
  return id;
}

/* ───────────── Кездейсоқ қарсылас ───────────── */

export type SearchState = { matchId: string } | { waiting: true; since: number; online: number };

/**
 * Іздеу: адам кезекке тұрады да, лайық қарсылас бар болса, екеуі бірден матчқа қосылады.
 * Бұл сұрау секунд сайын қайталанады, сол арқылы сервер адамның әлі күтіп тұрғанын біледі.
 */
export async function search(db: Db, me: Me, ip: string, now = Date.now()): Promise<SearchState> {
  const c = await loadLive(db);
  const r = await db.transaction(async (tx0): Promise<{ matchId: string } | { waiting: true; since: number }> => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    const q = s.matchmakingQueue;
    const live = await liveMatchOf(tx, me.id);
    if (live) {
      const st = await sync(tx, live, now, null);
      if (st.m.status === "playing") { await tx.delete(q).where(eq(q.userId, me.id)); return { matchId: live }; }
    }
    if (await inCards(tx, me.id)) throw new HttpError(409, "Сенің аяқталмаған карточка ойының бар. Алдымен соны аяқта.");
    const rp = await allTimeRp(tx, me.id);
    await tx.delete(q).where(lt(q.seenAt, now - QUEUE_TTL));
    const [mine] = await tx.insert(q).values({ userId: me.id, rp, ip, joinedAt: now, seenAt: now }).onConflictDoUpdate({ target: q.userId, set: { seenAt: now, rp, ip } }).returning();
    const others = await tx.select().from(q).where(and(ne(q.userId, me.id), sql`not exists (select 1 from ${s.matchPlayers} p where p.user_id = ${q.userId} and p.live)`, sql`not exists (select 1 from ${s.cardPlayers} c where c.user_id = ${q.userId} and c.live)`)).orderBy(asc(q.joinedAt)).limit(200);
    const fits = others.filter((o) => Math.abs(o.rp - rp) <= Math.max(rpRange(now - mine.joinedAt), rpRange(now - o.joinedAt)));
    // Бір желідегі адамдар тек басқа қарсылас болмағанда ғана қосылады, ондай матч рейтингке есептелмейді
    const pickOne = fits.find((o) => o.ip !== ip) ?? fits[0];
    if (!pickOne) return { waiting: true, since: mine.joinedAt };
    await tx.delete(q).where(inArray(q.userId, [me.id, pickOne.userId]));
    const rated = pickOne.ip !== ip && (await pairCount(tx, me.id, pickOne.userId, now)) < PAIR_LIMIT;
    return { matchId: await createMatch(tx, c, "ranked", [{ userId: pickOne.userId, ip: pickOne.ip }, { userId: me.id, ip }], rated, now) };
  });
  return "waiting" in r ? { ...r, online: await countOnline(db, now) } : r;
}

/** «Іздеуді тоқтату»: адам кезектен бірден шығады. */
export async function cancelSearch(db: Db, me: Me) {
  await db.delete(s.matchmakingQueue).where(eq(s.matchmakingQueue.userId, me.id));
}

/** Бот: рейтингке әсер етпейтін жаттығу матчы. Ашық матч болса, соған оралады. */
export async function startBot(db: Db, me: Me, ip: string, now = Date.now()): Promise<{ matchId: string }> {
  const c = await loadLive(db);
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    const live = await liveMatchOf(tx, me.id);
    if (live && (await sync(tx, live, now, null)).m.status === "playing") return { matchId: live };
    await tx.delete(s.matchmakingQueue).where(eq(s.matchmakingQueue.userId, me.id));
    return { matchId: await createMatch(tx, c, "bot", [{ userId: me.id, ip }, { userId: null }], false, now) };
  });
}

/* ───────────── Досқа шақыру ───────────── */

const INVITE_TTL = 10 * 60_000;
const REMATCH_TTL = 60_000;

export async function createInvite(db: Db, me: Me, now = Date.now()): Promise<{ code: string; expiresAt: number }> {
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    if (await liveMatchOf(tx, me.id)) throw new HttpError(409, "Алдымен ағымдағы матчты аяқта.");
    await tx.delete(s.duelInvites).where(and(eq(s.duelInvites.hostId, me.id), isNull(s.duelInvites.guestId), isNull(s.duelInvites.matchId)));
    await tx.delete(s.duelInvites).where(lt(s.duelInvites.expiresAt, now - DAY));
    for (let i = 0; i < 6; i++) {
      const code = inviteCode(() => randomInt(1 << 30) / (1 << 30));
      const [r] = await tx.insert(s.duelInvites).values({ code, hostId: me.id, kind: "friend", createdAt: now, expiresAt: now + INVITE_TTL }).onConflictDoNothing().returning();
      if (r) return { code, expiresAt: r.expiresAt };
    }
    throw new HttpError(503, "Код жасалмады. Қайталап көр.");
  });
}

/** Шақыру иесі досы қосылғанын осыдан біледі. */
export async function inviteState(db: Db, me: Me, code: string, now = Date.now()) {
  const [r] = await db.select().from(s.duelInvites).where(and(eq(s.duelInvites.code, cleanCode(code)), eq(s.duelInvites.hostId, me.id)));
  if (!r) throw new HttpError(404, "Шақыру табылмады.");
  return { matchId: r.matchId, expired: !r.matchId && r.expiresAt < now };
}

export async function cancelInvite(db: Db, me: Me, code: string) {
  await db.delete(s.duelInvites).where(and(eq(s.duelInvites.code, cleanCode(code)), eq(s.duelInvites.hostId, me.id), isNull(s.duelInvites.matchId)));
}

/** Досының кодымен қосылу. Екеуі бір-біріне дос болып жазылады: «Достарым» рейтингі осыдан. */
export async function joinInvite(db: Db, me: Me, raw: string, ip: string, now = Date.now()): Promise<{ matchId: string }> {
  const c = await loadLive(db);
  const code = cleanCode(raw);
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    const [inv] = await tx.select().from(s.duelInvites).where(eq(s.duelInvites.code, code)).for("update");
    if (!inv || inv.guestId || inv.matchId || inv.expiresAt < now) throw new HttpError(404, "Код табылмады не оның мерзімі өтті.");
    if (inv.hostId === me.id) throw new HttpError(400, "Бұл — өз кодың. Оны досыңа жібер.");
    const id = await createMatch(tx, c, "friend", [{ userId: inv.hostId }, { userId: me.id, ip }], false, now);
    await tx.update(s.duelInvites).set({ matchId: id }).where(eq(s.duelInvites.code, code));
    await tx.insert(s.friendships).values([{ userId: inv.hostId, friendId: me.id }, { userId: me.id, friendId: inv.hostId }]).onConflictDoNothing();
    return { matchId: id };
  });
}

/* ───────────── Матчтың жүрісі ───────────── */

interface Synced { m: Match; players: Player[]; answers: Ans[]; clock: Clock; accepted: boolean }

const clockOf = (m: Match): Clock => ({ q: m.q, openAt: m.openAt, closeAt: m.closeAt, done: m.status !== "playing" });

/**
 * Матчты қазіргі уақытқа жеткізеді: ойыншының белгісі, боттың жауабы, байланыстың үзілуі, сұрақтың жабылуы, матчтың аяқталуы.
 * Уақытты тек сервер санайды. pending — ойыншының жаңа жауабы: ол сұрақ ашық тұрғанда ғана қабылданады.
 */
async function sync(tx: Db, id: string, now: number, actorId: string | null, pending?: { n: number; choice: number }): Promise<Synced> {
  const [m] = await tx.select().from(s.matches).where(eq(s.matches.id, id)).for("update");
  if (!m) throw new HttpError(404, "Матч табылмады.");
  const players = await tx.select().from(s.matchPlayers).where(eq(s.matchPlayers.matchId, id)).orderBy(asc(s.matchPlayers.seat));
  const mine = actorId ? players.find((p) => p.userId === actorId) : undefined;
  if (actorId && !mine) throw new HttpError(403, "Бұл матчқа сен қатыспайсың.");
  const answers = await tx.select().from(s.matchAnswers).where(eq(s.matchAnswers.matchId, id));
  if (m.status !== "playing") return { m, players, answers, clock: clockOf(m), accepted: false };

  if (mine) { await tx.update(s.matchPlayers).set({ seenAt: now }).where(and(eq(s.matchPlayers.matchId, id), eq(s.matchPlayers.seat, mine.seat))); mine.seenAt = now; }

  // Байланысы 15 секундтан көп үзілген адам ойыннан шықты деп саналады
  const humans = players.filter((p) => !p.bot);
  if (humans.length === 2 && now > m.startAt) {
    const gone = humans.filter((p) => p.seenAt < now - BACK_MS);
    if (gone.length === 2) return finish(tx, m, players, answers, now, { abandon: true });
    if (gone.length === 1) return finish(tx, m, players, answers, now, { leaver: gone[0].seat });
  }

  const rules = { count: m.count, seconds: m.seconds };
  const bot = players.find((p) => p.bot);
  const rights = bot ? (await tx.select({ n: s.matchQuestions.n, right: s.matchQuestions.right }).from(s.matchQuestions).where(eq(s.matchQuestions.matchId, id))).sort((a, b) => a.n - b.n).map((x) => x.right) : [];
  const timeOf = (q: number) => players.map((p) => answers.find((a) => a.seat === p.seat && a.n === q)?.at ?? null);
  let clock = clockOf(m);

  const record = async (p: Player, n: number, choice: number, at: number, right: number) => {
    const spent = at - clock.openAt;
    const ok = choice === right;
    const pts = points(ok, spent, m.seconds);
    const a = { matchId: id, seat: p.seat, n, choice, at, ms: Math.max(0, spent), ok, points: pts };
    await tx.insert(s.matchAnswers).values(a);
    answers.push(a);
    p.score += pts; p.answered += 1; if (ok) { p.correct += 1; p.correctMs += a.ms; }
    await tx.update(s.matchPlayers).set({ score: p.score, answered: p.answered, correct: p.correct, correctMs: p.correctMs }).where(and(eq(s.matchPlayers.matchId, id), eq(s.matchPlayers.seat, p.seat)));
  };
  const botTurn = async (until: number) => {
    if (!bot || clock.done || clock.closeAt !== null || answers.some((a) => a.seat === bot.seat && a.n === clock.q)) return;
    const mv = botMove(m.seed, clock.q, m.seconds, rights[clock.q] ?? 0);
    if (clock.openAt + mv.at <= until) await record(bot, clock.q, mv.choice, clock.openAt + mv.at, rights[clock.q] ?? 0);
  };
  const run = async (until: number) => {
    for (let guard = 0; guard < 4 * m.count + 4; guard++) {
      await botTurn(until);
      const next = advance(clock, rules, timeOf, until, 1);
      if (next.q === clock.q && next.closeAt === clock.closeAt && next.done === clock.done) break;
      clock = next;
    }
  };

  await run(now - GRACE_MS);
  let accepted = false;
  if (pending && mine) {
    const deadline = clock.openAt + m.seconds * 1000;
    const open = !clock.done && clock.closeAt === null && pending.n === clock.q && now >= clock.openAt && now <= deadline + GRACE_MS;
    if (open && !answers.some((a) => a.seat === mine.seat && a.n === clock.q)) {
      const [qr] = await tx.select({ right: s.matchQuestions.right, size: sql<number>`cardinality(${s.matchQuestions.options})` }).from(s.matchQuestions).where(and(eq(s.matchQuestions.matchId, id), eq(s.matchQuestions.n, clock.q)));
      if (qr && pending.choice >= 0 && pending.choice < qr.size) { await record(mine, clock.q, pending.choice, Math.min(now, deadline), qr.right); accepted = true; }
    }
  }
  await run(now);

  if (clock.done) return finish(tx, m, players, answers, now, {}, clock);
  if (clock.q !== m.q || clock.openAt !== m.openAt || clock.closeAt !== m.closeAt) await tx.update(s.matches).set({ q: clock.q, openAt: clock.openAt, closeAt: clock.closeAt }).where(eq(s.matches.id, id));
  return { m: { ...m, q: clock.q, openAt: clock.openAt, closeAt: clock.closeAt }, players, answers, clock, accepted };
}

/** Матчты қорытындылайды. Рейтингтік матчта RP үш кезеңге бірдей жазылады. */
async function finish(tx: Db, m: Match, players: Player[], answers: Ans[], now: number, o: { leaver?: number; abandon?: boolean }, clock = clockOf(m)): Promise<Synced> {
  const end = { q: clock.q, openAt: clock.openAt, closeAt: clock.closeAt, endedAt: now };
  if (o.abandon) {
    await tx.update(s.matches).set({ ...end, status: "void", endReason: "abandoned", voidReason: "Екі ойыншы да ойыннан шығып кетті" }).where(eq(s.matches.id, m.id));
    await tx.update(s.matchPlayers).set({ live: false }).where(eq(s.matchPlayers.matchId, m.id));
    return { m: { ...m, ...end, status: "void", endReason: "abandoned" }, players: players.map((p) => ({ ...p, live: false })), answers, clock: { ...clock, done: true }, accepted: false };
  }
  const [a, b] = players;
  const res: [Result, Result] = o.leaver !== undefined ? (o.leaver === 0 ? ["loss", "win"] : ["win", "loss"]) : [resultOf(a.score, b.score), resultOf(b.score, a.score)];
  const week = weekOf(now).id;
  for (const p of players) {
    const result = res[p.seat];
    const left = p.seat === o.leaver;
    const set: Partial<Player> = { result, live: false, left };
    if (m.rated && p.userId) {
      const amount = left ? RP.leave : RP[result];
      const before = await allTimeRp(tx, p.userId);
      set.placeBefore = await placeOf(tx, week, p.userId);
      await tx.insert(s.ratingTransactions).values({ userId: p.userId, matchId: m.id, amount, reason: left ? "leave" : result, at: now }).onConflictDoNothing();
      await applyRating(tx, p.userId, amount, { result, answered: p.answered, correct: p.correct, correctMs: p.correctMs }, now);
      set.rpDelta = (await allTimeRp(tx, p.userId)) - before;
      set.placeAfter = await placeOf(tx, week, p.userId);
    }
    await tx.update(s.matchPlayers).set(set).where(and(eq(s.matchPlayers.matchId, m.id), eq(s.matchPlayers.seat, p.seat)));
    Object.assign(p, set);
  }
  const winnerSeat = res[0] === "win" ? 0 : res[1] === "win" ? 1 : null;
  const endReason = o.leaver !== undefined ? "leave" : "finished";
  await tx.update(s.matches).set({ ...end, status: "done", winnerSeat, endReason }).where(eq(s.matches.id, m.id));
  if (m.rated) await ensurePeriods(tx, now);
  return { m: { ...m, ...end, status: "done", winnerSeat, endReason }, players, answers, clock: { ...clock, done: true }, accepted: false };
}

/** Матч біткен соң: жауаптар оқу жүйесіне (XP, қайталау кезегі, жетістіктер) жазылады, адамға қарсы ойында нәтиже бонусы қосылады. Қайталанса да бір-ақ рет. */
export async function saveDuelXp(db: Db, id: string, now = Date.now()) {
  const [m] = await db.select().from(s.matches).where(eq(s.matches.id, id));
  if (!m || m.status !== "done") return;
  const list = await db.select().from(s.matchPlayers).where(and(eq(s.matchPlayers.matchId, id), eq(s.matchPlayers.xpSaved, false), eq(s.matchPlayers.bot, false)));
  if (!list.length) return;
  const qs = (await db.select().from(s.matchQuestions).where(eq(s.matchQuestions.matchId, id))).sort((a, b) => a.n - b.n);
  for (const p of list) {
    if (!p.userId) continue;
    const mine = await db.select().from(s.matchAnswers).where(and(eq(s.matchAnswers.matchId, id), eq(s.matchAnswers.seat, p.seat)));
    const answers = mine.filter((a) => qs[a.n]).map((a) => ({ t: "q" as const, id: qs[a.n].questionId, v: optionOrder(m.seed, a.n, qs[a.n].options.length)[a.choice] ?? -1 }));
    // Бірде-бір жауап бермесе, бос нәтиже тарихқа жазылмайды
    const session = answers.length ? uuidFrom(`${id}:${p.seat}`) : null;
    if (session) await saveRun(db, p.userId, { id: session, mode: "arena", answers, ms: mine.reduce((n, a) => n + a.ms, 0) }, now);
    const [g] = session ? await db.select({ xp: s.gameSessions.xp }).from(s.gameSessions).where(eq(s.gameSessions.id, session)) : [];
    const bonus = m.kind === "bot" || !p.result ? 0 : XP_RESULT[p.result as Result];
    await db.transaction(async (tx0) => {
      const tx = tx0 as unknown as Db;
      const [claim] = await tx.update(s.matchPlayers).set({ xpSaved: true, xp: (g?.xp ?? 0) + bonus }).where(and(eq(s.matchPlayers.matchId, id), eq(s.matchPlayers.seat, p.seat), eq(s.matchPlayers.xpSaved, false))).returning({ seat: s.matchPlayers.seat });
      if (!claim || !bonus) return;
      await tx.insert(s.xpTransactions).values({ userId: p.userId!, sessionId: session, day: dayOf(now), amount: bonus, reason: p.result === "win" ? "Дуэльдегі жеңіс" : "Дуэльдегі тең ойын" });
      await tx.update(s.profiles).set({ xp: sql`${s.profiles.xp} + ${bonus}`, updatedAt: new Date(now) }).where(eq(s.profiles.userId, p.userId!));
    });
  }
}

/* ───────────── Ойыншыға көрінетін күй ───────────── */


/** Ашық сұрақтың ұпайы сұрақ жабылғанша есепке қосылмайды: әйтпесе қарсыластың дұрыс жауап бергені алдын ала білінеді. */
const side = (p: Player, now: number, open?: { points: number }): Side => ({ nick: p.nick, bot: p.bot, score: p.score - (open?.points ?? 0), answered: p.answered, correct: p.correct - (open && open.points > 0 ? 1 : 0), online: p.bot || p.seenAt >= now - 5_000, left: p.left });

async function cardOf(db: Db, p: Player): Promise<Card> {
  const base = { nick: p.nick, region: p.region, bot: p.bot, rp: p.rp, league: leagueOf(p.rp).name };
  if (!p.userId) return { ...base, level: null, xp: null, winRate: null };
  const [pr] = await db.select({ xp: s.profiles.xp }).from(s.profiles).where(eq(s.profiles.userId, p.userId));
  const [w] = await db.select({ n: count(), won: sql<number>`count(*) filter (where ${s.matchPlayers.result} = 'win')::int` }).from(s.matchPlayers).innerJoin(s.matches, eq(s.matches.id, s.matchPlayers.matchId))
    .where(and(eq(s.matchPlayers.userId, p.userId), eq(s.matches.status, "done"), ne(s.matches.kind, "bot")));
  return { ...base, level: levelOf(pr?.xp ?? 0).n, xp: pr?.xp ?? 0, winRate: w?.n ? Math.round((w.won / w.n) * 100) : null };
}

async function build(db: Db, st: Synced, meId: string, now: number, full: boolean): Promise<DuelView> {
  const { m, players, answers, clock } = st;
  const me = players.find((p) => p.userId === meId)!;
  const opp = players.find((p) => p.seat !== me.seat)!;
  const playing = m.status === "playing";
  const phase: Phase = playing ? phaseOf(m.startAt, clock, now) : "done";
  const at = (seat: number, n: number) => answers.find((a) => a.seat === seat && a.n === n);
  let question: DuelView["question"] = null;
  let reveal: DuelView["reveal"] = null;
  if (playing && phase !== "vs") {
    const [qr] = await db.select().from(s.matchQuestions).where(and(eq(s.matchQuestions.matchId, m.id), eq(s.matchQuestions.n, clock.q)));
    if (qr) {
      question = { n: qr.n, q: qr.q, options: qr.options, verified: qr.verified };
      // Дұрыс жауап сұрақ жабылғаннан кейін ғана жіберіледі
      if (clock.closeAt !== null) { const x = at(me.seat, qr.n), y = at(opp.seat, qr.n); reveal = { right: qr.right, explain: qr.explain, mine: x?.choice ?? null, theirs: y?.choice ?? null, myPoints: x?.points ?? 0, theirPoints: y?.points ?? 0 }; }
    }
  }
  let result: DuelView["result"] = null;
  let rematch: DuelView["rematch"] = null;
  if (!playing) {
    const qs = (await db.select().from(s.matchQuestions).where(eq(s.matchQuestions.matchId, m.id))).sort((a, b) => a.n - b.n);
    const review = qs.filter((q) => q.n <= clock.q).map((q) => { const x = at(me.seat, q.n), y = at(opp.seat, q.n); return { n: q.n, q: q.q, options: q.options, right: q.right, explain: q.explain, verified: q.verified, mine: x?.choice ?? null, theirs: y?.choice ?? null, myPoints: x?.points ?? 0, theirPoints: y?.points ?? 0, myMs: x?.ms ?? null }; });
    result = { result: (me.result as Result | null) ?? null, reason: m.endReason, voided: m.status === "void" ? m.voidReason : null, rpBefore: me.rp, rpDelta: me.rpDelta, xp: me.xp, placeBefore: me.placeBefore, placeAfter: me.placeAfter, review };
    const [inv] = await db.select().from(s.duelInvites).where(eq(s.duelInvites.fromMatch, m.id)).orderBy(desc(s.duelInvites.createdAt)).limit(1);
    if (inv) rematch = { from: inv.hostId === meId ? "me" : "opp", state: inv.matchId ? "started" : inv.declined ? "declined" : inv.expiresAt < now ? "expired" : "waiting", matchId: inv.matchId };
  }
  const mine = playing && question ? at(me.seat, question.n) : undefined;
  const open = playing && phase !== "vs" && clock.closeAt === null ? clock.q : null;
  const hidden = (seat: number) => (open === null ? undefined : at(seat, open));
  return {
    id: m.id, kind: m.kind, rated: m.rated, status: m.status, now, startAt: m.startAt, count: m.count, seconds: m.seconds,
    phase, q: clock.q, openAt: clock.openAt, closeAt: clock.closeAt, me: side(me, now, hidden(me.seat)), opp: side(opp, now, hidden(opp.seat)),
    cards: full ? [await cardOf(db, me), await cardOf(db, opp)] : undefined,
    question, myChoice: mine?.choice ?? null, oppAnswered: !!(question && at(opp.seat, question.n)), reveal, result, rematch,
  };
}

export async function viewMatch(db: Db, me: Me, id: string, full = false, now = Date.now()): Promise<DuelView> {
  const st = await db.transaction((tx) => sync(tx as unknown as Db, id, now, me.id));
  if (st.m.status === "done" && st.players.some((p) => !p.bot && !p.xpSaved)) {
    await saveDuelXp(db, id, now);
    st.players = await db.select().from(s.matchPlayers).where(eq(s.matchPlayers.matchId, id)).orderBy(asc(s.matchPlayers.seat));
  }
  return build(db, st, me.id, now, full);
}

export const actSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("answer"), n: z.number().int().min(0).max(40), choice: z.number().int().min(0).max(9) }),
  z.object({ action: z.literal("leave") }),
  z.object({ action: z.literal("rematch") }),
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("decline") }),
]);

export async function actMatch(db: Db, me: Me, id: string, x: z.infer<typeof actSchema>, ip: string, now = Date.now()): Promise<DuelView> {
  if (x.action === "answer") {
    const st = await db.transaction((tx) => sync(tx as unknown as Db, id, now, me.id, { n: x.n, choice: x.choice }));
    if (st.m.status === "done") await saveDuelXp(db, id, now);
    return build(db, st, me.id, now, false);
  }
  if (x.action === "leave") {
    await db.transaction(async (tx0) => {
      const tx = tx0 as unknown as Db;
      const st = await sync(tx, id, now, me.id);
      if (st.m.status === "playing") await finish(tx, st.m, st.players, st.answers, now, { leaver: st.players.find((p) => p.userId === me.id)!.seat }, st.clock);
    });
    return viewMatch(db, me, id, false, now);
  }
  const c = x.action === "accept" ? await loadLive(db) : null;
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    const [m] = await tx.select().from(s.matches).where(eq(s.matches.id, id));
    const players = await tx.select().from(s.matchPlayers).where(eq(s.matchPlayers.matchId, id));
    const mine = players.find((p) => p.userId === me.id);
    const opp = players.find((p) => p.userId !== me.id);
    if (!m || !mine || !opp) throw new HttpError(404, "Матч табылмады.");
    if (m.status === "playing") throw new HttpError(409, "Матч әлі аяқталған жоқ.");
    if (!opp.userId) throw new HttpError(400, "Ботпен қайта ойнау үшін жаңа жаттығу бастай бер.");
    const [inv] = await tx.select().from(s.duelInvites).where(eq(s.duelInvites.fromMatch, id)).orderBy(desc(s.duelInvites.createdAt)).limit(1).for("update");
    const fresh = inv && !inv.matchId && !inv.declined && inv.expiresAt >= now;
    if (x.action === "decline") { if (fresh && inv.guestId === me.id) await tx.update(s.duelInvites).set({ declined: true }).where(eq(s.duelInvites.code, inv.code)); return; }
    // Қарсылас бұрын ұсынса, «Қайта ойнау» оны қабылдау болып саналады
    if (fresh && inv.guestId === me.id) {
      const rated = m.kind === "ranked" && opp.ip !== mine.ip && (await pairCount(tx, me.id, opp.userId, now)) < PAIR_LIMIT;
      const next = await createMatch(tx, c ?? (await loadLive(db)), m.kind, [{ userId: opp.userId, ip: opp.ip }, { userId: me.id, ip }], rated, now);
      await tx.update(s.duelInvites).set({ matchId: next }).where(eq(s.duelInvites.code, inv.code));
      return;
    }
    if (x.action === "accept") throw new HttpError(409, "Ұсыныстың мерзімі өтті.");
    if (fresh) return;
    await tx.insert(s.duelInvites).values({ code: `R${randomUUID().replace(/-/g, "").slice(0, 15)}`, hostId: me.id, guestId: opp.userId, fromMatch: id, kind: m.kind, createdAt: now, expiresAt: now + REMATCH_TTL });
  });
  return viewMatch(db, me, id, false, now);
}

/* ───────────── Басты бет: менің дуэльдерім ───────────── */

const dayRange = (now: number) => { const start = Date.parse(`${kzDay(now)}T00:00:00Z`) - KZ_OFFSET; return { start, end: start + DAY }; };

async function missionProgress(db: Db, userId: string, now: number) {
  const { start, end } = dayRange(now);
  const [d] = await db.select({ n: count(), won: sql<number>`count(*) filter (where ${s.matchPlayers.result} = 'win')::int` }).from(s.matchPlayers).innerJoin(s.matches, eq(s.matches.id, s.matchPlayers.matchId))
    .where(and(eq(s.matchPlayers.userId, userId), eq(s.matches.status, "done"), gte(s.matches.endedAt, start), lt(s.matches.endedAt, end)));
  const [c] = await db.select({ n: count() }).from(s.attempts).where(and(eq(s.attempts.userId, userId), eq(s.attempts.correct, true), gte(s.attempts.createdAt, new Date(start)), lt(s.attempts.createdAt, new Date(end))));
  // HiSi AI: бүгін сәтті аяқталған жауаптар (бас тарту, тоқтату, қате есептелмейді). Бүгін жаңарған чаттар арқылы іздейміз — индекспен жылдам.
  const [a] = await db.select({ n: count() }).from(s.aiMessages).innerJoin(s.aiConversations, eq(s.aiConversations.id, s.aiMessages.conversationId))
    .where(and(eq(s.aiConversations.userId, userId), gte(s.aiConversations.updatedAt, new Date(start)), eq(s.aiMessages.role, "assistant"), eq(s.aiMessages.status, "done"), gte(s.aiMessages.createdAt, new Date(start)), lt(s.aiMessages.createdAt, new Date(end))));
  const got = await db.select({ mission: s.dailyMissions.mission }).from(s.dailyMissions).where(and(eq(s.dailyMissions.userId, userId), eq(s.dailyMissions.day, kzDay(now))));
  const value = { duels: d?.n ?? 0, wins: d?.won ?? 0, correct: c?.n ?? 0, ai: a?.n ?? 0 };
  // HiSi AI бөлімі жабық болса, оған сұрақ қою тапсырмасы да берілмейді
  const { ai } = await readSections(db);
  return MISSIONS.filter((x) => ai || x.metric !== "ai").map((x) => ({ id: x.id, title: x.title, goal: x.goal, xp: x.xp, value: Math.min(x.goal, value[x.metric]), claimed: got.some((g) => g.mission === x.id) }));
}

export async function claimMission(db: Db, me: Me, id: MissionId, now = Date.now()) {
  const list = await missionProgress(db, me.id, now);
  const x = list.find((m) => m.id === id);
  if (!x) throw new HttpError(404, "Тапсырма табылмады.");
  if (x.value < x.goal) throw new HttpError(409, "Тапсырма әлі орындалған жоқ.");
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [got] = await tx.insert(s.dailyMissions).values({ userId: me.id, day: kzDay(now), mission: id, xp: x.xp }).onConflictDoNothing().returning({ m: s.dailyMissions.mission });
    if (!got) return;
    await tx.insert(s.xpTransactions).values({ userId: me.id, day: dayOf(now), amount: x.xp, reason: `Күнделікті тапсырма: ${x.title}` });
    await tx.update(s.profiles).set({ xp: sql`${s.profiles.xp} + ${x.xp}`, updatedAt: new Date(now) }).where(eq(s.profiles.userId, me.id));
  });
  return missionProgress(db, me.id, now);
}

export async function overview(db: Db, me: Me, now = Date.now()) {
  await closePeriods(db, now);
  const rp = await allTimeRp(db, me.id);
  const [h] = await db.select({ n: count(), won: sql<number>`count(*) filter (where ${s.matchPlayers.result} = 'win')::int` }).from(s.matchPlayers).innerJoin(s.matches, eq(s.matches.id, s.matchPlayers.matchId))
    .where(and(eq(s.matchPlayers.userId, me.id), eq(s.matches.status, "done"), ne(s.matches.kind, "bot")));
  const mine = await db.select({ id: s.matches.id, kind: s.matches.kind, status: s.matches.status, rated: s.matches.rated, endedAt: s.matches.endedAt, seat: s.matchPlayers.seat, score: s.matchPlayers.score, result: s.matchPlayers.result, rpDelta: s.matchPlayers.rpDelta })
    .from(s.matchPlayers).innerJoin(s.matches, eq(s.matches.id, s.matchPlayers.matchId)).where(and(eq(s.matchPlayers.userId, me.id), ne(s.matches.status, "playing"))).orderBy(desc(s.matches.endedAt)).limit(10);
  const opps = mine.length ? await db.select({ matchId: s.matchPlayers.matchId, nick: s.matchPlayers.nick, score: s.matchPlayers.score, bot: s.matchPlayers.bot, userId: s.matchPlayers.userId }).from(s.matchPlayers).where(inArray(s.matchPlayers.matchId, mine.map((x) => x.id))) : [];
  const [pr] = await db.select({ xp: s.profiles.xp, region: s.profiles.region, showRegion: s.profiles.showRegion }).from(s.profiles).where(eq(s.profiles.userId, me.id));
  return {
    active: await liveMatchOf(db, me.id),
    room: await inCards(db, me.id),
    cards: await cardRules(db),
    rp, league: leagueOf(rp), place: await placeOf(db, "all", me.id), weekPlace: await placeOf(db, weekOf(now).id, me.id),
    games: h?.n ?? 0, wins: h?.won ?? 0, winRate: h?.n ? Math.round(((h.won ?? 0) / h.n) * 100) : null, xp: pr?.xp ?? 0,
    recent: mine.map((x) => { const o = opps.find((p) => p.matchId === x.id && p.userId !== me.id); return { id: x.id, kind: x.kind, voided: x.status === "void", rated: x.rated, at: x.endedAt ?? 0, opp: o?.nick ?? "—", bot: !!o?.bot, result: x.result, mine: x.score, theirs: o?.score ?? 0, rpDelta: x.rpDelta }; }),
    missions: await missionProgress(db, me.id, now),
    rules: await duelRules(db),
  };
}

/* ───────────── Әкімші: матчтар тарихы және жою ───────────── */

export async function listMatches(db: Db, q = "") {
  const like = q.trim().slice(0, 40).replace(/[%_\\]/g, "\\$&");
  const rows = await db.select({ id: s.matches.id, kind: s.matches.kind, status: s.matches.status, rated: s.matches.rated, createdAt: s.matches.createdAt, endedAt: s.matches.endedAt, endReason: s.matches.endReason, voidReason: s.matches.voidReason })
    .from(s.matches).where(like ? sql`exists (select 1 from ${s.matchPlayers} p where p.match_id = ${s.matches.id} and p.nick ilike ${`%${like}%`})` : undefined).orderBy(desc(s.matches.createdAt)).limit(200);
  const ps = rows.length ? await db.select({ matchId: s.matchPlayers.matchId, seat: s.matchPlayers.seat, nick: s.matchPlayers.nick, score: s.matchPlayers.score, result: s.matchPlayers.result, rpDelta: s.matchPlayers.rpDelta, bot: s.matchPlayers.bot }).from(s.matchPlayers).where(inArray(s.matchPlayers.matchId, rows.map((r) => r.id))) : [];
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.getTime(), players: ps.filter((p) => p.matchId === r.id).sort((a, b) => a.seat - b.seat) }));
}

/** Матчты жою: RP өзгерісі алынып тасталады, ойыншылардың рейтингі журналдан қайта есептеледі. Жабылған кезеңнің мұрағаты өзгермейді. */
export async function voidMatch(db: Db, me: Me, id: string, reason: string, now = Date.now()) {
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const [m] = await tx.select().from(s.matches).where(eq(s.matches.id, id)).for("update");
    if (!m) throw new HttpError(404, "Матч табылмады.");
    if (m.status === "void") throw new HttpError(409, "Бұл матч бұрын жойылған.");
    await tx.update(s.matches).set({ status: "void", voidReason: reason, voidedBy: me.id, endedAt: m.endedAt ?? now }).where(eq(s.matches.id, id));
    await tx.update(s.matchPlayers).set({ live: false }).where(eq(s.matchPlayers.matchId, id));
    const tx2 = await tx.update(s.ratingTransactions).set({ voided: true }).where(eq(s.ratingTransactions.matchId, id)).returning({ userId: s.ratingTransactions.userId });
    await rebuildRatings(tx, [...new Set(tx2.map((x) => x.userId))]);
    await logAdmin(tx, me.id, "Матч жойылды", id, { reason, rated: m.rated });
  });
}
