/**
 * Олимпиада дипломы мен қатысушы сертификаты. Таза модуль: экрандағы парақ (SVG) мен PDF осы фигуралардан жасалады.
 * HiSi-дің ішкі олимпиадасы: ресми не мемлекеттік олимпиада дипломы емес деп жазылады, мемлекеттік белгі жоқ.
 * Безендіру: күлгін жиек пен алтын өрнек, бұрыштарда қошқар мүйіз, ортада гильош таңба, дәреже таспасы, HiSi мөрі.
 */
import { type CertLinks, type Face, LOGO, PAGE, type Shape, certDate, clean, measure } from "./cert";
import { DEGREE, type Diploma, percentOf } from "./olympiad";

type Pt = [number, number];

const PAPER = "#fdf8ee", INK = "#1d1650", MUTED = "#6b6589", BAND = "#241a63", GOLD = "#c9a13b", GOLD_D = "#94700f", GOLD_L = "#ead48e", FAINT = "#eadcb8";
const VIOLET = "#5a22d8", VIOLET_D = "#4517b3", SUN = "#ffcb0f", ORANGE = "#de6734";

/** Дәреже металы: ашық, негізгі, қою түс және таспадағы жазу түсі. */
const METAL: Record<Diploma["degree"], { l: string; m: string; d: string; on: string; num: string }> = {
  i: { l: "#fcebb0", m: "#e0b02f", d: "#8a5f08", on: "#3a2600", num: "#ffffff" },
  ii: { l: "#f4f6f9", m: "#b9c2ce", d: "#566173", on: "#1f2632", num: "#2c3442" },
  iii: { l: "#f8d6b3", m: "#c47b42", d: "#673714", on: "#ffffff", num: "#ffffff" },
  part: { l: "#e4daff", m: "#6a3df0", d: "#2f1585", on: "#ffffff", num: "#ffffff" },
};
const ROMAN: Record<Diploma["degree"], string> = { i: "I", ii: "II", iii: "III", part: "" };

/* ───────────── Геометрия ───────────── */

const r2 = (n: number) => Math.round(n * 100) / 100;
const poly = (pts: Pt[], close = true) => `M${pts.map(([x, y]) => `${r2(x)} ${r2(y)}`).join("L")}${close ? "Z" : ""}`;
const K = 0.5523;
const circle = (cx: number, cy: number, r: number) => {
  const c = r * K, p = (x: number, y: number) => `${r2(x)} ${r2(y)}`;
  return `M${p(cx + r, cy)}C${p(cx + r, cy + c)} ${p(cx + c, cy + r)} ${p(cx, cy + r)}C${p(cx - c, cy + r)} ${p(cx - r, cy + c)} ${p(cx - r, cy)}C${p(cx - r, cy - c)} ${p(cx - c, cy - r)} ${p(cx, cy - r)}C${p(cx + c, cy - r)} ${p(cx + r, cy - c)} ${p(cx + r, cy)}Z`;
};
const rrect = (x: number, y: number, w: number, h: number, r: number) => {
  const c = r * (1 - K), p = (a: number, b: number) => `${r2(a)} ${r2(b)}`;
  return `M${p(x + r, y)}L${p(x + w - r, y)}C${p(x + w - c, y)} ${p(x + w, y + c)} ${p(x + w, y + r)}L${p(x + w, y + h - r)}C${p(x + w, y + h - c)} ${p(x + w - c, y + h)} ${p(x + w - r, y + h)}L${p(x + r, y + h)}C${p(x + c, y + h)} ${p(x, y + h - c)} ${p(x, y + h - r)}L${p(x, y + r)}C${p(x, y + c)} ${p(x + c, y)} ${p(x + r, y)}Z`;
};
const diamond = (x: number, y: number, rx: number, ry = rx): Pt[] => [[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]];

