import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, beforeEach, test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { fold } from "@/lib/ai/text";
import { type ChatEvent, DEFAULT_AI_SETTINGS } from "@/lib/ai/types";
import { DAY, nextWeek, weekStart } from "@/lib/week";
import { chat, chatSchema } from "@/server/ai/chat";
import { saveAiSettings, setAiClient } from "@/server/ai/config";
import { BUSY, HOLD_MS, hold, markStop, release, settle, weekLeft } from "@/server/ai/quota";
import { createQuiz } from "@/server/ai/quiz";
import { conversation, listConversations } from "@/server/ai/store";
import { readOffer, saveOffer } from "@/server/course";
import { type Db, connect, schema as s } from "@/server/db";
import { migrateDb } from "@/server/db/migrate";
import { HttpError } from "@/server/http";
import { leadList, patchLead } from "@/server/sales";
import { readSections } from "@/server/settings";
import { type Me, accountSchema, createUser, findUser } from "@/server/users";

/* Оқушының апталық бес сұрағы. Claude клиенті жалған, кітап мәтіні — тексеруге арналған сынақ мәтіні. */

let db: Db, boss: Me, n = 0;
const is = (status: number, text = "") => (e: unknown) => e instanceof HttpError && e.status === status && e.message.includes(text);

let calls = 0, broken = false;
/** Модель жауабын осы уәде орындалғанша ұстап тұрады: екі сұрау қатар келгенін тексеру үшін. */
let gate: Promise<void> | null = null;
const fake = { beta: { messages: { stream() {
  calls++;
  const n = calls, text = `Сынақ жауабы ${n}. Тәуке хан туралы бесінші жауап та толық көрінеді.`;
  return {
    async *[Symbol.asyncIterator]() {
      if (gate) await gate;
      yield { type: "content_block_start", index: 0, content_block: { type: "text", text: "", citations: null } };
      yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } };
      if (broken) throw new Error("байланыс үзілді");
      yield { type: "content_block_stop", index: 0 };
    },
    finalMessage: async () => ({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }),
  };
} } } } as unknown as Anthropic;

async function pupil(): Promise<Me> {
  const id = await createUser(db, accountSchema.parse({ login: `oqushy${++n}`, password: "uzyn-qupiya-soz", nick: `Оқушы ${n}`, grade: "9-сынып" }));
  return (await findUser(db, id))!;
}
let q = 0;
/** Бір сұрақ жібереді. Мәтіні әр жолы бөлек: дайын жауап қоры араласпасын. */
async function ask(me: Me, x: { id?: string; now?: number; text?: string; mode?: "books" | "find"; conversationId?: string } = {}) {
  const { now, ...rest } = x;
  const input = chatSchema.parse({ id: randomUUID(), conversationId: null, mode: "books", style: "short", text: `Тәуке хан туралы ${++q}-сұрақ: Жеті жарғы не туралы?`, ...rest });
  const out: ChatEvent[] = [];
  for await (const e of chat(db, me, input, new AbortController().signal, now)) out.push(e);
  return out;
}
const textOf = (ev: ChatEvent[]) => ev.filter((e) => e.t === "text").map((e) => (e as { v: string }).v).join("");
const left = async (me: Me, now?: number) => (await weekLeft(db, me, now))?.left;
const error = async (fn: () => Promise<unknown>) => { const log = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = log; } };

before(async () => {
  db = await connect("pglite:memory");
  await migrateDb(db, "pglite:memory");
  boss = (await findUser(db, await createUser(db, accountSchema.parse({ login: "boss", password: "uzyn-qupiya-soz", nick: "Бас", grade: "Мұғалім" }), "admin")))!;
  const text = "Сынақ мәтіні: Тәуке ханның тұсында Жеті жарғы атты заңдар жинағы жасалды деп осы жерде жазылған.";
  const [d] = await db.insert(s.aiDocuments).values({ title: "Сынақ оқулығы", status: "ready", enabled: true, pages: 1, chunks: 1, sha256: "a".repeat(64), createdBy: boss.id }).returning({ id: s.aiDocuments.id });
  await db.insert(s.aiDocumentPages).values({ docId: d.id, n: 1, text }); await db.insert(s.aiDocumentChunks).values({ docId: d.id, page: 1, text, norm: fold(text) });
  setAiClient(fake);
  await saveAiSettings(db, { ...DEFAULT_AI_SETTINGS, daily: 50, quizDaily: 20 });
});
beforeEach(async () => { broken = false; gate = null; await db.delete(s.rateLimits); });

test("аптасына бес сұрақ: қалдығы дәл, бесінші жауап толық, алтыншысы модельге жетпейді, тарих ашық қалады", async () => {
  const me = await pupil();
  assert.deepEqual([await left(me), (await weekLeft(db, me))?.max], [5, 5]);
  for (let i = 1; i <= 3; i++) await ask(me);
  assert.equal(await left(me), 2, "«Осы аптада 5 сұрақтың 2-еуі қалды»");
  await ask(me);
  const fifth = await ask(me);
  assert.match(textOf(fifth), /бесінші жауап та толық көрінеді\.$/); assert.equal((fifth.at(-1) as { status: string }).status, "done");
  assert.equal(await left(me), 0);
  const was = calls;
  // Жаңа чат, сол чат, тегін іздеу және тест: бәрі бір есеп
  const conversationId = (fifth.find((e) => e.t === "start") as { conversationId: string }).conversationId;
  await assert.rejects(ask(me), is(402, "Осы аптадағы 5 сұрағыңды пайдаландың. Дүйсенбіде тағы 5 сұрақ қоя аласың."));
  await db.delete(s.rateLimits);
  await assert.rejects(ask(me, { conversationId }), is(402)); await assert.rejects(ask(me, { mode: "find" }), is(402));
  await assert.rejects(createQuiz(db, me, { id: randomUUID(), topic: "Тәуке хан, Жеті жарғы", count: 5, level: "easy", source: "book", conversationId: null }), is(402));
  assert.equal(calls, was, "модель шақырылмады");
  // Бұрынғы жауап пен дереккөздер оқылады, өтпеген сұрақ чатқа жазылмайды
  assert.equal((await listConversations(db, me)).length, 5);
  assert.equal((await conversation(db, me, conversationId)).messages.length, 2);
});

