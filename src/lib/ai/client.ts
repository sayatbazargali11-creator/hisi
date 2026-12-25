"use client";
/** HiSi AI-дың браузер жағы: серверге сұраулар, жауап ағынын оқу, байланыс үзілсе қайта қосылу, баптаулар. Файл мен сурет жіберілмейді. */
import { useSyncExternalStore } from "react";
import { type Result, api } from "@/lib/remote";
import { type Turn, clampZoom, isTurn } from "./fit";
import type { AiStatus, ChatEvent, ConvItem, DocItem, Mode, Msg, Note, NoteKind, PageMeta, QuizItem, QuizResult, QuizView, Source, Style } from "./types";

export { api };

export interface ChatInput {
  /** Сұраудың өз белгісі: байланыс үзілсе, сол белгімен дайын жауап қайта алынады, апталық есепке екінші рет кірмейді. */
  id: string;
  conversationId: string | null;
  text: string;
  mode: Mode;
  style: Style;
  scope?: string[];
  quote?: { docId: string; page: number; text: string };
}

/** Сервер «бұл сұраудың жауабы әлі жазылып жатыр» дейтін код (server/ai/quota). */
const BUSY = 425;
/** Бір сұрақтың жауабын күтудің ең ұзақ уақыты және байланыс үзілгенде қайта қосылу саны. */
const WAIT_MS = 6 * 60_000, TRIES = 7;
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); signal?.addEventListener("abort", () => { clearTimeout(t); ok(); }, { once: true }); });

/**
 * Сұрақты жібереді де, сервердің оқиғаларын бір-бірлеп береді. Қате болса — мәтінімен Error.
 * Байланыс үзілсе не жауап әлі жазылып жатса, сол id-мен қайта сұрайды: сервер дайын жауапты бастан береді, сондықтан onAgain ескі мәтінді тазалайды.
 */
export async function streamChat(x: ChatInput, on: (e: ChatEvent) => void, signal: AbortSignal, onAgain?: () => void): Promise<void> {
  const end = Date.now() + WAIT_MS;
  for (let lost = 0; ; ) {
    const r = await once(x, on, signal);
    if (r === "done" || signal.aborted) return;
    if (r === "lost") lost++;
    if (lost > TRIES || Date.now() > end) throw new Error("Байланыс үзілді. Интернетті тексер де, сұрағыңды қайта жібер: ол екінші рет есептелмейді.");
    await pause(r === "busy" ? 3000 : Math.min(8000, 500 * 2 ** lost), signal);
    if (signal.aborted) return;
    onAgain?.();
  }
}
/** «Тоқтат»: сервер жауапты осы жерінен сақтап, тоқтатады. Жай ғана байланыс үзілсе, жауап соңына дейін жазылады. */
export const stopChat = (id: string) => api("/ai/chat", { method: "PATCH", body: { stop: id } });

async function once(x: ChatInput, on: (e: ChatEvent) => void, signal: AbortSignal): Promise<"done" | "busy" | "lost"> {
  let r: Response;
  try {
    r = await fetch("/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x), credentials: "same-origin", signal });
  } catch { return "lost"; }
  if (r.status === BUSY) return "busy";
  if (r.status === 502 || r.status === 504) return "lost";
  if (!r.ok || !r.body) {
    const j = (await r.json().catch(() => null)) as { error?: string } | null;
    throw Object.assign(new Error(j?.error ?? "HiSi AI жауап бермеді. Біраздан соң қайталап көр."), { status: r.status });
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let end = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        const e = JSON.parse(line) as ChatEvent;
        if (e.t === "done" || e.t === "error") end = true;
        on(e);
      }
    }
  } catch { /* ағын ортасында үзілді */ }
  return end ? "done" : "lost";
}

