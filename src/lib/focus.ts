"use client";
import { useEffect, useSyncExternalStore } from "react";

/* Бет өзі сұрайтын фокус режимі: жоғарғы мәзір, төменгі панель және бұрыштағы бүркіт жасырылады (мысалы, олимпиада жүріп жатқанда). */
let count = 0;
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());

/** on болғанда, бет ашық тұрғанша фокус режимі қосулы тұрады. */
export function useFocusMode(on: boolean) {
  useEffect(() => {
    if (!on) return;
    count++;
    ping();
    return () => { count--; ping(); };
  }, [on]);
}

/** Shell үшін: қай да бір бет фокус режимін сұрап тұр ма. */
export const useFocusRequested = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => count > 0, () => false);
