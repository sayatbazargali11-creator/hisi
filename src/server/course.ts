import "server-only";
import { eq } from "drizzle-orm";
import { POLICY } from "@/lib/consent";
import { BUY_TEXT, type Buy, COURSE, type CourseState, DEFAULT_OFFER, type Offer, offerSchema } from "@/lib/course";
import { showPhone } from "@/lib/phone";
import { OTHER_GAMES, type SectionId } from "@/lib/sections";
import { courseRow, isMember, isStaff } from "./access";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { callState, giveCall, openLead } from "./leads";
import { ACCESS_END, ACCESS_UNTIL, PRICE, saleOn } from "./pay";
import { needSection, readSetting, writeSetting } from "./settings";
import { dataPlace } from "./site";
import { botLink, botOn } from "./telegram";
import type { Me } from "./users";

export const readOffer = (db: Pick<Db, "select">): Promise<Offer> => readSetting(db, "course", offerSchema, DEFAULT_OFFER);
export async function saveOffer(db: Db, me: Me, value: Offer) { await writeSetting(db, me, "course", value, "Курс баптауы"); return value; }

/**
 * Курсты сатып алатын Telegram: әкімші қойған чат не арна, ол бос болса — HiSi боты. Бот төлем қабылдамай тұрса (/link off) не сату мерзімі бітсе, null:
 * сонда шақыру бұрынғыдай менеджердің WhatsApp-ына апарады, ал лендингте билет шықпайды.
 */
export async function buyOf(db: Db, offer: Pick<Offer, "telegram">, now = Date.now()): Promise<Buy | null> {
  if (offer.telegram) return { href: `https://t.me/${offer.telegram}`, price: null, until: null };
  return botOn() && now < ACCESS_END && (await saleOn(db)) ? { href: botLink("kurs"), price: PRICE, until: ACCESS_UNTIL } : null;
}

export async function courseState(db: Db, me: Me): Promise<CourseState> {
  const [u] = await db.select({ name: s.users.fullName, first: s.users.firstName, phone: s.users.phone, consent: s.users.consent }).from(s.users).where(eq(s.users.id, me.id));
  const staff = isStaff(me);
  const course = await courseRow(db, COURSE);
  const invite = !(await isMember(db, me)), offer = await readOffer(db);
  const buy = invite ? await buyOf(db, offer) : null;
  return {
    staff, invite, course: { id: course.id, title: course.title },
    // Сатып алу Telegram-да болса, менеджердің WhatsApp-ы доступы жоқ оқушыға жіберілмейді
    offer: buy ? { ...offer, whatsapp: "", telegram: "", text: offer.text === DEFAULT_OFFER.text ? BUY_TEXT : offer.text } : offer, buy, lead: staff ? null : await openLead(db, me.id),
    me: { name: u?.name ?? u?.first ?? null, phone: u?.phone ? showPhone(u.phone) : null },
    call: await callState(db, me.id),
    policy: !staff && u?.consent?.v !== POLICY,
  };
}

/** Ойын нәтижесінің түрі өшірулі бөлімдікі болса, қабылданбайды. Сынақ (ubt) бұл жолмен тапсырылмайды: оны апталық сынақ модулі қабылдайды. */
const MODE_SECTION: Record<string, SectionId> = { lesson: "journey", review: "review", arena: "arena", ...Object.fromEntries(OTHER_GAMES.map((m) => [m, "games" as const])) };
export async function needGame(db: Db, mode: string, lesson?: string): Promise<void> {
  if (mode === "ubt") throw new HttpError(410, "Сынақ енді «Ойындар» бөлімінде өтеді.");
  const sec = Object.hasOwn(MODE_SECTION, mode) ? MODE_SECTION[mode] : lesson ? "journey" : undefined;
  if (sec) await needSection(db, sec);
}

/** Бұрын тіркелген оқушы тіркелудегі сол бір белгіге келісті: дерек өңдеу де, менеджердің хабарласуы да жазылады. */
export async function agree(db: Db, me: Me) {
  const at = new Date();
  await db.transaction(async (tx) => {
    await tx.update(s.users).set({ consent: { v: POLICY, by: "self", place: dataPlace(), at: at.toISOString() } }).where(eq(s.users.id, me.id));
    if (!isStaff(me)) await giveCall(tx as unknown as Db, me.id, { page: "profile" }, at.getTime());
  });
  return courseState(db, me);
}