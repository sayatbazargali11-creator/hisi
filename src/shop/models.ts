/**
 * Дүкендегі заттардың 3D үлгілері. Бәрі three.js-тің қарапайым пішіндерінен және канвасқа салынған
 * өрнектен құралады: сырттан модель файлы жүктелмейді, тек HiSi белгілерінің суреті қолданылады.
 * MODELS — дүкен сөресіндегі көрініс, PARTS пен FABRICS — бүркітке кигізілетін бөлшектер.
 */
import * as THREE from "three";
import { GOLD, STEEL, V, arc, cloth, drawBadge, drawWord, gem, grain, horns, leather, mesh, metal, paint, plastic, rounded, seam, smooth, tint, tube } from "./kit";

/* ───────────── Маталар ───────────── */

const knit = (mode: "color" | "bump") => (c: CanvasRenderingContext2D) => {
  c.fillStyle = mode === "color" ? "#efe2c8" : "#777";
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = mode === "color" ? "rgba(120,90,50,.22)" : "#fff";
  c.lineWidth = 5;
  c.lineCap = "round";
  for (let y = 0; y < 256; y += 16) for (let x = 0; x < 256; x += 16) {
    c.beginPath();
    c.moveTo(x + 2, y + 2); c.lineTo(x + 8, y + 13); c.lineTo(x + 14, y + 2);
    c.stroke();
  }
};

/** Тоқылған свитердің өрнек белдеуі: күлгін жолақта сары қошқармүйіз. */
function ornamentBand(c: CanvasRenderingContext2D, x0: number, y: number, w: number, h: number, n: number) {
  c.fillStyle = "#5a22d8";
  c.fillRect(x0, y, w, h);
  c.fillStyle = "#ff6a1a";
  c.fillRect(x0, y + h * 0.05, w, h * 0.07);
  c.fillRect(x0, y + h * 0.88, w, h * 0.07);
  c.strokeStyle = "#ffcb0f";
  c.lineWidth = h * 0.09;
  c.lineCap = "round";
  for (let i = 0; i < n; i++) horns(c, x0 + (w / n) * (i + 0.5), y + h * 0.52, h * 0.32);
}

const shapanPattern = () => paint(256, 256, (c) => {
  c.fillStyle = "#1d2a6e";
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = "#d9a43a";
  c.lineCap = "round";
  c.lineWidth = 7;
  horns(c, 64, 70, 44);
  horns(c, 192, 198, 44);
  c.fillStyle = "#d9a43a";
  for (const [x, y] of [[192, 64], [64, 192]]) { c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + 12, y); c.lineTo(x, y + 14); c.lineTo(x - 12, y); c.fill(); }
}, { repeat: [7, 4] });

/** Сауыттың тақташалары: түс, бедер және металл маскасы бір суреттен. */
function plates(repeat: [number, number]) {
  const draw = (mode: "color" | "mask") => (c: CanvasRenderingContext2D) => {
    c.fillStyle = mode === "color" ? "#3a2418" : "#000";
    c.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 8; r++) {
      for (let k = 0; k < 16; k++) {
        const x = k * 32 + (r % 2) * 16 + 3, y = r * 64 + 4;
        if (mode === "color") {
          const gr = c.createLinearGradient(x, y, x + 26, y + 56);
          gr.addColorStop(0, "#eef1f5");
          gr.addColorStop(1, "#8b95a3");
          c.fillStyle = gr;
        } else c.fillStyle = "#fff";
        c.beginPath();
        c.roundRect(x, y, 26, 56, [4, 4, 11, 11]);
        c.fill();
        if (mode === "color") { c.fillStyle = "#4a3426"; c.beginPath(); c.arc(x + 13, y + 9, 2.6, 0, Math.PI * 2); c.arc(x + 13, y + 45, 2.6, 0, Math.PI * 2); c.fill(); }
      }
      if (mode === "color") { c.fillStyle = "#7a3f1d"; c.fillRect(0, r * 64 + 30, 512, 4); }
    }
  };
  return new THREE.MeshStandardMaterial({
    map: paint(512, 512, draw("color"), { repeat }), bumpMap: paint(512, 512, draw("mask"), { repeat, color: false }), bumpScale: 4,
    metalnessMap: paint(512, 512, draw("mask"), { repeat, color: false }), metalness: 0.9, roughness: 0.36,
  });
}

/** Бүркіттің денесін орайтын киімнің беті. Канваста ені — айналым (ортасы алды), биіктігі — мойыннан етекке. */
export interface Fabric { body: THREE.Material; rib: THREE.Material; lining?: THREE.Material; /** Жеңнің беті (суретсіз) */ arm?: THREE.Material; sleeve: number }

const shirtTex = (base: string, draw: (c: CanvasRenderingContext2D) => void) => paint(1024, 512, (c) => {
  c.fillStyle = base;
  c.fillRect(0, 0, 1024, 512);
  grain(c, 1024, 512, 5000, 0.045);
  draw(c);
});

