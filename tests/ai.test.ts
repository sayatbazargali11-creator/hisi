import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import Anthropic from "@anthropic-ai/sdk";
import { blocks, chunkPages, fold, hitWord, inferLabels, isRepeated, locate, markTerms, printedNumber, relevance, repeatedLines, snippet, stem, terms, titleOf, tsQuery } from "@/lib/ai/text";
import { type ChatEvent, DEFAULT_AI_SETTINGS, FIND_NONE_TEXT, NO_BOOK_TEXT, OFF_TOPIC_TEXT } from "@/lib/ai/types";
import { HELLO_TEXT, screen } from "@/lib/ai/guard";
import { analytics } from "@/server/ai/analytics";
import { seedContent } from "@/server/content";
import { readOffer, saveOffer } from "@/server/course";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { bookSource, chat, chatSchema, leftOf } from "@/server/ai/chat";
import { costOf, saveAiSettings, setAiClient, aiSettings } from "@/server/ai/config";
import { createDoc, deleteDoc, docFor, embedStep, findInDoc, indexDoc, listDocs, savePages } from "@/server/ai/docs";
import { createQuiz, submitQuiz, QUIZ_XP } from "@/server/ai/quiz";
import { searchBooks } from "@/server/ai/search";
import { conversation, createNote, listConversations, listNotes, wipe } from "@/server/ai/store";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";

/* Бұл файлдағы кітап мәтіндері — тек тексеруге арналған сынақ мәтіні, тарихи дереккөз емес. */

let db: Db;
const who: Record<string, Me> = {};
const is = (status: number) => (e: unknown) => e instanceof HttpError && e.status === status;

/* ───────────── Жалған Claude клиенті ───────────── */

type Block = { type: "text"; text: string; citations?: unknown[] } | { type: "tool_use"; id: string; name: string; input: unknown } | { type: "server_tool_use"; id: string; name: string; input: unknown } | { type: "web_search_tool_result"; tool_use_id: string; content: unknown };
type Reply = { content: Block[]; stop_reason: string };
let calls: { params: Record<string, unknown> }[] = [];
let script: (params: Record<string, unknown>, n: number) => Reply = () => ({ content: [{ type: "text", text: "Жауап." }], stop_reason: "end_turn" });

