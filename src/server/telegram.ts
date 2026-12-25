import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, gt, ne } from "drizzle-orm";
import { z } from "zod";
import { toPhone } from "@/lib/phone";
import { type Db, schema as s } from "./db";
import { logError } from "./http";
import { type Receipt, decide, onDesk, onStaff, saleOn } from "./pay";
import { NEWS_BUY, NEWS_NOTE, NEWS_OFF, meet, mute } from "./posts";
import { tgCall } from "./tg-api";
import { onDialog } from "./tg-dialog";

/**
 * Telegram бот: сайттағы нөмірді растайды, тіркеп, чек қабылдайды (tg-dialog, pay). Telegram хабарды сайтқа өзі жібереді, бот соған жауап қайтарады.
 * Токен (TELEGRAM_TOKEN) бот өзі бастап жазатын жерде ғана керек. Сұраудың Telegram-нан келгенін TELEGRAM_SECRET дәлелдейді.
 */
export const botOn = () => !!process.env.TELEGRAM_BOT && !!process.env.TELEGRAM_SECRET;
export const botLink = (id: string) => `https://t.me/${process.env.TELEGRAM_BOT}?start=${id}`;
/** Сілтемедегі белгі: құпиясөзді қалпына келтіру өтінімі тіркелу өтінімінен осылай ажыратылады. */
export const RESET_START = "r_";

const hash = (x: string) => createHash("sha256").update(x).digest();
export const fromTelegram = (h: Headers) => botOn() && timingSafeEqual(hash(h.get("x-telegram-bot-api-secret-token") ?? ""), hash(process.env.TELEGRAM_SECRET!));

const schema = z.object({
  message: z.object({
    chat: z.object({ id: z.number(), type: z.string() }),
    from: z.object({ id: z.number() }),
    text: z.string().optional(),
    contact: z.object({ phone_number: z.string(), user_id: z.number().optional() }).optional(),
    photo: z.array(z.object({ file_id: z.string(), file_unique_id: z.string() })).optional(),
    document: z.object({ file_id: z.string(), file_unique_id: z.string(), mime_type: z.string().optional() }).optional(),
  }),
});
const pressed = z.object({
  callback_query: z.object({
    id: z.string(), from: z.object({ id: z.number() }), data: z.string(),
    message: z.object({ message_id: z.number(), chat: z.object({ id: z.number() }), caption: z.string().optional() }).optional(),
  }),
});
type Message = z.infer<typeof schema>["message"];

/** Чек: фотоның ең үлкен нұсқасы, PDF не сурет файлы. */
function fileOf({ photo, document: d }: Message): Receipt | "bad" | undefined {
  const big = photo?.at(-1);
  if (big) return { kind: "photo", id: big.file_id, key: big.file_unique_id };
  if (!d) return undefined;
  return d.mime_type === "application/pdf" || d.mime_type?.startsWith("image/") ? { kind: "document", id: d.file_id, key: d.file_unique_id } : "bad";
}

/** Чектің астындағы батырма. Нәтижесі чектің астына жазылып, батырмалары алынады. */
async function onPress(db: Db, q: z.infer<typeof pressed>["callback_query"], now: number) {
  const { note, done } = await decide(db, q.from.id, q.data, now);
  if (done && q.message) await tgCall("editMessageCaption", { chat_id: q.message.chat.id, message_id: q.message.message_id, caption: `${(q.message.caption ?? "Чек").slice(0, 900)}\n\n${done}` });
  return { method: "answerCallbackQuery", callback_query_id: q.id, text: note, show_alert: !done };
}

