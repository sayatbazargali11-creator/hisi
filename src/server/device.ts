import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { inArray } from "drizzle-orm";
import { DEVICE_DAYS, type DeviceInfo, type DeviceSeen, deviceLabel } from "@/lib/device";
import { type Db, schema as s } from "./db";
import { type Me, trace } from "./users";

/*
 * Бір аккаунт — бір құрылғы. Оқушы кірген сайын жаңа кездейсоқ белгі (sid) жасалады: ол токенге де, осы кестеге де жазылады.
 * Келесі құрылғы кіргенде кестедегі белгі ауысады, сондықтан алдыңғы құрылғының токені сол сәттен бастап жарамайды.
 * Қызметкерлерге (мұғалім, менеджер, әкімші) бұл шек қойылмайды: олар телефон мен компьютерде қатар жұмыс істейді.
 */

const D = s.userDevices;
const KEEP = 20;

/** Оқушының кіруін осы құрылғыға бекітеді, токенге жазылатын белгіні қайтарады. device — браузердің кездейсоқ коды, дерекқорға одан алынған із ғана түседі. */
export async function claimDevice(db: Db, me: Pick<Me, "id" | "role">, device: string | undefined, ua: string | null, now = Date.now()): Promise<string | undefined> {
  if (me.role !== "student") return undefined;
  const sid = randomBytes(16).toString("base64url"), label = deviceLabel(ua);
  // Код келмесе (браузер жады жабық), құрылғы түрі бойынша саналады
  const key = trace(device ? `dev:${device}` : `ua:${me.id}:${label}`).slice(0, 12);
  await db.transaction(async (tx) => {
    const [old] = await tx.select({ recent: D.recent }).from(D).where(inArray(D.userId, [me.id])).for("update");
    const recent: DeviceSeen[] = [{ key, label, at: now }, ...(old?.recent ?? []).filter((x) => x.key !== key && now - x.at < DEVICE_DAYS * 86_400_000)].slice(0, KEEP);
    const row = { sid, label, since: new Date(now), recent };
    await tx.insert(D).values({ userId: me.id, ...row }).onConflictDoUpdate({ target: D.userId, set: row });
  });
  return sid;
}

/** Токендегі белгі қазіргі құрылғыға сай ма. Кестеде жолы жоқ оқушы (бұл ереже қосылғалы қайта кірмеген) бұрынғы кіруімен жалғастыра береді. */
export const isMoved = (me: Pick<Me, "role" | "device"> | null, sid: string | undefined) => !!me && me.role === "student" && !!me.device && me.device !== sid;

/** Менеджердің тізіміне: оқушы → қазіргі құрылғысы мен соңғы 30 күндегі құрылғы саны. */
export async function devicesOf(db: Db, ids: string[], now = Date.now()): Promise<Map<string, DeviceInfo>> {
  if (!ids.length) return new Map();
  const list = await db.select({ id: D.userId, label: D.label, since: D.since, recent: D.recent }).from(D).where(inArray(D.userId, ids));
  return new Map(list.map((x) => {
    const seen = x.recent.filter((r) => now - r.at < DEVICE_DAYS * 86_400_000).map((r) => r.label);
    return [x.id, { label: x.label, since: x.since.getTime(), many: seen.length, seen }];
  }));
}

const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/**
 * Видеоның үстінде тұратын жеке код. Аты-жөні жазылмайды: ол Kinescope-қа да, видеоны көрген бөтен адамға да шықпауы керек.
 * Код аккаунттан кілтпен есептеледі, менеджер оны «Тіркелгендер» тізімінен іздеп, видео кімнен тарағанын табады.
 */
export const videoMark = (userId: string) => [...createHmac("sha256", process.env.AUTH_SECRET ?? "dev").update(`mark:${userId}`).digest().subarray(0, 6)].map((b) => ABC[b % 32]).join("");