const fake = {
  beta: {
    messages: {
      stream(params: Record<string, unknown>, opts?: { signal?: AbortSignal }) {
        calls.push({ params: structuredClone(params) });
        const reply = script(params, calls.length);
        const usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: reply.content.filter((b) => b.type === "server_tool_use").length } };
        const events: unknown[] = [];
        reply.content.forEach((b, index) => {
          if (b.type === "text") {
            events.push({ type: "content_block_start", index, content_block: { type: "text", text: "", citations: null } });
            events.push({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
            for (const c of b.citations ?? []) events.push({ type: "content_block_delta", index, delta: { type: "citations_delta", citation: c } });
          } else events.push({ type: "content_block_start", index, content_block: b });
          events.push({ type: "content_block_stop", index });
        });
        return {
          async *[Symbol.asyncIterator]() { for (const e of events) { if (opts?.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" }); yield e; } },
          finalMessage: async () => ({ content: reply.content, stop_reason: reply.stop_reason, usage }),
        };
      },
    },
  },
} as unknown as Anthropic;

async function run(me: Me, input: Partial<ReturnType<typeof chatSchema.parse>> & { text: string }) {
  const x = chatSchema.parse({ id: randomUUID(), conversationId: null, mode: "auto", style: "short", ...input });
  // Минуттағы жиілік шегі бұл файлда тексерілмейді: тесттер бірінен соң бірі тез жүреді
  await db.delete(s.rateLimits);
  const out: ChatEvent[] = [];
  for await (const e of chat(db, me, x, new AbortController().signal)) out.push(e);
  return out;
}
const textOf = (ev: ChatEvent[]) => ev.filter((e) => e.t === "text").map((e) => (e as { v: string }).v).join("");

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  await seedContent(db);
  for (const [login, role] of [["boss", "admin"], ["aru", "student"], ["dana", "student"]] as const) {
    const id = await createUser(db, accountSchema.parse({ login, password: "uzyn-qupiya-soz", nick: login, grade: "11-сынып" }), role);
    who[login] = (await findUser(db, id))!;
  }
  // Апталық шек (quota.test) бұл файлдағы сұрақтарға кедергі болмасын
  await saveOffer(db, who.boss, { ...(await readOffer(db)), aiWeekly: 200 });
  setAiClient(fake);
  // Әдепкі шек (күніне 10) бұл файлдағы көп сұрақты тестке жетпейді: шектің өзі бөлек тексеріледі
  await saveAiSettings(db, { ...DEFAULT_AI_SETTINGS, daily: 50, quizDaily: 20 });
});

/* ───────────── Мәтін құралдары ───────────── */

test("қазақ әріптері біріздендіріледі, жалғаулар алынады", () => {
  assert.equal(fold("Қасым хандығының «Қасқа жолы»!"), "касым хандыгынын каска жолы");
  assert.ok(stem(fold("Кенесарының")).startsWith("кенесар"));
  assert.ok(stem(fold("хандығы")).startsWith("ханды") || stem(fold("хандығы")) === "хандыг".slice(0, 5));
  assert.equal(stem("1465"), "1465");
});

test("сұрақ терминдерге айналады: сұраулы сөздер түседі, ғасыр мен нұсқа атаулар қосылады", () => {
  const t = terms("Абылай ханның саясатын түсіндір");
  assert.ok(t.stems.some((x) => x.startsWith("абыла")));
  assert.ok(!t.stems.some((x) => x.startsWith("тусинд")));
  assert.ok(t.variants.some((v) => v.join(" ").includes("аблай")), JSON.stringify(t.variants));
  const c = terms("XV ғасырдағы оқиғалар");
  assert.ok(c.numbers.includes("15"));
  const q = tsQuery(terms("Алтын Орда неге ыдырады?"), true)!;
  assert.match(q, /'алтын':\*/);
  assert.match(q, /золот/);
  assert.equal(/[;()]\s*drop/i.test(tsQuery(terms("'); drop table users; --"), false) ?? ""), false);
});

test("беттер үзінділерге бөлінеді, тақырып келесі бетке жалғасады, бет шекарасы бұзылмайды", () => {
  const long = Array.from({ length: 30 }, (_, i) => `Сынақ сөйлемі нөмір ${i + 1} осында тұр.`).join(" ");
  const ch = chunkPages([{ n: 2, text: long, heading: null }, { n: 1, text: `Кіріспе мәтін бірінші бетте жазылған және ол жеткілікті ұзын.`, heading: "§ 1. Сынақ тақырыбы" }], 300);
  assert.equal(ch[0].page, 1);
  assert.ok(ch.length >= 3);
  assert.ok(ch.every((c) => c.text.length <= 340));
  assert.ok(ch.filter((c) => c.page === 2).every((c) => c.heading === "§ 1. Сынақ тақырыбы"));
  assert.ok(blocks("Бір. Екі сөйлем. Үш.", 8).length >= 2);
});

test("баспа нөмірі табылады, қалған беттерге ығысу бойынша қойылады", () => {
  assert.equal(printedNumber(["12", "мәтін", "мәтін"]), 12);
  assert.equal(printedNumber(["Тақырып", "мәтін", "— 7 —"]), 7);
  assert.equal(printedNumber(["Тақырып", "1916 жылы"]), null);
  const found = [null, null, 1, 2, null, 4, 5, 6, null, 8];
  assert.deepEqual(inferLabels(found), [null, null, "1", "2", "3", "4", "5", "6", "7", "8"]);
  assert.deepEqual(inferLabels([null, null], ["i", "ii"]), ["i", "ii"]);
});

test("дәйексөз беттің мәтін бөліктерінен табылады", () => {
  const parts = ["Бірінші жол. ", "Абылай ханның ", "сыртқы саясаты ", "көпвекторлы болды.", " Басқа мәтін."];
  assert.deepEqual(locate(parts, "Абылай ханның сыртқы саясаты көпвекторлы болды"), [1, 2, 3]);
  assert.deepEqual(locate(parts, "мүлде жоқ сөйлем осында"), []);
  assert.equal(titleOf("  Қазақ хандығы қалай құрылды?  "), "Қазақ хандығы қалай құрылды");
});

test("тегін іздеу: үзіндіден сұраққа сай сөйлем алынады, сұрақ сөздері белгіленеді", () => {
  const t = terms("Абылай ханның саясаты қандай болды?");
  assert.ok(hitWord(t, "Абылай"));
  assert.ok(hitWord(t, "саясаты,"));
  assert.ok(!hitWord(t, "келіссөз"));
  const filler = Array.from({ length: 12 }, (_, i) => `Сынақ сөйлемі ${i + 1} мұнда тұр.`).join(" ");
  const text = `${filler} Абылай ханның сыртқы саясаты көпвекторлы болды. Ол көрші елдермен келіссөз жүргізді. ${filler}`;
  const s = snippet(text, t, 120);
  assert.ok(s.includes("Абылай ханның сыртқы саясаты көпвекторлы болды."), s);
  assert.ok(text.includes(s), "үзінді мәтіннің өз бөлігі болуы керек");
  assert.ok(s.length <= 120 * 1.25 + 40, String(s.length));
  const parts = markTerms("Абылай ханның сыртқы саясаты, 1771 жылы.", terms("Абылай саясаты 1771"));
  assert.equal(parts.map((x) => x.s).join(""), "Абылай ханның сыртқы саясаты, 1771 жылы.");
  const hits = parts.filter((x) => x.hit).map((x) => x.s);
  assert.ok(hits.includes("Абылай") && hits.includes("саясаты") && hits.includes("1771"), JSON.stringify(parts));
  assert.ok(!hits.includes("сыртқы"));
  // Нұсқа атаудың жалпы сөзі («керей хан» → «хан») өздігінен белгіленбейді
  const kj = markTerms("Керей мен Жәнібек Әбілқайыр ханның билігіне наразы болды.", terms("Керей мен Жәнібек кім болған?")).filter((x) => x.hit).map((x) => x.s);
  assert.ok(kj.includes("Керей") && kj.includes("Жәнібек"), JSON.stringify(kj));
  assert.ok(!kj.includes("ханның"), JSON.stringify(kj));
  // Сұрақтың үштен бір сөзі ғана кездескен үзінді сай емес; басқаша жазылған есім (Аблай/Абылай) есептеледі
  assert.ok(relevance(terms("Квантты физика заңдары"), "Қасым хан «Қасым ханның қасқа жолы» деген заңдар жинағын енгізді.") < 0.5);
  assert.ok(relevance(terms("Аблай саясаты"), "Абылай ханның сыртқы саясаты көпвекторлы болды.") >= 0.99);
});

/* ───────────── Кітаптар ───────────── */

let bookId = "";
const SHA = "a".repeat(64);
const PAGES = [
  { n: 1, label: null, heading: null, text: "Сынақ оқулығы. Бұл бет мұқабадан кейінгі бет.", ocr: false },
  { n: 2, label: "1", heading: "§ 1. Сынақ: Қазақ хандығының құрылуы", text: "Сынақ мәтіні. Қазақ хандығының құрылуы Керей мен Жәнібек сұлтандардың есімімен байланысты. Олар Шу мен Талас өңіріне қоныс аударды.", ocr: false },
  { n: 3, label: "2", heading: null, text: "Сынақ мәтіні. Абылай ханның сыртқы саясаты көпвекторлы болды. Ол көрші елдермен келіссөз жүргізді.", ocr: true },
  { n: 4, label: "3", heading: "§ 2. Сынақ: Алтын Орда", text: "Сынақ мәтіні. Алтын Орданың ыдырауына ішкі тартыстар себеп болды деп жазылған.", ocr: false },
];

test("кітапханаға кітапты тек әкімші қосады; беттер, индекс, іздеу жұмыс істейді", async () => {
  const meta = { title: "Сынақ оқулығы", author: "", publisher: "", year: null, grade: "10-сынып", subject: "Қазақстан тарихы", lang: "kk" as const };
  await assert.rejects(createDoc(db, who.aru, { library: true, meta, size: 1000, sha256: SHA, pages: 4 }), is(403));
  bookId = (await createDoc(db, who.boss, { library: true, meta, size: 1000, sha256: SHA, pages: 4 })).id;
  await assert.rejects(createDoc(db, who.boss, { library: true, meta, size: 1000, sha256: SHA, pages: 4 }), is(409));
  // Дайын болмаған кітап оқушыға көрінбейді
  await assert.rejects(docFor(db, who.aru, bookId), is(404));
  await assert.rejects(savePages(db, who.aru, bookId, { pages: PAGES }), is(403));
  await savePages(db, who.boss, bookId, { status: "indexing", pages: PAGES });
  const r = await indexDoc(db, who.boss, bookId);
  assert.equal(r.status, "ready");
  const d = await docFor(db, who.aru, bookId);
  assert.equal(d.ocrPages, 1);
  assert.ok((await listDocs(db, who.aru)).some((x) => x.id === bookId));
  const hits = await searchBooks(db, who.aru, "Абылай ханның саясатын түсіндір");
  assert.equal(hits[0]?.page, 3);
  assert.equal(hits[0]?.label, "2");
  const h2 = await searchBooks(db, who.aru, "Золотая Орда почему распалась");
  assert.equal(h2[0]?.page, 4, "орысша сұрақ та қазақ мәтінінен табылады");
  assert.equal((await searchBooks(db, who.aru, "мүлде басқа нәрсе квантты физика")).length, 0);
  assert.deepEqual((await findInDoc(db, bookId, "Жәнібек")).map((x) => x.n), [2]);
});

test("әр бетте қайталанатын су белгісі мәтіннен алынады; OCR-дағы қате нұсқасы да танылады", () => {
  const wm1 = "Все учебники Казахстана ищите на сайтах OKULYK.COM и OKULYK.KZ *";
  const wm2 = "Книга предоставлена исключительно в образовательных целях согласно Приказа Министра образования";
  const pages = Array.from({ length: 10 }, (_, i) => [wm1, `${i + 12}`, wm2]);
  pages[3] = [wm1, "§ 4. Абылай хан", "Абылай ханның сыртқы саясаты көпвекторлы болды.", wm2];
  const rep = repeatedLines(pages);
  assert.equal(rep.size, 2);
  assert.ok(isRepeated(wm1, rep) && isRepeated(wm2, rep));
  assert.ok(isRepeated("Все учебники Казахстана нщите на сайтах OKULYK.COM и OKULYK KZ", rep), "OCR қатесі бар нұсқа");
  assert.ok(isRepeated("Книга предоставлена исключительно в образовательных", rep), "жолдың бір бөлігі");
  assert.ok(isRepeated("Все учебники Казахстана ищите на сайтах ОКІЛІ ҮК.СОМи ОКІЛҮК.К2%", rep), "латын әріптері суреттен кирилл болып оқылған");
  assert.equal(isRepeated(`${wm1} Абылай ханның сыртқы саясаты көпвекторлы болды, ол көрші елдермен келіссөз жүргізді.`, rep), false, "су белгісі мәтінмен бір жолға қосылса, жол сақталады");
  for (const l of ["§ 4. Абылай хан", "Абылай ханның сыртқы саясаты көпвекторлы болды.", "Қазақстан тарихы", "1465"]) assert.equal(isRepeated(l, rep), false, l);
  // Үлгі тым аз болса не жол сирек кездессе, ештеңе алынбайды
  assert.equal(repeatedLines(pages.slice(0, 3)).size, 0);
  assert.equal(repeatedLines([[wm1], ["а"], ["б"], ["в"], ["г"]]).size, 0);
});

test("әкімші кітапханасында тек су белгісі оқылған кітап белгіленеді", async () => {
  const meta = { title: "Су белгілі кітап", author: "", publisher: "", year: null, grade: "9-сынып", subject: "Қазақстан тарихы", lang: "kk" as const };
  const { id } = await createDoc(db, who.boss, { library: true, meta, size: 2000, sha256: "c".repeat(64), pages: 12 });
  const wm = "Все учебники Казахстана ищите на сайтах OKULYK.COM и OKULYK.KZ * Книга предоставлена исключительно в образовательных целях";
  await savePages(db, who.boss, id, { status: "indexing", pages: Array.from({ length: 12 }, (_, i) => ({ n: i + 1, label: null, heading: null, text: `${wm}\n${i + 3}`, ocr: false })) });
  await indexDoc(db, who.boss, id);
  const all = await listDocs(db, who.boss, true);
  assert.equal(all.find((d) => d.id === id)?.sameText, true);
  assert.notEqual(all.find((d) => d.id === bookId)?.sameText, true);
  assert.equal((await listDocs(db, who.aru)).find((d) => d.id === id)?.sameText, undefined, "оқушыға бұл белгі берілмейді");
  await deleteDoc(db, who.boss, id);
});

test("Voyage кілті қате болса, кітап «Дайын» болады (сөз бойынша іздеу), себебі әкімшіге айтылады", async () => {
  // PGlite-та pgvector жоқ: кестені қарапайым түрде ашып, вектор қосулы деп белгілейміз
  await db.execute(sql`create table if not exists ai_embeddings (chunk_id bigint primary key, doc_id uuid, model text, embedding text)`);
  const g = globalThis as unknown as { __hisiVector?: boolean };
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  process.env.VOYAGE_API_KEY = "test-key";
  g.__hisiVector = true;
  globalThis.fetch = (async (u: string | URL | Request) => { asked.push(String(u)); return new Response(JSON.stringify({ detail: "Provided API key is invalid." }), { status: 401 }); }) as typeof fetch;
  try {
    const meta = { title: "Вектор сынағы", author: "", publisher: "", year: null, grade: "9-сынып", subject: "Қазақстан тарихы", lang: "kk" as const };
    const { id } = await createDoc(db, who.boss, { library: true, meta, size: 900, sha256: "d".repeat(64), pages: 1 });
    await savePages(db, who.boss, id, { status: "indexing", pages: [{ n: 1, label: null, heading: null, text: "Абылай хан Орта жүздің ханы болды, ол Қазақ хандығын біріктіруге тырысты.", ocr: false }] });
    const ix = await indexDoc(db, who.boss, id);
    assert.equal(ix.status, "indexing");
    const r = await embedStep(db, who.boss, id);
    assert.equal(r.status, "ready");
    assert.match(r.note ?? "", /Voyage кілті қабылданбады/);
    assert.equal(asked.length, 1, "401 қайталанбайды");
    assert.match(asked[0], /ai\.mongodb\.com/);
    assert.equal((await docFor(db, who.boss, id, true)).status, "ready");
    const logs = await db.select().from(s.adminLogs).where(eq(s.adminLogs.target, id));
    assert.ok(logs.some((l) => l.action === "ai.doc.embed_error"));
    await deleteDoc(db, who.boss, id);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.VOYAGE_API_KEY;
    g.__hisiVector = undefined;
    await db.execute(sql`drop table if exists ai_embeddings`);
  }
});

test("жеке файл жүктеу мен индекстеу серверде өшірулі, бұрынғы файл өшпейді және тек иесіне ашылады", async () => {
  const meta = { title: "Менің конспектім", author: "", publisher: "", year: null, grade: "", subject: "", lang: "kk" as const };
  const file = { library: false, meta, size: 500, sha256: "b".repeat(64), pages: 1 };
  // Жаңа жеке файлды оқушы да, әкімші де жүктей алмайды. Кітапхананы оқушы толтыра алмайды
  for (const me of [who.dana, who.boss]) await assert.rejects(createDoc(db, me, file), is(410));
  await assert.rejects(createDoc(db, who.dana, { ...file, library: true }), is(403));
  assert.equal((await db.select().from(s.aiDocuments).where(eq(s.aiDocuments.sha256, file.sha256))).length, 0);
  // Осы өзгеріске дейін жүктелген файл
  const [{ id }] = await db.insert(s.aiDocuments).values({ ...meta, ownerId: who.dana.id, status: "ready", pages: 1, chunks: 1, size: 500, sha256: file.sha256, createdBy: who.dana.id }).returning({ id: s.aiDocuments.id });
  const text = "Сынақ конспект: Тәуке ханның Жеті жарғысы туралы жеке жазба.";
  await db.insert(s.aiDocumentPages).values({ docId: id, n: 1, text }); await db.insert(s.aiDocumentChunks).values({ docId: id, page: 1, text, norm: fold(text) });
  // Бұрынғы жауаптың дереккөзі иесіне ашылады, бірақ жаңадан индекстелмейді, тізімде де, іздеуде де жоқ
  assert.equal((await docFor(db, who.dana, id)).title, meta.title);
  await assert.rejects(savePages(db, who.dana, id, { pages: [{ n: 1, label: null, heading: null, text, ocr: false }] }), is(410));
  await assert.rejects(indexDoc(db, who.dana, id), is(410));
  assert.ok(!(await listDocs(db, who.dana)).some((d) => d.id === id));
  for (const me of [who.dana, who.aru]) assert.equal((await searchBooks(db, me, "Жеті жарғы")).length, 0);
  await assert.rejects(docFor(db, who.aru, id), is(404));
  await assert.rejects(deleteDoc(db, who.aru, id), is(404));
  assert.equal((await db.select().from(s.aiDocuments).where(eq(s.aiDocuments.id, id))).length, 1);
  await deleteDoc(db, who.dana, id);
});

/* ───────────── Чат ───────────── */

test("жауап кітап үзіндісіне сүйенеді: сілтеме тексеріледі, жоқ дереккөз көрсетілмейді", async () => {
  calls = [];
  script = (params) => {
    const content = (params.messages as { content: { type: string; source?: string }[] }[]).at(-1)!.content;
    const sr = content.filter((b) => b.type === "search_result");
    return {
      content: [
        { type: "text", text: "Оқулықта Абылай ханның сыртқы саясаты көпвекторлы болды деп жазылған.", citations: [
          { type: "search_result_location", source: sr[0].source, cited_text: "Абылай ханның сыртқы саясаты көпвекторлы болды.", search_result_index: 0, start_block_index: 0, end_block_index: 0, title: "x" },
          { type: "search_result_location", source: "hisi://00000000-0000-4000-8000-000000000000/9/9", cited_text: "ойдан шыққан", search_result_index: 5, start_block_index: 0, end_block_index: 0, title: "жоқ" },
          { type: "web_search_result_location", url: "https://example.com/fake", title: "Жоқ сайт", cited_text: "ойдан", encrypted_index: "x" },
        ] },
        { type: "text", text: " Қосымша түсіндірме." },
      ],
      stop_reason: "end_turn",
    };
  };
  const ev = await run(who.aru, { text: "Абылай ханның саясатын түсіндір", mode: "books" });
  const sources = ev.filter((e) => e.t === "source");
  assert.equal(sources.length, 1, "тек шынымен берілген үзінді дереккөз болады");
  const src = (sources[0] as { src: { kind: string; page: number; label: string } }).src;
  assert.equal(src.kind, "book");
  assert.equal(src.page, 3);
  assert.equal(src.label, "2");
  assert.match(textOf(ev), /көпвекторлы болды деп жазылған\.⟦1⟧ Қосымша/);
  const done = ev.at(-1) as { t: string; status: string; messageId: string };
  assert.equal(done.status, "done");
  // Модельге берілген сұрауда: кітап үзіндісі citations қосулы search_result ретінде, оқушының аты жоқ, web_search жоқ («Кітаптан»)
  const p = calls[0].params;
  const blocks0 = (p.messages as { content: { type: string; citations?: { enabled: boolean } }[] }[]).at(-1)!.content;
  assert.ok(blocks0.some((b) => b.type === "search_result" && b.citations?.enabled));
  assert.equal(JSON.stringify(p).includes("aru"), false);
  assert.equal(((p.tools as { name: string }[]) ?? []).some((t) => t.name === "web_search"), false);
  assert.deepEqual(p.fallbacks, "default");
  // Сақталды: хабарлар, дереккөз
  const conv = ev[0] as { conversationId: string };
  const { messages } = await conversation(db, who.aru, conv.conversationId);
  assert.equal(messages.length, 2);
  assert.equal(messages[1].sources.length, 1);
  await assert.rejects(conversation(db, who.dana, conv.conversationId), is(404));
});

test("«Кітаптан» режимінде кітапта жоқ сұраққа модель шақырылмай, «табылмады» деген жауап беріледі", async () => {
  calls = [];
  const ev = await run(who.aru, { text: "Квантты физика заңдары", mode: "books" });
  assert.ok(ev.some((e) => e.t === "nobook"));
  assert.equal(calls.length, 0);
  const conv = ev[0] as { conversationId: string };
  const { messages } = await conversation(db, who.aru, conv.conversationId);
  assert.equal(messages[1].text, NO_BOOK_TEXT);
  assert.equal(messages[1].status, "nobook");
});

test("интернеттен табылған сайт сілтемесі тек іздеу нәтижесінде болса ғана көрсетіледі; search_books құралы жұмыс істейді", async () => {
  // Интернеттен іздеу әдепкіде өшірулі: бұл тест оны серверде (HISI_AI_WEB=1) қосып тексереді
  process.env.HISI_AI_WEB = "1";
  const st0 = await aiSettings(db);
  await saveAiSettings(db, { ...st0, web: true });
  try {
  calls = [];
  script = (_p, n) => n === 1
    ? { content: [{ type: "tool_use", id: "tu1", name: "search_books", input: { query: "Керей Жәнібек" } }], stop_reason: "tool_use" }
    : {
        content: [
          { type: "server_tool_use", id: "ws1", name: "web_search", input: { query: "Қазақ хандығы құрылуы" } },
          { type: "web_search_tool_result", tool_use_id: "ws1", content: [{ type: "web_search_result", url: "https://e-history.kz/kz/test", title: "Сынақ беті", encrypted_content: "x", page_age: "2024" }] },
          { type: "text", text: "Интернеттегі дереккөзде де осылай.", citations: [{ type: "web_search_result_location", url: "https://e-history.kz/kz/test", title: "Сынақ беті", cited_text: "сынақ дәйексөзі", encrypted_index: "x" }] },
        ],
        stop_reason: "end_turn",
      };
  const ev = await run(who.aru, { text: "Қазақ хандығы қалай құрылды?", mode: "auto" });
  assert.equal(calls.length, 2);
  const tr = (calls[1].params.messages as { role: string; content: { type: string; content?: { type: string }[] }[] }[]).at(-1)!;
  assert.equal(tr.content[0].type, "tool_result");
  assert.ok(tr.content[0].content!.every((b) => b.type === "search_result") || tr.content[0].content![0].type === "text");
  const stages = ev.filter((e) => e.t === "stage").map((e) => (e as { s: string }).s);
  assert.ok(stages.includes("books") && stages.includes("web"), stages.join());
  const web = ev.filter((e) => e.t === "source").map((e) => (e as { src: { kind: string; trusted?: boolean; domain?: string } }).src).find((x) => x.kind === "web");
  assert.equal(web?.domain, "e-history.kz");
  assert.equal(web?.trusted, true);
  } finally {
    delete process.env.HISI_AI_WEB;
    await saveAiSettings(db, st0);
  }
});

test("HiSi AI тек кітаптан: интернет құралы берілмейді, әкімші қосса да; кітапта жоқ сұраққа Claude шақырылмайды және шекке кірмейді", async () => {
  const st0 = await aiSettings(db);
  assert.equal(st0.web, false);
  await saveAiSettings(db, { ...st0, web: true });
  assert.equal((await aiSettings(db)).web, false, "HISI_AI_WEB жоқ болса, баптау интернетті қоса алмайды");
  calls = [];
  script = () => ({ content: [{ type: "text", text: "Оқулықта былай жазылған." }], stop_reason: "end_turn" });
  await run(who.aru, { text: "Абылай ханның сыртқы саясаты", mode: "auto" });
  assert.equal(calls.length, 1);
  const tools = calls[0].params.tools as { name: string }[];
  assert.ok(!tools.some((t) => t.name === "web_search"), JSON.stringify(tools.map((t) => t.name)));
  assert.ok(JSON.stringify(calls[0].params.system).includes("[[OFF_TOPIC]]"));
  await assert.rejects(run(who.aru, { text: "Интернеттен ізде", mode: "web" }), is(403));
  // «Автоматты» режимде де кітапта жоқ сұрақ Claude-сыз «табылмады» болады
  calls = [];
  const before = (await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.aru.id))).filter((u) => u.kind === "chat").length;
  const ev = await run(who.aru, { text: "Квантты физика заңдары", mode: "auto" });
  assert.ok(ev.some((e) => e.t === "nobook"));
  assert.equal(calls.length, 0);
  const after = (await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.aru.id))).filter((u) => u.kind === "chat").length;
  assert.equal(after, before, "табылмаған сұрақ күндік шекке кірмейді");
  await saveAiSettings(db, st0);
});

