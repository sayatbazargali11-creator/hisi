import "server-only";
import { type SQL, and, asc, desc, eq, isNull, lt, lte, sql } from "drizzle-orm";
import { ALL_TIME, type Period, type PeriodKind, applyRp, awardFor, kzDay, monthOf, periodName, periodsAt, weekOf } from "@/lib/duel";
import { type Db, schema as s } from "./db";
import { dayOf } from "./progress";

type Tx = Db;

/* ───────────── Кезеңдер ───────────── */

export const periodFor = (kind: PeriodKind, now: number): Period => (kind === "week" ? weekOf(now) : kind === "month" ? monthOf(now) : ALL_TIME);

/** Ағымдағы апта мен айдың жолы дерекқорда болуы керек: жабу соларды қарайды. */
export async function ensurePeriods(db: Tx, now: number) {
  await db.insert(s.ratingPeriods).values([weekOf(now), monthOf(now)].map((p) => ({ id: p.id, kind: p.kind, startsAt: p.start, endsAt: p.end }))).onConflictDoNothing();
}

/* ───────────── RP есебі ───────────── */

export interface GameStat { result: "win" | "draw" | "loss"; answered: number; correct: number; correctMs: number }

/** Бір матчтың RP-сін үш кезеңге (барлық уақыт, апта, ай) бөлек қосады. Әрқайсысы 0-ден төмен түспейді. */
export async function applyRating(db: Tx, userId: string, delta: number, g: GameStat, now: number) {
  const t = s.ratingScores;
  for (const p of periodsAt(now)) {
    const rp = sql`greatest(0, ${t.rp} + ${delta})`;
    await db.insert(t).values({ period: p.id, userId, rp: applyRp(0, delta), games: 1, wins: +(g.result === "win"), draws: +(g.result === "draw"), losses: +(g.result === "loss"), answered: g.answered, correct: g.correct, correctMs: g.correctMs, reachedAt: now })
      .onConflictDoUpdate({ target: [t.period, t.userId], set: {
        rp, games: sql`${t.games} + 1`, wins: sql`${t.wins} + ${+(g.result === "win")}`, draws: sql`${t.draws} + ${+(g.result === "draw")}`, losses: sql`${t.losses} + ${+(g.result === "loss")}`,
        answered: sql`${t.answered} + ${g.answered}`, correct: sql`${t.correct} + ${g.correct}`, correctMs: sql`${t.correctMs} + ${g.correctMs}`,
        reachedAt: sql`case when ${rp} <> ${t.rp} then ${now}::bigint else ${t.reachedAt} end`,
      } });
  }
}

/** Кестенің реті: RP, жеңіс, дұрыс жауап пайызы, дұрыс жауаптың орташа уақыты, RP-ге ертерек жеткен, id. */
const ORDER = sql`${s.ratingScores.rp} desc, ${s.ratingScores.wins} desc, (case when ${s.ratingScores.answered} > 0 then ${s.ratingScores.correct}::float8 / ${s.ratingScores.answered} else 0 end) desc, (case when ${s.ratingScores.correct} > 0 then ${s.ratingScores.correctMs}::float8 / ${s.ratingScores.correct} else 1e15 end) asc, ${s.ratingScores.reachedAt} asc, ${s.ratingScores.userId} asc`;

export async function placeOf(db: Tx, period: string, userId: string): Promise<number | null> {
  const r = (await db.execute(sql`select place from (select ${s.ratingScores.userId} as uid, row_number() over (order by ${ORDER}) as place from ${s.ratingScores} where ${s.ratingScores.period} = ${period} and ${s.ratingScores.games} > 0) x where uid = ${userId}`)) as unknown as { rows: { place: number | string }[] };
  return r.rows[0] ? Number(r.rows[0].place) : null;
}

export async function allTimeRp(db: Tx, userId: string): Promise<number> {
  const [r] = await db.select({ rp: s.ratingScores.rp }).from(s.ratingScores).where(and(eq(s.ratingScores.period, "all"), eq(s.ratingScores.userId, userId)));
  return r?.rp ?? 0;
}

