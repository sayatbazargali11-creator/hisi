"use client";
/**
 * «Жаңа: HiSi AI» белгісі: оқушы HiSi AI-ды бір рет ашқанша не белгіленген күнге дейін көрсетіледі.
 * Белгі тек осы құрылғыда сақталады (localStorage), серверге ештеңе жазылмайды.
 */
import { useSyncExternalStore } from "react";

/** Осы күннен кейін «Жаңа» белгісі ешкімге көрсетілмейді. */
export const AI_NEW_UNTIL = Date.UTC(2027, 0, 10);
const SEEN = "hisi-ai:seen";
const EVENT = "hisi-ai:seen";

const read = () => { try { return localStorage.getItem(SEEN) === "1"; } catch { return true; } };

/** HiSi AI беті ашылғанда шақырылады: «Жаңа» белгілері барлық жерде өшеді. */
export function markAiSeen() {
  if (read()) return;
  try { localStorage.setItem(SEEN, "1"); } catch { /* жад жабық болса, белгі мерзімі біткенде өзі өшеді */ }
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (f: () => void) => {
  window.addEventListener(EVENT, f);
  window.addEventListener("storage", f);
  return () => { window.removeEventListener(EVENT, f); window.removeEventListener("storage", f); };
};

/** true — оқушы HiSi AI-ды әлі ашпаған және жаңалық мерзімі өтпеген. Серверде әрқашан false. */
export function useAiNew() {
  return useSyncExternalStore(subscribe, () => !read() && Date.now() < AI_NEW_UNTIL, () => false);
}

/** Хабарламалар тізіміндегі «Жаңа: HiSi AI» оқылды ма (қоңырау бір рет ашылса — оқылды). */
const NEWS_READ = "hisi-ai:news-read";
export function useAiNewsUnread() {
  return useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(NEWS_READ) !== "1"; } catch { return false; } }, () => false);
}
export function markAiNewsRead() {
  try { if (localStorage.getItem(NEWS_READ) === "1") return; localStorage.setItem(NEWS_READ, "1"); } catch { return; }
  window.dispatchEvent(new Event(EVENT));
}