test("18+ және мағынасыз сұрақ Claude-сыз қабылданбайды, сәлемге дайын жауап; тарихқа қатысы жоқ сұраққа модель жауап жазбайды", async () => {
  calls = [];
  const use0 = (await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.aru.id))).length;
  for (const q of ["секс туралы айтшы", "Порнография деген не", "сен хуйня", "18+ видео", "send nudes", "сігейін сені", "???"]) {
    await assert.rejects(run(who.aru, { text: q, mode: "books" }), is(400), q);
  }
  const hi = await run(who.aru, { text: "Сәлем!", mode: "books" });
  assert.equal(textOf(hi), HELLO_TEXT);
  assert.equal(calls.length, 0);
  assert.equal((await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.aru.id))).length, use0, "сүзгі мен сәлем шекке кірмейді");
  // Кітаптан үзінді табылды, бірақ сұрақ мағынасыз — модель [[OFF_TOPIC]] қайтарады
  script = () => ({ content: [{ type: "text", text: "[[OFF_TOPIC]]" }], stop_reason: "end_turn" });
  const ev = await run(who.aru, { text: "Абылай хан TikTok-та неше лайк жинады?", mode: "books" });
  assert.equal(calls.length, 1);
  assert.equal(textOf(ev), OFF_TOPIC_TEXT);
  assert.equal(ev.filter((e) => e.t === "source").length, 0);
  assert.equal((ev.at(-1) as { status: string }).status, "refusal");
  const { messages } = await conversation(db, who.aru, (ev[0] as { conversationId: string }).conversationId);
  assert.equal(messages[1].status, "refusal");
  assert.equal(messages[1].text, OFF_TOPIC_TEXT);
});