/** Матч жойылғанда: ойыншының барлық кезеңдегі есебі журналдан қайта жиналады. */
export async function rebuildRatings(db: Tx, userIds: string[]) {
  for (const userId of userIds) {
    await db.delete(s.ratingScores).where(eq(s.ratingScores.userId, userId));
    const list = await db.select({ amount: s.ratingTransactions.amount, reason: s.ratingTransactions.reason, at: s.ratingTransactions.at, answered: s.matchPlayers.answered, correct: s.matchPlayers.correct, correctMs: s.matchPlayers.correctMs })
      .from(s.ratingTransactions).innerJoin(s.matchPlayers, and(eq(s.matchPlayers.matchId, s.ratingTransactions.matchId), eq(s.matchPlayers.userId, s.ratingTransactions.userId)))
      .where(and(eq(s.ratingTransactions.userId, userId), eq(s.ratingTransactions.voided, false))).orderBy(asc(s.ratingTransactions.at), asc(s.ratingTransactions.id));
    const rows = new Map<string, typeof s.ratingScores.$inferInsert>();
    for (const x of list) {
      const result = x.reason === "win" ? "win" : x.reason === "draw" ? "draw" : "loss";
      for (const p of periodsAt(x.at)) {
        const r = rows.get(p.id) ?? { period: p.id, userId, rp: 0, games: 0, wins: 0, draws: 0, losses: 0, answered: 0, correct: 0, correctMs: 0, reachedAt: x.at };
        const rp = applyRp(r.rp ?? 0, x.amount);
        if (rp !== r.rp) r.reachedAt = x.at;
        r.rp = rp; r.games! += 1; r.answered! += x.answered; r.correct! += x.correct; r.correctMs! += x.correctMs;
        if (result === "win") r.wins! += 1; else if (result === "draw") r.draws! += 1; else r.losses! += 1;
        rows.set(p.id, r);
      }
    }
    if (rows.size) await db.insert(s.ratingScores).values([...rows.values()]);
  }
}

/* ───────────── Кесте ───────────── */

export type Scope = "all" | "region" | "friends";
export interface Row { place: number; userId: string; nick: string; region: string | null; games: number; wins: number; rp: number; change: number | null; me: boolean }

/** Кезеңнің кестесі. Өңір тек өзі рұқсат берген оқушыда көрінеді, сондықтан «Менің өңірім» сүзгісіне де солар ғана кіреді. */
export async function standings(db: Tx, period: string, o: { scope?: Scope; region?: string | null; me?: string; limit?: number } = {}): Promise<Row[]> {
  const where: SQL[] = [eq(s.ratingScores.period, period), sql`${s.ratingScores.games} > 0`];
  if (o.scope === "region") where.push(eq(s.profiles.showRegion, true), eq(s.profiles.region, o.region ?? "—"));
  if (o.scope === "friends" && o.me) where.push(sql`(${s.ratingScores.userId} = ${o.me} or ${s.ratingScores.userId} in (select ${s.friendships.friendId} from ${s.friendships} where ${s.friendships.userId} = ${o.me}))`);
  const list = await db.select({ userId: s.ratingScores.userId, nick: s.profiles.nick, region: s.profiles.region, show: s.profiles.showRegion, games: s.ratingScores.games, wins: s.ratingScores.wins, rp: s.ratingScores.rp })
    .from(s.ratingScores).innerJoin(s.profiles, eq(s.profiles.userId, s.ratingScores.userId)).where(and(...where)).orderBy(ORDER).limit(o.limit ?? 5000);
  return list.map((x, i) => ({ place: i + 1, userId: x.userId, nick: x.nick, region: x.show ? x.region : null, games: x.games, wins: x.wins, rp: x.rp, change: null, me: x.userId === o.me }));
}

/** Күннің алғашқы қарауында бүкіл кестенің орындары жазылады, «Өзгеріс» соған қарап есептеледі. */
async function marks(db: Tx, period: string, now: number, rows: Row[]): Promise<Map<string, number>> {
  const day = kzDay(now);
  let have = await db.select({ userId: s.rankMarks.userId, place: s.rankMarks.place }).from(s.rankMarks).where(and(eq(s.rankMarks.period, period), eq(s.rankMarks.day, day)));
  if (!have.length && rows.length) {
    for (let i = 0; i < rows.length; i += 500) await db.insert(s.rankMarks).values(rows.slice(i, i + 500).map((r) => ({ period, day, userId: r.userId, place: r.place }))).onConflictDoNothing();
    await db.delete(s.rankMarks).where(and(eq(s.rankMarks.period, period), lt(s.rankMarks.day, kzDay(now - 3 * 86_400_000))));
    have = rows.map((r) => ({ userId: r.userId, place: r.place }));
  }
  return new Map(have.map((x) => [x.userId, x.place]));
}

