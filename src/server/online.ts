import "server-only";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import { type Db, schema as s } from "./db";
import { trace } from "./users";

/** Соңғы белгіден бері осынша уақыт өтпесе, адам сайтта деп саналады. Браузер 30 секунд сайын белгі береді. */
export const TTL = 75_000;
/** Бір IP-ден (мысалы, мектеп желісінен) бір уақытта саналатын браузер шегі: санды жасанды көбейтуге болмайды. */
export const CAP = 60;
const KEEP = 10 * 60_000;

export const pingSchema = z.object({ id: z.string().regex(/^[\w-]{16,40}$/, "Белгі қате.") });

/** IP ашық сақталмайды: күн сайын ауысатын кілтпен жасалған із ғана жазылады. */
export const visitorIp = (h: Headers, now = Date.now()) => trace(`online|${new Date(now).toISOString().slice(0, 10)}|${h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local"}`);

export async function countOnline(db: Db, now = Date.now()): Promise<number> {
  const [r] = await db.select({ n: count() }).from(s.presence).where(gt(s.presence.seenAt, now - TTL));
  return r?.n ?? 0;
}

export const sweep = (db: Db, now = Date.now()) => db.delete(s.presence).where(lt(s.presence.seenAt, now - KEEP));

/** Белгіні жаңартады да, қазір сайтта отырғандар санын қайтарады. */
export async function ping(db: Db, id: string, ip: string, now = Date.now()): Promise<number> {
  const t = s.presence;
  const [had] = await db.update(t).set({ seenAt: now, ip }).where(eq(t.id, id)).returning({ id: t.id });
  if (!had) {
    const [r] = await db.select({ n: count() }).from(t).where(and(eq(t.ip, ip), gt(t.seenAt, now - TTL)));
    if ((r?.n ?? 0) < CAP) await db.insert(t).values({ id, ip, seenAt: now }).onConflictDoUpdate({ target: t.id, set: { seenAt: now, ip } });
  }
  if (Math.random() < 0.05) await sweep(db, now);
  return countOnline(db, now);
}