test("Claude есебінде қаражат жоқ болса, әкімшіге себебі, оқушыға тегін іздеу ұсынылады; шекке кірмейді", async () => {
  const credit = () => { throw new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }, "Your credit balance is too low to access the Anthropic API.", new Headers()); };
  script = credit;
  const st = (await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.dana.id))).filter((u) => u.ok && u.kind === "chat").length;
  const ev = await run(who.dana, { text: "Абылай ханның сыртқы саясаты", mode: "books" });
  const err = ev.find((e) => e.t === "error") as { error: string } | undefined;
  assert.match(err?.error ?? "", /Тегін іздеу/);
  assert.doesNotMatch(err?.error ?? "", /Billing/);
  assert.equal((ev.at(-1) as { status: string }).status, "error");
  assert.equal((await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.dana.id))).filter((u) => u.ok && u.kind === "chat").length, st, "қате сұрау күндік шекке кірмейді");
  const adm = await run(who.boss, { text: "Абылай ханның сыртқы саясаты", mode: "books" });
  assert.match((adm.find((e) => e.t === "error") as { error: string }).error, /Billing/);
  // Тест құрастыру да түсінікті 503 қайтарады
  await assert.rejects(createQuiz(db, who.boss, { id: randomUUID(), topic: "Абылай хан, Қазақ хандығы, Алтын Орда", count: 5, level: "easy", source: "book", conversationId: null }), (e: unknown) => e instanceof HttpError && e.status === 503 && /Billing/.test(e.message));
  script = () => ({ content: [{ type: "text", text: "Жауап." }], stop_reason: "end_turn" });
});