export const aiStatus = () => api<AiStatus>("/ai/status");
export const listConvs = (q = "") => api<{ items: ConvItem[] }>(`/ai/conversations${q ? `?q=${encodeURIComponent(q)}` : ""}`);
export const loadConv = (id: string) => api<{ conv: ConvItem; messages: Msg[]; quizzes: QuizView[] }>(`/ai/conversations/${id}`);
export const patchConv = (id: string, body: { title?: string; pinned?: boolean }) => api(`/ai/conversations/${id}`, { method: "PATCH", body });
export const deleteConv = (id: string) => api(`/ai/conversations/${id}`, { method: "DELETE" });
export const wipeAi = () => api("/ai/conversations", { method: "DELETE" });
export const listDocs = (all = false) => api<{ items: DocItem[] }>(`/ai/docs${all ? "?all=1" : ""}`);
export const docPages = (id: string) => api<{ doc: DocItem; pages: PageMeta[] }>(`/ai/docs/${id}?pages`);
export const docTexts = (id: string, from: number, to: number) => api<{ pages: { n: number; label: string | null; heading: string | null; text: string }[] }>(`/ai/docs/${id}?from=${from}&to=${to}`);
export const docFind = (id: string, q: string) => api<{ hits: { n: number; label: string | null; snippet: string }[] }>(`/ai/docs/${id}?q=${encodeURIComponent(q)}`);
export const docAct = <T = { ok: true }>(id: string, body: Record<string, unknown>) => api<T>(`/ai/docs/${id}`, { method: "POST", body });
export const deleteDoc = (id: string) => api(`/ai/docs/${id}`, { method: "DELETE" });
export const bookmarks = (id: string) => api<{ items: { docId: string; page: number; note: string; at: number }[] }>(`/ai/docs/${id}?bookmarks`);
export const setBookmark = (docId: string, page: number, on: boolean) => api("/ai/feedback", { method: "POST", body: { t: "bookmark", docId, page, on } });
export const vote = (messageId: string, value: 1 | -1 | 0) => api("/ai/feedback", { method: "POST", body: { t: "vote", messageId, value } });
export const listNotes = (kind?: NoteKind) => api<{ items: Note[] }>(`/ai/notes${kind ? `?kind=${kind}` : ""}`);
export const createNote = (x: { kind: NoteKind; title: string; body: string; sources?: Source[]; messageId?: string | null; docId?: string | null; page?: number | null }) => api<{ note: Note }>("/ai/notes", { method: "POST", body: { t: "create", sources: [], messageId: null, docId: null, page: null, ...x } });
export const patchNote = (id: string, x: { title?: string; body?: string }) => api("/ai/notes", { method: "POST", body: { t: "patch", id, ...x } });
export const deleteNote = (id: string) => api("/ai/notes", { method: "POST", body: { t: "delete", id } });
export const listQuizzes = () => api<{ items: QuizItem[] }>("/ai/quiz");
/** Тест құрастыру: байланыс үзілсе, сол белгімен қайта сұралады, дайын тест қайтады, екінші рет есептелмейді. */
export async function makeQuiz(x: { topic: string; count: number; level: string; source: string; conversationId: string | null; scope?: string[] }): Promise<Result<{ quiz: QuizView }>> {
  const id = crypto.randomUUID();
  const end = Date.now() + WAIT_MS;
  for (let lost = 0; ; ) {
    const r = await api<{ quiz: QuizView }>("/ai/quiz", { method: "POST", body: { ...x, id } });
    const gone = !r.ok && (r.status === 0 || r.status === 502 || r.status === 504);
    if (gone) lost++;
    if (r.ok || (!gone && r.status !== BUSY) || lost > TRIES || Date.now() > end) return r;
    await pause(3000);
  }
}
export const getQuiz = (id: string) => api<{ quiz: QuizView }>(`/ai/quiz/${id}`);
export const submitQuiz = (id: string, answers: number[]) => api<{ result: QuizResult }>(`/ai/quiz/${id}`, { method: "POST", body: { answers } });

/* ───────────── Баптаулар (тек осы браузерде) ───────────── */

