import "server-only";
import { and, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { type Db, schema as s } from "../db";
import { dayOf } from "../progress";

const rows = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));

export interface AiAnalytics {
  days: { day: string; requests: number; users: number; cost: number; ms: number }[];
  /** finds — тегін іздеу саны (Claude шақырылмайды, шығыны 0). */
  totals: { requests: number; users: number; quizzes: number; finds: number; cost: number; avgMs: number; errors: number; searches: number; up: number; down: number };
  books: { id: string; title: string; hits: number }[];
  topics: { word: string; n: number }[];
  unanswered: { text: string; at: number }[];
  today: { cost: number; requests: number };
}

/** Жиі сұралатын тақырыптар: сұрақтардағы сөздер (жеке дерек емес, тек жиілік). */
const STOP = new Set(["және", "туралы", "қандай", "қалай", "неге", "кім", "қашан", "бұл", "осы", "маған", "түсіндір", "айтып", "берші", "керек", "қазақ", "тарихы", "что", "как", "это", "почему", "такое"]);

/** Әкімшіге жиынтық сандар: жеке оқушының сұрақтары мен аты көрсетілмейді (жауапсыз қалған сұрақтар аты-жөнсіз). */
export async function analytics(db: Db, days = 30): Promise<AiAnalytics> {
  const from = new Date(Date.now() - days * 86_400_000);
  const u = s.aiUsage;
  // Шығын барлық түрін (сұрақ пен тест) қамтиды, сұрақ саны мен уақыты — тек чат
  const byDay = await db.select({ day: u.day, requests: sql<number>`count(*) filter (where ${u.kind} in ('chat', 'nobook'))::int`, users: sql<number>`count(distinct ${u.userId})::int`, cost: sql<number>`coalesce(sum(${u.cost}),0)::bigint`, ms: sql<number>`coalesce(avg(${u.ms}) filter (where ${u.kind} = 'chat'),0)::int` })
    .from(u).where(gte(u.createdAt, from)).groupBy(u.day).orderBy(u.day);
  const [tot] = await db.select({ requests: sql<number>`count(*) filter (where ${u.kind} in ('chat', 'nobook'))::int`, quizzes: sql<number>`count(*) filter (where ${u.kind} = 'quiz')::int`, finds: sql<number>`count(*) filter (where ${u.kind} = 'find')::int`, users: sql<number>`count(distinct ${u.userId})::int`, cost: sql<number>`coalesce(sum(${u.cost}),0)::bigint`, avgMs: sql<number>`coalesce(avg(${u.ms}) filter (where ${u.kind} = 'chat'),0)::int`, errors: sql<number>`count(*) filter (where not ${u.ok})::int`, searches: sql<number>`coalesce(sum(${u.searches}),0)::int` })
    .from(u).where(gte(u.createdAt, from));
  const [votes] = await db.select({ up: sql<number>`count(*) filter (where ${s.aiFeedback.value} > 0)::int`, down: sql<number>`count(*) filter (where ${s.aiFeedback.value} < 0)::int` }).from(s.aiFeedback).where(gte(s.aiFeedback.createdAt, from));
  const books = rows<{ id: string; title: string; hits: number }>(await db.execute(sql`
    select d.id, d.title, count(*)::int as hits from ai_sources x join ai_messages m on m.id = x.message_id join ai_documents d on d.id = x.doc_id
    where x.kind = 'book' and d.owner_id is null and m.created_at >= ${from.toISOString()} group by d.id, d.title order by hits desc limit 10`));
  const qs = await db.select({ text: s.aiMessages.text }).from(s.aiMessages).where(and(eq(s.aiMessages.role, "user"), gte(s.aiMessages.createdAt, from))).orderBy(desc(s.aiMessages.createdAt)).limit(2000);
  const freq = new Map<string, number>();
  for (const q of qs) for (const w of new Set(q.text.toLowerCase().replace(/[^\p{L}\d\s-]/gu, " ").split(/\s+/))) if (w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const topics = [...freq].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 24).map(([word, n]) => ({ word, n }));
  // Жауапсыз қалған сұрақтар: «кітаптан табылмады», қате не тегін іздеуде ештеңе табылмаған. Оқушының аты көрсетілмейді.
  const un = rows<{ text: string; at: string }>(await db.execute(sql`
    select q.text, q.created_at as at from ai_messages a
    join lateral (select text, created_at from ai_messages p where p.conversation_id = a.conversation_id and p.role = 'user' and p.created_at <= a.created_at order by p.created_at desc limit 1) q on true
    where a.role = 'assistant' and a.created_at >= ${from.toISOString()}
      and (a.status in ('nobook','error','refusal') or (a.mode = 'find' and not exists (select 1 from ai_sources x where x.message_id = a.id)))
    order by a.created_at desc limit 30`));
  const today = byDay.find((d) => d.day === dayOf(Date.now()));
  return {
    days: byDay.map((d) => ({ ...d, cost: Number(d.cost) })),
    totals: { requests: tot?.requests ?? 0, users: tot?.users ?? 0, quizzes: tot?.quizzes ?? 0, finds: tot?.finds ?? 0, cost: Number(tot?.cost ?? 0), avgMs: tot?.avgMs ?? 0, errors: tot?.errors ?? 0, searches: tot?.searches ?? 0, up: votes?.up ?? 0, down: votes?.down ?? 0 },
    books,
    topics,
    unanswered: un.map((x) => ({ text: x.text.slice(0, 200), at: new Date(x.at).getTime() })),
    today: { cost: Number(today?.cost ?? 0), requests: today?.requests ?? 0 },
  };
}

/** Кітапхананың жалпы саны (күйі бойынша). */
export async function libraryStats(db: Db) {
  return db.select({ status: s.aiDocuments.status, n: count() }).from(s.aiDocuments).where(isNull(s.aiDocuments.ownerId)).groupBy(s.aiDocuments.status);
}