test("сүзгі тарихи сөздерді 18+ деп қателеспейді", () => {
  for (const q of ["Сексенінші жылдардағы Желтоқсан оқиғасы", "1986 жылы сексен адам", "Сексеуіл қай жерде өседі?", "Ашаршылық 1932 жылы қалай болды?", "Ақтабан шұбырынды", "Соғыс кезіндегі қуғын-сүргін", "Сырым Датұлы көтерілісі", "XVIII ғасырдағы жоңғар шапқыншылығы", "Сәлем, Абылай хан кім?"]) assert.equal(screen(q), null, q);
  assert.equal(screen("Рахмет!")?.kind, "greeting");
  assert.equal(screen("а")?.kind, "empty");
  assert.equal(screen("Секс")?.kind, "adult");
  assert.equal(screen("ЕБАТЬ")?.kind, "adult");
  assert.equal(screen("қотағым")?.kind, "adult");
});

test("күндік шек: сұрақ пен тест бір шектен алынады", () => {
  assert.deepEqual(leftOf({ daily: 10, quizDaily: 5 }, { chats: 7, quizzes: 2 }), { left: 1, quizLeft: 1 });
  assert.deepEqual(leftOf({ daily: 10, quizDaily: 5 }, { chats: 0, quizzes: 5 }), { left: 5, quizLeft: 0 });
  assert.deepEqual(leftOf({ daily: 10, quizDaily: 5 }, { chats: 12, quizzes: 0 }), { left: 0, quizLeft: 0 });
  assert.equal(DEFAULT_AI_SETTINGS.daily, 10);
  assert.equal(DEFAULT_AI_SETTINGS.web, false);
});

