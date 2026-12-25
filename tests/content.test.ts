import assert from "node:assert/strict";
import { test } from "node:test";
import { seed } from "@/content";
import { MAP_H, MAP_W, project, unproject } from "@/content/geo";
import { missingRefs } from "@/content/integrity";
import { COLLECTIONS, parseItem, settingsSchema } from "@/content/schema";
import { type Task, buildTasks, lessonTasks, tasksFromIds } from "@/games/tasks";
import { type Answer, grade, indexOf } from "@/lib/engine";

const eras = ["e1", "e2", "e3", "e4", "e5", "e6"];
const now = 1_790_000_000_000;

test("әр материал схемаға сай", () => {
  for (const k of COLLECTIONS) for (const x of seed[k]) { const r = parseItem(k, x); assert.ok(r.ok, `${k}/${x.id}: ${r.ok ? "" : JSON.stringify(r.errors)}`); }
  const { id: _, ...rules } = seed.settings; void _;
  assert.ok(settingsSchema.safeParse(rules).success);
});

test("id қайталанбайды, сілтемелер бүтін", () => {
  const ids = COLLECTIONS.flatMap((k) => seed[k].map((x) => x.id));
  const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(twice, []);
  for (const k of COLLECTIONS) for (const x of seed[k]) assert.deepEqual(missingRefs(k, x as unknown as Record<string, unknown>, seed), [], `${k}/${x.id}`);
});

test("алты дәуірдің бәрінде сабақ пен тапсырма бар", () => {
  assert.equal(seed.eras.length, 6);
  for (const e of eras) {
    const ch = seed.chapters.filter((x) => x.era === e);
    assert.equal(ch.length, 4, e);
    for (const c of ch) { assert.ok(seed.lessons.some((l) => l.chapter === c.id), c.id); assert.ok(seed.questions.filter((q) => q.chapter === c.id).length >= 5, c.id); assert.ok(lessonTasks(seed, c.id, {}, 1, now).length >= 4, c.id); }
  }
});

test("демо материал тексерілмеген деп белгіленген және дереккөзі бар", () => {
  for (const k of ["lessons", "questions", "events", "people", "pairs", "places", "cases", "puzzles"] as const) for (const x of seed[k]) { assert.ok(!x.verified, x.id); assert.ok(x.sources?.length, `${k}/${x.id} дереккөзсіз`); }
});

test("датаның жазылуы реттеу жылына сай", () => {
  for (const e of seed.events) { const y = (e.label.match(/\d{4}/g) ?? []).map(Number); if (y.length) assert.ok(Math.floor(e.year) >= y[0] && Math.floor(e.year) <= y.at(-1)!, `${e.id}: ${e.label} / ${e.year}`); }
});

test("қазақша мәтінге латын әріптері араласпаған", () => {
  const bad: string[] = [];
  const walk = (x: unknown, at: string) => { if (typeof x === "string") { for (const w of x.split(/[^\p{L}]+/u)) if (/[a-z]/i.test(w) && /[а-яәіңғүұқөһё]/i.test(w)) bad.push(`${at}: ${w}`); } else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) walk(v, `${at}.${k}`); };
  for (const k of COLLECTIONS) walk(seed[k], k);
  assert.deepEqual(bad, []);
});

test("карта проекциясы және нысандардың орны", () => {
  for (const [lon, lat, x, y] of [[68.3, 42.85, 537.73, 456.84], [86.4, 49.4, 930.48, 179.13]]) { const [a, b] = project(lon, lat); assert.ok(Math.abs(a - x) < 0.1 && Math.abs(b - y) < 0.1, `${a},${b}`); }
  // Картадан басқан жер координатқа айналып, сол нүктеге дәл қайтады
  for (const [lon, lat] of [[68.3, 42.85], [51.2, 51.2], [86.4, 49.4], [71.45, 51.17], [50.3, 44.5]]) { const back = unproject(...project(lon, lat)); assert.ok(Math.abs(back[0] - lon) < 0.01 && Math.abs(back[1] - lat) < 0.01, `${lon},${lat} → ${back}`); }
  for (const p of seed.places) { const [x, y] = project(p.lon, p.lat); assert.ok(x > 0 && x < MAP_W && y > 0 && y < MAP_H, p.id); }
});

/** Тапсырманы дұрыс жауаппен орындайды. */
function solve(t: Task): Answer[] {
  switch (t.type) {
    case "quiz": case "truth": return [t.quiz.toAnswer(t.quiz.right)];
    case "timeline": return [{ t: "order", ids: [...t.events].sort((a, b) => a.year - b.year).map((e) => e.id) }];
    case "who": return [{ t: "person", id: t.person.id, v: t.person.id, hints: 0 }];
    case "map": case "region": return [{ t: "place", id: t.place.id, v: t.place.id }];
    case "match": return t.left.map((l) => (t.kind === "date" ? { t: "date", id: l.id, v: seed.events.find((e) => e.id === l.id)!.label } : { t: "pair", id: l.id, v: l.id }));
    case "case": return [{ t: "case", id: t.item.id, v: t.item.answer, hints: 0 }];
    case "puzzle": return [{ t: "puzzle", id: t.item.id, v: t.item.rows }];
  }
}

test("он режимнің әрқайсысы әр дәуірде ойналады және дұрыс жауап дұрыс бағаланады", () => {
  assert.equal(seed.modes.length, 10);
  for (const m of seed.modes) for (const era of m.id === "boss" ? eras : m.id === "daily" ? [undefined] : ["all", ...eras]) for (const s of [1, 2, 3]) {
    const tasks = buildTasks({ c: seed, mode: m.id, era, items: {}, seed: s, now });
    assert.ok(tasks.length >= 1, `${m.id}/${era}`);
    assert.equal(new Set(tasks.map((t) => t.key)).size, tasks.length, `${m.id}/${era}: кілт қайталанды`);
    for (const t of tasks) {
      const g = solve(t).flatMap((a) => grade(seed, a));
      assert.ok(g.length && g.every((x) => x.ok), `${m.id}/${era}/${t.key}`);
      if (t.type === "quiz") assert.equal(new Set(t.quiz.options).size, t.quiz.options.length, t.key);
      if (t.type === "map") assert.ok(t.pins.length >= 4, t.key);
      if (t.type === "who" || t.type === "region") assert.equal(t.options.length, 4, t.key);
    }
  }
});

test("Boss Level кемінде алты түрлі механиканы біріктіреді", () => {
  for (const era of eras) { const types = new Set(buildTasks({ c: seed, mode: "boss", era, items: {}, seed: 7, now }).map((t) => t.type)); assert.ok(types.size >= 6, `${era}: ${[...types]}`); }
});

test("кез келген тапсырма қайталау кезегінде сұраққа айналады", () => {
  const ids = [...indexOf(seed).keys()];
  assert.equal(tasksFromIds(seed, ids, 1).length, ids.length);
});