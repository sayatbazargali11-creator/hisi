import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt, lte, sql } from "drizzle-orm";
import type { z } from "zod";
import { CALL } from "@/lib/consent";
import { tidySource } from "@/lib/source";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { giveCall } from "./leads";
import { dataPlace } from "./site";
import { canSms, needSms, sendCode } from "./sms";
import { botLink, botOn } from "./telegram";
import { hashPassword, insertUser, limit, newLogin, newNick, type registerSchema, seal, trace } from "./users";

/** SMS модерацияда он минутқа дейін тұруы мүмкін, сондықтан код жарты сағат жарайды. */
const TTL = 30 * 60_000;
const TRIES = 5;
const t = s.pendingUsers;

/**
 * Билет браузерде қалады, дерекқорда оның ізі ғана тұрады. Telegram сілтемесінде де сол із: одан билетті табу мүмкін емес. Код билеттен сервер кілтімен есептеледі:
 * ол ешқайда сақталмайды, ал қайта сұрағанда сол код келеді, сондықтан кешіккен SMS те жарайды.
 */
export { seal };
const codeOf = (ticket: string) => String(createHmac("sha256", process.env.AUTH_SECRET!).update(`code:${ticket}`).digest().readUIntBE(0, 6) % 1_000_000).padStart(6, "0");
const alive = (ticket: string, now: number) => and(eq(t.ticketHash, seal(ticket)), gt(t.expiresAt, new Date(now)), lt(t.tries, TRIES));

/** Әр код ақылы: бір нөмірге де, бүкіл сайтқа да шек қойылған. Құпиясөзді қалпына келтіру де осы шекті бөліседі. */
export async function allow(db: Db, phone: string) {
  const id = trace(phone);
  await limit(db, `sms:gap:${id}`, 1, 55, new HttpError(429, "Кодты минутына бір рет сұрауға болады. Сәл күте тұр."));
  await limit(db, `sms:hour:${id}`, 5, 3600, new HttpError(429, "Бұл нөмірге код тым көп жіберілді. Бір сағаттан соң қайталап көр."));
  await limit(db, `sms:day:${id}`, 10, 86_400, new HttpError(429, "Бұл нөмірге бүгін код тым көп жіберілді. Ертең қайталап көр."));
  await limit(db, "sms:all", Number(process.env.SMS_DAILY_LIMIT) || 300, 86_400, new HttpError(503, "Бүгін тіркелушілер өте көп болды, код жіберу тоқтап тұр. Ертең қайталап көр."));
}

/** link: Telegram боттың сілтемесі, sms: осы нөмірге SMS те жіберуге болады, slow: SMS модерацияда, бірнеше минут кешігеді. */
export interface Sent { ticket: string; link?: string; sms: boolean; slow: boolean }
/** created: false — бұл нөмірге аккаунт бұрыннан ашылған. Екеуінде де телефон нөмірімен кіреді. */
export interface Opened { created: boolean }

/**
 * Тіркелу өтінімі. Аккаунт бұл жерде ашылмайды: бот қосулы болса, нөмір Telegram арқылы расталады, әйтпесе бірден SMS кетеді.
 * Нөмір бұрыннан тіркелген болса да жауап бірдей: бұл жайлы нөмір расталғанда, яғни иесіне ғана айтылады.
 */
