/**
 * Видеокурсты аяқтау сертификаты («Бүркіт» үлгісі): көлденең A4. Таза модуль: экрандағы парақ пен PDF осы фигуралардан салынады.
 * Оң жақтағы көрініс (жыртылған қағаз, бүркіт) — дайын сурет, қалғанының бәрі вектор.
 */
import { type CertLinks, type Face, LOGO, type Shape, clean, measure } from "./cert";
import { percentOf } from "./olympiad";

export interface CourseCert {
  /** Әкімшіге көрсетілетін үлгіде бос. */
  code: string;
  at: number;
  /** Аты-жөні расталмаған болса ғана жазылады. */
  nick: string;
  title: string;
  lessons: number;
  seconds: number;
  /** Тапсырмалар нәтижесі: менеджер кестесінде ғана көрінеді. Курста тапсырма болмаса, max = 0. */
  got: number;
  max: number;
  teacher: string;
}

/** Көлденең A4, CSS пиксельмен. */
export const SHEET = { w: 1123, h: 794 };
/** Оң жақтағы сурет: SHEET ішіндегі орны осымен сәйкес түсірілген. */
const ART = { src: "/brand/cert-course.jpg", x: 636, y: 0, w: SHEET.w - 636, h: SHEET.h };

/** Сертификаттың мәтіні: «History Alibek авторлық методикалық курсын сәтті аяқтағанын растаймыз!» */
export const AUTHOR = "History Alibek";
const DEED = "авторлық методикалық курсын сәтті аяқтағанын растаймыз!";

const VIOLET = "#5a22d8", INK = "#14103a", MUTED = "#5d5980";
const LEFT = 66, WIDTH = 566;
const MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];

/** «2026 жылғы 25 желтоқсан», Қазақстан уақытымен. */
export function longDate(t: number) {
  const d = new Date(t + 5 * 3_600_000);
  return `${d.getUTCFullYear()} жылғы ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Пайыз төмен қарай дөңгелектенеді: 91,9% → 92 емес, 91. */
export const certPercent = (x: Pick<CourseCert, "got" | "max">) => Math.floor(percentOf(x.got, x.max));

const fit = (s: string, face: Face, size: number, width: number) => Math.min(size, (size * width) / Math.max(1, measure(s, face, size)));

/** Аты-жөні: бір жолға сыйса — бір жол, өте ұзын болса, екі жолға тең бөлінеді. */
function nameLines(s: string): { s: string; size: number }[] {
  const one = fit(s, "n", 48, WIDTH);
  const words = s.split(" ");
  if (one >= 30 || words.length < 2) return [{ s, size: one }];
  let best: { a: string; b: string; w: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), w = Math.max(measure(a, "n", 1), measure(b, "n", 1));
    if (!best || w < best.w) best = { a, b, w };
  }
  const size = Math.min(34, WIDTH / best!.w);
  return size > one ? [{ s: best!.a, size }, { s: best!.b, size }] : [{ s, size: one }];
}

interface Piece { s: string; face: Face; x: number }
/** Қалың және кәдімгі мәтінді сөзбен жолдарға бөледі. Қатар тұрған бірдей қаріптегі сөздер бір бөлік болып қалады. */
function wrap(runs: { s: string; face: Face }[], size: number, width: number): Piece[][] {
  const lines: Piece[][] = [[]];
  let x = 0;
  // Жолға сыймайтын өте ұзын сөз бөліктерге кесіледі
  const cut = (word: string, face: Face) => {
    const out: string[] = [""];
    for (const ch of word) { if (out[out.length - 1] && measure(out[out.length - 1] + ch, face, size) > width) out.push(""); out[out.length - 1] += ch; }
    return out;
  };
  for (const { s, face } of runs) for (const word of s.split(" ").flatMap((x) => cut(x, face))) {
    const line = lines[lines.length - 1], w = measure(word, face, size), gap = line.length ? measure(" ", "t", size) : 0;
    if (line.length && x + gap + w > width) { lines.push([{ s: word, face, x: 0 }]); x = w; continue; }
    const last = line[line.length - 1];
    if (last?.face === face) { last.s += ` ${word}`; x = last.x + measure(last.s, face, size); } else { line.push({ s: word, face, x: x + gap }); x += gap + w; }
  }
  return lines;
}

/** Сертификат парағы. name — аты-жөні, тексеру бетінде бас әріптері; бос болса, бүркеншік ат жазылады. */
export function courseCertShapes(c: CourseCert, name: string, links: CertLinks): Shape[] {
  const out: Shape[] = [{ k: "rect", x: 0, y: 0, w: SHEET.w, h: SHEET.h, fill: "#ffffff" }, { k: "img", ...ART }];
  const T = (s: string, x: number, y: number, size: number, face: Face, color = INK, align: "l" | "c" | "r" = "l") => out.push({ k: "text", s: clean(s, face), x, y, size, face, color, align });

  out.push({ k: "logo", x: 64, y: 48, w: (54 * LOGO.w) / LOGO.h, h: 54 });
  T(c.code ? `№ ${c.code}` : "Үлгі", 648, 77, 13, "tb", MUTED, "r");
  T("Сертификат", 62, 238, 86, "h");
  T("Осы сертификат иесі", LEFT, 303, 17, "t", MUTED);

  // Аты-жөні
  const who = clean(name, "n") || clean(c.nick, "n");
  const lines = nameLines(who);
  let y = 316;
  if (lines.length === 1) { T(lines[0].s, 64, 360, lines[0].size, "n", VIOLET); y = 393; } else {
    for (const l of lines) { T(l.s, 64, y + l.size * 0.88, l.size, "n", VIOLET); y += l.size * 1.12; }
    y += 18;
  }

  // Не үшін берілді: мәтіні барлық курсқа ортақ, атауы мен нәтижесі параққа жазылмайды
  const size = 25, step = size * 1.42;
  wrap([{ s: AUTHOR, face: "tb" }, { s: DEED, face: "t" }], size, WIDTH).forEach((line, i) => { for (const p of line) T(p.s, LEFT + p.x, y + step * (i + 0.5) + size * 0.38, size, p.face); });
  // Тексеру коды, күні, мұғалімі
  out.push({ k: "qr", x: LEFT, y: 582, size: 104, value: c.code ? links.verify : links.site, color: INK });
  const kv = (label: string, value: string, x: number, top: number, width: number) => { T(label, x, top, 12, "t", MUTED); const s = clean(value, "tb"); T(s, x, top + 19.3, fit(s, "tb", 15, width), "tb"); };
  kv("Берілген күні", longDate(c.at), 194, 596.4, 220);
  if (c.teacher) kv("Курс мұғалімі", c.teacher, 432, 596.4, 200);
  kv("Тексеру беті", (c.code ? links.verify : `${links.site}/cert`).replace(/^https?:\/\//, ""), 194, 648.4, 438);
  T("HiSi платформасының ішкі сертификаты. Мемлекеттік үлгідегі білім туралы құжат емес.", LEFT, 748.8, 11, "t", MUTED);
  return out;
}
