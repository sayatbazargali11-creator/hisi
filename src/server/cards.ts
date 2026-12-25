import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, like, lt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  CARD_BOT, CARD_GRACE_MS, CARD_XP, CARD_XP_REASON, type CardBoard, type CardCell, type CardResult, type CardRules, type CardSeat, type CardStage, type CardView,
  DEFAULT_CARD_RULES, FIELDS, GATHER_MS, INTRO_MS, POINTS, ROOM_MAX, type RoundCard, accepted, botAnswers, botVote, cardTitles, checkAnswer, cleanText, dealCards, known, placesOf, stageEnd,
} from "@/lib/cards";
import { BACK_MS, QUEUE_TTL } from "@/lib/duel";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { countOnline } from "./online";
import { dayOf } from "./progress";
import { logAdmin } from "./rating";
import type { Me } from "./users";

type Room = typeof s.cardRooms.$inferSelect;
type Player = typeof s.cardPlayers.$inferSelect;
type Answer = typeof s.cardAnswers.$inferSelect;
type Vote = typeof s.cardVotes.$inferSelect;
type Stage = "write" | "vote" | "show";

/* ───────────── Баптау ───────────── */

export const cardRulesSchema = z.object({ rounds: z.number().int().min(1).max(5), seconds: z.number().int().min(30).max(120), vote: z.number().int().min(20).max(60), letter: z.boolean() });

export async function cardRules(db: Db): Promise<CardRules> {
  const [r] = await db.select().from(s.settings).where(eq(s.settings.key, "cards"));
  const v = cardRulesSchema.safeParse(r?.value);
  return v.success ? v.data : DEFAULT_CARD_RULES;
}

export async function saveCardRules(db: Db, me: Me, x: CardRules) {
  await db.insert(s.settings).values({ key: "cards", value: x }).onConflictDoUpdate({ target: s.settings.key, set: { value: x, updatedAt: new Date() } });
  await logAdmin(db, me.id, "Тарих карточкасының баптауы", "cards", x);
}