export const FABRICS: Record<string, () => Fabric> = {
  tee: () => ({
    body: new THREE.MeshPhysicalMaterial({ map: shirtTex("#ff6a1a", (c) => drawWord(c, 512, 165, 230, "#ffffff", 2.1)), roughness: 0.82, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff9454) }),
    rib: cloth(0xe2550d, 0xff9454),
    arm: cloth(0xff6a1a, 0xff9454),
    sleeve: 0.22,
  }),
  sweatshirt: () => ({
    body: new THREE.MeshPhysicalMaterial({ map: shirtTex("#26215c", (c) => drawWord(c, 512, 165, 230, "#ff6a1a", 2.1)), roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x8f86ff) }),
    rib: cloth(0x1b1747, 0x8f86ff),
    arm: cloth(0x26215c, 0x8f86ff),
    sleeve: 0.5,
  }),
  sweater: () => {
    const map = paint(1024, 512, (c) => {
      for (let x = 0; x < 1024; x += 256) for (let y = 0; y < 512; y += 256) { c.save(); c.translate(x, y); knit("color")(c); c.restore(); }
      ornamentBand(c, 0, 70, 1024, 64, 12);
      drawWord(c, 512, 225, 210, "#ff6a1a", 2.1);
    });
    const bump = paint(1024, 512, (c) => { for (let x = 0; x < 1024; x += 256) for (let y = 0; y < 512; y += 256) { c.save(); c.translate(x, y); knit("bump")(c); c.restore(); } }, { color: false });
    const knitMat = (repeat: [number, number]) => new THREE.MeshPhysicalMaterial({ map: paint(256, 256, knit("color"), { repeat }), bumpMap: paint(256, 256, knit("bump"), { repeat, color: false }), bumpScale: 2, roughness: 0.95, sheen: 1, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xfff2da) });
    return { body: new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 2, roughness: 0.95, sheen: 1, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xfff2da) }), rib: cloth(0x5a22d8, 0xc3a6ff), arm: knitMat([1.5, 1]), sleeve: 0.52 };
  },
  shapan: () => ({
    body: new THREE.MeshPhysicalMaterial({ map: shapanPattern(), roughness: 0.8, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(0x5a6cc4) }),
    rib: metal(0xe2a72e, 0.38),
    lining: cloth(0xd9480f, 0xffb38a, THREE.BackSide),
    sleeve: 0.6,
  }),
  armor: () => ({ body: plates([3, 1]), rib: metal(GOLD, 0.26), lining: leather(0x2a170d, THREE.BackSide), sleeve: 0 }),
};

/* ───────────── Көйлектер (дүкен көрінісі) ───────────── */

/** Жазық көйлек пішіні: long — ұзын жеңді (свитшот, свитер), әйтпесе қысқа жеңді футболка. */
function shirtShape(long: boolean) {
  const s = new THREE.Shape();
  s.moveTo(-0.42, 1.0);
  s.quadraticCurveTo(0, 0.74, 0.42, 1.0);
  s.lineTo(0.98, 0.86);
  if (long) {
    s.quadraticCurveTo(1.26, 0.7, 1.42, 0.1);
    s.lineTo(1.6, -0.62);
    s.lineTo(1.26, -0.72);
    s.lineTo(1.08, -0.1);
    s.lineTo(0.84, 0.3);
  } else {
    s.quadraticCurveTo(1.22, 0.72, 1.4, 0.4);
    s.lineTo(1.1, 0.16);
    s.lineTo(0.8, 0.38);
  }
  s.lineTo(0.8, -1.0);
  s.quadraticCurveTo(0, -1.08, -0.8, -1.0);
  if (long) {
    s.lineTo(-0.84, 0.3);
    s.lineTo(-1.08, -0.1);
    s.lineTo(-1.26, -0.72);
    s.lineTo(-1.6, -0.62);
    s.lineTo(-1.42, 0.1);
    s.quadraticCurveTo(-1.26, 0.7, -0.98, 0.86);
  } else {
    s.lineTo(-0.8, 0.38);
    s.lineTo(-1.1, 0.16);
    s.lineTo(-1.4, 0.4);
    s.quadraticCurveTo(-1.22, 0.72, -0.98, 0.86);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.1, bevelSegments: 6, curveSegments: 28 });
  geo.translate(0, 0, -0.11);
  return geo;
}

/** Көйлектің алдына басылған сурет: жазық жапсырма. */
function decal(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, px = 1024) {
  const map = paint(px, Math.round((px * h) / w), draw);
  return mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
}

/** Жиек: мойын, жең және етек. */
function ribs(g: THREE.Group, rib: THREE.Material, long: boolean) {
  const neck = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.42, 1.0, 0), new THREE.Vector3(0, 0.74, 0), new THREE.Vector3(0.42, 1.0, 0));
  for (const z of [0.2, -0.2]) g.add(tube(neck.getPoints(24).map((p) => p.setZ(z)), 0.05, rib));
  for (const k of [1, -1]) {
    const a = long ? new THREE.Vector3(1.6 * k, -0.62, 0) : new THREE.Vector3(1.38 * k, 0.4, 0);
    const b = long ? new THREE.Vector3(1.26 * k, -0.72, 0) : new THREE.Vector3(1.1 * k, 0.17, 0);
    for (const z of [0.2, -0.2]) g.add(tube([a.clone().setZ(z), b.clone().setZ(z)], long ? 0.07 : 0.04, rib));
  }
  if (long) for (const z of [0.21, -0.21]) g.add(tube([new THREE.Vector3(-0.8, -0.98, z), new THREE.Vector3(0, -1.04, z), new THREE.Vector3(0.8, -0.98, z)], 0.07, rib));
}

function tee() {
  const g = new THREE.Group();
  g.add(mesh(shirtShape(false), cloth(0xff6a1a, 0xff9454)));
  const front = decal(1.3, 0.38, (c) => drawWord(c, 512, 150, 1000, "#ffffff"));
  front.position.set(0, 0.28, 0.252);
  const back = decal(0.42, 0.42, (c) => drawBadge(c, 128, 128, 240), 256);
  back.position.set(0, 0.55, -0.252);
  back.rotation.y = Math.PI;
  g.add(front, back);
  ribs(g, cloth(0xe2550d, 0xff9454), false);
  return g;
}

function sweatshirt() {
  const g = new THREE.Group();
  g.add(mesh(shirtShape(true), cloth(0x26215c, 0x8f86ff)));
  const front = decal(1.3, 0.38, (c) => drawWord(c, 512, 150, 1000, "#ff6a1a"));
  front.position.set(0, 0.3, 0.252);
  const patch = decal(0.3, 0.3, (c) => drawBadge(c, 128, 128, 240), 256);
  patch.position.set(1.24, 0.02, 0.255);
  patch.rotation.z = 0.36;
  g.add(front, patch);
  ribs(g, cloth(0x1b1747, 0x8f86ff), true);
  return g;
}

function sweater() {
  const g = new THREE.Group();
  const map = paint(256, 256, knit("color"), { repeat: [5, 5] });
  const bump = paint(256, 256, knit("bump"), { repeat: [5, 5], color: false });
  g.add(mesh(shirtShape(true), new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 2, roughness: 0.95, sheen: 1, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xfff2da) })));
  const band = decal(1.6, 0.26, (c) => ornamentBand(c, 0, 0, 1024, 166, 7));
  band.position.set(0, 0.52, 0.252);
  const word = decal(1.2, 0.34, (c) => drawWord(c, 512, 145, 980, "#ff6a1a"));
  word.position.set(0, 0.04, 0.252);
  g.add(band, word);
  ribs(g, cloth(0x5a22d8, 0xc3a6ff), true);
  return g;
}

