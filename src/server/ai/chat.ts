import "server-only";
import { createHash, randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlockParam, BetaMessage, BetaMessageParam, BetaSearchResultBlockParam, BetaTextBlockParam, BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { and, asc, desc, eq, gte, isNull, max, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { blocks, fold, relevance, snippet, terms, titleOf } from "@/lib/ai/text";
import { type Attach, CITE_RE, type ChatEvent, FIND_NONE_TEXT, MODES, type Mode, type MsgStatus, NO_BOOK_TEXT, OFF_TOPIC_TEXT, type Source, type Stage, STYLES, type Style, cite, domainOf, isTrusted } from "@/lib/ai/types";
import { type Db, schema as s } from "../db";
import { HttpError, logError } from "../http";
import { dayOf } from "../progress";
import { type Me, limit } from "../users";
import { MODEL, type Usage, addUsage, ai, aiErrorText, aiReady, aiSettings, costOf, noUsage } from "./config";
import { BOOK_TOOL_DESCRIPTION, MARK_NO_BOOK, MARK_OFF_TOPIC, SYSTEM, instructions } from "./prompt";
import { screen } from "@/lib/ai/guard";
import { searchable } from "./docs";
import { type Hold, heldAsk, hold, release, replayOf, settle } from "./quota";
import { type Hit, quoteHit, searchBooks } from "./search";

export const chatSchema = z.object({
  /** Сұраудың өз белгісі (браузер жасайды): байланыс үзілсе, сол id-мен бұрынғы жауап қайта беріледі */
  id: z.uuid(),
  conversationId: z.uuid().nullable(),
  text: z.string().trim().min(1, "Сұрағыңды жаз.").max(4000, "Сұрақ тым ұзын: 4000 таңбадан аспасын."),
  mode: z.enum(MODES),
  style: z.enum(STYLES),
  scope: z.array(z.uuid()).max(20).optional(),
  /** Файл мен сурет жіберу өшірілген */
  image: z.never("HiSi AI-ға файл жіберу өшірілген. Сұрағыңды сөзбен жаз.").optional(),
  quote: z.object({ docId: z.uuid(), page: z.number().int().min(1).max(3000), text: z.string().trim().min(2).max(2000) }).optional(),
});
export type ChatIn = z.infer<typeof chatSchema>;

const EFFORT: Record<Style, "low" | "medium" | "high"> = { short: "low", full: "medium", simple: "medium", ubt: "medium", research: "high" };
const MAX_TOKENS: Record<Style, number> = { short: 6000, full: 12000, simple: 10000, ubt: 12000, research: 20000 };
const MAX_ROUNDS = 6;
/** Модель жауаптың орнына жазатын белгілер: кітапта жоқ / тарихқа қатысы жоқ не 18+. */
const MARKS = [MARK_NO_BOOK, MARK_OFF_TOPIC];

/** Бұрынғы жауаптардағы ⟦n⟧ белгілері модельге жіберілмейді: олар тек интерфейске арналған. */
const plain = (t: string) => t.replace(CITE_RE, "").trim();

/** Бүгін (UTC+5) осы оқушы неше сұрақ қойды, барлық оқушы қанша шығын жұмсады. Қатемен біткен сұрау оқушының шегіне кірмейді. */
export async function todayUse(db: Db, userId: string, now = Date.now()) {
  const day = dayOf(now);
  const [mine] = await db.select({ n: sql<number>`count(*)::int` }).from(s.aiUsage).where(and(eq(s.aiUsage.userId, userId), eq(s.aiUsage.day, day), eq(s.aiUsage.kind, "chat"), eq(s.aiUsage.ok, true)));
  const [quiz] = await db.select({ n: sql<number>`count(*)::int` }).from(s.aiUsage).where(and(eq(s.aiUsage.userId, userId), eq(s.aiUsage.day, day), eq(s.aiUsage.kind, "quiz"), eq(s.aiUsage.ok, true)));
  const [all] = await db.select({ c: sum(s.aiUsage.cost) }).from(s.aiUsage).where(eq(s.aiUsage.day, day));
  return { chats: mine?.n ?? 0, quizzes: quiz?.n ?? 0, cost: Number(all?.c ?? 0) };
}

/** Оқушының бүгін қалған ИИ сұраулары: сұрақ пен тест бір шектен алынады, тестке қосымша өз шегі бар. */
export function leftOf(st: { daily: number; quizDaily: number }, use: { chats: number; quizzes: number }) {
  const left = Math.max(0, st.daily - use.chats - use.quizzes);
  return { left, quizLeft: Math.max(0, Math.min(left, st.quizDaily - use.quizzes)) };
}

/** Техникалық қорғаныс: күндік сұрау саны (сұрақ + тест), жалпы бюджет, минуттағы жиілік. Әкімшіге сұрау саны шектелмейді. Апталық есеп бөлек (quota.ts). */
export async function checkLimits(db: Db, me: Me, kind: "chat" | "quiz") {
  const st = await aiSettings(db);
  const use = await todayUse(db, me.id);
  if (use.cost >= st.budget * 1_000_000) throw new HttpError(503, "HiSi AI бүгінге демалыста: платформаның күндік шегі толды. Ертең қайта келе ғой. «Тегін іздеу» режимі жұмыс істей береді.");
  if (me.role !== "admin") {
    const { left, quizLeft } = leftOf(st, use);
    if (!left) throw new HttpError(429, `Бүгінгі ${st.daily} сұрау бітті (сұрақ пен тест бірге есептеледі). Ертең жалғастырамыз. «Тегін іздеу» режимі жұмыс істей береді.`);
    if (kind === "quiz" && !quizLeft) throw new HttpError(429, `Бүгінгі тест шегі бітті (${st.quizDaily}). Ертең жалғастырамыз.`);
  }
  await limit(db, `ai:${kind}:${me.id}`, kind === "chat" ? 6 : 3, 60, new HttpError(429, "Сәл баяуырақ: бір минутта бірнеше сұрақтан артық қоюға болмайды."));
  return st;
}

export async function saveUsage(db: Db, userId: string | null, kind: string, u: Usage, ms: number, ok: boolean, model = MODEL) {
  await db.insert(s.aiUsage).values({ userId, kind, day: dayOf(Date.now()), model, inTokens: u.in, outTokens: u.out, cacheRead: u.read, cacheWrite: u.write, searches: u.searches, cost: costOf(u, model), ms, ok });
}

/** Кітап үзіндісі → Claude-тың search_result блогы. source жолы бойынша сілтеме қайтадан үзіндіге байланады. */
export const bookSource = (h: Hit) => `hisi://${h.docId}/${h.page}/${h.chunkId}`;
export function searchResult(h: Hit): BetaSearchResultBlockParam {
  const where = h.label ? `${h.label}-бет` : `PDF-тің ${h.page}-беті`;
  return { type: "search_result", source: bookSource(h), title: `${h.title}${h.grade ? ` (${h.grade})` : ""}, ${where}${h.heading ? ` · ${h.heading}` : ""}`, content: blocks(h.text).map((text) => ({ type: "text", text })), citations: { enabled: true } };
}

/** Чаттың бұрынғы хабарлары (тек мәтіні, тек иесінікі). but — қайта жіберілген сұрақтың өзі: ол тарихқа кірмейді. */
async function history(db: Db, me: Me, conversationId: string, but: string | null): Promise<BetaMessageParam[]> {
  const r = await db.select({ id: s.aiMessages.id, role: s.aiMessages.role, text: s.aiMessages.text, status: s.aiMessages.status }).from(s.aiMessages)
    .where(and(eq(s.aiMessages.conversationId, conversationId), eq(s.aiMessages.userId, me.id))).orderBy(desc(s.aiMessages.createdAt)).limit(16);
  const out: BetaMessageParam[] = [];
  for (const m of r.reverse()) {
    if (m.id === but) continue;
    if (m.role === "user") out.push({ role: "user", content: m.text });
    else if ((m.status === "done" || m.status === "stopped") && plain(m.text)) out.push({ role: "assistant", content: plain(m.text) });
    else if (m.status === "nobook") out.push({ role: "assistant", content: NO_BOOK_TEXT });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

/** Бірдей алғашқы сұраққа сақталған жауап. Кітапхана өзгерсе (жаңа индекс), кілт те өзгереді. */
async function cacheKeyOf(db: Db, x: ChatIn): Promise<string | null> {
  if (x.conversationId || x.quote || x.scope?.length) return null;
  const [v] = await db.select({ at: max(s.aiDocuments.indexedAt), n: sql<number>`count(*)::int` }).from(s.aiDocuments).where(and(isNull(s.aiDocuments.ownerId), eq(s.aiDocuments.enabled, true), eq(s.aiDocuments.status, "ready")));
  return createHash("sha256").update([x.mode, x.style, fold(x.text), v?.at?.getTime() ?? 0, v?.n ?? 0].join("|")).digest("base64url").slice(0, 32);
}

async function fromCache(db: Db, key: string, mode: Mode) {
  const ttl = mode === "books" ? 7 * 86_400_000 : 86_400_000;
  const [m] = await db.select().from(s.aiMessages).where(and(eq(s.aiMessages.cacheKey, key), eq(s.aiMessages.role, "assistant"), eq(s.aiMessages.status, "done"), gte(s.aiMessages.createdAt, new Date(Date.now() - ttl)))).orderBy(desc(s.aiMessages.createdAt)).limit(1);
  if (!m) return null;
  const src = await db.select().from(s.aiSources).where(eq(s.aiSources.messageId, m.id)).orderBy(asc(s.aiSources.n));
  return { text: m.text, sources: src };
}

/** Чатты ашады: бар болса — иесі тексеріледі, жоқ болса — жаңасы жасалады. */
async function openConv(db: Db, me: Me, x: Pick<ChatIn, "conversationId" | "scope" | "text">): Promise<{ id: string; title: string; scope: string[] }> {
  if (x.conversationId) {
    const [c] = await db.select({ id: s.aiConversations.id, title: s.aiConversations.title, scope: s.aiConversations.scope, userId: s.aiConversations.userId }).from(s.aiConversations).where(eq(s.aiConversations.id, x.conversationId));
    if (!c || c.userId !== me.id) throw new HttpError(404, "Чат табылмады.");
    if (x.scope) await db.update(s.aiConversations).set({ scope: x.scope }).where(eq(s.aiConversations.id, c.id));
    return c;
  }
  const [c] = await db.insert(s.aiConversations).values({ userId: me.id, title: titleOf(x.text), scope: x.scope ?? [] }).returning({ id: s.aiConversations.id, title: s.aiConversations.title, scope: s.aiConversations.scope });
  return c;
}

/** Белгіленген үзінді: мәтіні серверде кітаптың өз бетінен тексеріледі. */
async function quoted(db: Db, me: Me, x: ChatIn): Promise<{ attach: Attach[]; quote: Hit | null }> {
  const quote = x.quote ? await quoteHit(db, me, x.quote.docId, x.quote.page, x.quote.text) : null;
  return { quote, attach: quote ? [{ kind: "quote", name: quote.title, docId: quote.docId, page: quote.page }] : [] };
}

/** Сұрақты чатқа жазады. Үзіліп, орны қайтарылған сұрау қайта келсе, сол чат пен сол сұрақ қолданылады. */
async function ask(db: Db, me: Me, x: ChatIn, held: Hold) {
  const again = held.askId && held.conversationId ? held.conversationId : null;
  const conv = await openConv(db, me, again ? { ...x, conversationId: again } : x);
  const { quote, attach } = await quoted(db, me, x);
  if (!again) {
    const [m] = await db.insert(s.aiMessages).values({ conversationId: conv.id, userId: me.id, role: "user", text: x.text, mode: x.mode, style: x.style, attach }).returning({ id: s.aiMessages.id });
    await heldAsk(db, me.id, x.id, conv.id, m.id);
  }
  return { conv, quote };
}

/** Бұрын сақталған жауап: байланыс үзілген не батырма қайта басылған сұрауға. Шекке екінші рет кірмейді. */
async function* replay(db: Db, messageId: string | null): AsyncGenerator<ChatEvent> {
  const [r] = messageId ? await db.select({ m: s.aiMessages, title: s.aiConversations.title }).from(s.aiMessages).innerJoin(s.aiConversations, eq(s.aiConversations.id, s.aiMessages.conversationId)).where(eq(s.aiMessages.id, messageId)) : [];
  if (!r) throw new HttpError(410, "Бұл жауап өшірілген. Сұрағыңды қайта жаз.");
  const { m } = r;
  yield { t: "start", conversationId: m.conversationId, messageId: m.id, title: r.title };
  for (const x of await db.select().from(s.aiSources).where(eq(s.aiSources.messageId, m.id)).orderBy(asc(s.aiSources.n))) yield { t: "source", src: rowToSource(x) };
  if (m.status === "nobook") yield { t: "nobook" };
  else for (const part of m.text.match(/[\s\S]{1,600}/g) ?? []) yield { t: "text", v: part };
  yield { t: "done", messageId: m.id, status: m.status as MsgStatus, ms: m.ms ?? 0 };
}

/** Сәлем не рахметке ИИ-сіз дайын жауап: Claude шақырылмайды, шекке кірмейді. */
async function* reply(db: Db, me: Me, x: ChatIn, text: string): AsyncGenerator<ChatEvent> {
  await limit(db, `ai:find:${me.id}`, 20, 60, new HttpError(429, "Сәл баяуырақ: бір минутта 20 хабардан артық болмайды."));
  const conv = await openConv(db, me, x);
  await db.insert(s.aiMessages).values({ conversationId: conv.id, userId: me.id, role: "user", text: x.text, mode: x.mode, style: x.style, attach: [] });
  const messageId = randomUUID();
  yield { t: "start", conversationId: conv.id, messageId, title: conv.title };
  yield { t: "text", v: text };
  await db.insert(s.aiMessages).values({ id: messageId, conversationId: conv.id, userId: me.id, role: "assistant", text, mode: x.mode, style: x.style, status: "done", ms: 0 });
  await db.update(s.aiConversations).set({ updatedAt: new Date() }).where(eq(s.aiConversations.id, conv.id));
  yield { t: "done", messageId, status: "done", ms: 0 };
}

/** Тегін іздеу нәтижесінің мәтіні (көшіру, конспект және кейінгі сұрақтарға контекст үшін). */
export function findText(src: Extract<Source, { kind: "book" }>[]): string {
  if (!src.length) return FIND_NONE_TEXT;
  const items = src.map((x) => `**${x.n}. ${x.title}${x.grade ? `, ${x.grade}` : ""} — ${x.label ? `${x.label}-бет` : `PDF ${x.page}-бет`}${x.heading ? ` · ${x.heading}` : ""}**\n«${x.quote}» ${cite(x.n)}`);
  return [`Кітаптардан ${src.length} үзінді табылды. Бұл — тегін іздеу: төмендегі сөздер кітаптың өзінен алынды, оларды ИИ жазған жоқ.`, ...items].join("\n\n");
}

/**
 * Тегін іздеу: Claude шақырылмайды. Кітаптардан ең сай үзінділер табылып, әрқайсысынан сұраққа керек 1–3 сөйлем көрсетіледі.
 * Күндік сұрақ шегі мен бюджетке кірмейді, бірақ курсқа қосылмаған оқушының апталық есебіне кіреді.
 */
async function* find(db: Db, me: Me, x: ChatIn, now: number): AsyncGenerator<ChatEvent> {
  const st = await aiSettings(db);
  if (!st.books) throw new HttpError(403, "Кітаптан іздеу уақытша өшірулі.");
  await limit(db, `ai:find:${me.id}`, 20, 60, new HttpError(429, "Сәл баяуырақ: бір минутта 20 іздеуден артық болмайды."));
  const t0 = Date.now();
  const { conv, quote } = await ask(db, me, x, await hold(db, me, x.id, "find", now));
  const scope = x.scope ?? conv.scope;
  const messageId = randomUUID();
  yield { t: "start", conversationId: conv.id, messageId, title: conv.title };
  yield { t: "stage", s: "books" };

  // Белгіленген үзінді болса, сол үзіндіге ұқсас жерлер ізделеді (өз беті шығарылмайды)
  const q = quote ? `${x.text} ${quote.text.slice(0, 300)}` : x.text;
  const t = terms(q);
  // ИИ жоқ, сондықтан сұраққа әлсіз сай үзінділер алынып тасталады: сұрақ сөздерінің кемі жартысы болуы керек,
  // және ең сай үзінділерден көп қалмайтындары ғана көрсетіледі (үзіндіге ұқсас жер ізделгенде шек жұмсағырақ).
  const found = (await searchBooks(db, me, q, { scope, limit: 8 })).filter((h) => !quote || h.docId !== quote.docId || h.page !== quote.page)
    .map((h) => ({ h, r: relevance(t, h.text) })).filter((x) => x.r >= (quote ? 0.2 : 0.5));
  const best = Math.max(0, ...found.map((x) => x.r));
  const hits = found.filter((x) => quote || x.r >= best - 0.25).map((x) => x.h);
  const sources: Extract<Source, { kind: "book" }>[] = hits.map((h, i) => ({ n: i + 1, kind: "book", docId: h.docId, title: h.title, grade: h.grade, page: h.page, label: h.label, heading: h.heading, quote: snippet(h.text, t) }));
  for (const src of sources) yield { t: "source", src };
  const text = findText(sources);
  for (const part of text.match(/[\s\S]{1,600}/g) ?? []) yield { t: "text", v: part };

  const ms = Date.now() - t0;
  try {
    await db.transaction(async (tx0) => {
      const tx = tx0 as unknown as Db;
      await tx.insert(s.aiMessages).values({ id: messageId, conversationId: conv.id, userId: me.id, role: "assistant", text, mode: "find", style: x.style, status: "done", ms });
      if (sources.length) await tx.insert(s.aiSources).values(sources.map((src) => ({ messageId, n: src.n, kind: "book", docId: src.docId, page: src.page, label: src.label, heading: src.heading, title: src.title, quote: src.quote.slice(0, 1200) })));
      await tx.update(s.aiConversations).set({ updatedAt: new Date() }).where(eq(s.aiConversations.id, conv.id));
      // Ештеңе табылмаса, хабар есептелмейді
      if (sources.length) await settle(tx, me.id, x.id, { messageId });
    });
    // Талдау үшін: тегін іздеу саны мен табылмаған сұрақтар (шығыны 0)
    await saveUsage(db, me.id, "find", noUsage(), ms, true, "search");
  } catch (e) { logError("[ai] іздеуді сақтау", e); }
  yield { t: "done", messageId, status: "done", ms };
}

export const rowToSource = (r: typeof s.aiSources.$inferSelect, grade = ""): Source =>
  r.kind === "book"
    ? { n: r.n, kind: "book", docId: r.docId ?? "", title: r.title, grade, page: r.page ?? 1, label: r.label, heading: r.heading, quote: r.quote }
    : { n: r.n, kind: "web", url: r.url ?? "", title: r.title, domain: r.domain ?? "", age: r.age, quote: r.quote, trusted: r.trusted };

/**
 * Оқушы сұрағына жауап: оқиғалар ағыны (кезең, мәтін бөлігі, дереккөз, соңы).
 * Дереккөздер: кітап үзінділері (алдын ала іздеу + модельдің search_books құралы) және Claude-тың web_search құралы.
 * Әр сілтеме осы сұрауда шынымен алынған нәтижемен салыстырылады: тізімде жоқ сілтеме көрсетілмейді.
 *
 * Апталық есеп: орын модель шақырылмай тұрып алынады, жауап сақталған транзакцияда есептеледі. Ағын қай жерде үзілсе де, сақталмаған жауаптың орны қайтады.
 */
export async function* chat(db: Db, me: Me, x: ChatIn, signal: AbortSignal, now = Date.now()): AsyncGenerator<ChatEvent> {
  const old = await replayOf(db, me.id, x.id, now);
  if (old) { yield* replay(db, old.messageId); return; }
  try { yield* answer(db, me, x, signal, now); } finally { await release(db, me.id, x.id).catch((e) => logError("[ai] орынды қайтару", e)); }
}

async function* answer(db: Db, me: Me, x: ChatIn, signal: AbortSignal, now: number): AsyncGenerator<ChatEvent> {
  // Алғашқы тегін сүзгі: 18+ не мағынасыз сұрақ қабылданбайды, сәлемге ИИ-сіз жауап беріледі (күндік шекке кірмейді)
  const sc = screen(x.text);
  if (sc && sc.kind !== "greeting") throw new HttpError(400, sc.text);
  if (sc) { yield* reply(db, me, x, sc.text); return; }
  if (x.mode === "find") { yield* find(db, me, x, now); return; }
  if (!aiReady()) throw new HttpError(503, "HiSi AI әлі қосылмаған: серверге Claude API кілті қойылмаған. «Тегін іздеу» режимі жұмыс істейді.");
  const st = await checkLimits(db, me, "chat");
  const webOn = st.web && x.mode !== "books";
  const booksOn = st.books && x.mode !== "web";
  if (x.mode === "web" && !st.web) throw new HttpError(403, "HiSi AI тек кітаптан жауап береді. «Кітаптан» режимін таңда.");
  if (!booksOn && !webOn) throw new HttpError(403, "Кітаптан іздеу уақытша өшірулі.");
  const t0 = Date.now();

  const held = await hold(db, me, x.id, "chat", now);
  const past = x.conversationId ? await history(db, me, x.conversationId, held.askId) : [];
  const { conv, quote } = await ask(db, me, x, held);
  const scope = x.scope ?? conv.scope;
  const cacheKey = await cacheKeyOf(db, x);
  const messageId = randomUUID();
  yield { t: "start", conversationId: conv.id, messageId, title: conv.title };

  const usage = noUsage();
  let text = "";
  let status: MsgStatus = "done";
  const sources: Source[] = [];
  const keyN = new Map<string, number>();
  // kind: «nobook» — Claude шақырылмай, кітаптан ештеңе табылмады: шығыны 0, күндік те, апталық та шекке кірмейді
  const finish = async (kind: "chat" | "nobook" = "chat") => {
    const ms = Date.now() - t0;
    try {
      await db.transaction(async (tx0) => {
        const tx = tx0 as unknown as Db;
        await tx.insert(s.aiMessages).values({ id: messageId, conversationId: conv.id, userId: me.id, role: "assistant", text: status === "nobook" ? NO_BOOK_TEXT : text, mode: x.mode, style: x.style, status, cacheKey: status === "done" && sources.length ? cacheKey : null, ms });
        if (sources.length) await tx.insert(s.aiSources).values(sources.map((src) => src.kind === "book"
          ? { messageId, n: src.n, kind: "book", docId: src.docId, page: src.page, label: src.label, heading: src.heading, title: src.title, quote: src.quote.slice(0, 1200) }
          : { messageId, n: src.n, kind: "web", url: src.url, title: src.title, domain: src.domain, age: src.age, quote: src.quote.slice(0, 600), trusted: src.trusted }));
        await tx.update(s.aiConversations).set({ updatedAt: new Date() }).where(eq(s.aiConversations.id, conv.id));
        // Жауап пен есеп бір транзакцияда. Қате, бос не «кітапта жоқ» жауап есептелмейді
        if (status !== "error" && kind === "chat" && text.trim()) await settle(tx, me.id, x.id, { messageId });
      });
      await saveUsage(db, me.id, kind, usage, ms, status !== "error");
    } catch (e) { logError("[ai] жауапты сақтау", e); }
    return ms;
  };

  // Бірдей сұраққа жақында берілген жауап (тек алғашқы сұрақ, сурет пен үзіндісіз)
  if (cacheKey) {
    const hit = await fromCache(db, cacheKey, x.mode);
    if (hit) {
      for (const r of hit.sources) { const src = rowToSource(r); sources.push(src); yield { t: "source", src }; }
      text = hit.text;
      for (const part of text.match(/[\s\S]{1,400}/g) ?? []) yield { t: "text", v: part };
      const ms = await finish();
      yield { t: "done", messageId, status, ms };
      return;
    }
  }

  // Кітаптар: алдымен сұрақтың өзімен (алдыңғы сұрақ та ескеріледі) іздеу
  const given: Hit[] = [];
  const bySource = new Map<string, Hit>();
  const register = (h: Hit) => { given.push(h); bySource.set(bookSource(h), h); return searchResult(h); };
  const content: BetaContentBlockParam[] = [];
  yield { t: "stage", s: "analyze" };
  if (quote) content.push(register(quote));
  let bookCount = 0;
  if (booksOn) {
    yield { t: "stage", s: "books" };
    const lastQ = [...past].reverse().find((m) => m.role === "user");
    const q = x.text.length < 60 && typeof lastQ?.content === "string" ? `${x.text} ${lastQ.content.slice(0, 200)}` : x.text;
    const hits = (await searchBooks(db, me, q, { scope, limit: x.style === "research" ? 10 : 7 })).filter((h) => !quote || h.docId !== quote.docId || h.page !== quote.page);
    for (const h of hits) content.push(register(h));
    bookCount = (await searchable(db, scope)).length;
    // Интернет жоқ, кітаптан да ештеңе табылмады: Claude шақырылмайды (ақы төленбейді).
    if (!webOn && !hits.length && !quote) {
      status = "nobook";
      yield { t: "nobook" };
      const ms = await finish("nobook");
      yield { t: "done", messageId, status, ms };
      return;
    }
  }
  const intro = given.length ? (quote ? "Оқушы кітаптан бір үзіндіні белгіледі (бірінші дереккөз). " : "") + "Жоғарыда HiSi кітапханасынан табылған үзінділер берілді.\n\n" : "";
  content.push({ type: "text", text: `${intro}Оқушының сұрағы:\n${x.text}` });

  const tools: BetaToolUnion[] = [];
  if (booksOn && (given.length || bookCount)) tools.push({ name: "search_books", description: BOOK_TOOL_DESCRIPTION, input_schema: { type: "object", properties: { query: { type: "string", description: "Іздеу сөздері: 2–8 сөз, қазақша не орысша" } }, required: ["query"] }, eager_input_streaming: true });
  if (webOn) tools.push({ type: "web_search_20260318", name: "web_search", max_uses: x.style === "research" ? 6 : 4, allowed_callers: ["direct"], user_location: { type: "approximate", country: "KZ", timezone: "Asia/Almaty" }, ...(st.onlyTrusted && st.trusted.length ? { allowed_domains: st.trusted } : {}) });
  const mode: Mode = !webOn ? "books" : !booksOn || (!given.length && !bookCount) ? "web" : "auto";

  const messages: BetaMessageParam[] = [...past, { role: "user", content }];
  const web = new Map<string, { title: string; age: string | null }>();
  let usedWeb = false;
  let stage: Stage = "analyze";
  const say = function* (v: Stage) { if (v !== stage) { stage = v; yield { t: "stage", s: v } as ChatEvent; } };

  const addSource = (key: string, make: (n: number) => Source, quoteText: string): number => {
    const old = keyN.get(key);
    if (old) {
      const src = sources[old - 1];
      if (quoteText && !src.quote.includes(quoteText.slice(0, 40)) && src.quote.length < 900) src.quote = `${src.quote}${src.quote ? " … " : ""}${quoteText}`;
      return old;
    }
    const n = sources.length + 1;
    sources.push(make(n));
    keyN.set(key, n);
    return n;
  };

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      yield* say(given.length && usedWeb ? "compare" : given.length || usedWeb ? "write" : "analyze");
      const stream = ai().beta.messages.stream({
        model: MODEL,
        max_tokens: MAX_TOKENS[x.style],
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }, { type: "text", text: instructions(mode, x.style) }],
        messages,
        tools,
        output_config: { effort: EFFORT[x.style] },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      }, { signal });

      const kinds: string[] = [];
      const cites: unknown[][] = [];
      // Жауаптың басы белгі ([[NO_BOOK]] не [[OFF_TOPIC]]) емес екені анықталғанша оқушыға жіберілмей ұсталады
      let guard: string | null = "";
      let marker: string | null = null;
      for await (const ev of stream) {
        if (ev.type === "content_block_start") {
          const b = ev.content_block;
          kinds[ev.index] = b.type;
          if (b.type === "server_tool_use" && b.name === "web_search") { usedWeb = true; yield* say("web"); }
          else if (b.type === "web_search_tool_result") {
            if (Array.isArray(b.content)) for (const r of b.content) if (r.type === "web_search_result") web.set(r.url, { title: r.title, age: r.page_age ?? null });
            yield* say(given.length ? "compare" : "write");
          } else if (b.type === "tool_use" && b.name === "search_books") yield* say("books");
          else if (b.type === "text") cites[ev.index] = [];
        } else if (ev.type === "content_block_delta") {
          if (ev.delta.type === "text_delta") {
            if (marker) continue;
            let v = ev.delta.text;
            if (guard !== null) {
              guard += v;
              const g = guard.trimStart();
              const mk = MARKS.find((k) => g.startsWith(k));
              if (mk) { marker = mk; continue; }
              if (MARKS.some((k) => k.startsWith(g))) continue;
              v = guard;
              guard = null;
            }
            yield* say("write");
            text += v;
            yield { t: "text", v };
          } else if (ev.delta.type === "citations_delta") (cites[ev.index] ??= []).push(ev.delta.citation);
        } else if (ev.type === "content_block_stop" && kinds[ev.index] === "text") {
          if (marker) continue; // белгімен жауап берілді: сілтемелері де көрсетілмейді
          if (guard !== null && guard.trim() && !MARKS.some((k) => k.startsWith(guard!.trim()))) { yield* say("write"); text += guard; yield { t: "text", v: guard }; guard = null; }
          const ns = new Set<number>();
          for (const c of cites[ev.index] ?? []) {
            const cc = c as { type: string; source?: string; cited_text?: string; url?: string; title?: string | null };
            if (cc.type === "search_result_location" && cc.source) {
              const h = bySource.get(cc.source);
              if (!h) continue; // сұрауда берілмеген дереккөз — көрсетілмейді
              const isNew = !keyN.has(`b:${h.docId}:${h.page}`);
              const n = addSource(`b:${h.docId}:${h.page}`, (n) => ({ n, kind: "book", docId: h.docId, title: h.title, grade: h.grade, page: h.page, label: h.label, heading: h.heading, quote: cc.cited_text ?? "" }), cc.cited_text ?? "");
              ns.add(n);
              if (isNew) yield { t: "source", src: sources[n - 1] };
            } else if (cc.type === "web_search_result_location" && cc.url) {
              const w = web.get(cc.url);
              if (!w) continue; // іздеу нәтижесінде болмаған сайт — көрсетілмейді
              const key = `w:${cc.url.replace(/#.*$/, "")}`;
              const isNew = !keyN.has(key);
              const domain = domainOf(cc.url);
              const n = addSource(key, (n) => ({ n, kind: "web", url: cc.url!, title: w.title || cc.title || domain, domain, age: w.age, quote: cc.cited_text ?? "", trusted: isTrusted(domain, st.trusted) }), cc.cited_text ?? "");
              ns.add(n);
              if (isNew) yield { t: "source", src: sources[n - 1] };
            }
          }
          if (ns.size) { const v = [...ns].sort((a, b) => a - b).map(cite).join(""); text += v; yield { t: "text", v }; }
        }
      }
      const msg: BetaMessage = await stream.finalMessage();
      addUsage(usage, msg.usage);
      if (marker) {
        if (!text.trim()) {
          if (marker === MARK_NO_BOOK) { status = "nobook"; yield { t: "nobook" }; }
          else { status = "refusal"; sources.length = 0; text = OFF_TOPIC_TEXT; yield { t: "text", v: OFF_TOPIC_TEXT }; }
        }
        break;
      }
      if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content as BetaContentBlockParam[] }); continue; }
      if (msg.stop_reason === "tool_use") {
        const calls = msg.content.filter((b) => b.type === "tool_use" && b.name === "search_books");
        if (!calls.length) break;
        messages.push({ role: "assistant", content: msg.content as BetaContentBlockParam[] });
        yield* say("books");
        const results: BetaContentBlockParam[] = [];
        for (const c of calls) {
          if (c.type !== "tool_use") continue;
          const q = z.object({ query: z.string().trim().min(1).max(300) }).safeParse(c.input);
          if (!q.success) { results.push({ type: "tool_result", tool_use_id: c.id, is_error: true, content: [{ type: "text", text: "query өрісі керек: 2–8 сөз." }] }); continue; }
          const hits = (await searchBooks(db, me, q.data.query, { scope, limit: 6 })).filter((h) => !given.some((g) => g.chunkId === h.chunkId));
          results.push({ type: "tool_result", tool_use_id: c.id, content: hits.length ? hits.map(register) : [{ type: "text", text: "Кітаптардан бұл сұрау бойынша жаңа үзінді табылмады." } satisfies BetaTextBlockParam] });
        }
        messages.push({ role: "user", content: results });
        continue;
      }
      if (msg.stop_reason === "refusal") {
        status = "refusal";
        if (!text.trim()) { const v = "Кешір, бұл сұраққа жауап бере алмаймын. Сұрағыңды тарих тақырыбында басқаша қойып көр."; text = v; yield { t: "text", v }; }
      }
      break;
    }
    if (status === "done" && !text.trim()) { status = "error"; yield { t: "error", error: "Жауап бос болып шықты. Сұрақты сәл басқаша қойып көр." }; }
  } catch (e) {
    if (signal.aborted || e instanceof Anthropic.APIUserAbortError) status = "stopped";
    else {
      status = "error";
      logError("[ai] Claude", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
      yield { t: "error", error: aiErrorText(e, me.role === "admin") };
    }
  }
  const ms = await finish();
  yield { t: "done", messageId, status, ms };
}
