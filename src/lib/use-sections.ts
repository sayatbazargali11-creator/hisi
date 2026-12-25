"use client";
/** Бөлімдердің күйі экранда. Сервер режимінде /api/content жауабымен бірге келеді, келгенше бәрі жабық саналады. */
import { useSyncExternalStore } from "react";
import { SERVER } from "./env";
import { type Sections, SECTIONS_OFF, offIn } from "./sections";

let on: Sections = SECTIONS_OFF;
const subs = new Set<() => void>();
export function setSections(x: Sections) { on = x; subs.forEach((f) => f()); }

/** Видеосабақтар мен ойындар осы оқушыға ашық па: менеджердің рұқсаты, қызметкерге әрдайым ашық. Күйі де /api/content жауабында келеді, серверсіз демода бәрі ашық. */
let open = !SERVER;
export function setOpen(x: boolean) { open = x; subs.forEach((f) => f()); }
export const isOpenNow = () => open;
export const useOpen = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => open, () => !SERVER);

export const useSections = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => on, () => SECTIONS_OFF);

/** Сілтемелерді сүзуге арналған екі көмекші: жол жабық па, және тізімнен жабық жолдарды алып тастау. */
export function useLinks() {
  const s = useSections();
  return { sections: s, isOff: (href: string) => offIn(s, href), shown: <T extends { href: string }>(list: T[]) => list.filter((x) => !offIn(s, x.href)) };
}