/* ───────────── Аяқ киім ───────────── */

/** Бір етік. Табаны y = 0-де, тұмсығы +z жаққа қарайды. */
function boot() {
  const b = new THREE.Group();
  const lt = leather(0x6e3418);
  const gold = metal(GOLD, 0.28);
  const shaft = smooth([V(0.24, 0.14), V(0.26, 0.5), V(0.28, 0.9), V(0.32, 1.22), V(0.34, 1.32)], 24);
  b.add(mesh(new THREE.LatheGeometry(shaft, 48), leather(0x6e3418, THREE.DoubleSide)));
  b.add(tube(arc(0.345, 1.32), 0.04, leather(0x2f160a), true));
  for (const y of [1.06, 1.2]) b.add(tube(arc(0.32 + (y - 1.06) * 0.15, y), 0.016, gold, true));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const d = mesh(new THREE.SphereGeometry(0.026, 12, 8), gold);
    d.position.set(0.335 * Math.sin(a), 1.13, 0.335 * Math.cos(a));
    b.add(d);
  }
  // Табан: ұзынша айналу денесі, тұмсығы жоғары қайқы
  const foot = new THREE.LatheGeometry(smooth([V(0.001, -0.36), V(0.2, -0.34), V(0.27, -0.18), V(0.28, 0.1), V(0.24, 0.36), V(0.17, 0.58), V(0.09, 0.78), V(0.001, 0.94)], 30), 40);
  foot.rotateX(Math.PI / 2);
  const pos = foot.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i) * 0.72;
    const z = pos.getZ(i);
    if (y < -0.1) y = -0.1 + (y + 0.1) * 0.3;
    if (z > 0.32) y += (z - 0.32) ** 2 * 1.45;
    pos.setXYZ(i, x, y, z);
  }
  foot.computeVertexNormals();
  foot.translate(0, 0.2, 0.12);
  b.add(mesh(foot, lt));
  const heel = mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.13, 28), leather(0x241008));
  heel.position.set(0, 0.06, -0.08);
  b.add(heel);
  const tip = mesh(new THREE.SphereGeometry(0.04, 16, 12), gold);
  tip.position.set(0, 0.6, 1.04);
  b.add(tip);
  return b;
}

/** Бір кроссовка: ақ табан, қызғылт жолақ, бүйірінде қалқан-таңба. Табаны y = 0-де, тұмсығы +z. */
function sneaker() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(0, -0.52);
  s.bezierCurveTo(0.25, -0.52, 0.26, -0.3, 0.23, -0.05);
  s.bezierCurveTo(0.21, 0.2, 0.31, 0.42, 0.23, 0.6);
  s.bezierCurveTo(0.15, 0.74, -0.15, 0.74, -0.21, 0.58);
  s.bezierCurveTo(-0.27, 0.4, -0.21, 0.15, -0.21, -0.05);
  s.bezierCurveTo(-0.23, -0.32, -0.23, -0.52, 0, -0.52);
  const sole = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 4, curveSegments: 28 });
  sole.rotateX(Math.PI / 2);
  sole.translate(0, 0.12, 0);
  g.add(mesh(sole, plastic(0xf7f5f0, 0.6)));
  g.add(tube(s.getSpacedPoints(80).map((p) => new THREE.Vector3(p.x * 1.17, 0.075, p.y * 1.065)), 0.016, plastic(0xff6a1a, 0.4), true));
  // Үсті: жарты эллипсоид, тұмсығына қарай аласарады
  const upGeo = new THREE.SphereGeometry(1, 64, 28, 0, Math.PI * 2, 0, Math.PI / 2);
  upGeo.rotateY(-Math.PI / 2);
  const height = (z: number) => 0.2 + 0.24 * Math.min(1, Math.max(0, (0.3 - z) / 0.7));
  const p = upGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 0.215, y = p.getY(i), z = p.getZ(i) * 0.56 + 0.06;
    p.setXYZ(i, x, 0.12 + y * height(z), z);
  }
  upGeo.computeVertexNormals();
  const upper = paint(1024, 256, (c) => {
    c.fillStyle = "#f6f6f2";
    c.fillRect(0, 0, 1024, 256);
    grain(c, 1024, 256, 1600, 0.04);
    // Бүйірлеріндегі қызғылт жолақ пен таңба (u = 0.25 және 0.75 — екі бүйір)
    for (const [cx, dir] of [[256, -1], [768, 1]] as const) {
      c.fillStyle = "#ff6a1a";
      c.beginPath();
      c.moveTo(cx + dir * 150, 215);
      c.quadraticCurveTo(cx, 150, cx - dir * 120, 120);
      c.lineTo(cx - dir * 100, 150);
      c.quadraticCurveTo(cx + dir * 10, 175, cx + dir * 150, 240);
      c.fill();
      drawBadge(c, cx + dir * 175, 150, 62, 90);
    }
    c.strokeStyle = "rgba(0,0,0,.18)";
    c.setLineDash([6, 6]);
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(0, 200); c.lineTo(1024, 200);
    c.stroke();
  });
  g.add(mesh(upGeo, new THREE.MeshPhysicalMaterial({ map: upper, roughness: 0.6, sheen: 0.6, sheenColor: new THREE.Color(0xffffff) })));
  const collar = mesh(new THREE.TorusGeometry(0.15, 0.05, 12, 40), cloth(0xff6a1a, 0xff9454));
  collar.rotation.x = Math.PI / 2 - 0.25;
  collar.scale.set(1, 1.25, 1);
  collar.position.set(0, 0.42, -0.2);
  const hole = mesh(new THREE.CircleGeometry(0.14, 32), new THREE.MeshStandardMaterial({ color: 0x1b1747, roughness: 0.9 }));
  hole.rotation.x = -Math.PI / 2 - 0.25;
  hole.scale.set(1, 1.25, 1);
  hole.position.set(0, 0.43, -0.2);
  const tongue = mesh(new THREE.BoxGeometry(0.15, 0.04, 0.24), cloth(0xff6a1a, 0xff9454));
  tongue.position.set(0, 0.43, -0.02);
  tongue.rotation.x = -0.55;
  g.add(collar, hole, tongue);
  const lace = plastic(0xffffff, 0.5);
  for (let i = 0; i < 4; i++) {
    const z = 0.02 + i * 0.075;
    const l = mesh(new THREE.CapsuleGeometry(0.014, 0.2, 4, 8), lace);
    l.rotation.z = Math.PI / 2;
    l.position.set(0, 0.105 + height(z), z);
    g.add(l);
  }
  return g;
}