export interface AiPrefs { theme: "light" | "dark" | "system"; style: Style; mode: Mode; voice: "kk-KZ" | "ru-RU"; split: number }
const PREFS_KEY = "historica:ai:prefs";
export const DEFAULT_PREFS: AiPrefs = { theme: "system", style: "full", mode: "auto", voice: "kk-KZ", split: 0.48 };
export function readPrefs(): AiPrefs {
  try { return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<AiPrefs>) }; } catch { return DEFAULT_PREFS; }
}
export function writePrefs(p: AiPrefs) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* жеке режим */ } }

let prefs: AiPrefs | null = null;
const prefSubs = new Set<() => void>();
const getPrefs = () => (prefs ??= readPrefs());
/** Баптаулар бір жерде: кез келген құрамдас оқиды, өзгерсе бәрі жаңарады. */
export const usePrefs = () => useSyncExternalStore((f) => { prefSubs.add(f); return () => { prefSubs.delete(f); }; }, getPrefs, () => DEFAULT_PREFS);
export function setPrefs(x: Partial<AiPrefs>) { prefs = { ...getPrefs(), ...x }; writePrefs(prefs); prefSubs.forEach((f) => f()); }

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");
/** Жүйенің қараңғы тақырыбы қосулы ма (баптауда «Жүйе» таңдалса). */
export const useSystemDark = () => useSyncExternalStore((f) => { const m = darkQuery(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => darkQuery().matches, () => false);

/** Кітаптың сақталған орны: соңғы бет, масштаб, бұрыш және бет ішіндегі орны (тек осы браузерде). */
export interface Place { p: number; z: number; t: Turn; y: number }
const placeKey = (id: string) => `historica:pdf:${id}`;
export function readPlace(id: string): Place | null {
  try {
    const x = JSON.parse(localStorage.getItem(placeKey(id)) ?? "null") as Partial<Place> | null;
    return x && typeof x.p === "number" ? { p: Math.max(1, Math.floor(x.p)), z: clampZoom(Number(x.z) || 1), t: isTurn(x.t) ? x.t : 0, y: Math.min(1, Math.max(0, Number(x.y) || 0)) } : null;
  } catch { return null; }
}
export function writePlace(id: string, x: Place) { try { localStorage.setItem(placeKey(id), JSON.stringify(x)); } catch { /* жеке режим */ } }

/** Экран ені шектен кең бе (split view тек кең экранда). */
export function useWide(px = 1024) {
  return useSyncExternalStore((f) => { const m = window.matchMedia(`(min-width: ${px}px)`); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => window.matchMedia(`(min-width: ${px}px)`).matches, () => true);
}

/** Кітапты қайта индекстеу (әкімші): үзінділер қайта құрылады, векторлар болса қайта есептеледі. */
export async function reindexDoc(id: string, onLeft?: (left: number, all: number) => void): Promise<{ ok: true } | { ok: false; error: string }> {
  const ix = await docAct<{ status: string; left: number }>(id, { t: "index" });
  if (!ix.ok) return ix;
  let { status, left } = ix.data;
  const all = left;
  while (status === "indexing" && left > 0) {
    onLeft?.(left, all);
    const r = await docAct<{ status: string; left: number }>(id, { t: "embed" });
    if (!r.ok) return r;
    ({ status, left } = r.data);
  }
  return { ok: true };
}

/* ───────────── Бұрын жүктелген жеке PDF: түпнұсқасы осы браузерде (IndexedDB). Жаңасы қосылмайды, ескісі тек ашылады не иесі өзі өшіреді ───────────── */

const DB = "historica-ai";
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pdf");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await idb();
  return new Promise((ok, fail) => { const q = f(d.transaction("pdf", mode).objectStore("pdf")); q.onsuccess = () => ok(q.result); q.onerror = () => fail(q.error); });
}
export const getLocalPdf = (id: string) => tx<ArrayBuffer | undefined>("readonly", (s) => s.get(id)).catch(() => undefined);
export const clearLocalPdfs = () => tx("readwrite", (s) => s.clear()).catch(() => undefined);

/** Белгілер мен Markdown-сыз таза мәтін (көшіруге). */
export const plainText = (t: string) => t.replace(/⟦(\d{1,3})⟧/g, "[$1]").replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,4}\s+/gm, "");