/** Бөлме ашатын барлық жол осы құлыппен кезекке тұрады: бір адам екі бөлмеге бір уақытта түспейді. */
const lock = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(771302)`);

export async function liveRoomOf(db: Db, userId: string): Promise<string | null> {
  const [r] = await db.select({ id: s.cardPlayers.roomId }).from(s.cardPlayers).where(and(eq(s.cardPlayers.userId, userId), eq(s.cardPlayers.live, true))).limit(1);
  return r?.id ?? null;
}

async function inDuel(db: Db, userId: string) {
  const [r] = await db.select({ id: s.matchPlayers.matchId }).from(s.matchPlayers).where(and(eq(s.matchPlayers.userId, userId), eq(s.matchPlayers.live, true))).limit(1);
  return !!r;
}

/* ───────────── Бөлме ашу ───────────── */

interface SeatIn { userId: string | null; ip?: string | null }

async function createRoom(tx: Db, kind: Room["kind"], seats: SeatIn[], now: number): Promise<string> {
  const rules = await cardRules(tx);
  const id = randomUUID();
  // Соңғы қосылған адам бөлмені келесі сұрауында біледі, сондықтан таныстыруға сәл артық уақыт беріледі
  const startAt = now + INTRO_MS + 1_500;
  await tx.insert(s.cardRooms).values({ id, kind, rounds: rules.rounds, seconds: rules.seconds, vote: rules.vote, letter: rules.letter, cards: dealCards(id, rules.rounds, rules.letter), startAt, stageAt: startAt });
  for (const [seat, x] of seats.entries()) {
    if (!x.userId) { await tx.insert(s.cardPlayers).values({ roomId: id, seat, bot: true, nick: CARD_BOT, seenAt: now }); continue; }
    const [p] = await tx.select({ nick: s.profiles.nick, region: s.profiles.region, show: s.profiles.showRegion }).from(s.profiles).where(eq(s.profiles.userId, x.userId));
    await tx.insert(s.cardPlayers).values({ roomId: id, seat, userId: x.userId, nick: p?.nick ?? "Ойыншы", region: p?.show ? p.region : null, ip: x.ip ?? null, seenAt: now });
  }
  return id;
}

/* ───────────── Кезек ───────────── */

export type RoomSearch = { roomId: string } | { waiting: true; since: number; found: number; oldest: number; online: number };

/**
 * Іздеу секунд сайын қайталанады. Кезекте бес адам жиналса, бөлме бірден ашылады;
 * екі-төрт адам болса, ең ұзақ күткені 15 секунд күткен соң ашылады.
 */
export async function searchRoom(db: Db, me: Me, ip: string, now = Date.now()): Promise<RoomSearch> {
  const r = await db.transaction(async (tx0): Promise<{ roomId: string } | { waiting: true; since: number; found: number; oldest: number }> => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    const q = s.cardQueue;
    const live = await liveRoomOf(tx, me.id);
    if (live) {
      const st = await sync(tx, live, now, null);
      if (st.room.status === "playing") { await tx.delete(q).where(eq(q.userId, me.id)); return { roomId: live }; }
    }
    if (await inDuel(tx, me.id)) throw new HttpError(409, "Сенің аяқталмаған дуэлің бар. Алдымен соны аяқта.");
    await tx.delete(q).where(lt(q.seenAt, now - QUEUE_TTL));
    const [mine] = await tx.insert(q).values({ userId: me.id, ip, joinedAt: now, seenAt: now }).onConflictDoUpdate({ target: q.userId, set: { seenAt: now, ip } }).returning();
    const all = await tx.select().from(q)
      .where(and(sql`not exists (select 1 from ${s.cardPlayers} p where p.user_id = ${q.userId} and p.live)`, sql`not exists (select 1 from ${s.matchPlayers} p where p.user_id = ${q.userId} and p.live)`))
      .orderBy(asc(q.joinedAt), asc(q.userId)).limit(50);
    const oldest = all[0]?.joinedAt ?? mine.joinedAt;
    if (all.length >= ROOM_MAX || (all.length >= 2 && now - oldest >= GATHER_MS)) {
      const group = all.slice(0, ROOM_MAX);
      await tx.delete(q).where(inArray(q.userId, group.map((x) => x.userId)));
      const roomId = await createRoom(tx, "random", group.map((x) => ({ userId: x.userId, ip: x.ip })), now);
      if (group.some((x) => x.userId === me.id)) return { roomId };
      // Бұл бөлмеге сыймадым: кезекте қаламын
      const rest = all.length - group.length;
      return { waiting: true, since: mine.joinedAt, found: Math.min(rest, ROOM_MAX), oldest: all[ROOM_MAX]?.joinedAt ?? mine.joinedAt };
    }
    return { waiting: true, since: mine.joinedAt, found: Math.min(all.length, ROOM_MAX), oldest };
  });
  return "waiting" in r ? { ...r, online: await countOnline(db, now) } : r;
}

export async function cancelRoomSearch(db: Db, me: Me) {
  await db.delete(s.cardQueue).where(eq(s.cardQueue.userId, me.id));
}

/** Бүркіт-ботпен жаттығу: XP тек бот сөздігіндегі жауаптарға беріледі, жеңіс бонусы жоқ. */
export async function startCardBot(db: Db, me: Me, ip: string, now = Date.now()): Promise<{ roomId: string }> {
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await lock(tx);
    const live = await liveRoomOf(tx, me.id);
    if (live && (await sync(tx, live, now, null)).room.status === "playing") return { roomId: live };
    if (await inDuel(tx, me.id)) throw new HttpError(409, "Сенің аяқталмаған дуэлің бар. Алдымен соны аяқта.");
    await tx.delete(s.cardQueue).where(eq(s.cardQueue.userId, me.id));
    return { roomId: await createRoom(tx, "bot", [{ userId: me.id, ip }, { userId: null }], now) };
  });
}

/* ───────────── Ойынның жүрісі ───────────── */

interface Synced { room: Room; players: Player[]; answers: Answer[]; votes: Vote[] }
type Pending =
  | { kind: "write"; round: number; answers: string[]; ready: boolean }
  | { kind: "vote"; round: number; seat: number; cat: number; ok: boolean | null }
  | { kind: "ready"; round: number; stage: "write" | "vote" };

const readyKey = (stage: Stage, round: number) => `${stage === "write" ? "w" : "v"}${round}`;
const rulesOf = (r: Room): CardRules => ({ rounds: r.rounds, seconds: r.seconds, vote: r.vote, letter: r.letter });
const cardAt = (r: Room, round: number): RoundCard => (r.cards as RoundCard[])[round] ?? { key: null, letter: null, cats: [] };

/** Бәрі «Дайын» басқан сәт (бәрі баспаса, null). Ойыннан шыққандар мен бот күтілмейді. */
function readyAt(players: Player[], stage: Stage, round: number): number | null {
  if (stage === "show") return null;
  const key = readyKey(stage, round);
  const hs = players.filter((p) => !p.bot && p.live);
  if (!hs.length || hs.some((p) => p.ready !== key)) return null;
  return Math.max(...hs.map((p) => p.readyAt ?? 0));
}

/**
 * Бөлмені қазіргі уақытқа жеткізеді: ойыншының белгісі, шығып кеткендер, кезеңдердің ауысуы, боттың жауабы мен дауысы, ұпай.
 * Уақытты тек сервер санайды. pending — ойыншының жаңа әрекеті, ол тиісті кезең ашық тұрғанда ғана қабылданады.
 */
async function sync(tx: Db, id: string, now: number, actorId: string | null, pending?: Pending): Promise<Synced> {
  const [room] = await tx.select().from(s.cardRooms).where(eq(s.cardRooms.id, id)).for("update");
  if (!room) throw new HttpError(404, "Бөлме табылмады.");
  const players = await tx.select().from(s.cardPlayers).where(eq(s.cardPlayers.roomId, id)).orderBy(asc(s.cardPlayers.seat));
  const mine = actorId ? players.find((p) => p.userId === actorId) : undefined;
  if (actorId && !mine) throw new HttpError(403, "Бұл бөлмеде сен жоқсың.");
  const answers = await tx.select().from(s.cardAnswers).where(eq(s.cardAnswers.roomId, id));
  const votes = await tx.select().from(s.cardVotes).where(eq(s.cardVotes.roomId, id));
  const out: Synced = { room, players, answers, votes };
  if (room.status !== "playing") return out;

  const setP = async (p: Player, x: Partial<Player>) => { Object.assign(p, x); await tx.update(s.cardPlayers).set(x).where(and(eq(s.cardPlayers.roomId, id), eq(s.cardPlayers.seat, p.seat))); };
  if (mine) await setP(mine, { seenAt: now });

  // Байланысы 15 секундтан көп үзілген адам ойыннан шықты деп саналады
  if (now > room.startAt) for (const p of players) if (!p.bot && p.live && p.seenAt < now - BACK_MS) await setP(p, { live: false, left: true });
  const stop = await departures(tx, out, now);
  if (stop) return stop;

  const rules = rulesOf(room);
  let st: { round: number; stage: Stage; stageAt: number } = { round: room.round, stage: room.stage as Stage, stageAt: room.stageAt };
  let done = false;

  const putAnswer = async (seat: number, round: number, cat: number, raw: string) => {
    const card = cardAt(room, round);
    const text = cleanText(raw);
    const status = checkAnswer(text, card.key);
    const row = { roomId: id, round, seat, cat, text, status, known: status === "ok" && known(card.cats[cat], text) };
    await tx.insert(s.cardAnswers).values(row).onConflictDoUpdate({ target: [s.cardAnswers.roomId, s.cardAnswers.round, s.cardAnswers.seat, s.cardAnswers.cat], set: { text, status, known: row.known } });
    const old = answers.find((a) => a.round === round && a.seat === seat && a.cat === cat);
    if (old) Object.assign(old, row); else answers.push({ ...row, yes: null, no: null, accepted: null });
  };
  const okIn = (round: number) => answers.filter((a) => a.round === round && a.status === "ok");
  // Дауыс керек пе: басқа біреудің жауабына дауыс бере алатын тірі адам бар ма
  const needVote = (round: number) => okIn(round).some((a) => players.some((p) => !p.bot && p.live && p.seat !== a.seat));

  const closeWrite = async (round: number) => {
    for (const b of players.filter((p) => p.bot)) {
      if (answers.some((a) => a.round === round && a.seat === b.seat)) continue;
      const list = botAnswers(room.id, round, cardAt(room, round));
      for (let c = 0; c < list.length; c++) await putAnswer(b.seat, round, c, list[c]);
    }
  };
  const closeVote = async (round: number) => {
    const card = cardAt(room, round);
    for (const b of players.filter((p) => p.bot)) {
      for (const a of okIn(round)) {
        if (a.seat === b.seat || votes.some((v) => v.round === round && v.seat === a.seat && v.cat === a.cat && v.voter === b.seat)) continue;
        const ok = botVote(card.cats[a.cat], a.text);
        if (ok === null) continue;
        const v = { roomId: id, round, seat: a.seat, cat: a.cat, voter: b.seat, ok };
        await tx.insert(s.cardVotes).values(v).onConflictDoNothing();
        votes.push(v);
      }
    }
    const gained = new Map<number, number>();
    for (const a of answers.filter((x) => x.round === round)) {
      if (a.accepted !== null) continue;
      let yes = 0, no = 0;
      for (const v of votes) if (v.round === round && v.seat === a.seat && v.cat === a.cat && v.voter !== a.seat) { if (v.ok) yes++; else no++; }
      const acc = a.status === "ok" && accepted(yes, no);
      Object.assign(a, { yes: a.status === "ok" ? yes : null, no: a.status === "ok" ? no : null, accepted: acc });
      await tx.update(s.cardAnswers).set({ yes: a.yes, no: a.no, accepted: acc }).where(and(eq(s.cardAnswers.roomId, id), eq(s.cardAnswers.round, round), eq(s.cardAnswers.seat, a.seat), eq(s.cardAnswers.cat, a.cat)));
      if (acc) gained.set(a.seat, (gained.get(a.seat) ?? 0) + 1);
    }
    for (const [seat, n] of gained) { const p = players.find((x) => x.seat === seat)!; await setP(p, { score: p.score + n * POINTS, accepted: p.accepted + n }); }
  };

  const run = async (until: number) => {
    for (let guard = 0; guard < 4 * room.rounds + 4 && !done; guard++) {
      const end = stageEnd(st.stage, st.stageAt, rules, readyAt(players, st.stage, st.round));
      if (until < end) break;
      if (st.stage === "write") {
        await closeWrite(st.round);
        if (needVote(st.round)) st = { round: st.round, stage: "vote", stageAt: end };
        else { await closeVote(st.round); st = { round: st.round, stage: "show", stageAt: end }; }
      } else if (st.stage === "vote") {
        await closeVote(st.round);
        st = { round: st.round, stage: "show", stageAt: end };
      } else if (st.round + 1 >= room.rounds) { done = true; st = { ...st, stageAt: end }; }
      else st = { round: st.round + 1, stage: "write", stageAt: end };
    }
  };

  await run(now - CARD_GRACE_MS);
  if (pending && mine?.live) {
    const card = cardAt(room, st.round);
    const limit = (stage: Stage) => st.stageAt + (stage === "write" ? room.seconds : room.vote) * 1000 + CARD_GRACE_MS;
    const open = (stage: Stage) => !done && st.stage === stage && pending.round === st.round && now >= room.startAt && now <= limit(stage) && mine.ready !== readyKey(stage, st.round);
    if (pending.kind === "write" && open("write")) {
      for (let c = 0; c < Math.min(FIELDS, card.cats.length); c++) await putAnswer(mine.seat, st.round, c, pending.answers[c] ?? "");
      if (pending.ready) await setP(mine, { ready: readyKey("write", st.round), readyAt: Math.min(now, st.stageAt + room.seconds * 1000) });
    } else if (pending.kind === "vote" && open("vote")) {
      const a = answers.find((x) => x.round === st.round && x.seat === pending.seat && x.cat === pending.cat);
      if (!a || a.status !== "ok" || a.seat === mine.seat) throw new HttpError(400, "Бұл жауапқа дауыс беруге болмайды.");
      const where = and(eq(s.cardVotes.roomId, id), eq(s.cardVotes.round, st.round), eq(s.cardVotes.seat, a.seat), eq(s.cardVotes.cat, a.cat), eq(s.cardVotes.voter, mine.seat));
      const i = votes.findIndex((v) => v.round === st.round && v.seat === a.seat && v.cat === a.cat && v.voter === mine.seat);
      if (i >= 0) votes.splice(i, 1);
      await tx.delete(s.cardVotes).where(where);
      if (pending.ok !== null) { const v = { roomId: id, round: st.round, seat: a.seat, cat: a.cat, voter: mine.seat, ok: pending.ok }; await tx.insert(s.cardVotes).values(v); votes.push(v); }
    } else if (pending.kind === "ready" && open(pending.stage)) {
      await setP(mine, { ready: readyKey(pending.stage, st.round), readyAt: now });
    }
  }
  await run(now);

  if (done) return finish(tx, out, now, "finished", st);
  if (st.round !== room.round || st.stage !== room.stage || st.stageAt !== room.stageAt) {
    await tx.update(s.cardRooms).set({ round: st.round, stage: st.stage, stageAt: st.stageAt }).where(eq(s.cardRooms.id, id));
    Object.assign(room, { round: st.round, stage: st.stage, stageAt: st.stageAt });
  }
  return out;
}

/** Ешкім қалмаса, ойын жойылады; кездейсоқ бөлмеде бір-ақ адам қалса, ол жеңеді. */
async function departures(tx: Db, st: Synced, now: number): Promise<Synced | null> {
  const humans = st.players.filter((p) => !p.bot);
  const live = humans.filter((p) => p.live);
  if (!live.length) {
    await tx.update(s.cardRooms).set({ status: "void", endedAt: now, endReason: "abandoned" }).where(eq(s.cardRooms.id, st.room.id));
    await tx.update(s.cardPlayers).set({ live: false }).where(eq(s.cardPlayers.roomId, st.room.id));
    Object.assign(st.room, { status: "void", endedAt: now, endReason: "abandoned" });
    for (const p of st.players) p.live = false;
    return st;
  }
  if (st.room.kind === "random" && humans.length >= 2 && live.length === 1) return finish(tx, st, now, "left", { round: st.room.round, stage: st.room.stage as Stage, stageAt: st.room.stageAt });
  return null;
}

async function finish(tx: Db, st: Synced, now: number, reason: "finished" | "left", at: { round: number; stage: Stage; stageAt: number }): Promise<Synced> {
  const places = placesOf(st.players.map((p) => ({ seat: p.seat, score: p.score, left: p.left })));
  for (const p of st.players) {
    const x = places.find((y) => y.seat === p.seat)!;
    const set = { place: x.place, result: x.result as CardResult, live: false };
    Object.assign(p, set);
    await tx.update(s.cardPlayers).set(set).where(and(eq(s.cardPlayers.roomId, st.room.id), eq(s.cardPlayers.seat, p.seat)));
  }
  const end = { status: "done" as const, round: at.round, stage: at.stage, stageAt: at.stageAt, endedAt: now, endReason: reason };
  await tx.update(s.cardRooms).set(end).where(eq(s.cardRooms.id, st.room.id));
  Object.assign(st.room, end);
  return st;
}

/** Ойын біткен соң XP жазылады: қабылданған әр жауапқа және жеңіске. Бір күндік шектен аспайды. Қайталанса да бір-ақ рет. */
export async function saveCardXp(db: Db, id: string, now = Date.now()) {
  const [room] = await db.select().from(s.cardRooms).where(eq(s.cardRooms.id, id));
  if (!room || room.status !== "done") return;
  const list = await db.select().from(s.cardPlayers).where(and(eq(s.cardPlayers.roomId, id), eq(s.cardPlayers.xpSaved, false), eq(s.cardPlayers.bot, false)));
  if (!list.length) return;
  const answers = await db.select().from(s.cardAnswers).where(and(eq(s.cardAnswers.roomId, id), eq(s.cardAnswers.accepted, true)));
  const day = dayOf(now);
  for (const p of list) {
    if (!p.userId) continue;
    const good = answers.filter((a) => a.seat === p.seat && (room.kind !== "bot" || a.known)).length;
    const bonus = room.kind === "bot" || p.left ? 0 : p.result === "win" ? CARD_XP.win : p.result === "draw" ? CARD_XP.draw : 0;
    const want = p.left ? 0 : good * CARD_XP.answer + bonus;
    await db.transaction(async (tx0) => {
      const tx = tx0 as unknown as Db;
      const [claim] = await tx.update(s.cardPlayers).set({ xpSaved: true }).where(and(eq(s.cardPlayers.roomId, id), eq(s.cardPlayers.seat, p.seat), eq(s.cardPlayers.xpSaved, false))).returning({ seat: s.cardPlayers.seat });
      if (!claim) return;
      await tx.select({ id: s.profiles.userId }).from(s.profiles).where(eq(s.profiles.userId, p.userId!)).for("update");
      const [got] = await tx.select({ n: sql<number>`coalesce(sum(${s.xpTransactions.amount}), 0)::int` }).from(s.xpTransactions)
        .where(and(eq(s.xpTransactions.userId, p.userId!), eq(s.xpTransactions.day, day), like(s.xpTransactions.reason, `${CARD_XP_REASON}%`)));
      const amount = Math.max(0, Math.min(want, CARD_XP.day - Number(got?.n ?? 0)));
      await tx.update(s.cardPlayers).set({ xp: amount }).where(and(eq(s.cardPlayers.roomId, id), eq(s.cardPlayers.seat, p.seat)));
      if (!amount) return;
      await tx.insert(s.xpTransactions).values({ userId: p.userId!, sessionId: null, day, amount, reason: `${CARD_XP_REASON}: ${p.result === "win" ? "жеңіс" : p.result === "draw" ? "тең ойын" : "қатысу"}` });
      await tx.update(s.profiles).set({ xp: sql`${s.profiles.xp} + ${amount}`, updatedAt: new Date(now) }).where(eq(s.profiles.userId, p.userId!));
    });
  }
}

/* ───────────── Ойыншыға көрінетін күй ───────────── */

function boardOf(st: Synced, round: number, me: number, tally: boolean): CardBoard {
  const card = cardAt(st.room, round);
  const rows: CardCell[][] = card.cats.map((_, cat) => st.players.map((p) => {
    const a = st.answers.find((x) => x.round === round && x.seat === p.seat && x.cat === cat);
    const v = st.votes.find((x) => x.round === round && x.seat === p.seat && x.cat === cat && x.voter === me);
    const status = a?.status === "ok" || a?.status === "letter" || a?.status === "rude" ? a.status : "empty";
    return {
      seat: p.seat, text: status === "rude" ? "•••" : (a?.text ?? ""), status, mine: p.seat === me, vote: v ? v.ok : null,
      // Басқалардың дауысы мен шешім дауыс біткенде ғана көрінеді
      yes: tally ? (a?.yes ?? null) : null, no: tally ? (a?.no ?? null) : null, accepted: tally ? (a?.accepted ?? false) : null,
    };
  }));
  return { round, letter: card.letter, cats: cardTitles(card.cats).map(({ id, title }) => ({ id, title })), rows };
}

function build(st: Synced, meId: string, now: number): CardView {
  const { room, players, answers } = st;
  const me = players.find((p) => p.userId === meId)!;
  const playing = room.status === "playing";
  const rules = rulesOf(room);
  const stage: CardStage = !playing ? "done" : now < room.startAt ? "intro" : (room.stage as Stage);
  const live = stage === "write" || stage === "vote" || stage === "show";
  const ready = live && stage !== "show" ? readyAt(players, stage, room.round) : null;
  const card = cardAt(room, room.round);
  const seats: CardSeat[] = players.map((p) => ({
    seat: p.seat, nick: p.nick, bot: p.bot, region: p.region, me: p.seat === me.seat,
    score: p.score, accepted: p.accepted, online: p.bot || p.seenAt >= now - 5_000, left: p.left,
    ready: live && stage !== "show" && (p.bot || p.ready === readyKey(stage as Stage, room.round)),
    filled: stage === "write" ? (p.bot ? 0 : answers.filter((a) => a.round === room.round && a.seat === p.seat && a.status !== "empty").length) : 0,
    place: p.place, result: (p.result as CardResult | null) ?? null, xp: p.xp,
  }));
  return {
    id: room.id, kind: room.kind, status: room.status, now, startAt: room.startAt, rules,
    round: room.round, stage, stageAt: stage === "intro" ? room.createdAt.getTime() : room.stageAt,
    endsAt: live ? stageEnd(stage as Stage, room.stageAt, rules, ready) : stage === "intro" ? room.startAt : null,
    // Әріп пен санаттар жазу басталғанда ғана ашылады
    card: stage === "intro" || !card.cats.length ? null : { key: card.key, letter: card.letter, cats: cardTitles(card.cats) },
    seats, me: me.seat,
    mine: card.cats.map((_, c) => answers.find((a) => a.round === room.round && a.seat === me.seat && a.cat === c)?.text ?? ""),
    board: stage === "vote" || stage === "show" ? boardOf(st, room.round, me.seat, stage === "show") : null,
    review: playing ? null : Array.from({ length: Math.min(room.rounds, room.round + 1) }, (_, r) => boardOf(st, r, me.seat, true)),
    voided: room.status === "void" ? "Ойыншылар ойыннан шығып кетті, ойын есепке алынбады." : null,
    reason: room.endReason,
  };
}

export async function viewRoom(db: Db, me: Me, id: string, now = Date.now()): Promise<CardView> {
  const st = await db.transaction((tx) => sync(tx as unknown as Db, id, now, me.id));
  if (st.room.status === "done" && st.players.some((p) => !p.bot && !p.xpSaved)) {
    await saveCardXp(db, id, now);
    st.players = await db.select().from(s.cardPlayers).where(eq(s.cardPlayers.roomId, id)).orderBy(asc(s.cardPlayers.seat));
  }
  return build(st, me.id, now);
}

export const roomActSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("write"), round: z.number().int().min(0).max(9), answers: z.array(z.string().max(80)).max(FIELDS), ready: z.boolean().optional() }),
  z.object({ action: z.literal("vote"), round: z.number().int().min(0).max(9), seat: z.number().int().min(0).max(ROOM_MAX - 1), cat: z.number().int().min(0).max(FIELDS - 1), ok: z.boolean().nullable() }),
  z.object({ action: z.literal("ready"), round: z.number().int().min(0).max(9), stage: z.enum(["write", "vote"]) }),
  z.object({ action: z.literal("leave") }),
]);

export async function actRoom(db: Db, me: Me, id: string, x: z.infer<typeof roomActSchema>, now = Date.now()): Promise<CardView> {
  if (x.action === "leave") {
    await db.transaction(async (tx0) => {
      const tx = tx0 as unknown as Db;
      const st = await sync(tx, id, now, me.id);
      if (st.room.status !== "playing") return;
      const p = st.players.find((y) => y.userId === me.id)!;
      p.live = false; p.left = true;
      await tx.update(s.cardPlayers).set({ live: false, left: true }).where(and(eq(s.cardPlayers.roomId, id), eq(s.cardPlayers.seat, p.seat)));
      await departures(tx, st, now);
    });
    return viewRoom(db, me, id, now);
  }
  const pending: Pending = x.action === "write" ? { kind: "write", round: x.round, answers: x.answers, ready: !!x.ready }
    : x.action === "vote" ? { kind: "vote", round: x.round, seat: x.seat, cat: x.cat, ok: x.ok }
    : { kind: "ready", round: x.round, stage: x.stage };
  const st = await db.transaction((tx) => sync(tx as unknown as Db, id, now, me.id, pending));
  if (st.room.status === "done") { await saveCardXp(db, id, now); st.players = await db.select().from(s.cardPlayers).where(eq(s.cardPlayers.roomId, id)).orderBy(asc(s.cardPlayers.seat)); }
  return build(st, me.id, now);
}
