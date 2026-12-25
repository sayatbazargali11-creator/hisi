import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { seed } from "@/content";
import { dependents, missingRefs } from "@/content/integrity";
import { parseItem, parseSettings } from "@/content/schema";
import type { Collection, Content, ItemOf, Question, Settings } from "@/content/types";
import { composeDaily } from "@/lib/engine";
import type { Role } from "@/lib/progress";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";

const TABLE: Record<Collection, PgTable> = {
  eras: s.historicalEras, chapters: s.chapters, lessons: s.lessons, questions: s.questions, events: s.historicalEvents, people: s.historicalPeople,
  pairs: s.matchPairs, places: s.mapPlaces, cases: s.detectiveCases, puzzles: s.puzzles, sources: s.contentSources, achievements: s.achievements, modes: s.gameModes,
};
/** Сілтемелік тәуелділік реті: алдымен дереккөз бен дәуір, соңында ойындар. */
export const ORDER: Collection[] = ["sources", "eras", "chapters", "events", "people", "lessons", "questions", "pairs", "places", "cases", "puzzles", "modes", "achievements"];

/* ───────────── Оқу ───────────── */

/** Дерекқор жолынан қызметтік бағандарды алып тастайды, null мәндерді жояды. */
function toItem(row: Record<string, unknown>): Record<string, unknown> {
  const { position: _p, updatedAt: _a, updatedBy: _b, ...x } = row;
  void _p; void _a; void _b;
  for (const k of Object.keys(x)) if (x[k] === null) delete x[k];
  if (x.verified === false) delete x.verified;
  if (Array.isArray(x.sources) && !x.sources.length) delete x.sources;
  return x;
}

async function version(db: Db): Promise<number> {
  const [r] = await db.select().from(s.settings).where(eq(s.settings.key, "content_version"));
  return typeof r?.value === "number" ? r.value : 0;
}

const cache = new WeakMap<Db, { v: number; all: Content }>();

/** Толық контент. Нұсқа нөмірі өзгермесе, жадтағы көшірме қолданылады. */
export async function loadAll(db: Db): Promise<Content> {
  const v = await version(db);
  const hit = cache.get(db);
  if (hit?.v === v) return hit.all;
  const all = {} as Record<string, unknown>;
  for (const k of ORDER) {
    const t = TABLE[k] as typeof s.historicalEras;
    all[k] = (await db.select().from(t).orderBy(asc(t.position), asc(t.id))).map((r) => toItem(r as Record<string, unknown>));
  }
  const opts = await db.select().from(s.answers).orderBy(asc(s.answers.questionId), asc(s.answers.position));
  const by = new Map<string, typeof opts>();
  for (const o of opts) by.set(o.questionId, [...(by.get(o.questionId) ?? []), o]);
  all.questions = (all.questions as Question[]).map((q) => { const l = by.get(q.id) ?? []; return { ...q, options: l.map((o) => o.text), answer: l.findIndex((o) => o.correct) }; });
  const [rules] = await db.select().from(s.settings).where(eq(s.settings.key, "rules"));
  all.settings = { ...seed.settings, ...((rules?.value as Partial<Settings>) ?? {}), id: "settings" };
  const c = all as unknown as Content;
  cache.set(db, { v, all: c });
  return c;
}

const lives = new WeakMap<Content, Content>();

/** Оқушыға көрінетін контент: жарияланған материал және жарияланған дәуір мен тарауға тиесілі болуы шарт. */
export function publish(all: Content): Content {
  const hit = lives.get(all);
  if (hit) return hit;
  const on = <T extends { status: string }>(l: T[]) => l.filter((x) => x.status === "published");
  const eras = on(all.eras).sort((a, b) => a.n - b.n);
  const era = new Set(eras.map((x) => x.id));
  const chapters = on(all.chapters).filter((x) => era.has(x.era)).sort((a, b) => a.n - b.n);
  const ch = new Set(chapters.map((x) => x.id));
  const inEra = <T extends { status: string; era: string }>(l: T[]) => on(l).filter((x) => era.has(x.era));
  const c: Content = {
    ...all, eras, chapters, lessons: on(all.lessons).filter((x) => ch.has(x.chapter)).sort((a, b) => a.n - b.n), questions: on(all.questions).filter((x) => ch.has(x.chapter)),
    events: inEra(all.events), people: inEra(all.people), pairs: inEra(all.pairs), places: inEra(all.places), cases: inEra(all.cases), puzzles: inEra(all.puzzles),
    sources: on(all.sources), achievements: on(all.achievements), modes: on(all.modes),
  };
  lives.set(all, c);
  return c;
}

export const loadLive = async (db: Db) => publish(await loadAll(db));

/** Күн тапсырмасы таңның алғашқы сұрауында бекітіледі, контент өзгерсе де күн бойы өзгермейді. */
export async function dailyFor(db: Db, day: string, c: Content): Promise<string[]> {
  const read = async () => (await db.select().from(s.dailyChallenges).where(eq(s.dailyChallenges.day, day)))[0]?.items;
  let ids = await read();
  if (!ids) {
    await db.insert(s.dailyChallenges).values({ day, items: composeDaily(c, day) }).onConflictDoNothing();
    ids = (await read())!;
  }
  return ids;
}

/* ───────────── Кімге не беріледі ───────────── */

