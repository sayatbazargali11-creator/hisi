"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { REMIND_DEFAULT, type Reminder, readState } from "./reminder";

export { REMIND_DEFAULT, REMIND_HOURS, type Perm, type Reminder } from "./reminder";

/**
 * Android қолданбасы (D:\historica-android) сайтқа ғана қосатын `window.HistoricaApp` объектісі
 * (WebViewCompat.addWebMessageListener). Кәдімгі браузерде ол жоқ, сондықтан мұндағының бәрі
 * тек қолданба ішінде іске қосылады.
 */
type Port = { postMessage(data: string): void; addEventListener(type: "message", f: (e: { data: unknown }) => void): void };

let state: Reminder | null = null;
const subs = new Set<() => void>();
let wired = false;
let greeted = false;

function port(): Port | null {
  if (typeof window === "undefined") return null;
  const p = (window as unknown as { HistoricaApp?: Port }).HistoricaApp;
  return p && typeof p.postMessage === "function" ? p : null;
}

function wire(p: Port) {
  if (wired) return;
  wired = true;
  p.addEventListener("message", (e) => {
    const s = readState(e.data);
    if (!s) return;
    state = s;
    subs.forEach((f) => f());
  });
}

/** Қолданбаға хабар жібереді. Браузерде ештеңе істемейді. */
export function toApp(msg: Record<string, unknown>): boolean {
  const p = port();
  if (!p) return false;
  wire(p);
  p.postMessage(JSON.stringify(msg));
  return true;
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const never = () => () => {};
export const inApp = () => port() !== null;

/** Күн тапсырмасының еске салғышы: қолданба ішінде күйі, браузерде app=false. */
export function useReminder() {
  const app = useSyncExternalStore(never, inApp, () => false);
  const s = useSyncExternalStore(subscribe, () => state, () => null);
  useEffect(() => {
    if (app && !greeted) { greeted = true; toApp({ t: "hello" }); }
  }, [app]);
  const set = useCallback((on: boolean, hour = state?.hour ?? REMIND_DEFAULT, minute = state?.minute ?? 0) => { toApp({ t: "set", on, hour, minute }); }, []);
  const settings = useCallback(() => { toApp({ t: "settings" }); }, []);
  return { app, state: s, set, settings };
}
