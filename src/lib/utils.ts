import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge<"scope">({ extend: { classGroups: { "font-size": ["t-hero", "t-page", "t-section", "t-card"], scope: ["paper", "inked", "lit"] } } });
export const cn = (...x: ClassValue[]) => twMerge(clsx(x));

const MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
export const WEEKDAYS = ["Жс", "Дс", "Сс", "Ср", "Бс", "Жм", "Сб"];

export function fmtDate(t: number) {
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export const fmtNum = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
export function fmtTime(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** ISO апта кілті, мысалы 2026-W51 */
export function weekKey(t: number) {
  const d = new Date(t);
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  const y0 = Date.UTC(x.getUTCFullYear(), 0, 1);
  return `${x.getUTCFullYear()}-W${String(Math.ceil(((x.getTime() - y0) / 86400000 + 1) / 7)).padStart(2, "0")}`;
}