const pair = (one: () => THREE.Object3D) => () => {
  const g = new THREE.Group();
  const l = one();
  l.position.set(-0.36, 0, -0.08);
  l.rotation.y = 0.28;
  const r = one();
  r.position.set(0.36, 0, 0.08);
  r.rotation.y = -0.12;
  g.add(l, r);
  return g;
};

/* ───────────── Бас киім ───────────── */

/** Тордың нүктелерін сәл ығыстырып, аң терісіндей үлпілдек етеді. */
function fluff(geo: THREE.BufferGeometry, amp: number, sy = 1) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, nn = geo.attributes.normal, n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = amp * (Math.sin(x * 37 + z * 11) * Math.cos(y * 29 + x * 13) + 0.6 * Math.sin(z * 53 - y * 21));
    n.fromBufferAttribute(nn, i);
    p.setXYZ(i, x + n.x * k, y * sy + n.y * k, z + n.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

const furMat = (color: number, sheen: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 1, sheen: 1, sheenRoughness: 0.85, sheenColor: new THREE.Color(sheen) });

function furRing(r: number, t: number, mat: THREE.Material) {
  const geo = new THREE.TorusGeometry(r, t, 28, 120);
  geo.rotateX(Math.PI / 2);
  return mesh(fluff(geo, 0.028, 1.15), mat);
}

function borik() {
  const g = new THREE.Group();
  const gold = metal(GOLD, 0.26);
  const prof = smooth([V(0.6, 0.1), V(0.62, 0.3), V(0.58, 0.58), V(0.48, 0.82), V(0.3, 1.0), V(0.12, 1.08), V(0.001, 1.1)], 36);
  g.add(mesh(new THREE.LatheGeometry(prof, 64), cloth(0xb3122e, 0xff9aa8)));
  for (let k = 0; k < 4; k++) g.add(tube(seam(prof.filter((p) => p.y > 0.3 && p.y < 1.07), (k * Math.PI) / 2 + Math.PI / 4), 0.016, gold));
  g.add(tube(arc(0.612, 0.34), 0.026, gold, true));
  const brim = furRing(0.64, 0.2, furMat(0x8a5a33, 0xffe2b8));
  brim.position.y = 0.12;
  g.add(brim);
  const top = mesh(new THREE.SphereGeometry(0.075, 20, 14), gold);
  top.position.y = 1.13;
  g.add(top);
  const owl = [cloth(0xf7f3ea, 0xffffff), cloth(0xd9d2c4, 0xffffff)];
  for (let i = 0; i < 9; i++) {
    const f = mesh(new THREE.SphereGeometry(1, 16, 12), owl[i % 2]);
    f.scale.set(0.035, 0.2 + (i % 3) * 0.03, 0.035);
    const a = (i / 9) * Math.PI * 2;
    const tilt = 0.25 + (i % 2) * 0.2;
    f.position.set(Math.sin(a) * 0.06, 1.3, Math.cos(a) * 0.06);
    f.rotation.set(Math.cos(a) * tilt, 0, -Math.sin(a) * tilt);
    g.add(f);
  }
  return g;
}

/** Тымақ: көк барқыт төбе, түлкі терісінен жиек, құлақшын және желкелік. */
function tymaq() {
  const g = new THREE.Group();
  const gold = metal(GOLD, 0.26);
  const prof = smooth([V(0.6, 0.05), V(0.63, 0.32), V(0.57, 0.62), V(0.42, 0.86), V(0.2, 1.0), V(0.001, 1.04)], 32);
  const velvet = paint(512, 256, (c) => {
    c.fillStyle = "#1e3f9a";
    c.fillRect(0, 0, 512, 256);
    grain(c, 512, 256, 1500, 0.05);
    c.strokeStyle = "#f2b800";
    c.lineWidth = 5;
    c.lineCap = "round";
    for (let i = 0; i < 4; i++) horns(c, 64 + i * 128, 170, 40);
  });
  g.add(mesh(new THREE.LatheGeometry(prof, 64, Math.PI), new THREE.MeshPhysicalMaterial({ map: velvet, roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(0x8fb0ff) })));
  for (let k = 0; k < 4; k++) g.add(tube(seam(prof.filter((p) => p.y > 0.4 && p.y < 1.02), (k * Math.PI) / 2, 1.01), 0.014, gold));
  const fox = furMat(0xc8702e, 0xffe0b0);
  const band = furRing(0.66, 0.17, fox);
  band.position.y = 0.1;
  g.add(band);
  for (const k of [1, -1]) {
    const flap = mesh(fluff(new THREE.SphereGeometry(1, 32, 20), 0.05), fox);
    flap.scale.set(0.12, 0.44, 0.32);
    flap.position.set(k * 0.66, -0.2, 0.02);
    flap.rotation.z = k * 0.12;
    g.add(flap);
  }
  const back = mesh(fluff(new THREE.SphereGeometry(1, 32, 20), 0.05), fox);
  back.scale.set(0.5, 0.32, 0.13);
  back.position.set(0, -0.12, -0.6);
  g.add(back);
  const knob = mesh(new THREE.SphereGeometry(0.07, 18, 12), gold);
  knob.position.y = 1.06;
  const tassel = mesh(tint(new THREE.ConeGeometry(0.06, 0.22, 16), 0xb3122e, 0xff5a6e), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  tassel.position.y = 1.2;
  g.add(knob, tassel);
  return g;
}

/** HiSi кепкасы: қызғылт күмбез, қара күнқағар, маңдайында қалқан-таңба. */
function cap() {
  const g = new THREE.Group();
  const crown = new THREE.SphereGeometry(0.62, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  crown.rotateY(-Math.PI / 2);
  crown.scale(1, 0.8, 1);
  const tex = paint(1024, 512, (c) => {
    c.fillStyle = "#ff6a1a";
    c.fillRect(0, 0, 1024, 512);
    grain(c, 1024, 512, 4000, 0.05);
    c.strokeStyle = "rgba(90,20,0,.28)";
    c.lineWidth = 4;
    for (let i = 0; i < 6; i++) { const x = ((1024 * (i + 0.5)) / 6 + 512 / 6) % 1024; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 512); c.stroke(); }
    c.fillStyle = "rgba(90,20,0,.35)";
    for (let i = 0; i < 6; i++) { c.beginPath(); c.arc((1024 * i) / 6 + 85, 150, 6, 0, Math.PI * 2); c.fill(); }
    drawBadge(c, 512, 318, 90, 150);
  });
  g.add(mesh(crown, new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.85, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff9454) })));
  const button = mesh(new THREE.SphereGeometry(0.055, 16, 12), cloth(0x14103a));
  button.position.y = 0.49;
  g.add(button);
  const s = new THREE.Shape();
  s.moveTo(0.56, 0);
  s.absellipse(0, 0, 0.56, 0.66, 0, Math.PI, false, 0);
  s.lineTo(0.56, 0);
  const brim = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3, curveSegments: 40 });
  brim.rotateX(Math.PI / 2);
  const bp = brim.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i); bp.setY(i, bp.getY(i) - x * x * 0.2 - z * 0.12); }
  brim.computeVertexNormals();
  const b = mesh(brim, cloth(0x14103a, 0x8f86ff));
  b.position.set(0, 0.03, 0.34);
  g.add(b);
  g.add(tube(arc(0.62, 0.02), 0.018, cloth(0xe2550d, 0xff9454), true));
  return g;
}