test("жалғасқан сұрақта бұрынғы хабарлар белгісіз беріледі; бөтен чатқа жазуға болмайды", async () => {
  calls = [];
  script = () => ({ content: [{ type: "text", text: "Жалғасы." }], stop_reason: "end_turn" });
  const first = await run(who.aru, { text: "Абылай хан туралы", mode: "books" });
  const cid = (first[0] as { conversationId: string }).conversationId;
  await run(who.aru, { text: "Тағы айтшы", mode: "books", conversationId: cid });
  const msgs = calls.at(-1)!.params.messages as { role: string; content: unknown }[];
  assert.equal(msgs[0].role, "user");
  assert.equal(msgs[1].role, "assistant");
  assert.equal(String(msgs[1].content).includes("⟦"), false);
  await assert.rejects(run(who.dana, { text: "бөтен чат", conversationId: cid }), is(404));
  assert.ok((await listConversations(db, who.aru, "Абылай")).length >= 1);
});

test("күндік шек пен бюджет серверде тексеріледі", async () => {
  const st = await aiSettings(db);
  await saveAiSettings(db, { ...st, daily: 1 });
  script = () => ({ content: [{ type: "text", text: "Жауап." }], stop_reason: "end_turn" });
  await run(who.dana, { text: "Алтын Орда неге ыдырады?", mode: "books" });
  await assert.rejects(run(who.dana, { text: "Тағы бір сұрақ", mode: "books" }), is(429));
  await saveAiSettings(db, { ...st, daily: 50, budget: 0 });
  await assert.rejects(run(who.aru, { text: "Бюджет", mode: "books" }), is(503));
  await saveAiSettings(db, st);
  assert.equal(costOf({ in: 1_000_000, out: 0, read: 0, write: 0, searches: 1 }, "claude-opus-5-5"), 4_000_000 + 10_000);
});

