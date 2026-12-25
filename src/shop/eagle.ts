/**
 * Үш өлшемді бүркіт — HiSi тұмары. Көзін ашып-жұмады, қасы, тұмсығы мен қанаттары эмоцияға қарай қозғалады,
 * көзі тышқанның артынан қарайды. Дүкеннен алынған заттарды киеді: бас киімді басына, көйлек пен сырт киімді
 * денесіне, аяқ киімді аяғына, қалқан мен домбыраны сол қанатына, қылышты оң қанатына.
 */
import * as THREE from "three";
import { type Slot, itemOf } from "@/lib/shop";
import { V, arc, mesh, paint, smooth, tint, tube } from "./kit";
import { FABRICS, type Fabric, type MedalKind, PARTS, medalRibbon, pauldron } from "./models";

export type Look = "idle" | "proud" | "heart" | "like" | "laugh" | "sleep" | "sad" | "fire" | "cold" | "win" | "wink" | "wow" | "think" | "cry" | "angry" | "cool" | "dance" | "shy";
type Eyes = "normal" | "happy" | "heart" | "wow";

/* ───────────── Пішін ───────────── */

/** Дене профилі (айналу денесі): табаннан мойынға дейін. Киім де осы профильмен пішіледі. */
const TORSO = smooth([V(0.001, 0.26), V(0.22, 0.28), V(0.38, 0.36), V(0.48, 0.5), V(0.52, 0.66), V(0.51, 0.82), V(0.46, 0.98), V(0.38, 1.1), V(0.26, 1.2), V(0.001, 1.26)], 60);
const DEPTH = 0.94;

/** y биіктіктегі дененің радиусы. */
function torsoR(y: number) {
  for (let i = 1; i < TORSO.length; i++) {
    const a = TORSO[i - 1], b = TORSO[i];
    if (y <= b.y) return a.x + (b.x - a.x) * Math.max(0, Math.min(1, (y - a.y) / Math.max(1e-6, b.y - a.y)));
  }
  return 0.001;
}

/* ───────────── Қауырсын ───────────── */

/** Қабыршақтай қаланған қауырсын: түс картасы және бедері. extra — үстінен салынатын дақ (төс, бет). */
function plumage(o: { base: string; tip: string; root: string; cols: number; rows: number; w?: number; h?: number; extra?: (c: CanvasRenderingContext2D, w: number, h: number) => void }) {
  const w = o.w ?? 512, h = o.h ?? 512;
  const draw = (bump: boolean) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = bump ? "#7a7a7a" : o.base;
    c.fillRect(0, 0, w, h);
    const fw = w / o.cols, fh = h / o.rows;
    for (let r = -1; r <= o.rows; r++) for (let k = -1; k <= o.cols; k++) {
      const x = k * fw + (r % 2 ? fw / 2 : 0), y = r * fh;
      const g = c.createLinearGradient(0, y - fh * 0.3, 0, y + fh * 1.1);
      if (bump) { g.addColorStop(0, "#6a6a6a"); g.addColorStop(1, "#b4b4b4"); }
      else { g.addColorStop(0, o.root); g.addColorStop(0.55, o.base); g.addColorStop(1, o.tip); }
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(x + fw / 2, y + fh * 0.3, fw * 0.58, fh * 0.8, 0, 0, Math.PI);
      c.fill();
    }
    if (!bump) o.extra?.(c, w, h);
  };
  return { map: paint(w, h, draw(false)), bump: paint(w, h, draw(true), { color: false }) };
}

const feathers = (t: { map: THREE.Texture; bump: THREE.Texture }) => new THREE.MeshPhysicalMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 0.6, roughness: 0.78, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xb07a45) });
const glossy = (color: number, roughness = 0.35) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const painted = (roughness = 0.5) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness, clearcoat: 0.5, clearcoatRoughness: 0.3 });

/** Ұшы түйіскен қауырсын (айдар, құйрық, қанат саусағы): негізі y = 0-де, ұшы +y жақта. */
function plume(len: number, r: number, bend: number, base: number, tip: number, flat = 0.7) {
  const g = new THREE.ConeGeometry(r, len, 12, 10);
  g.translate(0, len / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / len;
    p.setX(i, p.getX(i) * flat);
    p.setZ(i, p.getZ(i) - t * t * bend);
  }
  g.computeVertexNormals();
  return tint(g, base, tip, "y", 1.3);
}

/** Тұмсық: негізі z = 0-де, ұшы +z жақта, ұшы төмен иілген. */
function beak(len: number, r: number, hook: number, flat: number) {
  const g = new THREE.ConeGeometry(r, len, 36, 18);
  g.translate(0, len / 2, 0);
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i);
    const z = p.getZ(i), t = z / len;
    if (y < 0) y *= flat;
    x *= 1.15 - 0.25 * t;
    y -= t * t * hook;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return tint(g, 0xf09a00, 0xffd23a, "y", 0.7);
}

