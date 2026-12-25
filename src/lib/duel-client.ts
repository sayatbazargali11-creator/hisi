"use client";
/**
 * Дуэльдің клиенті. Сайтта матчты тек сервер жүргізеді: бет оның күйін жиі сұрап, уақытты сервер сағатымен түзетеді.
 * Сервер жоқ жерде (артефакт, демо) тек «Бүркіт-бот» жаттығуы бар, ол рейтингке есептелмейді.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Content } from "@/content/types";
import { BOT_NAME, type Clock, type DuelView, type Overview, REVEAL_MS, type ReviewRow, VS_MS, advance, botMove, firstClock, leagueOf, optionOrder, phaseOf, points, resultOf } from "./duel";
import { pick, rng } from "./engine";
import { SERVER } from "./env";
import { api, pullProfile } from "./remote";
import { finishSession } from "./store";

/* ───────────── Дыбыс ───────────── */

const MUTE = "historica:mute";
const muteSubs = new Set<() => void>();
let muted: boolean | null = null;
const readMute = () => { if (muted === null) { try { muted = localStorage.getItem(MUTE) === "1"; } catch { muted = false; } } return muted; };
export const useMuted = () => useSyncExternalStore((f) => { muteSubs.add(f); return () => { muteSubs.delete(f); }; }, readMute, () => false);
export function setMuted(v: boolean) { muted = v; try { localStorage.setItem(MUTE, v ? "1" : "0"); } catch { /* баптау сақталмаса да дыбыс өшеді */ } muteSubs.forEach((f) => f()); }

let audio: AudioContext | null = null;
type Sound = "tick" | "go" | "ok" | "bad" | "win" | "lose" | "found" | "tap";
const NOTES: Record<Sound, [number, number, number][]> = {
  tick: [[660, 0, 0.08]], go: [[523, 0, 0.1], [784, 0.1, 0.22]], tap: [[440, 0, 0.05]],
  ok: [[659, 0, 0.09], [988, 0.09, 0.18]], bad: [[220, 0, 0.16], [180, 0.12, 0.2]],
  found: [[523, 0, 0.08], [659, 0.08, 0.08], [784, 0.16, 0.16]],
  win: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.36, 0.34]], lose: [[392, 0, 0.18], [330, 0.18, 0.18], [262, 0.36, 0.3]],
};
/** Қысқа синтезделген дыбыс: файл жүктелмейді. */
export function play(s: Sound) {
  if (readMute() || typeof window === "undefined") return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const t0 = audio.currentTime + 0.01;
    for (const [f, at, len] of NOTES[s]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = s === "bad" || s === "lose" ? "triangle" : "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g).connect(audio.destination);
      o.start(t0 + at); o.stop(t0 + at + len + 0.05);
    }
  } catch { /* дыбыс шықпаса, ойын жалғаса береді */ }
}

/* ───────────── Матчты жүргізу ───────────── */

export interface Driver {
  view: DuelView | null;
  error: string | null;
  /** Сервер сағатымен қазіргі уақыт */
  now: () => number;
  answer: (n: number, choice: number) => void;
  leave: () => void;
  rematch?: () => void;
  accept?: () => void;
  decline?: () => void;
  local: boolean;
}