function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 18): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]] as Pt;
  });
}
/** Ширатылған бұралым: радиус r0-ден r1-ге дейін біртіндеп кішірейеді, бұрыш сағат тілімен өседі. */
function coil(cx: number, cy: number, r0: number, r1: number, a0: number, turns: number, n = 44): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, a = a0 + turns * 2 * Math.PI * t, r = r0 * Math.pow(r1 / r0, t);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt;
  });
}
/** Орталық сызық бойымен ені w0-ден w1-ге дейін жіңішкеретін тұтас пішін (мүйіз). */
function taper(c: Pt[], w0: number, w1: number): Pt[] {
  const left: Pt[] = [], right: Pt[] = [], n = c.length;
  c.forEach((p, i) => {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    const w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
    left.push([p[0] + nx * w, p[1] + ny * w]);
    right.push([p[0] - nx * w, p[1] - ny * w]);
  });
  return [...left, ...right.reverse()];
}

/**
 * Қошқар мүйіз: тік сабақтан екі мүйіз екі жаққа шығып, сыртқа қарай бұралады.
 * Жергілікті өлшемде сабақ (0, 0)-де, мүйіздер −y жаққа өседі, жалпы ені ≈ 52.
 */
function ramPair(): Pt[][] {
  const arm = [...bez([0, 0], [0, -9], [8, -16], [17, -16], 14), ...coil(17, -7, 9, 2.3, -Math.PI / 2, 1.18, 34).slice(1)];
  const right = taper(arm, 4.2, 1.2);
  return [right, right.map(([x, y]) => [-x, y] as Pt), taper([[0, 10], [0, 0]], 4.6, 4.2)];
}

/** Бұрыш өрнегі: жоғарғы сол жақ бұрыш үшін, (0, 0) — бұрыш, өрнек +x пен +y жаққа таралады. */
function cornerArt(): { shapes: Pt[][]; dots: [number, number, number][] } {
  // Қошқар мүйіздің «жоғары» бағыты беттің ортасына қарайды (диагональ бойымен)
  const place = (pts: Pt[], bx: number, s: number) => pts.map(([x, y]) => {
    const u = x * s, v = -y * s;
    return [bx + (u + v) / Math.SQRT2, bx + (v - u) / Math.SQRT2] as Pt;
  });
  const swap = (pts: Pt[]) => pts.map(([x, y]) => [y, x] as Pt);
  // Шеттер бойымен жүретін екі үлкен мүйіз: ұшы беттің ішіне қарай бұралады
  const horn = taper([...bez([13, 13], [22, 5], [40, 6], [60, 6], 16), ...coil(60, 21, 15, 3.2, -Math.PI / 2, 1.22).slice(1)], 5.4, 1.3);
  // Диагональда кішкене қошқар мүйіз
  const pair = ramPair().map((p) => place(p, 25, 0.66));
  const edge = taper(bez([80, 7], [90, 6], [101, 6.5], [112, 8.5], 12), 2.2, 0.5);
  return {
    shapes: [horn, swap(horn), ...pair, edge, swap(edge), diamond(6, 6, 5.5)],
    dots: [[13.6, 13.6, 2.9], [60, 21, 1.9], [21, 60, 1.9], [118, 9, 1.6], [9, 118, 1.6], [47, 47, 2]],
  };
}

