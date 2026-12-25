"use client";
/** Курсқа шақыру мен қоңырауға келісімнің күйі: бір рет сұралып, бүкіл экранға ортақ. */
import { useEffect, useSyncExternalStore } from "react";
import { COURSE, type CourseState, DEFAULT_OFFER } from "./course";
import { SERVER } from "./env";
import { api } from "./remote";

let state: CourseState | null = null;
let asked = false;
const subs = new Set<() => void>();
export function setCourseState(x: CourseState | null) { state = x; if (!x) asked = false; subs.forEach((f) => f()); }

async function load() {
  if (asked || !SERVER) return;
  asked = true;
  const r = await api<CourseState>("/course");
  if (r.ok) setCourseState(r.data); else asked = false;
}

const EMPTY: CourseState = {
  staff: false, invite: false, course: { id: COURSE, title: "HISTORICA" }, offer: DEFAULT_OFFER, buy: null, lead: null,
  me: { name: null, phone: null }, call: { on: false, at: null }, policy: false,
};
export function useCourse(): CourseState & { ready: boolean } {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => null);
  useEffect(() => { if (!s) void load(); }, [s]);
  return { ...(s ?? EMPTY), ready: !!s };
}
