"use client";
import { useSyncExternalStore } from "react";
import { SERVER } from "./env";

/**
 * Қазір сайтта отырғандар. Ашық тұрған бет жарты минут сайын серверге белгі береді.
 * Белгі — осы браузердің кездейсоқ коды: аты, аккаунты, телефоны оған қосылмайды. Бір браузердің бірнеше қойындысы бір адам болып саналады.
 * Кірген оқушы болса, сервер осы жауаптың ішінде аккаунтқа басқа құрылғыдан кірілгенін де хабарлайды (lib/device).
 */
const KEY = "historica:visitor";
const EVERY = 30_000;
let count: number | null = null;
let started = false;
let spare = "";
const subs = new Set<() => void>();

let away: ((asked: number) => void) | null = null;
/** Аккаунтқа басқа құрылғыдан кірілгенде шақырылады (lib/remote). */
export const onMovedAway = (fn: (asked: number) => void) => { away = fn; };

/** 128 биттік кездейсоқ код. */
export const randomKey = () => { const a = new Uint8Array(16); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
function visitor() {
  try {
    let v = localStorage.getItem(KEY);
    if (!v || !/^[\w-]{16,40}$/.test(v)) { v = randomKey(); localStorage.setItem(KEY, v); }
    return v;
  } catch { return (spare ||= randomKey()); }
}

async function beat() {
  if (document.visibilityState !== "visible") return;
  const asked = performance.now();
  try {
    const r = await fetch("/api/online", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: visitor() }), credentials: "same-origin" });
    const d = (await r.json()) as { online?: number; moved?: boolean };
    if (r.ok && d.moved) away?.(asked);
    if (r.ok && typeof d.online === "number") { count = d.online; subs.forEach((f) => f()); }
  } catch { /* байланыс үзілсе, соңғы сан қала береді */ }
}

/** Сервер режимінде бір рет қосылады. Бет жасырылса, белгі берілмейді: адам сайтта отырған жоқ деп есептеледі. */
export function startPresence() {
  if (!SERVER || started) return;
  started = true;
  void beat();
  setInterval(() => void beat(), EVERY);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void beat(); });
}

export const useOnline = () => useSyncExternalStore((f) => { subs.add(f); startPresence(); return () => { subs.delete(f); }; }, () => count, () => null);