/** Дуэль жабық тұрғанда рейтинг XP бойынша: видеосабақ, ойын және ҰБТ үшін жиналған ұпай. RP мен оның мұрағаты өзгермейді. */
async function xpStandings(db: Tx, p: Period, o: { scope: Scope; region: string | null; me?: string }): Promise<Row[]> {
  const x = s.xpTransactions;
  const xp = sql<number>`sum(${x.amount})::int`;
  const where: (SQL | undefined)[] = [eq(s.users.role, "student"), eq(s.users.disabled, false), p.kind === "all" ? undefined : and(sql`${x.day} >= ${dayOf(p.start)}`, sql`${x.day} < ${dayOf(p.end)}`)];
  if (o.scope === "region") where.push(eq(s.profiles.showRegion, true), eq(s.profiles.region, o.region ?? "—"));
  if (o.scope === "friends" && o.me) where.push(sql`(${x.userId} = ${o.me} or ${x.userId} in (select ${s.friendships.friendId} from ${s.friendships} where ${s.friendships.userId} = ${o.me}))`);
  const list = await db.select({ userId: x.userId, nick: s.profiles.nick, region: s.profiles.region, show: s.profiles.showRegion, xp })
    .from(x).innerJoin(s.users, eq(s.users.id, x.userId)).innerJoin(s.profiles, eq(s.profiles.userId, x.userId)).where(and(...where))
    .groupBy(x.userId, s.profiles.nick, s.profiles.region, s.profiles.showRegion).having(sql`sum(${x.amount}) > 0`).orderBy(desc(xp), asc(sql`max(${x.id})`)).limit(5000);
  return list.map((r, i) => ({ place: i + 1, userId: r.userId, nick: r.nick, region: r.show ? r.region : null, games: 0, wins: 0, rp: r.xp, change: null, me: r.userId === o.me }));
}

export async function leaderboard(db: Db, me: string | null, kind: PeriodKind, scope: Scope, now = Date.now(), byXp = false) {
  await closePeriods(db, now);
  const p = periodFor(kind, now);
  const [mine] = me ? await db.select({ region: s.profiles.region }).from(s.profiles).where(eq(s.profiles.userId, me)) : [];
  const rows = byXp ? await xpStandings(db, p, { scope, region: mine?.region ?? null, me: me ?? undefined }) : await standings(db, p.id, { scope, region: mine?.region ?? null, me: me ?? undefined });
  if (scope === "all" && !byXp) { const m = await marks(db, p.id, now, rows); for (const r of rows) { const was = m.get(r.userId); r.change = was === undefined ? null : was - r.place; } }
  const top = rows.slice(0, 100).map(({ userId: _u, ...r }) => (void _u, r));
  const meRow = rows.find((r) => r.me);
  const cut = rows[99];
  return {
    period: { id: p.id, kind: p.kind, name: periodName(p.id), start: p.start, end: kind === "all" ? null : p.end },
    rows: top, total: rows.length, region: mine?.region ?? null,
    me: meRow ? { place: meRow.place, rp: meRow.rp, games: meRow.games, wins: meRow.wins, toTop: meRow.place > 100 && cut ? cut.rp - meRow.rp + 1 : 0 } : null,
  };
}

/* ───────────── Кезеңді жабу ───────────── */

let checkedAt = 0;