test("тегін іздеу Claude-сыз жұмыс істейді: кілт жоқ, күндік шек біткен болса да; шығыны 0", async () => {
  const st = await aiSettings(db);
  const key = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  setAiClient(null);
  try {
    await saveAiSettings(db, { ...st, daily: 1, budget: 0 });
    calls = [];
    // ИИ режимі кілтсіз жұмыс істемейді
    await assert.rejects(run(who.dana, { text: "Абылай хан туралы", mode: "books" }), is(503));
    const ev = await run(who.dana, { text: "Абылай ханның сыртқы саясаты", mode: "find" });
    assert.equal(calls.length, 0);
    const src = ev.filter((e) => e.t === "source").map((e) => (e as { src: { kind: string; page: number; label: string | null; quote: string } }).src);
    assert.ok(src.length >= 1);
    assert.equal(src[0].kind, "book");
    assert.equal(src[0].label, "2");
    assert.match(src[0].quote, /Абылай ханның сыртқы саясаты/);
    assert.ok(textOf(ev).includes("ИИ жазған жоқ"));
    assert.equal((ev.at(-1) as { t: string; status: string }).status, "done");
    const cid = (ev[0] as { conversationId: string }).conversationId;
    const { messages } = await conversation(db, who.dana, cid);
    assert.equal(messages[1].mode, "find");
    assert.equal(messages[1].sources.length, src.length);
    // Ештеңе табылмаса — түсінікті хабар, дереккөз жоқ
    const none = await run(who.dana, { text: "Квантты физика заңдары", mode: "find", conversationId: cid });
    assert.equal(none.filter((e) => e.t === "source").length, 0);
    assert.equal(textOf(none), FIND_NONE_TEXT);
    // Оқушының файлы да, суреті де қабылданбайды: сұрау пішімінде ондай өріс жоқ
    assert.equal(chatSchema.safeParse({ id: randomUUID(), conversationId: null, mode: "find", style: "short", text: "Суреттегі не?", image: { type: "image/png", data: "iVBORw0KGgo=", name: "a.png" } }).success, false);
    const use = await db.select().from(s.aiUsage).where(eq(s.aiUsage.userId, who.dana.id));
    const finds = use.filter((u) => u.kind === "find");
    assert.equal(finds.length, 2);
    assert.ok(finds.every((u) => Number(u.cost) === 0));
    const a = await analytics(db);
    assert.ok(a.totals.finds >= 2);
    assert.ok(a.unanswered.some((u) => u.text === "Квантты физика заңдары"));
  } finally {
    if (key !== undefined) process.env.ANTHROPIC_API_KEY = key;
    setAiClient(fake);
    await saveAiSettings(db, st);
  }
});

/* ───────────── Тест ───────────── */