/** Сайттағы матч: күйді шамамен секунд сайын сұрайды, келесі оқиғаға жақын қайта сұрайды. */
export function useServerMatch(id: string): Driver {
  const [view, setView] = useState<DuelView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const rtt = useRef(Number.POSITIVE_INFINITY);
  const cards = useRef<DuelView["cards"]>(undefined);
  const last = useRef<DuelView | null>(null);
  const kick = useRef<() => void>(() => {});
  const pulled = useRef(false);

  const take = useCallback((v: DuelView, t0: number, t1: number) => {
    if (t1 - t0 < rtt.current + 40) { rtt.current = Math.min(rtt.current, t1 - t0); offset.current = v.now - (t0 + t1) / 2; }
    if (v.cards) cards.current = v.cards;
    const next = { ...v, cards: v.cards ?? cards.current };
    last.current = next;
    setView(next);
    if (v.status !== "playing" && !pulled.current) { pulled.current = true; void pullProfile(); }
  }, []);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    const tick = async (full: boolean) => {
      clearTimeout(timer);
      const t0 = Date.now();
      const r = await api<DuelView>(`/duel/${id}${full || !cards.current ? "?full=1" : ""}`);
      const t1 = Date.now();
      if (stop) return;
      if (r.ok) { fails = 0; setError(null); take(r.data, t0, t1); }
      else if (r.status === 404 || r.status === 403) { setError(r.error); return; }
      else { fails++; if (fails > 2) setError(r.status === 0 ? "Байланыс үзілді. Қайта қосылып жатырмыз..." : r.error); }
      const v = last.current;
      const now = Date.now() + offset.current;
      let wait = 900;
      if (!v) wait = 1_200;
      else if (v.status !== "playing") wait = v.rematch?.state === "waiting" || v.kind !== "bot" ? 2_500 : 0;
      else {
        const next = v.phase === "vs" ? v.startAt : v.phase === "reveal" && v.closeAt ? v.closeAt + REVEAL_MS : v.openAt + v.seconds * 1000;
        wait = Math.max(150, Math.min(v.phase === "question" ? 700 : 1_000, next - now + 80));
      }
      if (fails) wait = Math.min(5_000, 1_000 * 2 ** fails);
      if (wait) timer = setTimeout(() => void tick(false), wait);
    };
    kick.current = () => void tick(false);
    void tick(true);
    const back = () => { if (document.visibilityState === "visible") void tick(false); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, [id, take]);

  const send = useCallback(async (body: object) => {
    const t0 = Date.now();
    const r = await api<DuelView>(`/duel/${id}`, { method: "POST", body });
    if (r.ok) take(r.data, t0, Date.now()); else setError(r.error);
    kick.current();
  }, [id, take]);

  return useMemo(() => ({
    view, error, local: false, now: () => Date.now() + offset.current,
    answer: (n: number, choice: number) => {
      // Таңдау бірден көрінеді, бірақ ұпайды сервер ғана есептейді
      setView((v) => (v && v.question?.n === n && v.myChoice === null ? { ...v, myChoice: choice } : v));
      void send({ action: "answer", n, choice });
    },
    leave: () => void send({ action: "leave" }),
    rematch: () => void send({ action: "rematch" }),
    accept: () => void send({ action: "accept" }),
    decline: () => void send({ action: "decline" }),
  }), [view, error, send]);
}

/* ───────────── Жергілікті жаттығу (сервер жоқ жерде) ───────────── */

interface LocalQ { id: string; q: string; options: string[]; right: number; explain: string; verified: boolean; order: number[] }
interface Local { id: string; startAt: number; seconds: number; qs: LocalQ[]; mine: Record<number, { choice: number; at: number }> }

export function newLocal(c: Content, now: number, count = 10, seconds = 15): Local {
  const id = `local${now.toString(36)}`;
  const pool = c.questions.filter((q) => q.kind === "mcq" && q.options.length === 4).sort((a, b) => (a.id < b.id ? -1 : 1));
  const qs = pick(pool, count, rng(`duel${id}`)).map((q, n) => {
    const order = optionOrder(id, n, 4);
    return { id: q.id, q: q.q, options: order.map((i) => q.options[i]), right: order.indexOf(q.answer), explain: q.explain, verified: !!q.verified, order };
  });
  return { id, startAt: now + VS_MS, seconds, qs, mine: {} };
}

/** Сервердегі sync() мен build()-тің жергілікті көшірмесі: бот пен уақыт бірдей ережемен жүреді. */
function replay(m: Local, now: number) {
  const r = { count: m.qs.length, seconds: m.seconds };
  let clock: Clock = firstClock(m.startAt);
  const bot: Record<number, { choice: number; at: number }> = {};
  const opens: number[] = [m.startAt];
  for (let guard = 0; guard < 4 * r.count + 4 && !clock.done; guard++) {
    if (clock.closeAt === null && !bot[clock.q]) {
      const mv = botMove(m.id, clock.q, m.seconds, m.qs[clock.q].right);
      if (clock.openAt + mv.at <= now) bot[clock.q] = { choice: mv.choice, at: clock.openAt + mv.at };
    }
    const c = clock;
    const next = advance(c, r, (q) => [m.mine[q]?.at ?? null, bot[q]?.at ?? null], now, 1);
    if (next.q === c.q && next.closeAt === c.closeAt && next.done === c.done) break;
    if (next.q !== c.q) opens[next.q] = next.openAt;
    clock = next;
  }
  return { clock, bot, opens };
}