function helmet() {
  const g = new THREE.Group();
  const steel = metal(STEEL, 0.24);
  const gold = metal(GOLD, 0.26);
  const prof = smooth([V(0.6, 0), V(0.61, 0.16), V(0.585, 0.42), V(0.5, 0.68), V(0.36, 0.9), V(0.2, 1.06), V(0.09, 1.2), V(0.035, 1.36), V(0.001, 1.46)], 44);
  g.add(mesh(new THREE.LatheGeometry(prof, 80), steel));
  for (let k = 0; k < 6; k++) g.add(tube(seam(prof.filter((p) => p.y > 0.12 && p.y < 1.36), (k * Math.PI) / 3, 1.01), 0.016, gold));
  g.add(tube(arc(0.615, 0.07), 0.055, gold, true));
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const s = mesh(new THREE.SphereGeometry(0.022, 10, 8), steel);
    s.position.set(0.672 * Math.sin(a), 0.07, 0.672 * Math.cos(a));
    g.add(s);
  }
  const spike = mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.22, 12), gold);
  spike.position.y = 1.55;
  const ball = mesh(new THREE.SphereGeometry(0.045, 16, 12), gold);
  ball.position.y = 1.46;
  const tassel = mesh(new THREE.ConeGeometry(0.1, 0.24, 28), cloth(0xc8102e, 0xff9aa8));
  tassel.position.y = 1.62;
  g.add(spike, ball, tassel);
  const nose = mesh(new THREE.BoxGeometry(0.07, 0.44, 0.035), steel);
  nose.name = "nose";
  nose.position.set(0, -0.14, 0.625);
  nose.rotation.x = -0.1;
  g.add(nose);
  const rings = (color: boolean) => paint(128, 128, (c) => {
    c.fillStyle = color ? "#2a2f38" : "#000";
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = color ? "#cfd5de" : "#fff";
    c.lineWidth = 5;
    for (const [x, y] of [[32, 32], [96, 32], [0, 96], [64, 96], [128, 96]]) { c.beginPath(); c.arc(x, y, 24, 0, Math.PI * 2); c.stroke(); }
  }, { repeat: [26, 6], color });
  const mail = new THREE.MeshStandardMaterial({ map: rings(true), bumpMap: rings(false), bumpScale: 3, metalness: 0.9, roughness: 0.42, side: THREE.DoubleSide });
  const aventail = mesh(new THREE.LatheGeometry(smooth([V(0.69, -0.58), V(0.63, -0.25), V(0.6, 0.02)], 12), 64, 0.95, Math.PI * 2 - 1.9), mail);
  aventail.name = "mail";
  g.add(aventail);
  return g;
}

/* ───────────── Белбеу ───────────── */

/** Белбеу: сақинаның радиусы 0.9 шамасында, tilt — дүкен сөресіндегідей сәл еңкіш. */
function belt(tilt = true) {
  const g = new THREE.Group();
  const gold = metal(GOLD, 0.24);
  g.add(mesh(new THREE.LatheGeometry([V(0.86, -0.12), V(0.9, -0.12), V(0.9, 0.12), V(0.86, 0.12), V(0.86, -0.12)], 120), leather(0x5b2b14)));
  const pg = new THREE.ExtrudeGeometry(rounded(0.15, 0.17, 0.03), { depth: 0.015, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3 });
  const blue = gem(0x19b9bd);
  for (let i = 1; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const m = mesh(pg, gold);
    m.position.set(0.905 * Math.sin(a), 0, 0.905 * Math.cos(a));
    m.rotation.y = a;
    g.add(m);
    if (i % 2) {
      const s = mesh(new THREE.SphereGeometry(0.04, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), blue);
      s.position.set(0.93 * Math.sin(a), 0, 0.93 * Math.cos(a));
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), 0, Math.cos(a)));
      g.add(s);
    }
  }
  const outer = new THREE.Shape();
  outer.moveTo(-0.17, -0.15); outer.lineTo(0.17, -0.15); outer.lineTo(0.17, 0.15); outer.lineTo(-0.17, 0.15); outer.lineTo(-0.17, -0.15);
  const hole = new THREE.Path();
  hole.moveTo(-0.1, -0.08); hole.lineTo(-0.1, 0.08); hole.lineTo(0.1, 0.08); hole.lineTo(0.1, -0.08); hole.lineTo(-0.1, -0.08);
  outer.holes.push(hole);
  const buckle = mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 4 }), gold);
  buckle.position.set(0, 0, 0.91);
  g.add(buckle);
  const tongue = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 12), gold);
  tongue.rotation.z = Math.PI / 2;
  tongue.position.set(0.02, 0, 0.97);
  g.add(tongue);
  for (const k of [1, -1]) {
    const a = k * 0.42;
    const s = new THREE.Group();
    const strap = mesh(new THREE.BoxGeometry(0.08, 0.42, 0.018), leather(0x5b2b14));
    strap.position.y = -0.2;
    const end = mesh(new THREE.BoxGeometry(0.095, 0.07, 0.03), gold);
    end.position.y = -0.42;
    s.add(strap, end);
    s.position.set(0.93 * Math.sin(a), -0.06, 0.93 * Math.cos(a));
    s.rotation.y = a;
    g.add(s);
  }
  if (tilt) g.rotation.x = 0.42;
  const out = new THREE.Group();
  out.add(g);
  return out;
}