/** Қонаққа да, рұқсаты жоқ оқушыға да тапсырма да, жауабы да берілмейді: дәуір мен тараудың аты, ойын түрлері ғана. */
const guestContent = (c: Content): Content => ({ ...c, lessons: [], questions: [], events: [], people: [], pairs: [], places: [], cases: [], puzzles: [] });
/** Браузерге жіберілетін контент: менеджер рұқсат берген оқушыға барлығы. lessons: мәтіндік сабақтар «Саяхат» бөлімі қосулы болса ғана. */
export async function contentFor(db: Db, open: boolean, lessons: boolean, day: string): Promise<{ content: Content; daily: { day: string; ids: string[] } }> {
  const live = await loadLive(db);
  if (!open) return { content: guestContent(live), daily: { day, ids: [] } };
  return { content: { ...live, lessons: lessons ? live.lessons : [] }, daily: { day, ids: await dailyFor(db, day, live) } };
}
/* ───────────── Жазу ───────────── */

type Tx = Pick<Db, "insert" | "delete" | "select" | "update">;

async function write(tx: Tx, k: Collection, item: ItemOf<Collection>, by: string | null, position?: number) {
  const t = TABLE[k] as typeof s.historicalEras;
  const { options, answer, ...q } = item as unknown as Question;
  const x = (k === "questions" ? q : item) as Record<string, unknown>;
  // Өріс алып тасталса, бағанды да тазалау үшін null жазылады
  const blank: Record<string, unknown> = k === "questions" ? { ctx: null } : k === "places" ? { rx: null, ry: null } : k === "sources" ? { url: null } : {};
  if (!["sources", "achievements", "modes"].includes(k)) Object.assign(blank, { verified: false, sources: [] });
  const row = { ...blank, ...x, updatedAt: new Date(), updatedBy: by };
  const values = (position === undefined ? row : { ...row, position }) as typeof s.historicalEras.$inferInsert;
  await tx.insert(t).values(values).onConflictDoUpdate({ target: t.id, set: values });
  if (k === "questions") {
    await tx.delete(s.answers).where(eq(s.answers.questionId, item.id));
    await tx.insert(s.answers).values(options.map((text, i) => ({ questionId: item.id, position: i, text, correct: i === answer })));
  }
}

const bump = (tx: Tx) => tx.insert(s.settings).values({ key: "content_version", value: 1 }).onConflictDoUpdate({ target: s.settings.key, set: { value: sql`to_jsonb((${s.settings.value})::text::int + 1)`, updatedAt: new Date() } });

/** Мұғалім материалды өңдей алады, бірақ жарияланбағанын өзі жариялай алмайды. */
export async function saveItem(db: Db, who: { id: string; role: Role }, k: Collection, raw: unknown) {
  if (who.role !== "admin" && who.role !== "teacher") throw new HttpError(403, "Бұл әрекетке рұқсат жоқ.");
  const r = parseItem(k, raw);
  if (!r.ok) throw new HttpError(400, Object.values(r.errors)[0] ?? "Материал толық емес.");
  const all = await loadAll(db);
  const old = (all[k] as { id: string; status: string }[]).find((x) => x.id === r.item.id);
  if (who.role !== "admin" && r.item.status === "published" && old?.status !== "published") throw new HttpError(403, "Жариялау құқығы тек әкімшіде. Материалды тексеруге жібер.");
  if (missingRefs(k, r.item as unknown as Record<string, unknown>, all).length) throw new HttpError(400, "Байланысқан материал табылмады. Дәуірі мен тарауын тексер.");
  await db.transaction(async (tx) => { await write(tx as unknown as Tx, k, r.item, who.id); await bump(tx as unknown as Tx); });
}

export async function dropItem(db: Db, who: { role: Role }, k: Collection, id: string) {
  if (who.role !== "admin") throw new HttpError(403, "Өшіру құқығы тек әкімшіде.");
  const links = dependents(k, id, await loadAll(db));
  if (links.length) throw new HttpError(409, `Алдымен байланысын ажырат: ${links.join(", ")}.`);
  await db.transaction(async (tx) => { const t = TABLE[k] as typeof s.historicalEras; await tx.delete(t).where(eq(t.id, id)); await bump(tx as unknown as Tx); });
}

export async function saveSettings(db: Db, who: { role: Role }, raw: unknown) {
  if (who.role !== "admin") throw new HttpError(403, "Баптауды тек әкімші өзгерте алады.");
  const r = parseSettings(raw);
  if (!r.ok) throw new HttpError(400, "Баптау мәндері рұқсат етілген аралықтан тыс.");
  const { id: _, ...now } = (await loadAll(db)).settings;
  void _;
  const value = { ...now, ...r.settings };
  await db.transaction(async (tx) => { await tx.insert(s.settings).values({ key: "rules", value }).onConflictDoUpdate({ target: s.settings.key, set: { value, updatedAt: new Date() } }); await bump(tx as unknown as Tx); });
}

/** Бастапқы контентті енгізеді. force болмаса, бар материалға тимейді. */
export async function seedContent(db: Db, force = false): Promise<number> {
  const all = force ? null : await loadAll(db);
  let n = 0;
  await db.transaction(async (tx) => {
    for (const k of ORDER) {
      const known = new Set((all?.[k] as { id: string }[] | undefined)?.map((x) => x.id));
      for (const [i, item] of (seed[k] as ItemOf<Collection>[]).entries()) if (!known.has(item.id)) { await write(tx as unknown as Tx, k, item, null, i); n++; }
    }
    const { id: _, ...rules } = seed.settings;
    void _;
    await tx.insert(s.settings).values({ key: "rules", value: rules }).onConflictDoNothing();
    await bump(tx as unknown as Tx);
  });
  return n;
}
