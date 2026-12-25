/**
 * Дүкен мен бүркіттің 3D бөлшектеріне ортақ құралдар: материалдар, канвасқа салынған текстуралар,
 * айналу денесінің көмекшілері және HiSi белгілері (сөзбелгі мен қалқан-таңба).
 */
import * as THREE from "three";
import { asset } from "@/lib/nav";

export const V = (x: number, y: number) => new THREE.Vector2(x, y);
export const GOLD = 0xf0b83a;
export const STEEL = 0xc9d0da;
export const ORANGE = 0xff6a1a;
export const INK = 0x14103a;

/* ───────────── Материалдар ───────────── */

export const cloth = (color: number, sheen = 0xffffff, side: THREE.Side = THREE.FrontSide) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.82, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(sheen), side });
export const leather = (color: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.4, side });
export const metal = (color: number, roughness = 0.3) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
export const gem = (color: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
export const plastic = (color: number, roughness = 0.45) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.3, clearcoatRoughness: 0.5 });

/** Канвасқа салынған текстура. color: түс картасы, әйтпесе бедер не металл маскасы. */
export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, o: { repeat?: [number, number]; color?: boolean } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (o.color !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...o.repeat); }
  return t;
}

/** Қошқармүйіз: ортасында сабақ, екі жаққа бұралған мүйіз. */
export function horns(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  g.beginPath();
  g.moveTo(cx, cy + s * 0.75);
  g.lineTo(cx, cy - s * 0.05);
  for (const k of [1, -1]) {
    g.moveTo(cx, cy - s * 0.05);
    g.bezierCurveTo(cx + k * s * 0.05, cy - s * 0.7, cx + k * s * 0.92, cy - s * 0.78, cx + k * s * 0.86, cy - s * 0.12);
    g.bezierCurveTo(cx + k * s * 0.8, cy + s * 0.3, cx + k * s * 0.32, cy + s * 0.22, cx + k * s * 0.4, cy - s * 0.12);
    g.bezierCurveTo(cx + k * s * 0.46, cy - s * 0.36, cx + k * s * 0.68, cy - s * 0.26, cx + k * s * 0.6, cy - s * 0.06);
    g.moveTo(cx, cy + s * 0.45);
    g.quadraticCurveTo(cx + k * s * 0.35, cy + s * 0.5, cx + k * s * 0.42, cy + s * 0.8);
  }
  g.stroke();
}

/** Матаның ұсақ түктері: түске әр жерде сәл жарық не көлеңке қосады. */
export function grain(g: CanvasRenderingContext2D, w: number, h: number, n = 2600, a = 0.05) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

/* ───────────── Көмекші пішіндер ───────────── */

export const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(geo, mat);
/** Шеңбер доғасы бойындағы нүктелер: a — алдыңғы жақтан (+z) бастап өлшенген бұрыш. */
export const arc = (r: number, y: number, a0 = 0, a1 = Math.PI * 2, n = 72) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a)); });
export const tube = (pts: THREE.Vector3[], r: number, mat: THREE.Material, closed = false) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), Math.max(24, pts.length * 2), r, 10, closed), mat);
/** Айналу денесінің бетіндегі сызық (тігіс, қабырға): профильдің нүктелері φ бұрышында. */
export const seam = (prof: THREE.Vector2[], phi: number, out = 1.012) => prof.map((p) => new THREE.Vector3(p.x * out * Math.sin(phi), p.y, p.x * out * Math.cos(phi)));
/** Профильді тегістеп, нүктесін көбейтеді: айналу денесі жұмсақ шығады. */
export const smooth = (pts: THREE.Vector2[], n = 40) => new THREE.SplineCurve(pts).getPoints(n);
/** Тегіс жиекті тікбұрыш (жапсырма, тақташа). */
export function rounded(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}
/** Биіктігі бойынша екі түстің арасымен боялған геометрия (қауырсын ұшы, үкі). */
export function tint(geo: THREE.BufferGeometry, base: number, tip: number, axis: "x" | "y" | "z" = "y", pow = 1.4) {
  geo.computeBoundingBox();
  const b = geo.boundingBox!;
  const lo = b.min[axis], span = Math.max(1e-6, b.max[axis] - lo);
  const p = geo.attributes.position;
  const c0 = new THREE.Color(base), c1 = new THREE.Color(tip), c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  const get = axis === "x" ? p.getX.bind(p) : axis === "y" ? p.getY.bind(p) : p.getZ.bind(p);
  for (let i = 0; i < p.count; i++) {
    c.lerpColors(c0, c1, ((get(i) - lo) / span) ** pow);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

/* ───────────── HiSi белгілері ───────────── */

let word: HTMLCanvasElement | null = null;
let badge: HTMLImageElement | null = null;

function load(src: string) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.decoding = "async";
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = asset(src);
  });
}

/** Сөзбелгінің қызғылт әріптерін ақ маскаға айналдырады: кейін кез келген түске боялады. */
function maskOf(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const k = Math.max(0, Math.min(1, (p[i] - p[i + 2] - 50) / 110)) * (p[i + 3] / 255);
    p[i] = p[i + 1] = p[i + 2] = 255;
    p[i + 3] = k * 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}

/** Белгілердің суреттері жүктелгенше күтеді. Жүктелмесе, сөзбелгі қаріппен жазылады. */
export const ready: Promise<void> = Promise.allSettled([
  load("/brand/hisi.webp").then((i) => { word = maskOf(i); }),
  load("/brand/mark-512.png").then((i) => { badge = i; }),
]).then(() => undefined);

/**
 * «-HiSi-» сөзбелгісі берілген түспен: (cx, cy) — ортасы. w — бұрынғы ұзын сөзбелгінің ені:
 * әріп биіктігі сол күйі қалады (w·185/720), ал ені қысқа сөзге қарай тарылады.
 */
export function drawWord(g: CanvasRenderingContext2D, cx: number, cy: number, w0: number, color: string, sy = 1) {
  const h = (w0 * 185) / 720 * sy;
  const w = (w0 * 349) / 720;
  if (word) {
    const c = document.createElement("canvas");
    c.width = word.width;
    c.height = word.height;
    const t = c.getContext("2d")!;
    t.drawImage(word, 0, 0);
    t.globalCompositeOperation = "source-in";
    t.fillStyle = color;
    t.fillRect(0, 0, c.width, c.height);
    g.drawImage(c, cx - w / 2, cy - h / 2, w, h);
    return;
  }
  g.save();
  g.fillStyle = color;
  g.font = `900 ${Math.round(h * 0.78)}px Geologica, system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("-HiSi-", cx, cy, w);
  g.restore();
}

/** Дөңгелек қалқан-таңба (қызғылт дөңгелек, ақ қалқан, H әрпі). */
export function drawBadge(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, h = w) {
  if (badge) { g.drawImage(badge, cx - w / 2, cy - h / 2, w, h); return; }
  g.save();
  g.fillStyle = "#e0662f";
  g.beginPath();
  g.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#fff";
  g.font = `900 ${Math.round(h * 0.5)}px Geologica, system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("H", cx, cy);
  g.restore();
}
