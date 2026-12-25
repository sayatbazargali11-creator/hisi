/**
 * Сынақ ҰБТ сертификаты. Таза модуль: экрандағы парақ (SVG), PDF және сервер осыны қолданады,
 * сондықтан бетте көрінген парақ пен жүктелген PDF бірдей шығады.
 * Ресми ҰБТ бланкісінің құрылымы сақталған, бірақ ҰТО белгілері жоқ және «ресми нәтиже емес» деп жазылады.
 */
import { encode } from "uqr";
import type { Content } from "@/content/types";
import { UPM, WIDTHS } from "./cert-metrics";
import { indexOf } from "./engine";

export interface CertRow { era: string; title: string; n: number; ok: number }

export interface Cert {
  code: string;
  at: number;
  /** Апталық сынақтың аты. Бұрынғы жаттығу сынағының сертификатында бос. */
  title: string | null;
  /** Бүркеншік ат: тексеру бетінде тек осы көрінеді, аты-жөні иесінің парағында ғана. */
  nick: string;
  /** Оқушының нешінші ҰБТ сынағы */
  attempt: number;
  correct: number;
  total: number;
  ms: number;
  passed: boolean;
  rows: CertRow[];
}

/** Демо нұсқа мен жергілікті сертификаттың QR коды осы сайтқа апарады. */
export const HOME = "https://historica-platform.vercel.app";

/** «-HiSi-» логотип суретінің (public/brand/hisi.png) өлшемі: PDF-те пропорциясы осымен сақталады. */
export const LOGO = { w: 349, h: 185 } as const;

const RU: Record<string, string> = { e1: "Древний Казахстан", e2: "Средние века", e3: "Казахское ханство", e4: "Новое время", e5: "Казахстан в XX веке", e6: "Независимый Казахстан" };

/** Жауаптарды дәуірлерге бөледі. Дәуірі белгісіз сұрақ «Басқа сұрақтар» жолына түседі, сондықтан қосындысы әрқашан дұрыс. */
export function eraRows(c: Content, graded: { id: string; ok: boolean }[]): CertRow[] {
  const idx = indexOf(c);
  const rows: CertRow[] = c.eras.map((e) => ({ era: e.id, title: e.title, n: 0, ok: 0 }));
  const other: CertRow = { era: "", title: "Басқа сұрақтар", n: 0, ok: 0 };
  for (const g of graded) {
    const r = rows.find((x) => x.era === idx.get(g.id)?.era) ?? other;
    r.n++;
    if (g.ok) r.ok++;
  }
  return [...rows, other].filter((r) => r.n);
}

/* ───────────── Уақыт: Қазақстан уақытымен (UTC+5) ───────────── */

