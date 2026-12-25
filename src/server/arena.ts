import "server-only";
import { randomInt } from "node:crypto";
import { and, asc, count, eq, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import type { LiveRoom } from "@/components/online-room";
import { COUNTS, arenaQuestions } from "@/lib/arena";
import { type Answer, grade } from "@/lib/engine";
import { loadLive } from "./content";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { answersSchema } from "./progress";

const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const HOUR = 3_600_000;
const SEATS = 30;
/** Біреу ойынды тастап кетсе де, бөлме осы уақыттан кейін қорытындыланады. */
const PLAY_LIMIT = HOUR / 2;

export const createSchema = z.object({ topic: z.string().regex(/^(all|[a-z0-9]{1,40})$/), count: z.number().int().refine((n) => (COUNTS as readonly number[]).includes(n), "Сұрақ саны қате.") });
export const actSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join") }), z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("submit"), answers: answersSchema, ms: z.number().int().min(0).max(6 * HOUR) }),
]);

async function find(db: Pick<Db, "select">, code: string, lock = false) {
  const q = db.select().from(s.arenaRooms).where(eq(s.arenaRooms.code, code.toUpperCase().slice(0, 8)));
  const [r] = lock ? await q.for("update") : await q;
  if (!r || r.expiresAt.getTime() < Date.now()) throw new HttpError(404, "Мұндай бөлме жоқ не оның мерзімі өткен.");
  return r;
}

/** Бөлме күйін тек соған қосылған ойыншы көреді. Қарсыластан бүркеншік аты ғана көрінеді. */
export async function viewRoom(db: Pick<Db, "select">, userId: string, code: string): Promise<LiveRoom> {
  const r = await find(db, code);
  const list = await db.select({ id: s.arenaMatches.userId, score: s.arenaMatches.score, ms: s.arenaMatches.ms, nick: s.profiles.nick }).from(s.arenaMatches).innerJoin(s.profiles, eq(s.profiles.userId, s.arenaMatches.userId)).where(eq(s.arenaMatches.room, r.code)).orderBy(asc(s.arenaMatches.joinedAt));
  if (!list.some((x) => x.id === userId)) throw new HttpError(403, "Алдымен бөлмеге қосыл.");
  const late = r.status === "playing" && Date.now() - (r.startedAt?.getTime() ?? 0) > PLAY_LIMIT;
  return { code: r.code, topic: r.topic, count: r.items.length, ids: r.status === "waiting" ? [] : r.items, status: late ? "done" : r.status, host: r.hostId === userId, players: list.map((x) => ({ nick: x.nick, me: x.id === userId, score: x.score, ms: x.ms })) };
}

export async function createRoom(db: Db, userId: string, x: z.infer<typeof createSchema>): Promise<LiveRoom> {
  const c = await loadLive(db);
  const items = arenaQuestions(String(randomInt(2 ** 40)), x.topic, x.count, c).map((q) => q.id);
  if (items.length < 3) throw new HttpError(400, "Бұл тақырыпта сұрақ жеткіліксіз.");
  await db.delete(s.arenaRooms).where(lt(s.arenaRooms.expiresAt, new Date(Date.now() - 30 * 24 * HOUR)));
  for (let i = 0; i < 5; i++) {
    const code = Array.from({ length: 6 }, () => ABC[randomInt(32)]).join("");
    const [r] = await db.insert(s.arenaRooms).values({ code, hostId: userId, topic: x.topic, count: items.length, items, expiresAt: new Date(Date.now() + 2 * HOUR) }).onConflictDoNothing().returning();
    if (!r) continue;
    await db.insert(s.arenaMatches).values({ room: code, userId });
    return viewRoom(db, userId, code);
  }
  throw new HttpError(503, "Бөлме ашылмады. Қайталап көр.");
}

export async function actRoom(db: Db, userId: string, code: string, x: z.infer<typeof actSchema>): Promise<LiveRoom> {
  const c = await loadLive(db);
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    const r = await find(tx, code, true);
    const mine = and(eq(s.arenaMatches.room, r.code), eq(s.arenaMatches.userId, userId));
    const [me] = await tx.select().from(s.arenaMatches).where(mine);
    if (x.action === "join") {
      if (!me) {
        if (r.status !== "waiting") throw new HttpError(409, "Сайыс басталып кеткен.");
        const [seats] = await tx.select({ n: count() }).from(s.arenaMatches).where(eq(s.arenaMatches.room, r.code));
        if (seats.n >= SEATS) throw new HttpError(409, "Бөлме толы.");
        await tx.insert(s.arenaMatches).values({ room: r.code, userId });
      }
    } else if (!me) throw new HttpError(403, "Алдымен бөлмеге қосыл.");
    else if (x.action === "start") {
      if (r.hostId !== userId) throw new HttpError(403, "Сайысты тек бөлме иесі бастайды.");
      const [seats] = await tx.select({ n: count() }).from(s.arenaMatches).where(eq(s.arenaMatches.room, r.code));
      if (seats.n < 2) throw new HttpError(409, "Кемінде екі ойыншы керек.");
      if (r.status === "waiting") await tx.update(s.arenaRooms).set({ status: "playing", startedAt: new Date() }).where(eq(s.arenaRooms.code, r.code));
    } else {
      if (r.status !== "playing" || me.submittedAt) throw new HttpError(409, "Нәтиже бұрын қабылданған не сайыс аяқталған.");
      // Ұпайды клиент емес, сервер санайды: әр сұраққа бірінші жауап қана есептеледі
      const first = new Map<string, Answer>();
      for (const a of x.answers) if (a.t === "q" && r.items.includes(a.id) && !first.has(a.id)) first.set(a.id, a);
      const score = [...first.values()].flatMap((a) => grade(c, a)).filter((g) => g.ok).length;
      const spent = Date.now() - (r.startedAt?.getTime() ?? Date.now());
      await tx.update(s.arenaMatches).set({ score, ms: Math.min(Math.max(x.ms, first.size * 300), Math.max(spent, 1000)), submittedAt: new Date() }).where(mine);
      const [left] = await tx.select({ n: count() }).from(s.arenaMatches).where(and(eq(s.arenaMatches.room, r.code), isNull(s.arenaMatches.submittedAt)));
      if (!left.n) await tx.update(s.arenaRooms).set({ status: "done" }).where(eq(s.arenaRooms.code, r.code));
    }
    return viewRoom(tx, userId, r.code);
  });
}