function localView(m: Local, now: number, nick: string, xp: number | null): DuelView {
  const { clock, bot, opens } = replay(m, now);
  const score = (who: Record<number, { choice: number; at: number }>) => {
    let s = 0, answered = 0, correct = 0;
    for (const [k, a] of Object.entries(who)) {
      const n = Number(k); const ok = a.choice === m.qs[n].right; answered++;
      // Ашық сұрақтың ұпайы сұрақ жабылғанда ғана қосылады
      if (n === clock.q && clock.closeAt === null && !clock.done) continue;
      if (ok) correct++; s += points(ok, a.at - opens[n], m.seconds);
    }
    return { score: s, answered, correct };
  };
  const me = { nick, bot: false, online: true, left: false, ...score(m.mine) };
  const opp = { nick: BOT_NAME, bot: true, online: true, left: false, ...score(bot) };
  const phase = phaseOf(m.startAt, clock, now);
  const q = m.qs[clock.q];
  const ptsOf = (who: Record<number, { choice: number; at: number }>, n: number) => (who[n] ? points(who[n].choice === m.qs[n].right, who[n].at - opens[n], m.seconds) : 0);
  const review: ReviewRow[] = m.qs.slice(0, clock.q + 1).map((x, n) => ({ n, q: x.q, options: x.options, right: x.right, explain: x.explain, verified: x.verified, mine: m.mine[n]?.choice ?? null, theirs: bot[n]?.choice ?? null, myPoints: ptsOf(m.mine, n), theirPoints: ptsOf(bot, n), myMs: m.mine[n] ? m.mine[n].at - opens[n] : null }));
  return {
    id: m.id, kind: "bot", rated: false, status: clock.done ? "done" : "playing", now, startAt: m.startAt, count: m.qs.length, seconds: m.seconds,
    phase, q: clock.q, openAt: clock.openAt, closeAt: clock.closeAt, me, opp,
    cards: [
      { nick, region: null, bot: false, rp: 0, league: leagueOf(0).name, level: null, xp: null, winRate: null },
      { nick: BOT_NAME, region: null, bot: true, rp: 0, league: "Жаттығу", level: null, xp: null, winRate: null },
    ],
    question: phase === "question" || phase === "reveal" ? { n: clock.q, q: q.q, options: q.options, verified: q.verified } : null,
    myChoice: m.mine[clock.q]?.choice ?? null, oppAnswered: !!bot[clock.q],
    reveal: phase === "reveal" ? { right: q.right, explain: q.explain, mine: m.mine[clock.q]?.choice ?? null, theirs: bot[clock.q]?.choice ?? null, myPoints: ptsOf(m.mine, clock.q), theirPoints: ptsOf(bot, clock.q) } : null,
    result: clock.done ? { result: resultOf(me.score, opp.score), reason: "finished", voided: null, rpBefore: 0, rpDelta: null, xp, placeBefore: null, placeAfter: null, review } : null,
    rematch: null,
  };
}

