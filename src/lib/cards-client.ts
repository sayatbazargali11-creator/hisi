"use client";
/**
 * «Тарих карточкасының» клиенті. Сайтта бөлмені тек сервер жүргізеді: бет оның күйін жиі сұрап, уақытты сервер сағатымен түзетеді.
 * Сервер жоқ жерде (артефакт, демо) тек «Бүркіт-бот» жаттығуы бар: сол ережелер осында жергілікті есептеледі.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CARD_BOT, CARD_XP, type AnswerStatus, type CardBoard, type CardCell, type CardRules, type CardSeat, type CardStage, type CardView, DEFAULT_CARD_RULES, INTRO_MS, POINTS, type RoundCard,
  accepted, botAnswers, botVote, cardTitles, checkAnswer, cleanText, dealCards, known, placesOf, stageEnd,
} from "./cards";
import { play } from "./duel-client";
import { dateKey } from "./engine";
import { api, pullProfile } from "./remote";
import { patchProfile } from "./store";

export interface RoomDriver {
  view: CardView | null;
  error: string | null;
  local: boolean;
  /** Сервер сағатымен қазіргі уақыт */
  now: () => number;
  write: (round: number, answers: string[], ready?: boolean) => void;
  vote: (round: number, seat: number, cat: number, ok: boolean | null) => void;
  ready: (round: number, stage: "write" | "vote") => void;
  leave: () => void;
}

/** Дауысты экранда бірден көрсетеді, ұпайды сервер ғана есептейді. */
const withVote = (v: CardView, seat: number, cat: number, ok: boolean | null): CardView =>
  v.board ? { ...v, board: { ...v.board, rows: v.board.rows.map((row, c) => (c !== cat ? row : row.map((x) => (x.seat === seat ? { ...x, vote: ok } : x)))) } } : v;

/* ───────────── Сайттағы бөлме ───────────── */

export function useServerRoom(id: string): RoomDriver {
  const [view, setView] = useState<CardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const rtt = useRef(Number.POSITIVE_INFINITY);
  const last = useRef<CardView | null>(null);
  const kick = useRef<() => void>(() => {});
  const pulled = useRef(false);

  const take = useCallback((v: CardView, t0: number, t1: number) => {
    if (t1 - t0 < rtt.current + 40) { rtt.current = Math.min(rtt.current, t1 - t0); offset.current = v.now - (t0 + t1) / 2; }
    last.current = v;
    setView(v);
    if (v.status !== "playing" && !pulled.current) { pulled.current = true; void pullProfile(); }
  }, []);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    const tick = async () => {
      clearTimeout(timer);
      const t0 = Date.now();
      const r = await api<CardView>(`/cards/${id}`);
      const t1 = Date.now();
      if (stop) return;
      if (r.ok) { fails = 0; setError(null); take(r.data, t0, t1); }
      else if (r.status === 404 || r.status === 403) { setError(r.error); return; }
      else { fails++; if (fails > 2) setError(r.status === 0 ? "Байланыс үзілді. Қайта қосылып жатырмыз..." : r.error); }
      const v = last.current;
      const now = Date.now() + offset.current;
      let wait = 1_000;
      if (!v) wait = 1_200;
      else if (v.status !== "playing") wait = 0;
      else if (v.endsAt) wait = Math.max(150, Math.min(v.stage === "vote" ? 900 : 1_000, v.endsAt - now + 80));
      if (fails) wait = Math.min(5_000, 1_000 * 2 ** fails);
      if (wait) timer = setTimeout(() => void tick(), wait);
    };
    kick.current = () => void tick();
    void tick();
    const back = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, [id, take]);

  const send = useCallback(async (body: object, quiet = false) => {
    const t0 = Date.now();
    const r = await api<CardView>(`/cards/${id}`, { method: "POST", body });
    if (r.ok) take(r.data, t0, Date.now()); else if (!quiet || r.status !== 400) setError(r.error);
    if (!quiet) kick.current();
  }, [id, take]);

  return useMemo(() => ({
    view, error, local: false, now: () => Date.now() + offset.current,
    write: (round, answers, ready) => {
      const filled = answers.filter((a) => cleanText(a)).length;
      setView((v) => (v && v.round === round ? { ...v, mine: answers, seats: v.seats.map((x) => (x.me ? { ...x, filled, ready: ready || x.ready } : x)) } : v));
      void send({ action: "write", round, answers, ready }, !ready);
    },
    vote: (round, seat, cat, ok) => { setView((v) => (v ? withVote(v, seat, cat, ok) : v)); void send({ action: "vote", round, seat, cat, ok }, true); },
    ready: (round, stage) => { setView((v) => (v ? { ...v, seats: v.seats.map((x) => (x.me ? { ...x, ready: true } : x)) } : v)); void send({ action: "ready", round, stage }); },
    leave: () => void send({ action: "leave" }),
  }), [view, error, send]);
}

