import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, inArray, lt, lte, or, sql } from "drizzle-orm";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { type Sent, allow, seal } from "./signup";
import { canSms, needSms, sendCode } from "./sms";
import { RESET_START, botLink, botOn } from "./telegram";
import { hashPassword, limit, trace, weakPassword } from "./users";

/** Нөмірді растауға да, жаңа құпиясөз қоюға да жарты сағат: SMS модерацияда он минутқа дейін тұруы мүмкін. */
const TTL = 30 * 60_000;
const TRIES = 5;
const t = s.passwordResets;

/** wait: нөмір әлі расталмаған; ready: расталды, жаңа құпиясөз қоюға болады; none: нөмір расталды, бірақ оған аккаунт ашылмаған. */
export type Verified = { state: "wait" } | { state: "ready"; login: string } | { state: "none" };

/** Код билеттен сервер кілтімен есептеледі, тіркелу кодынан бөлек: бір билеттен екі жерге жарайтын код шықпайды. */
const codeOf = (ticket: string) => String(createHmac("sha256", process.env.AUTH_SECRET!).update(`reset:${ticket}`).digest().readUIntBE(0, 6) % 1_000_000).padStart(6, "0");
const mine = (ticket: string, now: number) => and(eq(t.ticketHash, seal(ticket)), gt(t.expiresAt, new Date(now)));
/** Код терілетін өтінім: мерзімі өтпеген, бес рет қате терілмеген. */
const alive = (ticket: string, now: number) => and(mine(ticket, now), lt(t.tries, TRIES));
const late = () => new HttpError(410, "Өтінімнің уақыты өтті. Артқа қайтып, қайта баста.");

const ownerOf = async (db: Db, phone: string) => (await db.select({ id: s.users.id, login: s.users.login, disabled: s.users.disabled }).from(s.users).where(eq(s.users.phone, phone)))[0];
const verdict = async (db: Db, phone: string): Promise<Verified> => { const u = await ownerOf(db, phone); return u ? { state: "ready", login: u.login } : { state: "none" }; };

/**
 * Құпиясөзді қалпына келтіру өтінімі. Нөмірге аккаунт бар-жоғы бұл жерде айтылмайды: жауап бірдей, ол туралы
 * нөмір расталғанда, яғни иесіне ғана айтылады. SMS аккаунты бар нөмірге ғана кетеді, шектері тіркелумен ортақ.
 */
export async function requestReset(db: Db, phone: string, now = Date.now()): Promise<Sent> {
  const bot = botOn();
  if (!bot) needSms(phone);
  await limit(db, `reset:${trace(phone)}`, 6, 3600, new HttpError(429, "Бұл нөмірге өтінім тым көп жіберілді. Бір сағаттан соң қайталап көр."));
  if (!bot) await allow(db, phone);
  await db.delete(t).where(lte(t.expiresAt, new Date(now)));
  await db.delete(s.rateLimits).where(lte(s.rateLimits.resetAt, now));
  const ticket = randomBytes(32).toString("base64url");
  await db.insert(t).values({ ticketHash: seal(ticket), phone, expiresAt: new Date(now + TTL) });
  if (bot) return { ticket, link: botLink(RESET_START + seal(ticket)), sms: canSms(phone), slow: false };
  try { return { ticket, sms: true, slow: (await ownerOf(db, phone)) ? await sendCode(phone, codeOf(ticket)) : false }; }
  catch (e) { await db.delete(t).where(eq(t.ticketHash, seal(ticket))); throw e; }
}

/** SMS кодын жібереді: Telegram орнына не қайталап. Қайталағанда сол код кетеді. */
export async function resendReset(db: Db, ticket: string, now = Date.now()): Promise<Sent> {
  const [x] = await db.select({ phone: t.phone }).from(t).where(alive(ticket, now));
  if (!x) throw late();
  needSms(x.phone);
  await allow(db, x.phone);
  await db.update(t).set({ expiresAt: new Date(now + TTL) }).where(alive(ticket, now));
  return { ticket, sms: true, slow: (await ownerOf(db, x.phone)) ? await sendCode(x.phone, codeOf(ticket)) : false };
}

/** Telegram-дағы растауды күтіп тұрған бет осылай сұрайды. */
export async function checkReset(db: Db, ticket: string, now = Date.now()): Promise<Verified> {
  const [x] = await db.select({ phone: t.phone, verified: t.verified }).from(t).where(and(mine(ticket, now), or(eq(t.verified, true), lt(t.tries, TRIES))));
  if (!x) throw late();
  return x.verified ? verdict(db, x.phone) : { state: "wait" };
}

/** SMS коды дұрыс болса, нөмір расталады. */
export async function confirmReset(db: Db, ticket: string, code: string, now = Date.now()): Promise<Verified> {
  // Әрекет тексеруден бұрын есептеледі: қатар жіберілген сұраулар да шектен асып кете алмайды
  const [x] = await db.update(t).set({ tries: sql`${t.tries} + 1` }).where(alive(ticket, now)).returning();
  if (!x) throw new HttpError(410, "Бұл код енді жарамайды. Артқа қайтып, жаңа код сұра.");
  if (x.verified) return verdict(db, x.phone);
  const want = Buffer.from(codeOf(ticket)), got = Buffer.from(code);
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    const left = TRIES - x.tries;
    throw left > 0 ? new HttpError(400, `Код қате. Тағы ${left} рет теруге болады.`) : new HttpError(410, "Код бес рет қате терілді. Артқа қайтып, жаңа код сұра.");
  }
  await db.update(t).set({ verified: true }).where(eq(t.ticketHash, x.ticketHash));
  return verdict(db, x.phone);
}

/**
 * Нөмірі расталған өтінімге жаңа құпиясөз қояды. Билет бір рет қана жарайды. Құпиясөз ауысқан соң
 * басқа құрылғылардағы кірулер жабылады (users.ts, stampOf), ал кіру әрекеттерінің шегі тазаланады.
 */
export async function finishReset(db: Db, ticket: string, password: string, now = Date.now()): Promise<{ login: string }> {
  const ok = and(mine(ticket, now), eq(t.verified, true));
  const [x] = await db.select({ phone: t.phone }).from(t).where(ok);
  if (!x) throw new HttpError(410, "Өтінімнің уақыты өтті. Басынан қайта баста.");
  const u = await ownerOf(db, x.phone);
  if (!u) throw new HttpError(404, "Бұл нөмірге HiSi аккаунты ашылмаған.");
  if (u.disabled) throw new HttpError(403, "Бұл аккаунт бұғатталған. Сайт әкімшісіне хабарлас.");
  const weak = weakPassword(password, u.login, x.phone);
  if (weak) throw new HttpError(400, weak);
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    // Қатар жіберілген екі сұраудың біреуі ғана өтеді
    if (!(await tx.delete(t).where(ok).returning({ id: t.ticketHash })).length) throw new HttpError(410, "Бұл өтінім қолданылып қойған. Жаңа құпиясөзбен кіріп көр.");
    await tx.update(s.users).set({ passwordHash }).where(eq(s.users.id, u.id));
    await tx.delete(t).where(eq(t.phone, x.phone));
    // Құпиясөзді ұмытып, бірнеше рет қате терген адам бірден кіре алсын
    await tx.delete(s.rateLimits).where(inArray(s.rateLimits.key, [`in:user:${trace(u.login)}`, `in:user:${trace(x.phone)}`]));
  });
  return { login: u.login };
}
