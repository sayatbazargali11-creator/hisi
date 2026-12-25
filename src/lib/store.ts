"use client";
/**
 * Клиенттік қойма. Жергілікті режимде бәрі localStorage ішінде сақталады.
 * Сервер қосылғанда сол әрекеттер remote.ts арқылы API-ге де жіберіледі.
 */
import { useCallback, useSyncExternalStore } from "react";
import { seed } from "@/content/local";
import type { Achievement, Collection, Content, ItemOf, Settings } from "@/content/types";
import type { Answer } from "./engine";
import { SERVER } from "./env";
import { cheer } from "./mascot";
import { type Profile, type Role, type Run, type Settled, award, emptyProfile, metricValue as metric, settle } from "./progress";

export type { Profile, Role, Session } from "./progress";

export interface ArenaMatch {
  id: string;
  kind: "duel" | "team" | "code" | "week" | "live";
  topic: string;
  at: number;
  players: { name: string; score: number; ms: number }[];
}

export interface State {
  v: 1;
  current: string;
  profiles: Record<string, Profile>;
  arena: ArenaMatch[];
  /** Апталық турнир: апта кілті → бүркеншік ат → нәтиже */
  weeks: Record<string, Record<string, { score: number; ms: number }>>;
  /** Әкімші енгізген контент өзгерістері */
  edits: { put: Partial<Record<Collection, Record<string, unknown>>>; del: Partial<Record<Collection, string[]>>; settings?: Partial<Settings> };
}

const KEY = "historica:v1";

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newProfile(nick: string, grade = "11-сынып", role: Role = "student"): Profile {
  return emptyProfile(uid(), nick, grade, role, Date.now());
}

function blank(): State {
  // Құрылғы иесі контентті де басқара алуы үшін алғашқы профиль әкімші рөлін алады
  const p = { ...newProfile("Зерттеуші", "11-сынып", "admin"), id: "me" };
  return { v: 1, current: "me", profiles: { me: p }, arena: [], weeks: {}, edits: { put: {}, del: {} } };
}

const SERVER_STATE = blank();
let state: State = SERVER_STATE;
let loaded = false;
let stamp = 0;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  stamp = Date.now();
  state = blank();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s?.v === 1 && s.profiles?.[s.current]) {
        const base = newProfile("");
        for (const id of Object.keys(s.profiles)) s.profiles[id] = { ...base, ...s.profiles[id] };
        state = { ...state, ...s, edits: { put: s.edits?.put ?? {}, del: s.edits?.del ?? {}, settings: s.edits?.settings } };
      }
    }
  } catch { /* сақтау қолжетімсіз болса, жадта ғана жұмыс істейміз */ }
}

export let storageOk = true;
function save() {
  try { window.localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; } catch { storageOk = false; }
}

export function setState(fn: (s: State) => State) {
  load();
  state = fn(state);
  stamp = Date.now();
  save();
  subs.forEach((f) => f());
}

export const getState = () => { load(); return state; };

/** Осы браузердегі профильді, нәтижелерді және сайыс тарихын өшіреді. */
export function forget() {
  state = blank();
  try { window.localStorage.removeItem(KEY); } catch { /* жад жабық болса, онда ештеңе жоқ */ }
}

function subscribe(f: () => void) {
  if (!loaded) { load(); queueMicrotask(f); }
  subs.add(f);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { loaded = false; load(); f(); } };
  window.addEventListener("storage", onStorage);
  return () => { subs.delete(f); window.removeEventListener("storage", onStorage); };
}

export const useStore = () => useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
export const useReady = () => useSyncExternalStore(subscribe, () => loaded, () => false);

export function useProfile(): Profile {
  const s = useStore();
  return s.profiles[s.current];
}

export function patchProfile(fn: (p: Profile) => Profile) {
  setState((s) => ({ ...s, profiles: { ...s.profiles, [s.current]: fn(s.profiles[s.current]) } }));
}

/* ───────────── Контент ───────────── */

let remoteContent: Content | null = null;
/** Сервер режимінде дерекқордағы контент осы арқылы енгізіледі. */
export function setRemoteContent(c: Content) { remoteContent = c; mergedFor = null; subs.forEach((f) => f()); }

let mergedFor: State["edits"] | null = null;
let merged: { all: Content; live: Content } = { all: seed, live: seed };

function merge(edits: State["edits"]): { all: Content; live: Content } {
  if (mergedFor === edits) return merged;
  const base = remoteContent ?? seed;
  const all = { ...base } as Content;
  (Object.keys(base) as (keyof Content)[]).forEach((k) => {
    if (k === "settings") return;
    const put = edits.put[k] as Record<string, { id: string }> | undefined;
    const del = new Set(edits.del[k] ?? []);
    if (!put && !del.size) return;
    const list = (base[k] as { id: string }[]).filter((x) => !del.has(x.id)).map((x) => put?.[x.id] ?? x);
    const known = new Set(list.map((x) => x.id));
    const extra = Object.values(put ?? {}).filter((x) => !known.has(x.id) && !del.has(x.id));
    (all as unknown as Record<string, unknown>)[k] = [...list, ...extra];
  });
  all.settings = { ...base.settings, ...edits.settings };
  const live = { ...all } as Content;
  (Object.keys(all) as (keyof Content)[]).forEach((k) => {
    if (k === "settings") return;
    (live as unknown as Record<string, unknown>)[k] = (all[k] as { status: string }[]).filter((x) => x.status === "published");
  });
  const eras = new Set(live.eras.map((e) => e.id));
  const chs = new Set(live.chapters.filter((c) => eras.has(c.era)).map((c) => c.id));
  live.eras = [...live.eras].sort((a, b) => a.n - b.n);
  live.chapters = live.chapters.filter((c) => chs.has(c.id)).sort((a, b) => a.n - b.n);
  live.lessons = live.lessons.filter((l) => chs.has(l.chapter)).sort((a, b) => a.n - b.n);
  live.questions = live.questions.filter((q) => chs.has(q.chapter));
  for (const k of ["events", "people", "pairs", "places", "cases", "puzzles"] as const) (live as unknown as Record<string, unknown>)[k] = (live[k] as { era: string }[]).filter((x) => eras.has(x.era));
  mergedFor = edits;
  merged = { all, live };
  return merged;
}