/* ───────────── Кезек ───────────── */

export type RoomSearchState = { phase: "search"; since: number; found: number; oldest: number; online: number | null; at: number } | { phase: "found"; roomId: string } | { phase: "error"; error: string };

/** Бөлме іздеу: секунд сайын кезекке белгі береді. Беттен кеткенде кезектен бірден шығарады. */
export function useRoomSearch(on: boolean): [RoomSearchState, () => Promise<void>] {
  const [st, setSt] = useState<RoomSearchState>(() => ({ phase: "search", since: Date.now(), found: 1, oldest: Date.now(), online: null, at: Date.now() }));
  const live = useRef(on);
  useEffect(() => {
    if (!on) return;
    live.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;
    const tick = async () => {
      const r = await api<{ roomId: string } | { waiting: true; since: number; found: number; oldest: number; online: number }>("/cards", { method: "POST", body: { action: "search" } });
      if (!live.current) return;
      if (r.ok) {
        if ("roomId" in r.data) { live.current = false; play("found"); setSt({ phase: "found", roomId: r.data.roomId }); return; }
        fails = 0;
        const d = r.data;
        setSt({ phase: "search", since: d.since, found: d.found, oldest: d.oldest, online: d.online, at: Date.now() });
      } else if (r.status === 401 || r.status === 409 || r.status === 503) { live.current = false; setSt({ phase: "error", error: r.error }); return; }
      else if (++fails > 3) setSt({ phase: "error", error: r.error });
      timer = setTimeout(() => void tick(), fails ? 2_000 : 1_000);
    };
    void tick();
    const leave = () => { if (live.current) void fetch("/api/cards", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel" }), credentials: "same-origin" }); };
    window.addEventListener("pagehide", leave);
    return () => { clearTimeout(timer); window.removeEventListener("pagehide", leave); leave(); live.current = false; };
  }, [on]);
  const cancel = useCallback(async () => { live.current = false; await api("/cards", { method: "POST", body: { action: "cancel" } }); }, []);
  return [st, cancel];
}

/* ───────────── Жергілікті жаттығу (сервер жоқ жерде) ───────────── */

type Stage = "write" | "vote" | "show";
interface LAns { round: number; seat: number; cat: number; text: string; status: AnswerStatus; known: boolean; yes: number | null; no: number | null; accepted: boolean | null }
interface LVote { round: number; seat: number; cat: number; voter: number; ok: boolean }
interface Local {
  id: string; rules: CardRules; cards: RoundCard[]; createdAt: number; startAt: number;
  round: number; stage: Stage; stageAt: number; done: boolean;
  ans: LAns[]; votes: LVote[]; ready: string | null; readyAt: number | null; score: [number, number]; acc: [number, number];
}
const ME = 0, BOT = 1;
const rkey = (stage: Stage, round: number) => `${stage === "write" ? "w" : "v"}${round}`;

function newLocal(now: number): Local {
  const id = `local${now.toString(36)}`;
  const rules = DEFAULT_CARD_RULES;
  const startAt = now + INTRO_MS;
  return { id, rules, cards: dealCards(id, rules.rounds, rules.letter), createdAt: now, startAt, round: 0, stage: "write", stageAt: startAt, done: false, ans: [], votes: [], ready: null, readyAt: null, score: [0, 0], acc: [0, 0] };
}

function putL(m: Local, seat: number, round: number, cat: number, raw: string): Local {
  const card = m.cards[round];
  const text = cleanText(raw);
  const status = checkAnswer(text, card.key);
  const row: LAns = { round, seat, cat, text, status, known: status === "ok" && known(card.cats[cat], text), yes: null, no: null, accepted: null };
  return { ...m, ans: [...m.ans.filter((a) => !(a.round === round && a.seat === seat && a.cat === cat)), row] };
}

function closeVoteL(m: Local, round: number): Local {
  const card = m.cards[round];
  const votes = [...m.votes];
  for (const a of m.ans) {
    if (a.round !== round || a.seat !== ME || a.status !== "ok") continue;
    const ok = botVote(card.cats[a.cat], a.text);
    if (ok !== null && !votes.some((v) => v.round === round && v.seat === a.seat && v.cat === a.cat && v.voter === BOT)) votes.push({ round, seat: a.seat, cat: a.cat, voter: BOT, ok });
  }
  const score: [number, number] = [...m.score], acc: [number, number] = [...m.acc];
  const ans = m.ans.map((a) => {
    if (a.round !== round || a.accepted !== null) return a;
    let yes = 0, no = 0;
    for (const v of votes) if (v.round === round && v.seat === a.seat && v.cat === a.cat) { if (v.ok) yes++; else no++; }
    const ok = a.status === "ok" && accepted(yes, no);
    if (ok) { score[a.seat] += POINTS; acc[a.seat] += 1; }
    return { ...a, yes: a.status === "ok" ? yes : null, no: a.status === "ok" ? no : null, accepted: ok };
  });
  return { ...m, votes, ans, score, acc };
}

/** Сервердегі sync()-тің жергілікті көшірмесі: бір адам және Бүркіт-бот. */
function advanceL(m0: Local, now: number): Local {
  let m = m0;
  for (let guard = 0; guard < 4 * m.rules.rounds + 4 && !m.done; guard++) {
    const ready = m.stage !== "show" && m.ready === rkey(m.stage, m.round) ? m.readyAt : null;
    const end = stageEnd(m.stage, m.stageAt, m.rules, ready);
    if (now < end) break;
    if (m.stage === "write") {
      if (!m.ans.some((a) => a.round === m.round && a.seat === BOT)) {
        const list = botAnswers(m.id, m.round, m.cards[m.round]);
        list.forEach((t, c) => { m = putL(m, BOT, m.round, c, t); });
      }
      const vote = m.ans.some((a) => a.round === m.round && a.seat === BOT && a.status === "ok");
      m = vote ? { ...m, stage: "vote", stageAt: end } : { ...closeVoteL(m, m.round), stage: "show", stageAt: end };
    } else if (m.stage === "vote") m = { ...closeVoteL(m, m.round), stage: "show", stageAt: end };
    else if (m.round + 1 >= m.rules.rounds) m = { ...m, done: true, stageAt: end };
    else m = { ...m, round: m.round + 1, stage: "write", stageAt: end };
  }
  return m;
}

function boardL(m: Local, round: number, tally: boolean): CardBoard {
  const card = m.cards[round];
  const rows: CardCell[][] = card.cats.map((_, cat) => [ME, BOT].map((seat) => {
    const a = m.ans.find((x) => x.round === round && x.seat === seat && x.cat === cat);
    const v = m.votes.find((x) => x.round === round && x.seat === seat && x.cat === cat && x.voter === ME);
    const status = a?.status ?? "empty";
    return { seat, text: status === "rude" ? "•••" : (a?.text ?? ""), status, mine: seat === ME, vote: v ? v.ok : null, yes: tally ? (a?.yes ?? null) : null, no: tally ? (a?.no ?? null) : null, accepted: tally ? (a?.accepted ?? false) : null };
  }));
  return { round, letter: card.letter, cats: cardTitles(card.cats).map(({ id, title }) => ({ id, title })), rows };
}

function localView(m: Local, now: number, nick: string, xp: number | null): CardView {
  const stage: CardStage = m.done ? "done" : now < m.startAt ? "intro" : m.stage;
  const live = stage === "write" || stage === "vote" || stage === "show";
  const card = m.cards[m.round];
  const places = m.done ? placesOf([{ seat: ME, score: m.score[ME], left: false }, { seat: BOT, score: m.score[BOT], left: false }]) : null;
  const ready = live && stage !== "show" && m.ready === rkey(stage as Stage, m.round) ? m.readyAt : null;
  const seats: CardSeat[] = [ME, BOT].map((seat) => ({
    seat, nick: seat === ME ? nick : CARD_BOT, bot: seat === BOT, region: null, me: seat === ME, score: m.score[seat], accepted: m.acc[seat], online: true, left: false,
    ready: live && stage !== "show" && (seat === BOT || ready !== null),
    filled: stage === "write" && seat === ME ? m.ans.filter((a) => a.round === m.round && a.seat === ME && a.status !== "empty").length : 0,
    place: places?.find((x) => x.seat === seat)?.place ?? null, result: places?.find((x) => x.seat === seat)?.result ?? null, xp: seat === ME ? xp : null,
  }));
  return {
    id: m.id, kind: "bot", status: m.done ? "done" : "playing", now, startAt: m.startAt, rules: m.rules,
    round: m.round, stage, stageAt: stage === "intro" ? m.createdAt : m.stageAt,
    endsAt: live ? stageEnd(stage as Stage, m.stageAt, m.rules, ready) : stage === "intro" ? m.startAt : null,
    card: stage === "intro" ? null : { key: card.key, letter: card.letter, cats: cardTitles(card.cats) },
    seats, me: ME,
    mine: card.cats.map((_, c) => m.ans.find((a) => a.round === m.round && a.seat === ME && a.cat === c)?.text ?? ""),
    board: stage === "vote" || stage === "show" ? boardL(m, m.round, stage === "show") : null,
    review: m.done ? m.cards.map((_, r) => boardL(m, r, true)) : null,
    voided: null, reason: m.done ? "finished" : null,
  };
}

/** Демодағы бот ойыны. Аяқталғанда XP жергілікті прогреске жазылады: сайттағыдай, тек боттың сөздігіндегі қабылданған жауаптарға. */
export function useLocalRoom(nick: string, seed: number): RoomDriver {
  const [m, setM] = useState<Local>(() => newLocal(seed));
  const [now, setNow] = useState(seed);
  const [xp, setXp] = useState<number | null>(null);
  const saved = useRef(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const live = useMemo(() => advanceL(m, now), [m, now]);
  const view = useMemo(() => localView(live, now, nick, xp), [live, now, nick, xp]);
  useEffect(() => {
    if (!live.done || saved.current) return;
    saved.current = true;
    const n = live.ans.filter((a) => a.seat === ME && a.accepted && a.known).length * CARD_XP.answer;
    const day = dateKey(Date.now());
    if (n) patchProfile((p) => ({ ...p, xp: p.xp + n, xpDays: { ...p.xpDays, [day]: (p.xpDays[day] ?? 0) + n } }));
    queueMicrotask(() => setXp(n));
  }, [live]);
  const act = useCallback((f: (x: Local, t: number) => Local) => setM((x0) => { const t = Date.now(); return f(advanceL(x0, t), t); }), []);
  return useMemo(() => ({
    view, error: null, local: true, now: () => Date.now(),
    write: (round, answers, ready) => act((x, t) => {
      if (x.done || x.stage !== "write" || x.round !== round || t < x.startAt || x.ready === rkey("write", round)) return x;
      let y = x;
      answers.slice(0, x.cards[round].cats.length).forEach((a, c) => { y = putL(y, ME, round, c, a); });
      return ready ? { ...y, ready: rkey("write", round), readyAt: t } : y;
    }),
    vote: (round, seat, cat, ok) => act((x) => {
      if (x.done || x.stage !== "vote" || x.round !== round || seat === ME) return x;
      const votes = x.votes.filter((v) => !(v.round === round && v.seat === seat && v.cat === cat && v.voter === ME));
      return { ...x, votes: ok === null ? votes : [...votes, { round, seat, cat, voter: ME, ok }] };
    }),
    ready: (round, stage) => act((x, t) => (x.done || x.stage !== stage || x.round !== round ? x : { ...x, ready: rkey(stage, round), readyAt: t })),
    // Жаттығудан шығу ештеңеге әсер етпейді: экран жай ғана жабылады
    leave: () => {},
  }), [view, act]);
}