/** Демодағы бот матчы. Аяқталғанда жауаптар әдеттегі ойын сияқты жергілікті прогреске жазылады. */
export function useLocalMatch(c: Content, nick: string, seed: number): Driver {
  const [m, setM] = useState<Local>(() => newLocal(c, seed));
  const [now, setNow] = useState(seed);
  const [xp, setXp] = useState<number | null>(null);
  const saved = useRef(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, []);
  const view = useMemo(() => localView(m, now, nick, xp), [m, now, nick, xp]);
  useEffect(() => {
    if (view.status !== "done" || saved.current) return;
    saved.current = true;
    const answers = Object.entries(m.mine).map(([k, a]) => ({ t: "q" as const, id: m.qs[Number(k)].id, v: m.qs[Number(k)].order[a.choice] }));
    const out = finishSession({ mode: "arena", answers, ms: Object.values(m.mine).length * 1000 });
    queueMicrotask(() => setXp(out.session.xp));
  }, [view.status, m]);
  return useMemo(() => ({
    view, error: null, local: true, now: () => Date.now(),
    answer: (n: number, choice: number) => setM((x) => {
      const t = Date.now();
      const v = localView(x, t, nick, null);
      if (v.phase !== "question" || v.q !== n || x.mine[n] || t > v.openAt + x.seconds * 1000) return x;
      return { ...x, mine: { ...x.mine, [n]: { choice, at: t } } };
    }),
    // Жаттығудан шығу ештеңеге әсер етпейді: экран жай ғана жабылады
    leave: () => {},
  }), [view, nick]);
}

/* ───────────── Кезек ───────────── */

export type SearchState = { phase: "search"; since: number; online: number | null } | { phase: "found"; matchId: string } | { phase: "error"; error: string };

/** Іздеу: секунд сайын кезекке белгі береді. Беттен кеткенде кезектен бірден шығарады. */
export function useSearch(on: boolean): [SearchState, () => Promise<void>] {
  const [st, setSt] = useState<SearchState>(() => ({ phase: "search", since: Date.now(), online: null }));
  const live = useRef(on);
  useEffect(() => {
    if (!on) return;
    live.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    const start = Date.now();
    const tick = async () => {
      const r = await api<{ matchId: string } | { waiting: true; since: number; online: number }>("/duel", { method: "POST", body: { action: "search" } });
      if (!live.current) return;
      if (r.ok) {
        if ("matchId" in r.data) { live.current = false; play("found"); setSt({ phase: "found", matchId: r.data.matchId }); return; }
        fails = 0; setSt({ phase: "search", since: start, online: r.data.online });
      } else if (r.status === 401 || r.status === 409 || r.status === 503) { live.current = false; setSt({ phase: "error", error: r.error }); return; }
      else if (++fails > 3) setSt({ phase: "error", error: r.error });
      timer = setTimeout(() => void tick(), fails ? 2_000 : 1_200);
    };
    void tick();
    const leave = () => { if (live.current) void fetch("/api/duel", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel" }), credentials: "same-origin" }); };
    window.addEventListener("pagehide", leave);
    return () => { clearTimeout(timer); window.removeEventListener("pagehide", leave); leave(); live.current = false; };
  }, [on]);
  const cancel = useCallback(async () => { live.current = false; await api("/duel", { method: "POST", body: { action: "cancel" } }); }, []);
  return [st, cancel];
}

/* ───────────── Басты бет үшін ───────────── */

const overviewSubs = new Set<() => void>();
let overviewData: Overview | null = null;
let overviewAt = 0;
let overviewBusy = false;
export async function refreshOverview(force = false) {
  if (!SERVER || overviewBusy || (!force && Date.now() - overviewAt < 15_000)) return;
  overviewBusy = true;
  try {
    const r = await api<Overview>("/duel");
    if (r.ok) { overviewData = r.data; overviewAt = Date.now(); overviewSubs.forEach((f) => f()); }
  } finally { overviewBusy = false; }
}
/** Менің дуэль статистикам. Тек сайтта: демода null. */
/** on = false: бөлім өшірулі, сұрау жіберілмейді. */
export function useOverview(on = true) {
  const v = useSyncExternalStore((f) => { if (!on) return () => undefined; overviewSubs.add(f); void refreshOverview(); return () => { overviewSubs.delete(f); }; }, () => (on ? overviewData : null), () => null);
  return v;
}
export async function claim(mission: string) {
  const r = await api<{ missions: Overview["missions"] }>("/duel", { method: "POST", body: { action: "claim", mission } });
  if (r.ok && overviewData) { overviewData = { ...overviewData, missions: r.data.missions }; overviewSubs.forEach((f) => f()); void pullProfile(); }
  return r;
}

export const fmtSec = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} с`;