/* ───────────── Сырт киім ───────────── */

function shapan() {
  const g = new THREE.Group();
  const gap = 0.5;
  const f = FABRICS.shapan();
  const prof = smooth([V(0.86, -1.25), V(0.8, -0.8), V(0.7, -0.2), V(0.64, 0.35), V(0.62, 0.7), V(0.5, 0.98), V(0.3, 1.1)], 40);
  const body = new THREE.LatheGeometry(prof, 80, gap / 2, Math.PI * 2 - gap);
  g.add(mesh(body, f.body), mesh(body, f.lining!));
  for (const phi of [gap / 2, -gap / 2]) g.add(tube(seam(prof, phi, 1.0), 0.035, f.rib));
  g.add(tube(arc(0.865, -1.25, gap / 2, Math.PI * 2 - gap / 2), 0.035, f.rib));
  g.add(tube(arc(0.305, 1.1, gap / 2, Math.PI * 2 - gap / 2), 0.04, f.rib));
  for (const k of [1, -1]) {
    const sleeve = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.17, 0.26, 1.05, 40, 1, true);
    sleeve.add(mesh(geo, f.body), mesh(geo, f.lining!));
    const cuff = mesh(new THREE.TorusGeometry(0.26, 0.035, 10, 48), f.rib);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.525;
    sleeve.add(cuff);
    sleeve.position.set(0.82 * k, 0.24, 0);
    sleeve.rotation.z = 0.42 * k;
    g.add(sleeve);
  }
  return g;
}

function armor() {
  const g = new THREE.Group();
  const prof = smooth([V(0.6, -1.0), V(0.58, -0.6), V(0.54, -0.3), V(0.58, 0.1), V(0.64, 0.45), V(0.6, 0.72), V(0.46, 0.9), V(0.28, 1.0)], 40);
  const torso = new THREE.LatheGeometry(prof, 80);
  g.add(mesh(torso, plates([2, 2])), mesh(torso, leather(0x2a170d, THREE.BackSide)));
  const gold = metal(GOLD, 0.26);
  g.add(tube(arc(0.555, -0.32), 0.06, leather(0x4a230f), true));
  const buckle = mesh(new THREE.BoxGeometry(0.16, 0.13, 0.04), gold);
  buckle.position.set(0, -0.32, 0.6);
  g.add(buckle);
  g.add(tube(arc(0.285, 1.0), 0.032, gold, true), tube(arc(0.605, -1.0), 0.036, gold, true));
  const mirror = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 48), gold);
  mirror.position.set(0, 0.36, 0.635);
  mirror.rotation.x = Math.PI / 2 - 0.12;
  const knob = mesh(new THREE.SphereGeometry(0.06, 20, 12), metal(STEEL, 0.2));
  knob.position.set(0, 0.36, 0.665);
  g.add(mirror, knob);
  for (const k of [1, -1]) g.add(pauldron(k, 0.32, [0.56 * k, 0.74, 0]));
  return g;
}

/** Иық жапқышы: тақташалы күмбез, шеті алтын. */
export function pauldron(k: number, r: number, at: [number, number, number]) {
  const pad = mesh(new THREE.SphereGeometry(r, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), plates([1, 0.5]));
  pad.position.set(...at);
  pad.rotation.z = -0.75 * k;
  pad.scale.set(1, 0.9, 1.08);
  const edge = mesh(new THREE.TorusGeometry(r * Math.sin(Math.PI * 0.42), r * 0.07, 8, 48), metal(GOLD, 0.26));
  edge.rotation.x = Math.PI / 2;
  edge.position.y = r * Math.cos(Math.PI * 0.42);
  pad.add(edge);
  return pad;
}

/* ───────────── Қолдағы заттар ───────────── */