/** Гильош сақина: бір-біріне қатысты жылжыған синус толқындары тоқылған жолақ береді. */
function guilloche(cx: number, cy: number, R: number, A: number, n: number, copies: number, steps = 600): string[] {
  return Array.from({ length: copies }, (_, j) => {
    const shift = (2 * Math.PI * j) / (n * copies);
    const pts: Pt[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (2 * Math.PI * i) / steps, r = R + A * Math.sin(n * (t + shift));
      pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
    return poly(pts, true);
  });
}

/* ───────────── Мәтін ───────────── */

/** Ұзын мәтінді ені w-ден аспайтын жолдарға бөледі (ең көбі max жол), сыймаса қаріп кішірейеді. */
function wrap(s: string, face: Face, size: number, w: number, max: number, min = 12): { lines: string[]; size: number } {
  for (let z = size; z >= min; z -= 0.5) {
    const lines: string[] = [];
    let cur = "";
    for (const word of s.split(" ")) {
      const next = cur ? `${cur} ${word}` : word;
      if (measure(next, face, z) <= w || !cur) cur = next;
      else { lines.push(cur); cur = word; }
    }
    if (cur) lines.push(cur);
    if (lines.length <= max && lines.every((l) => measure(l, face, z) <= w)) return { lines, size: z };
  }
  return { lines: [s], size: min };
}

/* ───────────── Парақ ───────────── */

export function diplomaShapes(d: Diploma, name: string, links: CertLinks): Shape[] {
  const out: Shape[] = [];
  const T = (s: string, x: number, y: number, size: number, face: Face = "r", color = INK, align: "l" | "c" | "r" = "c", extra: { rot?: number; o?: number } = {}) => out.push({ k: "text", s: clean(s), x, y, size, face, color, align, ...extra });
  const L = (x1: number, y1: number, x2: number, y2: number, color = GOLD, w = 1, dash?: number[]) => out.push({ k: "line", x1, y1, x2, y2, color, w, dash });
  const F = (dd: string, fill: string, o?: number) => out.push({ k: "path", d: dd, color: fill, w: 0, fill, o });
  const S = (dd: string, color: string, w: number, o?: number) => out.push({ k: "path", d: dd, color, w, o });
  /** Әріп аралығы кең жазу: әр әріп жеке қойылады, сондықтан экран мен PDF бірдей. Жалпы енін қайтарады. */
  const spaced = (s: string, x: number, y: number, size: number, face: Face, color: string, ls: number) => {
    const chars = [...clean(s)], ws = chars.map((c) => measure(c, face, size));
    const total = ws.reduce((a, b) => a + b, 0) + ls * (chars.length - 1);
    let at = x - total / 2;
    chars.forEach((c, i) => { if (c !== " ") T(c, at + ws[i] / 2, y, size, face, color); at += ws[i] + ls; });
    return total;
  };
  const W = PAGE.w, H = PAGE.h, cx = W / 2;
  const part = d.degree === "part";
  const metal = METAL[d.degree];
  const host = links.site.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const pct = String(percentOf(d.got, d.max)).replace(".", ",");

  /* Қағаз, гильош таңба */
  out.push({ k: "rect", x: 0, y: 0, w: W, h: H, fill: PAPER });
  for (const p of guilloche(cx, 560, 262, 12, 40, 6)) S(p, FAINT, 0.6);
  for (const p of guilloche(cx, 560, 196, 22, 24, 5)) S(p, FAINT, 0.55);
  for (const p of guilloche(cx, 560, 118, 16, 16, 4)) S(p, FAINT, 0.5);

  /* Жиек: күлгін жолақ, ішінде алтын ромбылар тізбегі, бұрыштарда алтын шаршы */
  const o1 = 22, o2 = 42, mid = (o1 + o2) / 2;
  out.push({ k: "rect", x: o1, y: o1, w: W - 2 * o1, h: o2 - o1, fill: BAND }, { k: "rect", x: o1, y: H - o2, w: W - 2 * o1, h: o2 - o1, fill: BAND }, { k: "rect", x: o1, y: o1, w: o2 - o1, h: H - 2 * o1, fill: BAND }, { k: "rect", x: W - o2, y: o1, w: o2 - o1, h: H - 2 * o1, fill: BAND });
  for (const [x1, y1, x2, y2] of [[o2, mid, W - o2, mid], [o2, H - mid, W - o2, H - mid], [mid, o2, mid, H - o2], [W - mid, o2, W - mid, H - o2]]) {
    const len = Math.hypot(x2 - x1, y2 - y1), n = Math.round(len / 15), ux = (x2 - x1) / len, uy = (y2 - y1) / len, step = len / n;
    for (let i = 0; i < n; i++) {
      const px = x1 + ux * step * (i + 0.5), py = y1 + uy * step * (i + 0.5);
      F(poly(diamond(px, py, 3.6)), GOLD);
      if (i < n - 1) F(circle(px + ux * step / 2, py + uy * step / 2, 1.1), GOLD_L);
    }
  }
  for (const v of [o1 + 2.5, o2 - 2.5]) {
    S(poly([[v, v], [W - v, v], [W - v, H - v], [v, H - v]]), GOLD, 0.7);
  }
  for (const [x, y] of [[o1, o1], [W - o2, o1], [o1, H - o2], [W - o2, H - o2]]) {
    out.push({ k: "rect", x, y, w: o2 - o1, h: o2 - o1, fill: GOLD });
    F(poly(diamond(x + (o2 - o1) / 2, y + (o2 - o1) / 2, 5)), BAND);
  }
  // Ішкі қос алтын сызық
  S(poly([[50, 50], [W - 50, 50], [W - 50, H - 50], [50, H - 50]]), GOLD, 1.4);
  S(poly([[55, 55], [W - 55, 55], [W - 55, H - 55], [55, H - 55]]), GOLD, 0.6);

  /* Бұрыштардағы қошқар мүйіз */
  const art = cornerArt(), at0 = 59;
  for (const [sx, sy, ox, oy] of [[1, 1, at0, at0], [-1, 1, W - at0, at0], [1, -1, at0, H - at0], [-1, -1, W - at0, H - at0]]) {
    const map = (pts: Pt[]) => pts.map(([x, y]) => [ox + sx * x, oy + sy * y] as Pt);
    for (const s of art.shapes) F(poly(map(s)), GOLD);
    for (const [x, y, r] of art.dots) F(circle(ox + sx * x, oy + sy * y, r), GOLD);
  }

  /* Бас жағы: логотип, олимпиада атауы */
  const logoW = (60 * LOGO.w) / LOGO.h;
  out.push({ k: "logo", x: cx - logoW / 2, y: 76, w: logoW, h: 60 });
  const sub = spaced("АПТАЛЫҚ ТАРИХ ОЛИМПИАДАСЫ", cx, 162, 12, "b", GOLD_D, 3.2);
  for (const s of [-1, 1]) {
    const a = cx + s * (sub / 2 + 14), b = cx + s * (sub / 2 + 74);
    L(a, 158, b, 158, GOLD, 1);
    F(poly(diamond(b + s * 5, 158, 4, 3)), GOLD);
  }

  /* ДИПЛОМ / СЕРТИФИКАТ: алтын көлеңкесі бар кең әріптер */
  const word = part ? "СЕРТИФИКАТ" : "ДИПЛОМ", ws = part ? 58 : 84, wl = part ? 7 : 13;
  spaced(word, cx + 2.4, 262 + 2.4, ws, "b", GOLD, wl);
  spaced(word, cx, 262, ws, "b", INK, wl);

  /* Дәреже таспасы */
  const label = part ? "ҚАТЫСУШЫ" : `${ROMAN[d.degree]} ДӘРЕЖЕЛІ`;
  const lw = [...label].reduce((a, c) => a + measure(c, "b", 17), 0) + 2.6 * ([...label].length - 1);
  const bw = Math.max(230, lw + 72), bx = cx - bw / 2, by = 286, bh = 36;
  for (const s of [-1, 1]) {
    const e = s < 0 ? bx : bx + bw, t = e + s * -12, far = e + s * 34;
    F(poly([[t, by + 8], [far, by + 8], [far - s * 12, by + 8 + bh / 2], [far, by + 8 + bh], [t, by + 8 + bh]]), metal.d);
    F(poly([[e, by + bh], [e - s * 12, by + bh + 8], [e - s * 12, by + bh]]), "#000000", 0.35);
  }
  F(poly([[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]]), metal.m);
  L(bx + 6, by + 4.5, bx + bw - 6, by + 4.5, metal.l, 0.9, [3, 2.2]);
  L(bx + 6, by + bh - 4.5, bx + bw - 6, by + bh - 4.5, metal.l, 0.9, [3, 2.2]);
  spaced(label, cx, by + 24.5, 17, "b", metal.on, 2.6);

  /* Кімге */
  let y = 372;
  T(part ? "Осы сертификат табысталады" : "Осы дипломмен марапатталады", cx, y, 15.5, "i", MUTED);
  const full = clean(name);
  const shown = full || clean(d.nick);
  y += 58;
  T(shown, cx, y, Math.min(48, (48 * 560) / Math.max(1, measure(shown, "bi", 48))), "bi", INK);
  y += 18;
  L(cx - 250, y, cx - 10, y, GOLD, 1);
  L(cx + 10, y, cx + 250, y, GOLD, 1);
  F(poly(diamond(cx, y, 5, 4)), GOLD);
  F(circle(cx - 254, y, 2), GOLD);
  F(circle(cx + 254, y, 2), GOLD);
  T(full ? "аты-жөні" : "ойын аты", cx, y + 17, 11, "i", MUTED);

  /* Не үшін */
  y += 56;
  const t = wrap(`«${d.title}»`, "b", 22, 600, 2, 15);
  t.lines.forEach((l, i) => T(l, cx, y + i * (t.size + 6), t.size, "b", INK));
  y += (t.lines.length - 1) * (t.size + 6) + 28;
  const why = part
    ? `${certDate(d.startAt)} өткен апталық тарих олимпиадасына қатысқаны үшін`
    : `${certDate(d.startAt)} өткен апталық тарих олимпиадасында ${d.grade} қатысушылары арасында ${d.place}-орын алғаны үшін`;
  const wy = wrap(why, "r", 16.5, 560, 3, 13);
  wy.lines.forEach((l, i) => T(l, cx, y + i * (wy.size + 6), wy.size, "r", INK));
  y += (wy.lines.length - 1) * (wy.size + 6);

  /* Нәтиже плиткалары */
  const ty = Math.max(y + 30, 620), tw = 158, th = 80, gap = 16, tx0 = cx - (3 * tw + 2 * gap) / 2;
  const tiles: [string, string, string][] = [
    ["ОРЫН", String(d.place), `${d.of} қатысушының ішінде`],
    ["ҰПАЙ", `${d.got} / ${d.max}`, "жинаған ұпайы"],
    ["НӘТИЖЕ", `${pct}%`, DEGREE[d.degree].short],
  ];
  tiles.forEach(([k, v, s], i) => {
    const x = tx0 + i * (tw + gap);
    F(rrect(x, ty, tw, th, 12), "#ffffff", 0.9);
    S(rrect(x, ty, tw, th, 12), GOLD, 1);
    spaced(k, x + tw / 2, ty + 21, 10, "b", GOLD_D, 1.8);
    T(v, x + tw / 2, ty + 52, Math.min(30, (30 * (tw - 20)) / Math.max(1, measure(v, "b", 30))), "b", INK);
    T(s, x + tw / 2, ty + 69, Math.min(10.5, (10.5 * (tw - 14)) / Math.max(1, measure(s, "r", 10.5))), "r", MUTED);
  });

  /* Төменгі бөлік: бөлгіш, QR, нөмір, мөр */
  const by2 = Math.max(ty + th + 40, 752);
  L(96, by2, cx - 12, by2, GOLD, 0.8);
  L(cx + 12, by2, W - 96, by2, GOLD, 0.8);
  F(poly(diamond(cx, by2, 4.5, 3.5)), GOLD);

  const qy = by2 + 26, qs = 122;
  F(rrect(92, qy, qs, qs, 10), "#ffffff");
  S(rrect(92, qy, qs, qs, 10), GOLD, 1);
  out.push({ k: "qr", x: 100, y: qy + 8, size: qs - 16, value: links.verify, color: INK });
  T("Тексеру үшін сканерле", 92 + qs / 2, qy + qs + 17, 10, "i", MUTED);

  const ix = 240, url = `${host}/cert/${d.code}`;
  const cap = (s: string, yy: number) => { const cs = [...s]; let at = ix; cs.forEach((c) => { if (c !== " ") T(c, at + measure(c, "b", 9.5) / 2, yy, 9.5, "b", GOLD_D); at += measure(c, "b", 9.5) + 1.5; }); };
  cap("БІРЕГЕЙ НӨМІР", qy + 14);
  T(d.code, ix, qy + 37, 19, "b", INK, "l");
  cap("БЕРІЛГЕН КҮНІ", qy + 62);
  T(certDate(d.at), ix, qy + 80, 14, "r", INK, "l");
  cap("ТЕКСЕРУ БЕТІ", qy + 105);
  T(url, ix, qy + 122, Math.min(12, (12 * 318) / Math.max(1, measure(url, "r", 12))), "r", INK, "l");

  seal(out, 648, qy + 60, d, metal, F, S, T);

  /* Аяғы: шақыру және ескерту */
  T(`Келесі олимпиадаға қатыс: ${host}/olympiad`, cx, H - 112, 12.5, "b", VIOLET);
  T("HiSi платформасының ішкі олимпиадасы. Ресми мемлекеттік олимпиаданың дипломы емес.", cx, H - 90, 10.5, "r", MUTED);
  return out;
}

/** HiSi мөрі: таспалар, жұлдыз жиек, айналма жазу, ортасында дәреже не қалқан. */
function seal(
  out: Shape[], x: number, y: number, d: Diploma, metal: (typeof METAL)[Diploma["degree"]],
  F: (d: string, fill: string, o?: number) => void, S: (d: string, color: string, w: number, o?: number) => void,
  T: (s: string, x: number, y: number, size: number, face?: Face, color?: string, align?: "l" | "c" | "r", extra?: { rot?: number; o?: number }) => void,
) {
  // Таспалар (артта)
  for (const s of [-1, 1]) {
    const a = (s * 22 * Math.PI) / 180, len = 104, hw = 15;
    const dx = Math.sin(a), dy = Math.cos(a), nx = dy, ny = -dx;
    const p = (along: number, side: number): Pt => [x + dx * along + nx * side, y + dy * along + ny * side];
    F(poly([p(10, -hw), p(len, -hw), p(len - 13, 0), p(len, hw), p(10, hw)]), s < 0 ? VIOLET : VIOLET_D);
    F(poly([p(10, -2.6), p(len - 9, -2.6), p(len - 9, 2.6), p(10, 2.6)]), SUN);
  }
  // Жұлдыз жиек
  const star: Pt[] = [];
  for (let i = 0; i < 88; i++) {
    const r = i % 2 ? 66 : 72, a = (Math.PI * i) / 44 - Math.PI / 2;
    star.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  F(poly(star), metal.m);
  S(poly(star), metal.d, 0.7);
  F(circle(x, y, 62), metal.l);
  S(circle(x, y, 60), metal.d, 1.2);
  S(circle(x, y, 41), metal.d, 1);
  F(circle(x, y, 40), metal.m);
  S(circle(x, y, 35.5), metal.l, 0.8, 0.9);

  // Айналма жазу: үстіңгі доға сағат тілімен, астыңғысы керісінше, сондықтан екеуі де тік оқылады
  const arc = (s: string, size: number, rb: number, center: number, dir: 1 | -1, track: number) => {
    const chars = [...clean(s)], ws = chars.map((c) => measure(c, "b", size));
    const span = (ws.reduce((a, b) => a + b, 0) + track * (chars.length - 1)) / rb;
    let ang = center - (dir * span) / 2;
    chars.forEach((c, i) => {
      const mid = ang + (dir * ws[i]) / 2 / rb;
      if (c !== " ") T(c, x + rb * Math.cos(mid), y + rb * Math.sin(mid), size, "b", metal.d, "c", { rot: (mid * 180) / Math.PI + dir * 90 });
      ang += (dir * (ws[i] + track)) / rb;
    });
    return span;
  };
  const year = certDate(d.startAt).slice(-4);
  arc("HiSi", 13, 46.5, -Math.PI / 2, 1, 4);
  const low = `ТАРИХ ОЛИМПИАДАСЫ • ${year}`;
  let ls = 9;
  while (ls > 6.5 && ([...low].reduce((a, c) => a + measure(c, "b", ls), 0) + 1.2 * low.length) / 54 > 2.62) ls -= 0.25;
  arc(low, ls, 54, Math.PI / 2, -1, 1.2);
  for (const s of [-1, 1]) F(poly(diamond(x + s * 50.5, y, 2.4, 2.4)), metal.d);

  if (d.degree === "part") {
    // HiSi қалқаны (H әрпі)
    const sh: Pt[] = [...bez([x - 17, y - 19], [x - 6, y - 23], [x + 6, y - 23], [x + 17, y - 19], 10), [x + 18, y + 5], [x + 2.5, y + 22], [x - 2.5, y + 22], [x - 18, y + 5]];
    F(poly(sh), "#ffffff");
    T("H", x, y + 8, 24, "b", ORANGE);
  } else {
    T(ROMAN[d.degree], x + 1.2, y + 11.2, 38, "b", metal.d, "c", { o: 0.35 });
    T(ROMAN[d.degree], x, y + 10, 38, "b", metal.num);
    T("ДӘРЕЖЕ", x, y + 25, 7.5, "b", metal.d);
  }
}