/** Біткен кезеңдерді жабады: мұрағат, ТОП-10 жүлдесі, хабарлама. Екінші рет шақырылса, ештеңе қайталанбайды. */
export async function closePeriods(db: Db, now = Date.now(), force = false): Promise<string[]> {
  if (!force && now - checkedAt < 30_000) return [];
  checkedAt = now;
  await ensurePeriods(db, now);
  const due = await db.select().from(s.ratingPeriods).where(and(isNull(s.ratingPeriods.closedAt), lte(s.ratingPeriods.endsAt, now))).orderBy(asc(s.ratingPeriods.endsAt)).limit(6);
  const closed: string[] = [];
  for (const p of due) {
    const done = await db.transaction(async (tx0) => {
      const tx = tx0 as unknown as Db;
      const [row] = await tx.select().from(s.ratingPeriods).where(eq(s.ratingPeriods.id, p.id)).for("update");
      if (!row || row.closedAt) return false;
      const rows = await standings(tx, p.id);
      for (let i = 0; i < rows.length; i += 500) await tx.insert(s.leaderboardSnapshots).values(rows.slice(i, i + 500).map((r) => ({ period: p.id, place: r.place, userId: r.userId, nick: r.nick, region: r.region, rp: r.rp, wins: r.wins, games: r.games }))).onConflictDoNothing();
      const kind = p.kind === "month" ? "month" : "week";
      const name = periodName(p.id);
      const day = dayOf(now);
      for (const r of rows) {
        const a = awardFor(kind, r.place);
        if (a) {
          const [got] = await tx.insert(s.rewards).values({ userId: r.userId, period: p.id, place: r.place, code: a.code, title: a.title, xp: a.xp }).onConflictDoNothing().returning({ id: s.rewards.id });
          if (!got) continue;
          await tx.insert(s.xpTransactions).values({ userId: r.userId, day, amount: a.xp, reason: a.title });
          await tx.update(s.profiles).set({ xp: sql`${s.profiles.xp} + ${a.xp}`, updatedAt: new Date(now) }).where(eq(s.profiles.userId, r.userId));
          await tx.insert(s.notifications).values({ userId: r.userId, title: a.title, text: `${name}: ${r.place}-орын. Жүлде: +${a.xp} XP.`, href: "/rating/fame" });
        } else if (r.place <= 2000) await tx.insert(s.notifications).values({ userId: r.userId, title: `${name}: рейтинг жабылды`, text: `Сенің орның — ${r.place}. Жаңа кезең басталды.`, href: "/rating" });
      }
      await tx.update(s.ratingPeriods).set({ closedAt: now }).where(eq(s.ratingPeriods.id, p.id));
      return true;
    });
    if (done) closed.push(p.id);
  }
  return closed;
}

/** Даңқ залы: жабылған кезеңдер тізімі және таңдалғанының ТОП-10-ы. */
export async function fame(db: Db, kind: "week" | "month", id?: string) {
  await closePeriods(db);
  const periods = await db.select({ id: s.ratingPeriods.id, closedAt: s.ratingPeriods.closedAt }).from(s.ratingPeriods).where(and(eq(s.ratingPeriods.kind, kind), sql`${s.ratingPeriods.closedAt} is not null`)).orderBy(desc(s.ratingPeriods.endsAt)).limit(104);
  const pick = periods.find((p) => p.id === id) ?? periods[0];
  const top = pick ? await db.select({ place: s.leaderboardSnapshots.place, nick: s.leaderboardSnapshots.nick, region: s.leaderboardSnapshots.region, rp: s.leaderboardSnapshots.rp, wins: s.leaderboardSnapshots.wins, games: s.leaderboardSnapshots.games }).from(s.leaderboardSnapshots).where(and(eq(s.leaderboardSnapshots.period, pick.id), lte(s.leaderboardSnapshots.place, 10))).orderBy(asc(s.leaderboardSnapshots.place)) : [];
  return { periods: periods.map((p) => ({ id: p.id, name: periodName(p.id) })), period: pick ? { id: pick.id, name: periodName(pick.id) } : null, top };
}

/* ───────────── Хабарламалар ───────────── */

export async function notify(db: Tx, userId: string, title: string, text: string, href: string) {
  await db.insert(s.notifications).values({ userId, title, text, href });
}

export async function listNotifications(db: Db, userId: string) {
  const list = await db.select().from(s.notifications).where(eq(s.notifications.userId, userId)).orderBy(desc(s.notifications.createdAt), desc(s.notifications.id)).limit(30);
  return list.map((n) => ({ id: n.id, title: n.title, text: n.text, href: n.href, at: n.createdAt.getTime(), fresh: !n.readAt }));
}

export async function readNotifications(db: Db, userId: string) {
  await db.update(s.notifications).set({ readAt: new Date() }).where(and(eq(s.notifications.userId, userId), isNull(s.notifications.readAt)));
  await db.delete(s.notifications).where(and(eq(s.notifications.userId, userId), lt(s.notifications.createdAt, new Date(Date.now() - 90 * 86_400_000))));
}

/* ───────────── Әкімшіге ───────────── */

export async function logAdmin(db: Tx, userId: string, action: string, target: string, detail?: unknown) {
  await db.insert(s.adminLogs).values({ userId, action, target, detail: detail ?? null });
}

export async function adminLogs(db: Db) {
  return db.select({ id: s.adminLogs.id, action: s.adminLogs.action, target: s.adminLogs.target, detail: s.adminLogs.detail, at: s.adminLogs.createdAt, nick: s.profiles.nick })
    .from(s.adminLogs).leftJoin(s.profiles, eq(s.profiles.userId, s.adminLogs.userId)).orderBy(desc(s.adminLogs.createdAt), desc(s.adminLogs.id)).limit(300);
}