function shield() {
  const g = new THREE.Group();
  const T = 512 * (30 / 32);
  const face = paint(1024, 512, (c) => {
    const band = (t0: number, t1: number, fill: string) => { c.fillStyle = fill; c.fillRect(0, t0 * T, 1024, (t1 - t0) * T); };
    band(0, 1.1, "#5a1a0e");
    band(0.26, 0.29, "#e0a92e");
    band(0.29, 0.55, "#7a2414");
    band(0.55, 0.58, "#e0a92e");
    band(0.9, 0.93, "#e0a92e");
    c.strokeStyle = "#e0a92e";
    c.lineCap = "round";
    c.lineWidth = 9;
    for (let i = 0; i < 12; i++) horns(c, 42.6 + i * 85.3, 0.43 * T, 50);
    c.fillStyle = "#e0a92e";
    for (let i = 0; i < 24; i++) { c.beginPath(); c.arc(21 + i * 42.6, 0.67 * T, 7, 0, Math.PI * 2); c.fill(); }
  });
  const prof = [V(0.001, -0.05), V(0.9, -0.05)].concat(smooth([V(0.9, 0.0), V(0.82, 0.04), V(0.55, 0.12), V(0.25, 0.185), V(0.001, 0.2)], 30));
  const disc = new THREE.LatheGeometry(prof, 96);
  disc.rotateX(Math.PI / 2);
  g.add(mesh(disc, new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.5 })));
  const steel = metal(STEEL, 0.25);
  const gold = metal(GOLD, 0.26);
  const rim = mesh(new THREE.TorusGeometry(0.9, 0.05, 14, 120), steel);
  rim.position.z = -0.01;
  g.add(rim);
  const boss = mesh(new THREE.SphereGeometry(0.21, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), steel);
  boss.rotation.x = Math.PI / 2;
  boss.position.z = 0.16;
  g.add(boss);
  const ring = mesh(new THREE.TorusGeometry(0.215, 0.022, 10, 64), gold);
  ring.position.z = 0.165;
  g.add(ring);
  const zAt = (r: number) => (r < 0.55 ? 0.12 + ((0.55 - r) / 0.3) * 0.065 : 0.04 + ((0.82 - r) / 0.27) * 0.08);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const s = mesh(new THREE.SphereGeometry(0.034, 14, 10), gold);
    s.position.set(0.76 * Math.cos(a), 0.76 * Math.sin(a), zAt(0.76) + 0.012);
    g.add(s);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const s = mesh(new THREE.SphereGeometry(0.07, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel);
    s.rotation.x = Math.PI / 2;
    s.position.set(0.47 * Math.cos(a), 0.47 * Math.sin(a), zAt(0.47) - 0.01);
    g.add(s);
  }
  const strap = mesh(new THREE.BoxGeometry(0.7, 0.1, 0.04), leather(0x3b1d0c));
  strap.position.z = -0.1;
  g.add(strap);
  return g;
}

/** Қисық қылыш: жүзі y осі бойымен жоғары, сабы төменде (сабының ортасы — (0, -0.2, 0)). */
function saber() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.055, 0);
  s.quadraticCurveTo(-0.03, 1.05, 0.3, 1.8);
  s.quadraticCurveTo(0.14, 1.05, 0.065, 0);
  s.lineTo(-0.055, 0);
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2, curveSegments: 40 });
  blade.translate(0, 0, -0.005);
  g.add(mesh(blade, metal(0xe3e8ee, 0.14)));
  g.add(tube([new THREE.Vector3(-0.025, 0.08, 0.021), new THREE.Vector3(-0.005, 0.8, 0.021), new THREE.Vector3(0.12, 1.4, 0.019)], 0.006, metal(0x9aa3ae, 0.3)));
  const gold = metal(GOLD, 0.24);
  const guard = mesh(new THREE.CapsuleGeometry(0.035, 0.3, 6, 16), gold);
  guard.rotation.z = Math.PI / 2;
  g.add(guard);
  for (const k of [1, -1]) {
    const b = mesh(new THREE.SphereGeometry(0.05, 16, 12), gold);
    b.position.set(k * 0.2, 0, 0);
    g.add(b);
  }
  const grip = mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.34, 20), leather(0x4a1a0c));
  grip.position.y = -0.2;
  g.add(grip);
  for (const y of [-0.06, -0.2, -0.34]) {
    const r = mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 28), gold);
    r.rotation.x = Math.PI / 2;
    r.position.y = y;
    g.add(r);
  }
  const pommel = mesh(new THREE.SphereGeometry(0.065, 20, 14), gold);
  pommel.position.y = -0.41;
  pommel.scale.set(1, 1.2, 1);
  const gemTop = mesh(new THREE.SphereGeometry(0.03, 14, 10), gem(0xc8102e));
  gemTop.position.set(0, -0.41, 0.06);
  g.add(pommel, gemTop);
  return g;
}

/** Домбыра: алмұрт тәрізді шанақ, ұзын мойын, екі ішек. Шанағы y ≈ −0.3-те, беті +z жаққа қарайды. */
function dombra() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(0, -0.68);
  s.bezierCurveTo(0.27, -0.68, 0.41, -0.52, 0.39, -0.29);
  s.bezierCurveTo(0.37, -0.02, 0.16, 0.12, 0.1, 0.3);
  s.lineTo(-0.1, 0.3);
  s.bezierCurveTo(-0.16, 0.12, -0.37, -0.02, -0.39, -0.29);
  s.bezierCurveTo(-0.41, -0.52, -0.27, -0.68, 0, -0.68);
  const wood = paint(512, 512, (c) => {
    c.fillStyle = "#6e3414";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 70; i++) {
      c.strokeStyle = `rgba(${Math.random() < 0.5 ? "40,14,2" : "150,80,30"},${0.15 + Math.random() * 0.2})`;
      c.lineWidth = 1 + Math.random() * 3;
      const x = Math.random() * 512;
      c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 20, 170, x - 20, 340, x + 8, 512); c.stroke();
    }
  });
  const bowl = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.17, bevelSize: 0.05, bevelSegments: 10, curveSegments: 36 });
  bowl.translate(0, 0, -0.08);
  const woodMat = new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  g.add(mesh(bowl, woodMat));
  // Қақпағы: ашық ағаш, ортасында үн тесіктері, төменде ою
  const board = paint(512, 512, (c) => {
    c.fillStyle = "#d9a362";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 40; i++) { c.strokeStyle = "rgba(140,80,30,.18)"; c.lineWidth = 2; const x = Math.random() * 512; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 6, 512); c.stroke(); }
    c.fillStyle = "#3a1a08";
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.beginPath(); c.arc(256 + Math.cos(a) * 46, 250 + Math.sin(a) * 46, 7, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = "#7a3a12";
    c.lineWidth = 6;
    c.lineCap = "round";
    horns(c, 256, 380, 60);
  });
  const top = new THREE.ShapeGeometry(s, 36);
  const tp = top.attributes.position, tuv = top.attributes.uv;
  for (let i = 0; i < tp.count; i++) tuv.setXY(i, (tp.getX(i) + 0.45) / 0.9, (tp.getY(i) + 0.72) / 1.1);
  const face = mesh(top, new THREE.MeshPhysicalMaterial({ map: board, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
  face.position.z = 0.172;
  g.add(face);
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x3a1a08, roughness: 0.5, clearcoat: 0.6 });
  const neck = mesh(new THREE.BoxGeometry(0.11, 1.2, 0.07), woodMat);
  neck.position.set(0, 0.88, 0.1);
  g.add(neck);
  for (let i = 0; i < 9; i++) {
    const y = 0.38 + (1 - Math.pow(0.86, i)) * 1.7;
    const f = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), dark);
    f.rotation.z = Math.PI / 2;
    f.position.set(0, y, 0.14);
    g.add(f);
  }
  const head = mesh(new THREE.BoxGeometry(0.13, 0.26, 0.08), dark);
  head.position.set(0, 1.58, 0.07);
  head.rotation.x = -0.22;
  g.add(head);
  for (const k of [1, -1]) {
    const peg = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 10), woodMat);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(0, 1.56 + k * 0.06, 0.04);
    const knob = mesh(new THREE.SphereGeometry(0.04, 14, 10), dark);
    knob.position.set(0.14 * k, 1.56 + k * 0.06, 0.04);
    g.add(peg, knob);
  }
  const bridge = mesh(new THREE.BoxGeometry(0.14, 0.03, 0.04), dark);
  bridge.position.set(0, -0.42, 0.19);
  g.add(bridge);
  const str = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.4 });
  for (const k of [1, -1]) g.add(tube([new THREE.Vector3(0.022 * k, -0.42, 0.205), new THREE.Vector3(0.02 * k, 1.47, 0.15)], 0.004, str));
  return g;
}