test("тест: сілтемесі қате сұрақ алынып тасталады, жауаптар клиентке берілмейді, бір рет тапсырылады, XP шектеледі", async () => {
  script = () => ({
    content: [{ type: "text", text: JSON.stringify({ questions: [
      { q: "Сынақ: Абылай ханның сыртқы саясаты қандай болды?", options: ["Көпвекторлы", "Тұйық", "Жоқ", "Белгісіз"], answer: 0, explain: "Оқулықта көпвекторлы деп жазылған.", ref: "B1" },
      { q: "Ойдан шыққан сілтеме", options: ["а", "ә", "б", "в"], answer: 1, explain: "", ref: "B99" },
      { q: "Сынақ: Керей мен Жәнібек қай өңірге қоныс аударды?", options: ["Шу мен Талас", "Ертіс", "Жайық", "Сырдария"], answer: 0, explain: "Оқулықта жазылған.", ref: "B2" },
      { q: "Сынақ: Алтын Орданың ыдырауына не себеп болды?", options: ["Ішкі тартыстар", "Су тасқыны", "Ақша жоқтығы", "Белгісіз"], answer: 0, explain: "Оқулықта жазылған.", ref: "B3" },
      { q: "Сынақ: Абылай хан көрші елдермен не жүргізді?", options: ["Келіссөз", "Сауда ғана", "Ештеңе", "Соғыс ғана"], answer: 0, explain: "Оқулықта.", ref: "B1" },
      { q: "Сынақ: оқулық қай сынып үшін?", options: ["10", "5", "1", "2"], answer: 0, explain: "Сынақ.", ref: "B2" },
    ] }) }],
    stop_reason: "end_turn",
  });
  const quiz = await createQuiz(db, who.aru, { id: randomUUID(), topic: "Абылай хан, Қазақ хандығы, Алтын Орда", count: 5, level: "easy", source: "book", conversationId: null });
  assert.equal(quiz.questions.length, 5);
  assert.equal(JSON.stringify(quiz).includes("\"answer\""), false, "дұрыс жауап клиентке берілмейді");
  assert.equal(quiz.questions.some((q) => q.q === "Ойдан шыққан сілтеме"), false);
  // Тым жылдам тапсырса XP берілмейді
  const row = (await db.select().from(s.aiQuizzes).where(eq(s.aiQuizzes.id, quiz.id)))[0];
  const res = await submitQuiz(db, who.aru, quiz.id, [0, 0, 0, 1, 0], row.createdAt.getTime() + 1000);
  assert.equal(res.score, 4);
  assert.equal(res.percent, 80);
  assert.equal(res.xp, 0);
  assert.equal(res.items[3].ok, false);
  assert.equal(res.items[3].ref?.kind, "book");
  assert.ok(res.revise.length >= 1);
  await assert.rejects(submitQuiz(db, who.aru, quiz.id, [0, 0, 0, 0, 0]), is(409));
  await assert.rejects(submitQuiz(db, who.dana, quiz.id, [0]), is(404));
  // Адал уақытпен — XP
  const q2 = await createQuiz(db, who.aru, { id: randomUUID(), topic: "Абылай хан, Қазақ хандығы, Алтын Орда", count: 5, level: "easy", source: "book", conversationId: null });
  const r2 = (await db.select().from(s.aiQuizzes).where(eq(s.aiQuizzes.id, q2.id)))[0];
  const res2 = await submitQuiz(db, who.aru, q2.id, [0, 0, 0, 0, 0], r2.createdAt.getTime() + 5 * QUIZ_XP.minMsPerQuestion + 1);
  assert.equal(res2.xp, 5);
  // Кітапта жоқ тақырып
  await assert.rejects(createQuiz(db, who.aru, { id: randomUUID(), topic: "квантты физика", count: 5, level: "easy", source: "book", conversationId: null }), is(404));
});

/* ───────────── Сақталғандар және өшіру ───────────── */

test("сақталғандар оқушының өзінікі; барлық деректі өшіру басқаларға тимейді", async () => {
  await createNote(db, who.dana, { kind: "note", title: "Конспект", body: "Сынақ", sources: [], messageId: null, docId: bookId, page: 3 });
  assert.equal((await listNotes(db, who.dana)).length, 1);
  assert.equal((await listNotes(db, who.aru)).length, 0);
  const before = (await listConversations(db, who.aru)).length;
  await wipe(db, who.dana);
  assert.equal((await listNotes(db, who.dana)).length, 0);
  assert.equal((await listConversations(db, who.dana)).length, 0);
  assert.equal((await listConversations(db, who.aru)).length, before);
  assert.ok(await docFor(db, who.aru, bookId), "кітапхана кітабы өшпейді");
});

test("кітапты өшіргенде беттері мен үзінділері де өшеді, дереккөз сілтемесі иесіз қалады", async () => {
  await deleteDoc(db, who.boss, bookId);
  assert.equal((await db.select().from(s.aiDocumentChunks).where(eq(s.aiDocumentChunks.docId, bookId))).length, 0);
  assert.equal((await db.select().from(s.aiDocumentPages).where(eq(s.aiDocumentPages.docId, bookId))).length, 0);
  assert.ok((await db.select().from(s.aiSources).where(eq(s.aiSources.kind, "book"))).every((x) => x.docId === null));
  const log = await db.select().from(s.adminLogs).where(eq(s.adminLogs.action, "ai.doc.delete"));
  assert.equal(log.filter((x) => x.target === bookId).length, 1);
  assert.equal(bookSource({ docId: "d", page: 1, chunkId: 2 } as never), "hisi://d/1/2");
});
