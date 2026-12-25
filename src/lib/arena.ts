/**
 * Арена ережелері. Бөлме коды тапсырмалар жинағын толық анықтайды,
 * сондықтан екі құрылғы серверсіз-ақ бірдей сұрақтар алады.
 */
import { seed } from "@/content/local";
import type { Content, Question } from "@/content/types";
import { hash, pick, quizFromQuestion, rng } from "./engine";
import type { Task } from "@/games/tasks";

const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 таңба, 0/O мен 1/I жоқ
export const COUNTS = [5, 10, 15, 20] as const;
export const TOPICS = ["all", "e1", "e2", "e3", "e4", "e5", "e6"] as const;

const check = (s: string) => ABC[hash(`historica${s}`) % 32];

export interface Room { code: string; topic: string; count: number }

export function makeRoom(topic: string, count: number, rand: () => number = Math.random): Room {
  const t = Math.max(0, TOPICS.indexOf(topic as (typeof TOPICS)[number]));
  const n = Math.max(0, COUNTS.indexOf(count as (typeof COUNTS)[number]));
  const head = ABC[t * 4 + n];
  const body = Array.from({ length: 4 }, () => ABC[Math.floor(rand() * 32)]).join("");
  const raw = head + body;
  return { code: raw + check(raw), topic: TOPICS[t], count: COUNTS[n] };
}

export function readRoom(input: string): Room | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length !== 6 || check(s.slice(0, 5)) !== s[5]) return null;
  const i = ABC.indexOf(s[0]);
  if (i < 0 || i >= TOPICS.length * 4) return null;
  return { code: s, topic: TOPICS[Math.floor(i / 4)], count: COUNTS[i % 4] };
}

/** Нәтиже коды: бөлме, дұрыс жауап саны, уақыт және бақылау таңбасы. */
export function makeResult(room: string, score: number, ms: number): string {
  const sec = Math.min(1023, Math.round(ms / 1000));
  const raw = ABC[score & 31] + ABC[(sec >> 5) & 31] + ABC[sec & 31];
  return raw + check(room + raw) + ABC[hash(room + raw + "x") % 32];
}

export function readResult(room: string, input: string): { score: number; ms: number } | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length !== 5 || makeTail(room, s.slice(0, 3)) !== s.slice(3)) return null;
  const [a, b, c] = [...s].map((x) => ABC.indexOf(x));
  return { score: a, ms: ((b << 5) | c) * 1000 };
}
const makeTail = (room: string, raw: string) => check(room + raw) + ABC[hash(room + raw + "x") % 32];

/** Екі құрылғыда бірдей болуы үшін тек бастапқы контент қолданылады. */
export function arenaQuestions(key: string, topic: string, count: number, c: Content = seed): Question[] {
  const pool = c.questions.filter((q) => q.kind === "mcq" && (topic === "all" || q.era === topic)).sort((a, b) => (a.id < b.id ? -1 : 1));
  return pick(pool, count, rng(`arena${key}`));
}

export function arenaTasks(key: string, topic: string, count: number, c?: Content): Task[] {
  const r = rng(`order${key}`);
  return arenaQuestions(key, topic, count, c).map((q) => { const quiz = quizFromQuestion(q, r); return { type: "quiz", key: quiz.id, quiz }; });
}

export function rank<T extends { score: number; ms: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => b.score - a.score || a.ms - b.ms);
}