/** Күннен қорғайтын көзілдіріктің әйнегі: үсті кең, асты сәл тар. */
function lensShape() {
  const s = new THREE.Shape();
  const w = 0.165, h = 0.105, r = 0.05;
  s.moveTo(-w + r, h);
  s.lineTo(w - r, h);
  s.quadraticCurveTo(w, h, w, h - r);
  s.lineTo(w * 0.9, -h + r);
  s.quadraticCurveTo(w * 0.86, -h, w * 0.86 - r, -h);
  s.lineTo(-w * 0.86 + r, -h);
  s.quadraticCurveTo(-w * 0.86, -h, -w * 0.9, -h + r);
  s.lineTo(-w, h - r);
  s.quadraticCurveTo(-w, h, -w + r, h);
  return s;
}

function heartShape(s: number) {
  const h = new THREE.Shape();
  h.moveTo(0, -0.1 * s);
  h.bezierCurveTo(-0.02 * s, -0.07 * s, -0.12 * s, -0.02 * s, -0.12 * s, 0.04 * s);
  h.bezierCurveTo(-0.12 * s, 0.1 * s, -0.04 * s, 0.12 * s, 0, 0.06 * s);
  h.bezierCurveTo(0.04 * s, 0.12 * s, 0.12 * s, 0.1 * s, 0.12 * s, 0.04 * s);
  h.bezierCurveTo(0.12 * s, -0.02 * s, 0.02 * s, -0.07 * s, 0, -0.1 * s);
  return h;
}

/** Еденге түсетін жұмсақ көлеңке. */
export function blob(w = 1.9, d = 1.1, a = 0.32) {
  const t = paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, `rgba(20,16,58,${a})`);
    g.addColorStop(1, "rgba(20,16,58,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const m = mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  return m;
}

/* ───────────── Эмоциялар ───────────── */

const REST = { lid: 1, brow: 0, jaw: 0.4, tilt: 0, nod: 0, wingL: 0, wingR: 0, flap: 0, bounce: 0, shiver: 0, cold: 0, lift: 0, blush: 0, reach: 0, sway: 0, rage: 0, tears: 0, shades: 0, wink: 0 };
type Pose = typeof REST;
const LOOKS: Record<Look, { pose: Partial<Pose>; eyes?: Eyes }> = {
  idle: { pose: {} },
  proud: { pose: { jaw: 0.4, nod: -0.12, tilt: 0.1, wingL: 0.12, wingR: 0.12 } },
  heart: { pose: { jaw: 0.55, tilt: 0.14, bounce: 0.04, wingL: 0.22, wingR: 0.22, blush: 0.6 }, eyes: "heart" },
  like: { pose: { jaw: 0.5, wingR: 1, tilt: -0.08 } },
  laugh: { pose: { jaw: 0.55, bounce: 0.06, flap: 0.3 }, eyes: "happy" },
  sleep: { pose: { lid: 0.05, jaw: 0.02, nod: 0.34, tilt: 0.12 } },
  sad: { pose: { lid: 0.6, brow: -0.45, jaw: 0, nod: 0.2, wingL: -0.06, wingR: -0.06 } },
  fire: { pose: { lid: 0.82, brow: 0.5, jaw: 0.75, wingL: 0.5, wingR: 0.5, shiver: 0.5 } },
  cold: { pose: { lid: 0.55, brow: -0.35, jaw: 0.05, shiver: 1, wingL: -0.08, wingR: -0.08, cold: 1 } },
  win: { pose: { jaw: 0.95, wingL: 1.05, wingR: 1.05, bounce: 0.16 }, eyes: "happy" },
  wink: { pose: { jaw: 0.55, tilt: -0.12, wingR: 0.55, wink: 1, blush: 0.3 } },
  wow: { pose: { jaw: 1, lift: 1, wingL: 0.5, wingR: 0.5, bounce: 0.05, nod: -0.06 }, eyes: "wow" },
  think: { pose: { jaw: 0.08, tilt: 0.2, nod: -0.1, reach: 1, brow: -0.15 } },
  cry: { pose: { lid: 0.5, brow: -0.55, jaw: 0.3, nod: 0.18, shiver: 0.15, wingL: -0.05, wingR: -0.05, tears: 1 } },
  angry: { pose: { lid: 0.62, brow: 0.9, jaw: 0.1, nod: 0.08, shiver: 0.4, wingL: 0.12, wingR: 0.12, rage: 1 } },
  cool: { pose: { jaw: 0.45, tilt: 0.12, nod: -0.1, wingL: 0.3, shades: 1 } },
  dance: { pose: { jaw: 0.7, sway: 1, bounce: 0.1, flap: 0.55, wingL: 0.7, wingR: 0.7 }, eyes: "happy" },
  shy: { pose: { jaw: 0.3, tilt: 0.26, nod: 0.16, wingL: -0.04, wingR: -0.04, blush: 1 }, eyes: "happy" },
};