/* ───────────── Олимпиада медальдары ───────────── */

export type MedalKind = "gold" | "silver" | "bronze";
const MEDAL: Record<MedalKind, { color: number; mark: string }> = {
  gold: { color: GOLD, mark: "I" },
  silver: { color: 0xd3d9e2, mark: "II" },
  bronze: { color: 0xc27a42, mark: "III" },
};

/** Медальдың беті: ортасында дәреже (I, II, III), үстінде қошқармүйіз, шетінде нүктелер. mode — түс не бедер. */
const medalFace = (mark: string, mode: "color" | "bump") => paint(512, 512, (c) => {
  const ink = mode === "color" ? "#7d7466" : "#ffffff";
  c.fillStyle = mode === "color" ? "#ffffff" : "#808080";
  c.fillRect(0, 0, 512, 512);
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineWidth = 10;
  c.beginPath(); c.arc(256, 256, 214, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; c.beginPath(); c.arc(256 + 190 * Math.cos(a), 256 + 190 * Math.sin(a), 6, 0, Math.PI * 2); c.fill(); }
  c.lineWidth = 12;
  c.lineCap = "round";
  horns(c, 256, 150, 62);
  c.font = `900 ${mark.length > 2 ? 150 : 180}px Georgia, "Times New Roman", serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(mark, 256, 300);
}, { color: mode === "color" });

/** Медаль: диск, жиегі және ілгегі. Бүркітте осы күйінде омырауына ілінеді. */
function medal(kind: MedalKind) {
  const g = new THREE.Group();
  const m = MEDAL[kind];
  const body = metal(m.color, 0.26);
  const disc = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 72), body);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  const faceMat = new THREE.MeshStandardMaterial({ color: m.color, metalness: 1, roughness: 0.3, map: medalFace(m.mark, "color"), bumpMap: medalFace(m.mark, "bump"), bumpScale: 2.5 });
  for (const k of [1, -1]) {
    const f = mesh(new THREE.CircleGeometry(0.47, 72), faceMat);
    f.position.z = k * 0.041;
    if (k < 0) f.rotation.y = Math.PI;
    g.add(f);
  }
  g.add(mesh(new THREE.TorusGeometry(0.5, 0.045, 14, 96), body));
  const bail = mesh(new THREE.TorusGeometry(0.08, 0.025, 10, 32), body);
  bail.position.y = 0.57;
  bail.rotation.y = Math.PI / 2;
  g.add(bail);
  return g;
}

/** Медаль таспасы: күлгін, ортасында сары жолақ (HiSi түстері). */
const ribbonCloth = () => new THREE.MeshPhysicalMaterial({
  map: paint(128, 256, (c) => { c.fillStyle = "#5a22d8"; c.fillRect(0, 0, 128, 256); c.fillStyle = "#ffcb0f"; c.fillRect(52, 0, 24, 256); c.fillStyle = "#ff6a1a"; c.fillRect(20, 0, 8, 256); c.fillRect(100, 0, 8, 256); grain(c, 128, 256, 600, 0.06); }),
  roughness: 0.7, sheen: 0.6, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide,
});

/** Дүкен сөресіндегі медаль: үстінде V тәрізді таспасы бар. */
function medalShelf(kind: MedalKind) {
  const g = medal(kind);
  const cloth0 = ribbonCloth();
  for (const k of [1, -1]) {
    const r = mesh(new THREE.PlaneGeometry(0.3, 0.95), cloth0);
    r.position.set(k * 0.17, 1.06, -0.02);
    r.rotation.z = k * -0.34;
    g.add(r);
  }
  return g;
}

/** Бүркіттің мойнындағы таспа: pts — мойынды айнала өтетін тұйық сызық. */
export function medalRibbon(pts: THREE.Vector3[]) {
  return tube(pts, 0.026, cloth(0x5a22d8, 0xffcb0f), true);
}

/* ───────────── Тізімдер ───────────── */

const tilted = (make: () => THREE.Object3D, z: number) => () => { const g = new THREE.Group(); const m = make(); m.rotation.z = z; g.add(m); return g; };

export const MODELS: Record<string, () => THREE.Object3D> = {
  tee, sweatshirt, sweater, cap, borik, tymaq, helmet,
  boots: pair(boot), sneakers: pair(sneaker),
  belt: () => belt(true), shapan, armor, shield,
  saber: tilted(saber, -0.55),
  dombra: tilted(dombra, 0.5),
  medalgold: () => medalShelf("gold"),
  medalsilver: () => medalShelf("silver"),
  medalbronze: () => medalShelf("bronze"),
};

/** Бүркітке кигізілетін бөлшектер. Әрқайсысы өз өлшемінде, орнын бүркіт өзі шешеді. */
export const PARTS = { boot, sneaker, borik, tymaq, cap, helmet, shield, saber, dombra, belt: () => belt(false), medal };