export async function winners(db: Db) {
  return db.select({ id: s.rewards.id, period: s.rewards.period, place: s.rewards.place, title: s.rewards.title, xp: s.rewards.xp, status: s.rewards.status, nick: s.profiles.nick, grade: s.profiles.grade, at: s.rewards.createdAt })
    .from(s.rewards).innerJoin(s.profiles, eq(s.profiles.userId, s.rewards.userId)).orderBy(desc(s.rewards.createdAt), asc(s.rewards.place)).limit(500);
}

export async function myRewards(db: Db, userId: string) {
  return (await db.select().from(s.rewards).where(eq(s.rewards.userId, userId)).orderBy(desc(s.rewards.createdAt))).map((r) => ({ id: r.id, period: r.period, name: periodName(r.period), place: r.place, code: r.code, title: r.title, xp: r.xp, at: r.createdAt.getTime() }));
}

/** Күдікті әрекет: бір жұптың жиі ойнауы, тым жылдам дұрыс жауаптар, жиі шығып кету, бір желіден ойнау. */
export async function suspicious(db: Db, now = Date.now()) {
  const week = now - 7 * 86_400_000;
  const exec = async <T,>(q: SQL) => ((await db.execute(q)) as unknown as { rows: T[] }).rows;
  const pairs = await exec<{ a: string; b: string; n: number }>(sql`
    select pa.nick as a, pb.nick as b, count(*)::int as n from ${s.matches} m
    join ${s.matchPlayers} x on x.match_id = m.id join ${s.matchPlayers} y on y.match_id = m.id and x.user_id < y.user_id
    join ${s.profiles} pa on pa.user_id = x.user_id join ${s.profiles} pb on pb.user_id = y.user_id
    where m.kind = 'ranked' and m.rated and m.status = 'done' and m.ended_at >= ${week}
    group by x.user_id, y.user_id, pa.nick, pb.nick having count(*) >= 4 order by n desc limit 50`);
  const fast = await exec<{ nick: string; n: number; avg: number }>(sql`
    select p.nick, count(*)::int as n, round(avg(a.ms))::int as avg from ${s.matchAnswers} a
    join ${s.matchPlayers} x on x.match_id = a.match_id and x.seat = a.seat join ${s.profiles} p on p.user_id = x.user_id
    where a.ok and a.at >= ${now - 30 * 86_400_000} group by p.nick, x.user_id having count(*) >= 20 and avg(a.ms) < 1500 order by avg asc limit 50`);
  const leavers = await exec<{ nick: string; n: number }>(sql`
    select p.nick, count(*)::int as n from ${s.matchPlayers} x join ${s.matches} m on m.id = x.match_id join ${s.profiles} p on p.user_id = x.user_id
    where x.left and m.ended_at >= ${week} and m.kind <> 'bot' group by p.nick, x.user_id having count(*) >= 3 order by n desc limit 50`);
  const shared = await exec<{ a: string; b: string; n: number }>(sql`
    select pa.nick as a, pb.nick as b, count(*)::int as n from ${s.matches} m
    join ${s.matchPlayers} x on x.match_id = m.id join ${s.matchPlayers} y on y.match_id = m.id and x.user_id < y.user_id
    join ${s.profiles} pa on pa.user_id = x.user_id join ${s.profiles} pb on pb.user_id = y.user_id
    where m.kind = 'ranked' and x.ip = y.ip and m.created_at >= ${new Date(week)} group by x.user_id, y.user_id, pa.nick, pb.nick order by n desc limit 50`);
  return { pairs, fast, leavers, shared };
}

/** Кезеңнің толық кестесі: әкімші көреді және Excel/CSV-ге жүктейді. */
export async function adminTable(db: Db, kind: PeriodKind, id?: string) {
  const p = id && /^(w|m):/.test(id) ? { id } : periodFor(kind, Date.now());
  const rows = await standings(db, p.id);
  return { period: { id: p.id, name: periodName(p.id) }, rows: rows.map(({ userId: _u, me: _m, change: _c, ...r }) => (void _u, void _m, void _c, r)) };
}

export const periodList = (db: Db) => db.select({ id: s.ratingPeriods.id, kind: s.ratingPeriods.kind, closedAt: s.ratingPeriods.closedAt }).from(s.ratingPeriods).orderBy(desc(s.ratingPeriods.endsAt)).limit(120);