const pad = (n: number) => String(n).padStart(2, "0");
const kz = (t: number) => new Date(t + 5 * 3_600_000);
export const certDate = (t: number) => { const d = kz(t); return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; };
export const certStamp = (t: number) => { const d = kz(t); return `${certDate(t)}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
/** Сынақ нәтижесі бір жыл жарамды деп жазылады. */
export const certUntil = (t: number) => certDate(t + 365 * 86_400_000);

/* ───────────── Мәтін өлшемі ───────────── */

/** r, b, i, bi — Tinos (ҰБТ сертификаты, диплом); h, n — Geologica (тақырып, аты-жөні), t, tb — Golos (мәтін): курс сертификаты. */
export type Face = "r" | "b" | "i" | "bi" | "h" | "n" | "t" | "tb";

/** Шрифтте жоқ таңба (эмодзи т.б.) PDF-ті бұзбауы үшін алынып тасталады. */
export const clean = (s: string, face: Face = "r") => [...s].filter((ch) => WIDTHS[face][ch.codePointAt(0)!] !== undefined).join("").replace(/\s+/g, " ").trim();

export function measure(s: string, face: Face, size: number) {
  const w = WIDTHS[face];
  let n = 0;
  for (const ch of s) n += w[ch.codePointAt(0)!] ?? UPM / 2;
  return (n / UPM) * size;
}

/* ───────────── Парақ ───────────── */

/** A4, CSS пиксельмен (96 dpi). PDF-те 0,75-ке көбейтіледі. */
export const PAGE = { w: 794, h: 1123 };

/**
 * Парақтың фигуралары. o — мөлдірлік (0–1). path: color/w — сызық (w = 0 болса сызық жоқ), fill — бояу.
 * text: rot — (x, y) нүктесін айнала сағат тілімен бұру, градуспен.
 */
export type Shape =
  | { k: "rect"; x: number; y: number; w: number; h: number; fill: string; o?: number }
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; color: string; w: number; dash?: number[]; o?: number }
  | { k: "path"; d: string; color: string; w: number; fill?: string; o?: number }
  | { k: "text"; x: number; y: number; s: string; size: number; face: Face; color: string; align: "l" | "c" | "r"; rot?: number; o?: number }
  | { k: "logo"; x: number; y: number; w: number; h: number; o?: number }
  /** src — public ішіндегі JPEG */
  | { k: "img"; src: string; x: number; y: number; w: number; h: number }
  | { k: "qr"; x: number; y: number; size: number; value: string; color?: string };

export interface CertLinks { site: string; verify: string }

const BLUE = "#23507f", INK = "#111111", GRID = "#50565c", RULE = "#8e98a3", UNDER = "#3b4a5a";
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Толқынды жиек: әр қабырғада толқын саны бүтін, сондықтан бұрыштарда үзілмейді. */
export function wave(inset: number, amp: number, period: number) {
  const { w, h } = PAGE;
  const sides = [[inset, inset, w - inset, inset], [w - inset, inset, w - inset, h - inset], [w - inset, h - inset, inset, h - inset], [inset, h - inset, inset, inset]];
  return sides.map(([x1, y1, x2, y2]) => {
    const len = Math.hypot(x2 - x1, y2 - y1), per = len / Math.round(len / period), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const pts: string[] = [];
    for (let s = 0; s <= len + 0.01; s += 1) { const o = amp * Math.sin((2 * Math.PI * s) / per); pts.push(`${r1(x1 + ux * s - uy * o)} ${r1(y1 + uy * s + ux * o)}`); }
    return `M${pts.join("L")}`;
  }).join("");
}

/** QR модульдері жол-жолымен біріктірілген: [жол, баған, ұзындық]. */
export function qrRuns(value: string) {
  const { size, data } = encode(value, { ecc: "M", border: 0 });
  const runs: [number, number, number][] = [];
  data.forEach((row, y) => {
    for (let x = 0; x < size;) {
      if (!row[x]) { x++; continue; }
      let e = x;
      while (e < size && row[e]) e++;
      runs.push([y, x, e - x]);
      x = e;
    }
  });
  return { size, runs };
}

export const qrPath = (runs: [number, number, number][]) => runs.map(([y, x, n]) => `M${x} ${y}h${n}v1h${-n}z`).join("");

const MAX_ROWS = 14;

/** Сертификат парағы. name бос болса, бүркеншік ат жазылады. */
export function certShapes(x: Cert, name: string, links: CertLinks): Shape[] {
  const out: Shape[] = [];
  const T = (s: string, tx: number, ty: number, size: number, face: Face = "r", color = INK, align: "l" | "c" | "r" = "l") => out.push({ k: "text", s: clean(s), x: tx, y: ty, size, face, color, align });
  const L = (x1: number, y1: number, x2: number, y2: number, color = GRID, w = 1, dash?: number[]) => out.push({ k: "line", x1, y1, x2, y2, color, w, dash });
  const host = links.site.replace(/^https?:\/\//, "").replace(/\/$/, "").toUpperCase();

  out.push({ k: "rect", x: 0, y: 0, w: PAGE.w, h: PAGE.h, fill: "#ffffff" }, { k: "rect", x: 20, y: 20, w: PAGE.w - 40, h: PAGE.h - 40, fill: "#eef3f6" }, { k: "path", d: wave(20, 2.5, 7.4), color: "#3e7196", w: 2.3 });

  // Шапка: логотип, QR, күні мен нөмірі, тексеру QR
  out.push({ k: "logo", x: 52, y: 44, w: 40 * LOGO.w / LOGO.h, h: 40 });
  T(host, 53, 96, 8, "b", "#3c4650");
  out.push({ k: "qr", x: 304, y: 44, size: 62, value: links.site });
  T("Жасалған күні:", 484, 59.5, 9.5, "r", INK, "r");
  T("Дата создания:", 484, 72.5, 9.5, "r", INK, "r");
  T(certStamp(x.at), 494, 67, 14);
  T("Бірегей нөмір:", 484, 98.5, 9.5, "r", INK, "r");
  T("Уникальный номер:", 484, 110.5, 9.5, "r", INK, "r");
  T(x.code, 494, 106, 14);
  out.push({ k: "qr", x: 678, y: 44, size: 62, value: links.verify });
  L(42, 120, 752, 120, RULE);

  T(x.title ? "HISTORICA СЫНАҚ СЕРТИФИКАТЫ" : "ТЕСТІЛЕНУШІНІҢ СЫНАҚ ҰБТ НӘТИЖЕСІ", 397, 148.5, 16, "b", BLUE, "c");
  T(x.title ? "СЕРТИФИКАТ ПРОБНОГО ТЕСТА HISTORICA" : "РЕЗУЛЬТАТЫ ПРОБНОГО ЕНТ ТЕСТИРУЕМОГО", 397, 169.5, 16, "b", BLUE, "c");

  // Ойыншы мен талпыныс
  const nick = clean(x.nick);
  const lines: [string, string, number][] = [["ОЙЫНШЫ/ИГРОК:", nick, 204], x.title ? ["СЫНАҚ/ТЕСТ:", x.title, 231] : ["СЫНАҚ №/ПОПЫТКА №:", String(x.attempt), 231]];
  for (const [label, text, y] of lines) {
    T(label, 43, y, 14, "b");
    const vx = 43 + measure(label, "b", 14) + 8, value = clean(text);
    // Ұзын атау жолға сыятындай кішірейеді
    const size = Math.min(14, (14 * (738 - vx)) / Math.max(1, measure(value, "r", 14)));
    T(value, vx + 5, y, size);
    L(vx, y + 3.5, Math.min(752, vx + Math.max(96, measure(value, "r", size) + 12)), y + 3.5, "#6b7785");
  }

  // Аты-жөні: ұзын болса, жолға сыятындай кішірейеді
  const full = clean(name);
  const shown = (full || nick).toUpperCase();
  T(shown, 397, 276, Math.min(27, (27 * 700) / Math.max(1, measure(shown, "r", 27))), "r", BLUE, "c");
  L(43, 287, 752, 287, UNDER);
  T(full ? "Т.А.Ә. бар болған жағдайда/Ф.И.О. при его наличии" : "Ойын аты/Псевдоним", 397, 297.5, 9.5, "i", INK, "c");

  const taken = "Сынақ тапсырған мерзімі:";
  const dx = 43 + measure(taken, "r", 14) + 6;
  T(taken, 43, 325, 14);
  T(certDate(x.at), dx + 2, 325, 14);
  L(dx, 329, dx + 130, 329, UNDER);
  T("Дата сдачи пробного ЕНТ:", 43, 346, 14);
  T("Сынақ тапсыру тілі:", 43, 374, 14);
  T("қазақша", 179, 374, 14);
  L(177, 378, 263, 378, UNDER);
  T("Язык сдачи ЕНТ:", 43, 396, 14);
  T("казахский", 179, 396, 14);
  L(177, 400, 263, 400, UNDER);

  // Кесте: № · бөлім (қазақша/орысша) · жинаған балы
  // Тақырып көп болса, жолдары аласарады: парақ әрқашан бір бет
  const rows = x.rows.length > MAX_ROWS ? [...x.rows.slice(0, MAX_ROWS - 1), x.rows.slice(MAX_ROWS - 1).reduce((a, r) => ({ era: "", title: "Қалған тақырыптар", n: a.n + r.n, ok: a.ok + r.ok }), { era: "", title: "", n: 0, ok: 0 })] : x.rows;
  const X0 = 43, X1 = 75.6, X2 = 509.5, X3 = 752, top = 411, head = 21, rh = Math.min(41.5, 300 / Math.max(1, rows.length));
  T("№", (X0 + X1) / 2, top + 14.5, 11, "b", INK, "c");
  T("Бөлімдер атауы/Наименование разделов", (X1 + X2) / 2, top + 14.5, 11, "b", BLUE, "c");
  T("Жинаған балдары/Набранные баллы", (X2 + X3) / 2, top + 14.5, 11, "b", BLUE, "c");
  rows.forEach((r, i) => {
    const y = top + head + i * rh - (41.5 - rh) / 2;
    const ru = RU[r.era];
    T(String(i + 1), (X0 + X1) / 2, y + 25, 12.5, "r", INK, "c");
    if (ru) {
      T(r.title, X1 + 4, y + 15, 12.5);
      L(X1, y + 20.5, X2, y + 20.5, RULE, 1, [3, 2]);
      T(ru, X1 + 4, y + 35.5, 12.5);
    } else T(r.title, X1 + 4, y + 25, Math.min(12.5, (12.5 * (X2 - X1 - 10)) / Math.max(1, measure(clean(r.title), "r", 12.5))));
    T(String(r.ok), (X2 + X3) / 2, y + 25, 12.5, "r", INK, "c");
  });
  const body = top + head + rows.length * rh, foot = body + 42, end = foot + 30;
  T("Барлығы/Итого", X2 - 3, body + 25, 12, "bi", BLUE, "r");
  T(String(x.correct), (X2 + X3) / 2, body + 28.5, 21, "b", BLUE, "c");
  for (const y of [top, top + head, ...rows.map((_, i) => top + head + (i + 1) * rh), foot]) L(X0, y, X3, y);
  L(X0, top, X0, end); L(X3, top, X3, end); L(X1, top, X1, body); L(X2, top, X2, foot); L(X0, end, X3, end);
  T("мүмкін болған", 583, foot + 12.5, 11.5, "r", INK, "r");
  T("из возможных", 583, foot + 25, 11.5, "r", INK, "r");
  T(String(x.total), 628, foot + 19.5, 12.5, "r", INK, "c");
  T("балдан", 674, foot + 12.5, 11.5);
  T("баллов", 674, foot + 25, 11.5);

  const v = end + 23;
  const until = "Срок действия результата пробного ЕНТ до";
  const ux = Math.max(285, 43 + measure(until, "r", 12) + 12);
  T("Сынақ нәтижесінің жарамдылық мерзімі", 43, v, 12);
  T(until, 43, v + 16, 12);
  T(certUntil(x.at), ux + 52, v + 15, 12, "r", INK, "c");
  L(ux, v + 19, ux + 104, v + 19, UNDER);
  T("дейін", ux + 122, v, 12);

  const d = v + 48;
  T("HiSi платформасының сынақ тесті, ресми ҰБТ нәтижесі емес", 43, d, 12);
  T("Пробный тест платформы HiSi, не является официальным результатом ЕНТ", 43, d + 16, 12);
  L(43, d + 34, 752, d + 34, RULE);
  out.push({ k: "qr", x: 52, y: d + 47, size: 178, value: links.verify });
  return out;
}
