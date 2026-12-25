import assert from "node:assert/strict";
import { test } from "node:test";
import { seed } from "@/content";
import { makeResult, makeRoom, readResult, readRoom } from "@/lib/arena";
import { DAY, INTERVALS, LEVELS, apply, dailyIds, dueQueue, grade, indexOf, levelOf, weakChapters } from "@/lib/engine";
import { type Run, emptyProfile, settle } from "@/lib/progress";

const rules = { xpFirst: 10, xpReview: 4 };
const yes = { id: "x", ok: true, hints: 0 };
const no = { id: "x", ok: false, hints: 0 };
const T = 1_790_000_000_000;

test("жаңа білім толық XP береді, бірден қайталау бермейді", () => {
  const a = apply(undefined, yes, 1, T, rules);
  assert.equal(a.xp, 10); assert.equal(a.first, true); assert.equal(a.stat.due, T + DAY);
  assert.equal(apply(a.stat, yes, 1, T + 60_000, rules).xp, 0);
});

test("әдейі қателесіп қайта жауап беру XP әкелмейді", () => {
  let s = apply(undefined, yes, 1, T, rules).stat;
  let xp = 0;
  for (let i = 1; i <= 20; i++) { const a = apply(s, i % 2 ? no : yes, 1, T + i * 60_000, rules); s = a.stat; xp += a.xp; }
  assert.equal(xp, 0);
});

test("мерзімінде қайталау аралықты ұзартады, қате оны қысқартады", () => {
  let s = apply(undefined, yes, 1, T, rules).stat;
  let now = T;
  for (let box = 2; box < INTERVALS.length; box++) { now = s.due; const a = apply(s, yes, 1, now, rules); assert.equal(a.xp, 4); assert.equal(a.stat.box, box); assert.equal(a.stat.due, now + INTERVALS[box] * DAY); s = a.stat; }
  const miss = apply(s, no, 1, s.due, rules).stat;
  assert.equal(miss.box, 4); assert.equal(miss.miss, 1); assert.ok(miss.due <= s.due);
});

test("белгі ашқан сайын XP азаяды, бірақ төрттен төмен түспейді", () => {
  assert.equal(apply(undefined, { ...yes, hints: 1 }, 2, T, rules).xp, 10);
  assert.equal(apply(undefined, { ...yes, hints: 9 }, 1, T, rules).xp, 4);
});

test("деңгейлер шегі", () => {
  assert.equal(levelOf(0).title, "Жас зерттеуші"); assert.equal(levelOf(249).n, 1); assert.equal(levelOf(250).n, 2);
  assert.equal(levelOf(5000).title, "HiSi MASTER"); assert.equal(levelOf(99_999).pct, 100); assert.equal(LEVELS.length, 6);
});

test("хронологияны бағалау әр карточканың орнын бөлек тексереді", () => {
  const ev = [...seed.events].filter((e) => e.era === "e3").sort((a, b) => a.year - b.year).slice(0, 4).map((e) => e.id);
  assert.ok(grade(seed, { t: "order", ids: ev }).every((g) => g.ok));
  assert.equal(grade(seed, { t: "order", ids: [ev[1], ev[0], ev[2], ev[3]] }).filter((g) => g.ok).length, 2);
  assert.deepEqual(grade(seed, { t: "order", ids: [ev[0], ev[0]] }), []);
  assert.deepEqual(grade(seed, { t: "q", id: "nope", v: 0 }), []);
});

const me = () => emptyProfile("u", "Тест", "11-сынып", "student", T);
const play = (p = me(), run: Partial<Run> = {}, now = T) => settle(p, 0, seed, { mode: "quiz", answers: [], ms: 1000, ...run }, { id: String(now), now });

test("күн тапсырмасы бір күнде бір рет және тек толық жинақпен есептеледі", () => {
  const day = new Date(T); const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  const ids = dailyIds(seed, key);
  assert.equal(new Set(ids).size, 5);
  const answers = ids.map((id) => { const q = seed.questions.find((x) => x.id === id); if (q) return { t: "q" as const, id, v: q.answer }; const e = seed.events.find((x) => x.id === id); return e ? { t: "date" as const, id, v: e.label } : { t: "person" as const, id, v: id, hints: 0 }; });
  assert.equal(play(me(), { mode: "daily", answers: answers.slice(0, 2) }).bonus.length, 0);
  const a = play(me(), { mode: "daily", answers });
  assert.equal(a.bonus.length, 1); assert.equal(a.session.correct, 5);
  assert.equal(play(a.profile, { mode: "daily", answers }, T + 1000).session.xp, 0);
});

test("бір жауапты бір ойында қайталап жіберу есептелмейді", () => {
  const q = seed.questions[0];
  const r = play(me(), { answers: Array(50).fill({ t: "q", id: q.id, v: q.answer }) });
  assert.equal(r.session.total, 1); assert.equal(r.fresh.length, 1);
});

test("Boss Level шегінен өткенде дәуір жабылады, бір ғана жауаппен өту мүмкін емес", () => {
  const qs = seed.questions.filter((q) => q.era === "e3").slice(0, 10).map((q) => ({ t: "q" as const, id: q.id, v: q.answer }));
  assert.equal(play(me(), { mode: "boss", era: "e3", answers: qs.slice(0, 1) }).profile.finals.e3, undefined);
  const a = play(me(), { mode: "boss", era: "e3", answers: qs });
  assert.equal(a.profile.finals.e3, 100); assert.ok(a.bonus.some((b) => b.xp === seed.settings.xpFinal));
});

test("сабақ бонусы бір рет, жоқ сабаққа берілмейді", () => {
  const a = play(me(), { mode: "lesson", lesson: "e1c1l1" });
  assert.equal(a.bonus[0].xp, seed.settings.xpLesson);
  assert.equal(play(a.profile, { mode: "lesson", lesson: "e1c1l1" }, T + 1).bonus.length, 0);
  assert.equal(play(me(), { mode: "lesson", lesson: "zzz" }).bonus.length, 0);
});

test("қайталау кезегі мен әлсіз тақырыптар", () => {
  const qs = seed.questions.filter((q) => q.chapter === "e2c1").slice(0, 4);
  const r = play(me(), { answers: qs.map((q, i) => ({ t: "q" as const, id: q.id, v: i ? (q.answer + 1) % q.options.length : q.answer })) });
  const queue = dueQueue(r.profile.items, indexOf(seed), T + 1);
  assert.equal(queue.length, 3); assert.ok(!queue.includes(qs[0].id));
  assert.equal(dueQueue(r.profile.items, indexOf(seed), T + DAY + 1).length, 4);
  assert.equal(weakChapters(seed, r.profile.items)[0].chapter, "e2c1");
});

test("бөлме және нәтиже кодтары", () => {
  for (const topic of ["all", "e1", "e6"]) for (const n of [5, 20]) { const r = makeRoom(topic, n); assert.deepEqual(readRoom(` ${r.code.toLowerCase()} `), r); }
  const { code } = makeRoom("e3", 10, () => 0.5);
  assert.equal(readRoom(code.slice(0, 5) + (code[5] === "A" ? "B" : "A")), null);
  const res = makeResult(code, 20, 754_000);
  assert.deepEqual(readResult(code, res), { score: 20, ms: 754_000 });
  assert.equal(readResult(code, "AAAAA"), null);
});