/** Оқушыға көрінетін, жарияланған контент. */
export function useContent(): Content { return merge(useStore().edits).live; }
/** Әкімшіге арналған толық контент, черновиктерімен бірге. */
export function useAllContent(): Content { return merge(useStore().edits).all; }
export const liveContent = () => merge(getState().edits).live;

export type ContentChange = { op: "put"; collection: Collection; item: unknown } | { op: "delete"; collection: Collection; id: string } | { op: "settings"; settings: Partial<Settings> };
let contentSink: ((x: ContentChange) => void) | null = null;
/** Сервер режимінде редактордың әр өзгерісі API-ге де жіберіледі. Рөлді сервер тексереді. */
export const setContentSink = (f: typeof contentSink) => { contentSink = f; };

export function putItem<C extends Collection>(k: C, item: ItemOf<C>) {
  setState((s) => ({ ...s, edits: { ...s.edits, put: { ...s.edits.put, [k]: { ...(s.edits.put[k] ?? {}), [item.id]: item } }, del: { ...s.edits.del, [k]: (s.edits.del[k] ?? []).filter((x) => x !== item.id) } } }));
  contentSink?.({ op: "put", collection: k, item });
}
export function removeItem(k: Collection, id: string) {
  setState((s) => {
    const put = { ...(s.edits.put[k] ?? {}) };
    delete put[id];
    return { ...s, edits: { ...s.edits, put: { ...s.edits.put, [k]: put }, del: { ...s.edits.del, [k]: [...new Set([...(s.edits.del[k] ?? []), id])] } } };
  });
  contentSink?.({ op: "delete", collection: k, id });
}
export const putSettings = (x: Partial<Settings>) => {
  setState((s) => ({ ...s, edits: { ...s.edits, settings: { ...s.edits.settings, ...x } } }));
  contentSink?.({ op: "settings", settings: x });
};
export const resetContent = () => setState((s) => ({ ...s, edits: { put: {}, del: {} } }));

/* ───────────── Ойын нәтижесін сақтау ───────────── */

export type Outcome = Omit<Settled, "profile"> & { answers: Answer[] };

/** Серверде тек тіркелген сайыс саналады, жергілікті режимде бір құрылғыдағы сайыстар да кіреді. */
const arenaCount = (p: Profile, arena: ArenaMatch[]) => (SERVER ? p.sessions.filter((x) => x.mode === "arena").length : arena.length);
export const metricValue = (p: Profile, arena: ArenaMatch[], m: Achievement["metric"], c: Content) => metric(p, arenaCount(p, arena), m, c);

let sink: ((x: Run & { id: string }) => void) | null = null;
/** Сервер режимінде әр ойын нәтижесі осында жіберіледі, XP-ді сервер қайта есептейді. */
export const setSessionSink = (f: typeof sink) => { sink = f; };

export function finishSession(x: Run): Outcome {
  const s0 = getState();
  // Серверге де осы id кетеді: нәтиже беті мен сертификат бірден сервердегі жазбаға сілтей алады.
  // Жергілікті id-де сызықша жоқ, себебі артефакт мекенжайында сызықша бөлгіш болып саналады.
  const id = SERVER ? crypto.randomUUID() : uid();
  const { profile, ...rest } = settle(s0.profiles[s0.current], arenaCount(s0.profiles[s0.current], s0.arena) + (SERVER && x.mode === "arena" ? 1 : 0), liveContent(), x, { id, now: Date.now() });
  setState((s) => ({ ...s, profiles: { ...s.profiles, [s.current]: profile } }));
  sink?.({ ...x, id });
  cheer({ correct: rest.session.correct, total: rest.session.total, levelUp: rest.levelUp });
  return { ...rest, answers: x.answers };
}

export function saveMatch(m: Omit<ArenaMatch, "id" | "at">) {
  setState((s) => {
    const arena = [{ ...m, id: uid(), at: Date.now() }, ...s.arena].slice(0, 100);
    const { p } = award(s.profiles[s.current], arenaCount(s.profiles[s.current], arena), merge(s.edits).live, Date.now());
    return { ...s, arena, profiles: { ...s.profiles, [s.current]: p } };
  });
}

export function saveWeek(week: string, name: string, score: number, ms: number) {
  setState((s) => {
    const w = s.weeks[week] ?? {};
    const old = w[name];
    if (old && (old.score > score || (old.score === score && old.ms <= ms))) return s;
    return { ...s, weeks: { ...s.weeks, [week]: { ...w, [name]: { score, ms } } } };
  });
}

/** Қазіргі уақыт. Рендер ішінде тұрақты, қойма өзгерген сайын жаңарады. */
export const useNow = () => useSyncExternalStore(subscribe, () => stamp, () => 0);

export function useSwitchProfile() {
  return useCallback((id: string) => setState((s) => (s.profiles[id] ? { ...s, current: id } : s)), []);
}