export interface Eagle {
  root: THREE.Group;
  setLook(l: Look): void;
  setWear(ids: string[]): void;
  /** Көздің бағыты: −1…1 (x — оң жақ, y — төмен, экрандағыдай) */
  gaze(x: number, y: number): void;
  update(dt: number, t: number): void;
  dispose(): void;
}

/** calm — қозғалысты азайту баптауы қосулы: бүркіт тербелмейді, көзін жыпылықтатпайды. */
export function createEagle(calm = false): Eagle {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  /* Материалдар */
  const bodyTex = plumage({
    base: "#5e3317", root: "#4a270f", tip: "#74431f", cols: 38, rows: 28,
    extra: (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, w * 0.17);
      g.addColorStop(0, "rgba(170,105,50,.55)");
      g.addColorStop(1, "rgba(170,105,50,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    },
  });
  const headTex = plumage({
    base: "#68391a", root: "#4c2810", tip: "#8a5228", cols: 40, rows: 24,
    extra: (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h * 0.52, 8, w / 2, h * 0.52, w * 0.1);
      g.addColorStop(0, "rgba(150,92,44,.6)");
      g.addColorStop(1, "rgba(150,92,44,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      const top = c.createLinearGradient(0, 0, 0, h * 0.26);
      top.addColorStop(0, "rgba(236,170,40,.9)");
      top.addColorStop(1, "rgba(236,170,40,0)");
      c.fillStyle = top;
      c.fillRect(0, 0, w, h * 0.3);
    },
  });
  const wingTex = plumage({ base: "#55301a", root: "#3e2110", tip: "#7a4824", cols: 12, rows: 10, w: 256, h: 256 });
  const M = {
    body: feathers(bodyTex),
    head: feathers(headTex),
    wing: feathers(wingTex),
    lid: new THREE.MeshPhysicalMaterial({ color: 0x6a3a1a, roughness: 0.7, sheen: 0.3, sheenColor: new THREE.Color(0xb07a45) }),
    dark: new THREE.MeshPhysicalMaterial({ color: 0x2a1408, roughness: 0.6 }),
    brow: new THREE.MeshPhysicalMaterial({ color: 0x3c200d, roughness: 0.8 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 }),
    iris: painted(0.2),
    pupil: glossy(0x0d0603, 0.15),
    shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    beak: painted(0.32),
    mouth: new THREE.MeshStandardMaterial({ color: 0x7a1414, roughness: 0.6 }),
    tongue: glossy(0xff7b8a, 0.4),
    crest: painted(0.55),
    tipF: painted(0.7),
    foot: glossy(0xffb21e, 0.45),
    talon: glossy(0x3a2414, 0.3),
    heart: new THREE.MeshPhysicalMaterial({ color: 0xff2f55, roughness: 0.25, clearcoat: 1, emissive: 0x7a0018, emissiveIntensity: 0.35 }),
    blush: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, map: paint(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,92,128,.95)"); g.addColorStop(0.6, "rgba(255,92,128,.45)"); g.addColorStop(1, "rgba(255,92,128,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }) }),
    tear: new THREE.MeshPhysicalMaterial({ color: 0x8fd8ff, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.9, emissive: 0x1d6fb0, emissiveIntensity: 0.25 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x14103a, roughness: 0.3, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.25, specularIntensity: 0.4 }),
    frame: glossy(0xff6a1a, 0.3),
    glint: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }),
  };
  const fur = [M.body, M.head, M.wing, M.lid];

  /* Дене */
  const torsoGeo = new THREE.LatheGeometry(TORSO, 72, Math.PI);
  torsoGeo.scale(1, 1, DEPTH);
  const torso = mesh(torsoGeo, M.body);
  body.add(torso);

  // Құйрық
  const tail = new THREE.Group();
  tail.position.set(0, 0.44, -0.36);
  for (let i = -2; i <= 2; i++) {
    const f = mesh(plume(0.42, 0.09, -0.05, 0x5c3016, 0xf3e6cf, 0.9), M.tipF);
    f.scale.set(1, 1, 0.35);
    f.rotation.set(-2.2, 0, i * 0.28);
    tail.add(f);
  }
  body.add(tail);

  // Аяқтар
  const legs = [1, -1].map((side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.19, 0, 0.05);
    const thigh = mesh(new THREE.SphereGeometry(1, 32, 20), M.body);
    thigh.scale.set(0.17, 0.2, 0.17);
    thigh.position.y = 0.33;
    const toes = new THREE.Group();
    const shin = mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.22, 16), M.foot);
    shin.position.y = 0.13;
    toes.add(shin);
    for (const a of [-0.55, 0, 0.55, Math.PI]) {
      const t = new THREE.Group();
      t.rotation.y = a + side * 0.12;
      const back = a === Math.PI;
      const toe = mesh(new THREE.CapsuleGeometry(0.045, back ? 0.07 : 0.13, 6, 12), M.foot);
      toe.rotation.x = Math.PI / 2;
      toe.position.set(0, 0.045, back ? 0.07 : 0.1);
      const claw = mesh(new THREE.ConeGeometry(0.03, 0.09, 12), M.talon);
      claw.rotation.x = Math.PI / 2 + 0.7;
      claw.position.set(0, 0.03, back ? 0.15 : 0.22);
      t.add(toe, claw);
      toes.add(t);
    }
    g.add(thigh, toes);
    body.add(g);
    return { g, toes };
  });

  /* Қанаттар: x > 0 — сол қанаты (көрерменге оң жақта), x < 0 — оң қанаты */
  const wings = [1, -1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.45, 1.02, 0.03);
    const arm = new THREE.Group();
    pivot.add(arm);
    const paddle = mesh(new THREE.SphereGeometry(1, 40, 28), M.wing);
    paddle.scale.set(0.12, 0.4, 0.22);
    paddle.position.set(side * 0.03, -0.33, 0.02);
    arm.add(paddle);
    const fingers = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const f = mesh(plume(0.2, 0.06, 0.02, 0x5c3016, 0x9a5c32, 0.85), M.tipF);
      f.rotation.set(Math.PI - 0.2 + i * 0.16, 0, side * 0.08);
      f.position.set(side * 0.03, -0.62, -0.1 + i * 0.07);
      fingers.add(f);
    }
    arm.add(fingers);
    const hand = new THREE.Group();
    hand.position.set(side * 0.03, -0.64, 0.06);
    arm.add(hand);
    body.add(pivot);
    return { side, pivot, arm, hand };
  });

  /* Бас: мойынның үстінде айналады, бас сүйегінің ортасы — skull */
  const head = new THREE.Group();
  head.position.set(0, 1.2, 0.03);
  body.add(head);
  const skull = new THREE.Group();
  skull.position.y = 0.4;
  head.add(skull);
  const skullGeo = new THREE.SphereGeometry(0.56, 72, 48);
  skullGeo.rotateY(-Math.PI / 2);
  skullGeo.scale(1, 0.94, 0.96);
  skull.add(mesh(skullGeo, M.head));

  // Айдар: алтын түсті, артқа қайырылған қауырсындар
  const crest = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  // [x, y, z на черепе, длина, толщина]: пряди растут со лба и макушки и ложатся назад
  for (const [x, y, z, len, r] of [[0, 0.93, 0.36, 0.5, 0.11], [0.2, 0.9, 0.3, 0.46, 0.1], [-0.2, 0.9, 0.3, 0.46, 0.1], [0.08, 0.99, 0.05, 0.6, 0.12], [-0.1, 0.99, 0.02, 0.58, 0.12], [0.36, 0.86, 0.05, 0.5, 0.1], [-0.36, 0.86, 0.05, 0.5, 0.1], [0.2, 0.9, -0.3, 0.55, 0.11], [-0.2, 0.9, -0.3, 0.55, 0.11], [0.5, 0.7, -0.2, 0.42, 0.09], [-0.5, 0.7, -0.2, 0.42, 0.09], [0, 0.8, -0.6, 0.5, 0.1], [0.62, 0.45, -0.35, 0.34, 0.08], [-0.62, 0.45, -0.35, 0.34, 0.08]]) {
    const d = new THREE.Vector3(x, y, z).normalize();
    const f = mesh(plume(len, r, 0.28, 0xe58a0c, 0xffe27a, 0.6), M.crest);
    f.position.copy(d).multiplyScalar(0.5);
    f.quaternion.setFromUnitVectors(up, d.clone().multiplyScalar(0.7).add(new THREE.Vector3(0, 0.35, -0.9)).normalize());
    crest.add(f);
  }
  skull.add(crest);

  // Көздер
  const heartGeo = new THREE.ExtrudeGeometry(heartShape(1.15), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.018, bevelSegments: 5, curveSegments: 18 });
  heartGeo.translate(0, 0, -0.03);
  const irisGeo = tint(new THREE.SphereGeometry(0.1665, 40, 14, 0, Math.PI * 2, 0, 0.68), 0x3a1a06, 0xa8682c, "y", 1.6);
  irisGeo.rotateX(Math.PI / 2);
  const eyes = [1, -1].map((side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.205, 0.08, 0.43);
    g.rotation.set(-0.05, side * 0.22, 0);
    const white = mesh(new THREE.SphereGeometry(0.165, 40, 28), M.white);
    const look = new THREE.Group();
    const iris = mesh(irisGeo, M.iris);
    const pupil = mesh(new THREE.SphereGeometry(0.1672, 32, 8, 0, Math.PI * 2, 0, 0.3), M.pupil);
    pupil.rotation.x = Math.PI / 2;
    // Таңғалғанда қарашық кішірейеді
    const dot = mesh(new THREE.SphereGeometry(0.1674, 24, 6, 0, Math.PI * 2, 0, 0.15), M.pupil);
    dot.rotation.x = Math.PI / 2;
    dot.visible = false;
    look.add(iris, pupil, dot);
    const s1 = mesh(new THREE.SphereGeometry(0.036, 16, 12), M.shine);
    s1.position.set(0.055, 0.065, 0.148);
    const s2 = mesh(new THREE.SphereGeometry(0.017, 12, 8), M.shine);
    s2.position.set(-0.04, -0.055, 0.158);
    const lid = new THREE.Group();
    lid.add(mesh(new THREE.SphereGeometry(0.176, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.lid));
    const lash = mesh(new THREE.TorusGeometry(0.176, 0.017, 8, 56), M.dark);
    lash.rotation.x = Math.PI / 2;
    lid.add(lash);
    const arch = tube(Array.from({ length: 13 }, (_, i) => { const a = i / 6 - 1; return new THREE.Vector3(a * 0.12, -0.02 + (1 - a * a) * 0.075, 0.172 - a * a * 0.035); }), 0.018, M.dark);
    const heart = mesh(heartGeo, M.heart);
    heart.position.z = 0.165;
    g.add(white, look, s1, s2, lid, arch, heart);
    skull.add(g);
    const brow = mesh(new THREE.SphereGeometry(1, 24, 12), M.brow);
    brow.scale.set(0.14, 0.042, 0.07);
    brow.position.set(side * 0.21, 0.3, 0.45);
    brow.rotation.y = side * 0.35;
    skull.add(brow);
    return { side, look, lid, arch, heart, shine: [s1, s2], brow, pupil, dot };
  });

  // Ұялғанда не жақсы көргенде ұрт қызарады
  const cheeks = [1, -1].map((side) => {
    const n = new THREE.Vector3(side * 0.33, -0.1, 0.47).normalize();
    const c = mesh(new THREE.PlaneGeometry(0.22, 0.13), M.blush);
    c.position.copy(n).multiplyScalar(0.575);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    c.visible = false;
    skull.add(c);
    return c;
  });

  // Көз жасы: әр көзден екі тамшы ағады
  const tearGeo = new THREE.SphereGeometry(1, 16, 12);
  tearGeo.translate(0, -0.35, 0);
  const tears = [1, -1].flatMap((side) => [0, 1].map((i) => {
    const d = mesh(tearGeo, M.tear);
    d.scale.set(0.034, 0.05, 0.03);
    d.visible = false;
    skull.add(d);
    return { d, side, i };
  }));
  const faceZ = (x: number, y: number) => 0.96 * Math.sqrt(Math.max(0, 0.56 * 0.56 - x * x - (y / 0.94) ** 2));

  // Күннен қорғайтын көзілдірік: HiSi қызғылт сары жақтауымен, маңдайдан сырғып түседі
  const shades = new THREE.Group();
  const lensGeo = new THREE.ExtrudeGeometry(lensShape(), { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 4, curveSegments: 12 });
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    g.position.set(side * 0.205, 0.07, 0.6);
    g.rotation.set(-0.05, side * 0.22, 0);
    g.add(mesh(lensGeo, M.lens));
    const glint = mesh(new THREE.PlaneGeometry(0.035, 0.2), M.glint);
    glint.position.set(-0.05, 0.01, 0.036);
    glint.rotation.z = -0.65;
    g.add(glint);
    shades.add(g);
  }
  shades.add(tube(Array.from({ length: 17 }, (_, i) => { const x = (i / 8 - 1) * 0.4; return new THREE.Vector3(x, 0.165 + (x * x < 0.0049 ? 0.012 : 0), faceZ(x, 0.165) + 0.1 - x * x * 0.25); }), 0.016, M.frame));
  for (const side of [1, -1]) shades.add(tube([new THREE.Vector3(side * 0.4, 0.165, faceZ(0.4, 0.165) + 0.06), new THREE.Vector3(side * 0.5, 0.16, 0.12), new THREE.Vector3(side * 0.53, 0.14, -0.08)], 0.014, M.frame));
  shades.visible = false;
  skull.add(shades);

  // Тұмсық пен ауыз
  const upper = mesh(beak(0.32, 0.2, 0.2, 0.32), M.beak);
  upper.position.set(0, -0.03, 0.44);
  skull.add(upper);
  const mouth = mesh(new THREE.SphereGeometry(1, 24, 16), M.mouth);
  mouth.scale.set(0.13, 0.06, 0.13);
  mouth.position.set(0, -0.11, 0.5);
  skull.add(mouth);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.1, 0.42);
  const lower = mesh(beak(0.24, 0.15, 0.02, 1), M.beak);
  lower.scale.set(1, 0.5, 1);
  jaw.add(lower);
  const tongue = mesh(new THREE.SphereGeometry(1, 20, 12), M.tongue);
  tongue.scale.set(0.075, 0.026, 0.1);
  tongue.position.set(0, 0.02, 0.11);
  jaw.add(tongue);
  skull.add(jaw);

  /* Киім */
  let dressed: THREE.Object3D[] = [];
  let slots: Partial<Record<Slot, string>> = {};

  function garment(f: Fabric, kind: "top" | "coat" | "armor") {
    const off = kind === "top" ? 0.03 : kind === "coat" ? 0.07 : 0.06;
    const y0 = kind === "top" ? 0.44 : kind === "coat" ? 0.12 : 0.36;
    const y1 = 1.18;
    const flare = (y: number) => (kind === "coat" ? Math.max(0, 0.52 + (0.72 - y) * 0.3) : 0);
    const r = (y: number) => Math.max(torsoR(y) + off, flare(y));
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 30; i++) { const y = y0 + ((y1 - y0) * i) / 30; pts.push(V(r(y), y)); }
    pts.push(V(0.24 + off * 0.5, y1 + 0.03));
    const gap = kind === "coat" ? 0.42 : 0;
    const geo = new THREE.LatheGeometry(pts, 80, gap ? gap / 2 : Math.PI, Math.PI * 2 - gap);
    geo.scale(1, 1, DEPTH);
    const g = new THREE.Group();
    g.add(mesh(geo, f.body));
    if (f.lining) g.add(mesh(geo, f.lining));
    const ring = (y: number, rr: number, w: number) => { const m = tube(arc(rr, y, gap / 2, Math.PI * 2 - gap / 2), w, f.rib, !gap); m.scale.z = DEPTH; g.add(m); };
    ring(y0, r(y0), kind === "top" ? 0.035 : 0.03);
    ring(y1 + 0.02, 0.25 + off * 0.5, 0.04);
    if (gap) for (const phi of [gap / 2, -gap / 2]) { const m = tube(pts.slice(0, -1).map((p) => new THREE.Vector3(p.x * Math.sin(phi), p.y, p.x * Math.cos(phi))), 0.03, f.rib); m.scale.z = DEPTH; g.add(m); }
    body.add(g);
    dressed.push(g);
    // Жеңдер қанатпен бірге қозғалады
    for (const w of wings) {
      if (kind === "armor") {
        const pad = pauldron(w.side, 0.19, [w.side * 0.05, 0.02, 0.02]);
        w.arm.add(pad);
        dressed.push(pad);
        continue;
      }
      const len = f.sleeve;
      const s = new THREE.Group();
      const geo2 = new THREE.CylinderGeometry(kind === "coat" ? 0.12 : 0.105, kind === "coat" ? 0.17 : 0.14, len, 36, 1, true);
      geo2.translate(0, -len / 2, 0);
      s.add(mesh(geo2, f.arm ?? f.body));
      if (f.lining) s.add(mesh(geo2, f.lining));
      const cuff = mesh(new THREE.TorusGeometry(kind === "coat" ? 0.17 : 0.14, kind === "coat" ? 0.025 : 0.03, 10, 40), f.rib);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -len;
      s.add(cuff);
      s.scale.set(1, 1, 1.72);
      s.position.set(w.side * 0.03, 0.03, 0.02);
      w.arm.add(s);
      dressed.push(s);
    }
  }

  function put(parent: THREE.Object3D, o: THREE.Object3D, s: number, at: [number, number, number], rot: [number, number, number] = [0, 0, 0]) {
    o.scale.multiplyScalar(s);
    o.position.set(...at);
    o.rotation.set(...rot);
    parent.add(o);
    dressed.push(o);
    return o;
  }

  function setWear(ids: string[]) {
    for (const o of dressed) { o.removeFromParent(); dispose(o); }
    dressed = [];
    slots = {};
    for (const id of ids) { const it = itemOf(id); if (it) slots[it.slot] = id; }
    const head0 = slots.head, top = slots.top, outer = slots.outer;
    crest.visible = !head0;
    if (head0 === "borik") put(skull, PARTS.borik(), 0.8, [0, 0.22, -0.02], [-0.12, 0, 0]);
    if (head0 === "tymaq") put(skull, PARTS.tymaq(), 0.8, [0, 0.21, -0.03], [-0.1, 0, 0]);
    if (head0 === "cap") put(skull, PARTS.cap(), 0.88, [0, 0.2, -0.02], [-0.2, 0, 0]);
    if (head0 === "helmet") {
      const h = PARTS.helmet();
      h.getObjectByName("nose")?.removeFromParent();
      put(skull, h, 0.8, [0, 0.2, -0.03], [-0.1, 0, 0]);
    }
    if (top) garment(FABRICS[top](), "top");
    if (outer === "shapan") garment(FABRICS.shapan(), "coat");
    if (outer === "armor") garment(FABRICS.armor(), "armor");
    if (slots.waist) {
      const rr = torsoR(0.52) + (outer === "armor" ? 0.07 : outer ? 0.08 : top ? 0.04 : 0.015);
      const b = put(body, PARTS.belt(), rr / 0.9, [0, 0.52, 0]);
      b.scale.z *= DEPTH;
    }
    if (slots.neck) {
      // Олимпиада медалі: таспа мойынды айналып, медаль омырауда ілулі тұрады
      const off = outer === "armor" ? 0.085 : outer ? 0.095 : top ? 0.055 : 0.03;
      const yAt = (a: number) => 1.13 - 0.21 * (1 - Math.abs(a) / Math.PI) ** 2;
      const loop = Array.from({ length: 48 }, (_, i) => {
        const a = -Math.PI + (i / 48) * Math.PI * 2;
        const front = (1 - Math.abs(a) / Math.PI) ** 2;
        const y = yAt(a), r = torsoR(y) + off + 0.05 * front;
        return new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a) * DEPTH);
      });
      const rib = medalRibbon(loop);
      body.add(rib);
      dressed.push(rib);
      const kind: MedalKind = slots.neck === "medalgold" ? "gold" : slots.neck === "medalsilver" ? "silver" : "bronze";
      const y = 0.8;
      put(body, PARTS.medal(kind), 0.2, [0, y, (torsoR(y) + off) * DEPTH + 0.03], [-0.06, 0, 0]);
    }
    const feet = slots.feet;
    for (const l of legs) {
      l.toes.visible = !feet;
      if (feet === "boots") put(l.g, PARTS.boot(), 0.2, [0, 0, -0.03]);
      if (feet === "sneakers") put(l.g, PARTS.sneaker(), 0.3, [0, 0, 0.03]);
    }
    const [left, right] = wings;
    if (slots.left === "shield") put(left.arm, PARTS.shield(), 0.31, [0.13, -0.4, 0.06], [0, Math.PI / 2 - 0.5, 0]);
    if (slots.left === "dombra") put(body, PARTS.dombra(), 0.5, [0.1, 0.72, 0.52], [-0.12, 0.25, 0.85]);
    if (slots.right === "saber") {
      const s = new THREE.Group();
      const sab = PARTS.saber();
      sab.position.y = 0.2;
      s.add(sab);
      put(right.hand, s, 0.5, [0, 0, 0], [0.95, 0, 0.25]);
    }
  }

  /* Қозғалыс */
  const cur: Pose = { ...REST };
  let tgt: Pose = { ...REST };
  let eyeMode: Eyes = "normal";
  let look: Look = "idle";
  const gz = { x: 0, y: 0, cx: 0, cy: 0 };
  let blinkT = -1, nextBlink = 1.5 + Math.random() * 2, twice = false;
  const baseCol = new THREE.Color(1, 1, 1), iceCol = new THREE.Color(0.62, 0.84, 1.15), rageCol = new THREE.Color(1.35, 0.6, 0.52), mix = new THREE.Color();

  function setLook(l: Look) {
    look = l;
    tgt = { ...REST, ...LOOKS[l].pose };
    eyeMode = LOOKS[l].eyes ?? "normal";
  }

  function update(dt: number, t: number) {
    const k = 1 - Math.exp(-dt * 9);
    for (const key of Object.keys(cur) as (keyof Pose)[]) cur[key] += (tgt[key] - cur[key]) * k;
    gz.cx += (gz.x - gz.cx) * (1 - Math.exp(-dt * 6));
    gz.cy += (gz.y - gz.cy) * (1 - Math.exp(-dt * 6));

    // Көз ашып-жұму: 2–6 секунд сайын, кейде екі рет қатар
    const m = calm ? 0 : 1;
    if (!calm) nextBlink -= dt;
    if (nextBlink < 0 && blinkT < 0) { blinkT = 0; twice = Math.random() < 0.25; nextBlink = 2.2 + Math.random() * 3.6; }
    let bl = 1;
    if (blinkT >= 0) {
      blinkT += dt;
      const p = blinkT / 0.17;
      bl = 1 - Math.sin(Math.min(1, p) * Math.PI);
      if (p >= 1) { if (twice) { twice = false; blinkT = 0; } else blinkT = -1; }
    }
    const wide = eyeMode === "wow";
    const open = eyeMode === "happy" ? 0 : eyeMode === "heart" || wide ? 1 : cur.lid * bl;
    const thinking = look === "think";
    const free = look !== "sleep" && !thinking && (eyeMode === "normal" || wide);
    for (const e of eyes) {
      // Көз қысқанда бір көзі күлімдеп жабылады
      const winked = e.side < 0 && cur.wink > 0.5;
      const o = winked ? 0 : open;
      e.lid.rotation.x = THREE.MathUtils.lerp(1.72, -0.95, o);
      e.arch.visible = eyeMode === "happy" || winked;
      e.heart.visible = eyeMode === "heart";
      e.heart.scale.setScalar(1 + Math.sin(t * 9) * 0.08 * m);
      e.look.visible = eyeMode !== "heart";
      e.pupil.visible = !wide;
      e.dot.visible = wide;
      for (const s of e.shine) s.visible = (eyeMode === "normal" || wide) && o > 0.35;
      if (thinking) e.look.rotation.set(-0.32, -0.36, 0);
      else e.look.rotation.set(free ? gz.cy * 0.28 : 0, free ? gz.cx * 0.4 : 0, 0);
      e.brow.rotation.z = e.side * (cur.brow - 0.12) + (thinking && e.side < 0 ? 0.25 : 0);
      e.brow.position.y = 0.3 + (cur.brow < 0 ? -cur.brow * 0.04 : -cur.brow * 0.03) + cur.lift * 0.085;
    }
    for (const c of cheeks) c.visible = cur.blush > 0.02;
    (M.blush as THREE.MeshBasicMaterial).opacity = Math.min(1, cur.blush) * (0.8 + Math.sin(t * 3) * 0.1 * m);
    // Көз жасы бетпен төмен ағады
    for (const x of tears) {
      x.d.visible = cur.tears > 0.3;
      if (!x.d.visible) continue;
      const p = calm ? 0.35 + x.i * 0.3 : (t * 0.9 + x.i * 0.5 + (x.side > 0 ? 0.27 : 0)) % 1;
      const px = x.side * (0.24 + p * 0.06), py = -0.06 - p * 0.36;
      x.d.position.set(px, py, faceZ(px, py) + 0.025);
      const k2 = (1 - p * 0.45) * Math.min(1, cur.tears);
      x.d.scale.set(0.034 * k2, 0.05 * k2, 0.03 * k2);
    }
    shades.visible = cur.shades > 0.02;
    shades.position.y = (1 - Math.min(1, cur.shades)) * 0.55;
    jaw.rotation.x = 0.04 + cur.jaw * 0.42 + (look === "laugh" ? Math.abs(Math.sin(t * 15)) * 0.28 * m : 0) + (look === "cry" ? Math.sin(t * 22) * 0.05 * m : 0) + Math.abs(Math.sin(t * 6.5)) * 0.14 * cur.sway * m;
    head.rotation.set(
      cur.nod + (look === "sleep" ? Math.sin(t * 1.4) * 0.04 * m : 0) + Math.sin(t * 13) * 0.05 * cur.sway * m,
      (free ? gz.cx * 0.28 : 0) + (thinking ? -0.16 : 0) + Math.sin(t * 0.7) * 0.05 * m,
      cur.tilt + Math.sin(t * 1.3) * 0.03 * m + Math.sin(t * 6.5 + 1) * 0.14 * cur.sway * m,
    );
    body.position.y = Math.abs(Math.sin(t * 8.5)) * cur.bounce * m;
    torso.scale.set(1 + Math.sin(t * 2.4) * 0.008 * m, 1 + Math.sin(t * 2.4) * 0.012 * m, 1);
    root.position.x = Math.sin(t * 57) * 0.008 * cur.shiver * m + Math.sin(t * 3.25) * 0.07 * cur.sway * m;
    root.rotation.z = Math.sin(t * 6.5) * 0.09 * cur.sway * m;
    const holding = slots.left === "dombra";
    for (const w of wings) {
      const raise = w.side > 0 ? cur.wingL : cur.wingR;
      // Ойланғанда оң қанатын иегіне тірейді
      const reach = w.side < 0 ? cur.reach : 0;
      const f = cur.flap * Math.sin(t * 15 + (w.side > 0 ? 0 : 1.2)) * m;
      if (holding && raise < 0.3 && reach < 0.3) {
        const strum = w.side < 0 && look === "idle" ? Math.sin(t * 11) * 0.12 * m : 0;
        w.pivot.rotation.set(w.side > 0 ? -0.95 : -0.55 + strum, 0, w.side * (w.side > 0 ? -0.05 : 0.08));
      } else {
        w.pivot.rotation.set(-raise * 0.35 + (slots.right && w.side < 0 ? -0.2 : 0) - reach * 2.05, 0, w.side * (0.13 + raise * 2.1 + f * 0.5 - reach * 0.62));
      }
    }
    // Мұзда тоңғанда қауырсын көгілдір тартады, ашуланғанда қызарады
    mix.lerpColors(baseCol, iceCol, cur.cold * 0.55).lerp(rageCol, cur.rage * 0.42);
    for (const m of fur) (m as THREE.MeshPhysicalMaterial).color.copy(mix);
  }

  setLook("idle");
  return {
    root,
    setLook,
    setWear,
    gaze(x, y) { gz.x = Math.max(-1, Math.min(1, x)); gz.y = Math.max(-1, Math.min(1, y)); },
    update,
    dispose() { dispose(root); },
  };
}

/** Геометрия, материал және текстураны жадтан босатады. */
export function dispose(o: THREE.Object3D) {
  const seen = new Set<unknown>();
  o.traverse((x) => {
    if (!(x instanceof THREE.Mesh || x instanceof THREE.Points)) return;
    if (!seen.has(x.geometry)) { seen.add(x.geometry); x.geometry.dispose(); }
    for (const m of [x.material].flat() as THREE.MeshPhysicalMaterial[]) {
      if (seen.has(m)) continue;
      seen.add(m);
      for (const t of [m.map, m.bumpMap, m.metalnessMap, m.alphaMap]) if (t && !seen.has(t)) { seen.add(t); t.dispose(); }
      m.dispose();
    }
  });
}