const SHARE = { keyboard: [[{ text: "Нөмірімді жіберу", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
const HIDE = { remove_keyboard: true };
const t = s.pendingUsers;
const p = s.passwordResets;
const OTHER = "Telegram-дағы нөмірің сайтта жазған нөміріңнен басқа. Сайтта артқа қайтып, Telegram-дағы нөміріңді жаз.";

/** Сайттан келген бір реттік сілтеме. */
const TICKET = new RegExp(`^/start (${RESET_START})?([\\w-]{43})$`);

/** Боттың жауабы. Түсініксіз хабарға да null қайтады: қате қайтарсақ, Telegram оны қайта-қайта жібере береді. */
export async function onTelegram(db: Db, update: unknown, now = Date.now()): Promise<object | null> {
  const q = pressed.safeParse(update);
  if (q.success) {
    const { id, from, data } = q.data.callback_query;
    if (data === NEWS_OFF) return { method: "answerCallbackQuery", callback_query_id: id, text: await mute(db, from.id, true, now), show_alert: true };
    if (data !== NEWS_BUY) return onPress(db, q.data.callback_query, now);
    // Хабарландырудың астындағы «Курсты алу»: лендингтегі билет сияқты тіркелу мен төлемді бастайды
    await tgCall("answerCallbackQuery", { callback_query_id: id });
    return onMessage(db, { chat: { id: from.id, type: "private" }, from, text: "/start kurs" }, now);
  }
  const r = schema.safeParse(update);
  if (!r.success || r.data.message.chat.type !== "private") return null;
  const x = r.data.message, cmd = x.text?.trim();
  if (cmd === "/stop" || cmd === "/news") return { method: "sendMessage", chat_id: x.chat.id, text: await mute(db, x.from.id, cmd === "/stop", now) };
  const out = await onMessage(db, x, now);
  // Сайттың сілтемесін ашқан сәтте емес, нөмірін растағанда ғана тізімге түседі: сілтемені бөтен адам жіберуі мүмкін
  if (TICKET.test(x.text ?? "")) return out;
  const own = x.contact && x.contact.user_id === x.from.id ? toPhone(x.contact.phone_number) : null;
  // Хабарландыру тізіміндегі ақау тіркелу мен төлемді бұзбауы керек
  const fresh = await meet(db, x.from.id, own, now).catch((e) => { logError("[post]", e); return false; });
  return fresh ? { ...out, text: `${out.text}\n\n${NEWS_NOTE}` } : out;
}

async function onMessage(db: Db, message: Message, now: number) {
  const { chat, from, text, contact } = message;
  const say = (words: string, markup: object = HIDE) => ({ method: "sendMessage", chat_id: chat.id, text: words, reply_markup: markup });
  const alive = gt(t.expiresAt, new Date(now)), open = gt(p.expiresAt, new Date(now));

  if (contact) {
    // Бөтен адамның контактісін қайта жіберуге болады, ал батырма арқылы өз нөмірі ғана келеді
    if (contact.user_id !== from.id) return say("Бұл сенің нөмірің емес. Төмендегі «Нөмірімді жіберу» батырмасын бас.", SHARE);
    const phone = toPhone(contact.phone_number);
    const w = await onStaff(db, from.id, { contact: contact.phone_number }, now);
    if (w) return say(w.text, w.markup);
    // Бір адамда бір ғана өтінім ашық тұрады (төменде), сондықтан ол не құпиясөз, не тіркелу өтінімі
    const [y] = await db.select({ id: p.ticketHash, phone: p.phone }).from(p).where(and(eq(p.tgUser, from.id), open));
    if (y) {
      if (phone !== y.phone) return say(OTHER);
      await db.update(p).set({ verified: true }).where(eq(p.ticketHash, y.id));
      const [u] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.phone, y.phone));
      return say(u ? "Нөмірің расталды. Енді браузердегі HiSi бетіне қайт, сонда жаңа құпиясөз жазасың." : "Нөмірің расталды, бірақ бұл нөмірге HiSi аккаунты ашылмаған. Сайтқа қайтып, тіркеліп ал.");
    }
    const [x] = await db.select({ id: t.ticketHash, phone: t.phone }).from(t).where(and(eq(t.tgUser, from.id), alive));
    const d = !x && (await saleOn(db)) ? await onDialog(db, from.id, { contact: contact.phone_number }, now) : null;
    if (d) return say(d.text, d.markup);
    if (!x) return say("Өтінімнің уақыты өтті. HiSi сайтына қайтып, қайта баста.");
    if (phone !== x.phone) return say(OTHER);
    await db.update(t).set({ verified: true }).where(eq(t.ticketHash, x.id));
    return say("Нөмірің расталды. Енді браузердегі HiSi бетіне қайт, ол өзі ашылады.");
  }

  const m = text?.match(TICKET);
  // Бір адамда бір ғана өтінім тұрады: соңғы ашқаны. Қалғандарынан, екі кестеде де, оның белгісі алынады
  const mark = async (tx: Db, keepReset: string | null, keepUp: string | null) => {
    await tx.update(p).set({ tgUser: null }).where(and(eq(p.tgUser, from.id), keepReset ? ne(p.ticketHash, keepReset) : undefined));
    await tx.update(t).set({ tgUser: null }).where(and(eq(t.tgUser, from.id), keepUp ? ne(t.ticketHash, keepUp) : undefined));
  };
  if (!m) {
    const w = await onStaff(db, from.id, { text }, now);
    if (w) return say(w.text, w.markup);
    // Диалогын аяқтаған адамға сату тоқтап тұрса да жауап беріледі: ол төлеп, чегін күтіп отыруы мүмкін
    const desk = await onDesk(db, from.id, { text, file: fileOf(message) }, now);
    if (desk) return say(desk.text, desk.markup);
    const d = (await saleOn(db)) ? await onDialog(db, from.id, { text }, now) : null;
    if (d?.done) { const pay = await onDesk(db, from.id, {}, now); if (pay) return say(`${d.text}\n\n${pay.text}`, pay.markup); }
    if (!d) return say("Бұл бот HiSi сайтында нөміріңді растайды: тіркелгенде не құпиясөзді ұмытқанда. Алдымен сайтта баста, сонда осында әкелетін батырма шығады.");
    // Диалог нөмір сұрады: келесі контакт сайттағы бұрынғы өтінімге емес, осы жерге келуі керек
    if (d.wantsPhone) await mark(db, null, null);
    return say(d.text, d.markup);
  }
  const id = m[2];
  if (m[1]) {
    const ok = await db.transaction(async (tx) => {
      const [x] = await tx.update(p).set({ tgUser: from.id }).where(and(eq(p.ticketHash, id), open)).returning({ id: p.ticketHash });
      if (x) await mark(tx, id, null);
      return !!x;
    });
    if (!ok) return say("Бұл сілтеменің уақыты өтті. HiSi сайтына қайтып, «Құпиясөзді ұмыттым» бетін қайта аш.");
    return say("HiSi-де құпиясөзіңді жаңартып жатсың ба?\n\nОнда төмендегі «Нөмірімді жіберу» батырмасын бас. Бұны сен бастамасаң, ештеңе баспа: құпиясөзің өзгермейді.", SHARE);
  }
  const name = await db.transaction(async (tx) => {
    const [x] = await tx.update(t).set({ tgUser: from.id }).where(and(eq(t.ticketHash, id), alive)).returning({ name: t.firstName });
    if (x) await mark(tx, null, id);
    return x && (x.name ?? "Оқушы");
  });
  if (!name) return say("Бұл сілтеменің уақыты өтті. HiSi сайтына қайтып, тіркелуді қайта баста.");
  return say(`HiSi сайтына «${name}» деген атпен тіркеліп жатсың ба?\n\nОнда төмендегі «Нөмірімді жіберу» батырмасын бас. Тіркеліп жатқан сен болмасаң, ештеңе баспа.`, SHARE);
}