test("екі құрылғыдан қатар келген 5-ші мен 6-шы сұрақтың біреуі ғана өтеді", async () => {
  const me = await pupil();
  for (let i = 0; i < 4; i++) await ask(me);
  const was = calls;
  let open = () => {}; gate = new Promise((ok) => { open = ok; });
  const both = Promise.allSettled([ask(me), ask(me)]);
  setTimeout(open, 50);
  const r = await both;
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.ok(is(402)((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason));
  assert.equal(calls, was + 1); assert.equal(await left(me), 0);
  // Бірден он сұрау: бос орын қанша болса, сонша ғана өтеді
  const she = await pupil(), ten = await Promise.allSettled(Array.from({ length: 10 }, () => hold(db, she, randomUUID(), "chat")));
  assert.equal(ten.filter((x) => x.status === "fulfilled").length, 5);
});

test("сол request ID қайта келсе, сақталған жауап қайтады: модель шақырылмайды, екінші рет есептелмейді", async () => {
  const me = await pupil(), id = randomUUID(), text = "Тәуке хан қай заңдарды шығарды?";
  const first = await ask(me, { id, text }), was = calls;
  const again = await ask(me, { id, text });
  assert.equal(textOf(again), textOf(first)); assert.equal((again.at(-1) as { messageId: string }).messageId, (first.at(-1) as { messageId: string }).messageId);
  assert.equal(calls, was); assert.equal(await left(me), 4);
  // Жауап әлі жазылып жатқанда сол id келсе, екінші жауап басталмайды
  const id2 = randomUUID(); await hold(db, me, id2, "chat");
  await assert.rejects(ask(me, { id: id2 }), is(BUSY)); assert.equal(await left(me), 3);
  // Бөтен оқушы сол id-мен менің жауабымды ала алмайды
  const she = await pupil(); assert.notEqual(textOf(await ask(she, { id, text: "Жеті жарғы кімнің тұсында жазылды?" })), textOf(first));
});

test("жауап сақталмаса, орын қайтады; үзіліп қалған орын алты минуттан соң босайды", async () => {
  const me = await pupil();
  broken = true; await error(() => ask(me).catch(() => null)); broken = false;
  assert.equal(await left(me), 5, "қате жауап есептелмейді");
  const id = randomUUID(), now = Date.now();
  await hold(db, me, id, "chat", now); assert.equal(await left(me, now), 4);
  await release(db, me.id, id); assert.equal(await left(me, now), 5);
  await hold(db, me, id, "chat", now); assert.equal(await left(me, now + HOLD_MS - 1), 4); assert.equal(await left(me, now + HOLD_MS + 1), 5);
  // Оқушы өзі тоқтатса да, орын жауап сақталғанша босамайды, сақталса бір рет есептеледі
  await hold(db, me, id, "chat", now + HOLD_MS + 1); await markStop(db, me.id, id);
  await settle(db, me.id, id, {}); await release(db, me.id, id); await settle(db, me.id, id, {});
  assert.equal(await left(me), 4);
});

test("апта дүйсенбі 00:00-де (Алматы) ауысады", async () => {
  const me = await pupil();
  const monday = Date.parse("2026-12-28T00:00:00+05:00");
  assert.equal(weekStart(monday - 1), "2026-12-21"); assert.equal(weekStart(monday), "2026-12-28"); assert.equal(nextWeek(monday - 1), monday); assert.equal(nextWeek(monday), monday + 7 * DAY);
  for (let i = 0; i < 5; i++) await ask(me, { now: monday - 60_000 });
  assert.deepEqual(await weekLeft(db, me, monday - 1), { left: 0, max: 5, next: monday });
  await db.delete(s.rateLimits);
  await assert.rejects(ask(me, { now: monday - 1 }), is(402));
  assert.equal(await left(me, monday), 5); await ask(me, { now: monday }); assert.equal(await left(me, monday), 4);
});

test("апталық шек әр оқушыға бірдей, менеджердің белгісі оны өзгертпейді, қызметкерге шек жоқ", async () => {
  const me = await pupil();
  const { list } = await leadList(db, boss); await patchLead(db, boss, list.find((x) => x.userId === me.id)!.id, { verdict: "bought" });
  for (let i = 0; i < 5; i++) await ask(me);
  await assert.rejects(ask(me), is(402)); assert.equal(await left(me), 0);
  assert.equal(await weekLeft(db, boss), null);
});
test("шекті әкімші өзгертеді, «Білім базасы» өшірулі болса да, кітаптан іздеу жұмыс істейді", async () => {
  const me = await pupil();
  const offer = await readOffer(db);
  await saveOffer(db, boss, { ...offer, aiWeekly: 2 });
  await assert.rejects(saveOffer(db, me, { ...offer, aiWeekly: 100 }), is(403));
  assert.equal((await readSections(db)).library, false);
  const ev = await ask(me, { mode: "find" }); assert.ok(ev.some((e) => e.t === "source"), "кітап үзіндісі табылды");
  await ask(me); await assert.rejects(ask(me), is(402, "Осы аптадағы 2 сұрағыңды"));
  await saveOffer(db, boss, offer); assert.equal(await left(me), 3);
});
