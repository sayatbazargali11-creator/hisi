// Natural Earth деректерінен (public domain) Қазақстан картасының SVG жолдарын жасайды.
// Қолдану: node scripts/build-map.mjs <ne_10m geojson папкасы>
import fs from "node:fs";
import path from "node:path";
import { geoConicEqualArea, geoPath } from "d3-geo";

const dir = process.argv[2];
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const W = 1000, H = 560;

const countries = read("ne_10m_admin_0_countries.geojson").features;
const kz = countries.find((f) => f.properties.ADM0_A3 === "KAZ" || f.properties.ISO_A3 === "KAZ");
const proj = geoConicEqualArea().parallels([43, 53]).rotate([-67, 0]).center([0, 0]).fitExtent([[26, 26], [W - 26, H - 26]], kz);
proj.clipExtent([[-10, -10], [W + 10, H + 10]]);
const draw = geoPath(proj).digits(1);

// Дуглас–Пекер ықшамдауы: экрандағы пиксельмен
const simplify = (pts, tol) => {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let m = 0, k = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > m) { m = d; k = i; } }
    if (m > tol) { keep[k] = 1; stack.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => keep[i]);
};
const toPath = (geom, tol, close) => {
  const d = draw(geom); if (!d) return "";
  return d.split("M").filter(Boolean).map((s) => {
    const z = s.endsWith("Z"); const pts = s.replace("Z", "").split("L").map((p) => p.split(",").map(Number));
    let out;
    if (z) { const h = Math.floor(pts.length / 2); out = [...simplify(pts.slice(0, h + 1), tol), ...simplify(pts.slice(h), tol).slice(1)]; } else out = simplify(pts, tol);
    if (out.length < (z ? 4 : 2)) return "";
    return "M" + out.map((p) => p.map((v) => +v.toFixed(1)).join(",")).join("L") + (z && close ? "Z" : "");
  }).join("");
};
const inBox = (f) => { const b = geoPath(proj).bounds(f); return b[1][0] > 0 && b[0][0] < W && b[1][1] > 0 && b[0][1] < H; };

const land = toPath(kz, 0.7, true);
const historic = read("ne_10m_lakes_historic.geojson").features.filter((f) => /aral/i.test(JSON.stringify(f.properties)));
const lakesAll = read("ne_10m_lakes.geojson").features;
const want = /(caspian|balkhash|balqash|zaysan|zaisan|alak|issyk|ysyk|tengiz|sasykkol)/i;
const lakes = lakesAll.filter((f) => want.test((f.properties.name || "") + " " + (f.properties.name_alt || "") + " " + (f.properties.name_en || "")) && inBox(f));
console.log("lakes", lakes.map((f) => f.properties.name), "aral", historic.length);
const rivers = read("ne_10m_rivers_lake_centerlines.geojson").features.filter((f) => /(irtysh|ertis|ishim|esil|ural|syr|ili|^chu$|^shu|volga|tobol|talas|sarysu|^ile$)/i.test(f.properties.name || "") && f.properties.scalerank <= 8 && f.geometry && inBox(f));
console.log("rivers", [...new Set(rivers.map((f) => f.properties.name))]);

const sea = [];
for (const file of ["ne_10m_ocean.geojson", "ne_10m_lakes.geojson"]) for (const f of read(file).features) {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polys) { const xs = p[0].map((c) => c[0]), ys = p[0].map((c) => c[1]); if (Math.min(...xs) > 45 && Math.max(...xs) < 56 && Math.min(...ys) > 35 && Math.max(...ys) < 49 && Math.max(...ys) - Math.min(...ys) > 5) sea.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: p } }); }
}
console.log("caspian", sea.length);
const water = [...lakes, ...historic, ...sea.slice(0, 1)].map((f) => toPath(f, 0.6, true)).join("");
const river = rivers.map((f) => toPath(f, 0.8, false)).join("");

// Әкімші жаңа нүкте қосқанда координатты есептеу үшін проекция параметрлері де сақталады
const out = `// scripts/build-map.mjs жасаған файл. Қолмен өзгертпеңіз.
// Дереккөз: Natural Earth 1:10m (public domain). Нобай қазіргі Қазақстан аумағына сай, тарихи шекара емес.
export const MAP_W = ${W};
export const MAP_H = ${H};
export const LAND = ${JSON.stringify(land)};
export const WATER = ${JSON.stringify(water)};
export const RIVERS = ${JSON.stringify(river)};
const SCALE = ${proj.scale()}, TX = ${proj.translate()[0]}, TY = ${proj.translate()[1]};
const R = Math.PI / 180, S0 = Math.sin(43 * R), N = (S0 + Math.sin(53 * R)) / 2, C = 1 + S0 * (2 * N - S0), R0 = Math.sqrt(C) / N;
/** Бойлық пен ендікті карта пикселіне айналдырады (Альберс проекциясы). */
export function project(lon: number, lat: number): [number, number] {
  const r = Math.sqrt(C - 2 * N * Math.sin(lat * R)) / N, t = (lon - 67) * R * N;
  return [TX + SCALE * r * Math.sin(t), TY - SCALE * (R0 - r * Math.cos(t))];
}
/** Кері есеп: карта пикселінен бойлық пен ендік. Әкімші мен оқушы картадан басып көрсеткенде қолданылады. */
export function unproject(x: number, y: number): [number, number] {
  const u = (x - TX) / SCALE, v = R0 - (TY - y) / SCALE, r = Math.hypot(u, v);
  return [67 + Math.atan2(u, v) / (R * N), Math.asin((C - (r * N) ** 2) / (2 * N)) / R];
}
`;
fs.writeFileSync(path.join("src", "content", "geo.ts"), out);
console.log("check", proj([68.3, 42.85]), proj([86.4, 49.4]));
console.log("geo.ts", (out.length / 1024).toFixed(1), "KB", "land", land.length, "water", water.length, "river", river.length);