export async function requestSignUp(db: Db, x: z.infer<typeof registerSchema>, now = Date.now()): Promise<Sent> {
  const bot = botOn();
  if (!bot) needSms(x.phone);
  if (!bot) await allow(db, x.phone);
  await db.delete(t).where(lte(t.expiresAt, new Date(now)));
  await db.delete(s.rateLimits).where(lte(s.rateLimits.resetAt, now));
  const ticket = randomBytes(32).toString("base64url");
  await db.insert(t).values({ ticketHash: seal(ticket), phone: x.phone, login: newLogin(), passwordHash: await hashPassword(x.password), nick: newNick(), grade: x.grade, firstName: x.firstName, source: tidySource(x.source), call: { v: CALL.v, by: "self" }, consent: { v: x.agree, by: "self", place: dataPlace(), at: new Date(now).toISOString() }, expiresAt: new Date(now + TTL) });
  if (bot) return { ticket, link: botLink(seal(ticket)), sms: canSms(x.phone), slow: false };
  try { return { ticket, sms: true, slow: await sendCode(x.phone, codeOf(ticket)) }; }
  catch (e) { await db.delete(t).where(eq(t.ticketHash, seal(ticket))); throw e; }
}

/** SMS кодын жібереді: Telegram орнына не қайталап. Қайталағанда сол код кетеді. */
export async function resendCode(db: Db, ticket: string, now = Date.now()): Promise<Sent> {
  const [x] = await db.select({ phone: t.phone }).from(t).where(alive(ticket, now));
  if (!x) throw new HttpError(410, "Өтінімнің уақыты өтті. Артқа қайтып, жаңа код сұра.");
  needSms(x.phone);
  await allow(db, x.phone);
  await db.update(t).set({ expiresAt: new Date(now + TTL) }).where(alive(ticket, now));
  return { ticket, sms: true, slow: await sendCode(x.phone, codeOf(ticket)) };
}

/** Нөмірі расталған өтінімнен аккаунт ашады. Бір нөмірге бір аккаунт. */
const open = (db: Db, x: typeof t.$inferSelect): Promise<Opened> => db.transaction(async (tx) => {
  const owner = async () => (await tx.select({ login: s.users.login }).from(s.users).where(eq(s.users.phone, x.phone)))[0];
  let had = await owner();
  if (!had) {
    const id = await insertUser(tx, x);
    if (id) {
      // Келісім нөмір расталған соң ғана жазылады. Осы сәтте менеджердің тізімінде оқушының карточкасы да ашылады
      if (x.call) await giveCall(tx as unknown as Db, id, { page: "signup", source: x.source });
    } else {
      had = await owner();
      if (!had) throw new HttpError(409, "Аккаунт ашылмады. Артқа қайтып, қайталап көр.");
    }
  }
  // Telegram растаған өтінім мерзімі біткенше қалады: жауап жолда жоғалса, бет қайта сұрап, сол нәтижені алады
  await tx.delete(t).where(and(eq(t.phone, x.phone), eq(t.verified, false)));
  return { created: !had || (x.verified && had.login === x.login) };
});

/** Бет осылай сұрап тұрады: Telegram нөмірді растаса, аккаунт ашылады, әйтпесе null. */
export async function claimSignUp(db: Db, ticket: string, now = Date.now()): Promise<Opened | { created: null }> {
  const [x] = await db.select().from(t).where(alive(ticket, now));
  if (!x) throw new HttpError(410, "Өтінімнің уақыты өтті. Артқа қайтып, қайта баста.");
  return x.verified ? open(db, x) : { created: null };
}

/** SMS коды дұрыс болса, аккаунт ашады. */
export async function confirmSignUp(db: Db, ticket: string, code: string, now = Date.now()): Promise<Opened> {
  // Әрекет тексеруден бұрын есептеледі: қатар жіберілген сұраулар да шектен асып кете алмайды
  const [x] = await db.update(t).set({ tries: sql`${t.tries} + 1` }).where(alive(ticket, now)).returning();
  if (!x) throw new HttpError(410, "Бұл код енді жарамайды. Артқа қайтып, жаңа код сұра.");
  const want = Buffer.from(codeOf(ticket)), got = Buffer.from(code);
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    const left = TRIES - x.tries;
    throw left > 0 ? new HttpError(400, `Код қате. Тағы ${left} рет теруге болады.`) : new HttpError(410, "Код бес рет қате терілді. Артқа қайтып, жаңа код сұра.");
  }
  return open(db, x);
}
