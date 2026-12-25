/**
 * Олимпиада сахнасы (three.js, тек олимпиада беттерінде жүктеледі).
 * hero — алтын, күміс, қола медаль таспасынан ілініп, баяу тербеледі, айналасында алтын ұшқын ұшады;
 *        тінтуірдің артынан сәл бұрылады.
 * drop — бір медаль жоғарыдан түсіп, айналып барып орнына тұрады (нәтиже ашылғанда).
 * still («азырақ қозғалыс» баптауы) — бір кадр, қимылсыз.
 */
import * as THREE from "three";
import { dispose } from "@/shop/eagle";
import { MODELS } from "@/shop/models";
import { renderer, scene } from "@/shop/stage";

export { ready } from "@/shop/kit";

export type MedalKind = "gold" | "silver" | "bronze";
const ID: Record<MedalKind, string> = { gold: "medalgold", silver: "medalsilver", bronze: "medalbronze" };

/** Таспасының жоғарғы ұшынан ілінген медаль: pivot сол нүктеде, сондықтан маятниктей тербеледі. */
function hang(kind: MedalKind, height: number) {
  const model = MODELS[ID[kind]]();
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  model.position.set(-c.x, -box.max.y, -c.z);
  const spin = new THREE.Group();
  spin.add(model);
  const pivot = new THREE.Group();
  pivot.add(spin);
  pivot.scale.setScalar(height / size.y);
  return { pivot, spin };
}

/** Жұмсақ жарқыраған нүкте: ұшқынның суреті */
function spark() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,248,214,1)");
  r.addColorStop(0.25, "rgba(255,214,90,0.85)");
  r.addColorStop(1, "rgba(255,190,40,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMedals(host: HTMLElement, o: { mode: "hero" | "drop"; kind?: MedalKind; still: boolean }) {
  const { r, env } = renderer();
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const el = r.domElement;
  el.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none";
  el.setAttribute("aria-hidden", "true");
  host.appendChild(el);
  const s = scene(env);
  s.environmentIntensity = 1.05;
  const warm = new THREE.PointLight(0xffd27a, 6, 9, 1.6);
  warm.position.set(1.6, 1.2, 2.4);
  s.add(warm);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const root = new THREE.Group();
  s.add(root);

  type Hung = { pivot: THREE.Group; spin: THREE.Group; phase: number; x: number; y: number };
  const hung: Hung[] = [];
  if (o.mode === "hero") {
    const set: [MedalKind, number, number, number][] = [["silver", -1, 1.02, 1.9], ["gold", 0, 1.42, 2.3], ["bronze", 1, 0.92, 1.8]];
    set.forEach(([kind, x, y, h], i) => { const m = hang(kind, h); root.add(m.pivot); hung.push({ ...m, phase: i * 2.1, x, y }); });
  } else {
    const m = hang(o.kind ?? "gold", 2.3);
    root.add(m.pivot);
    hung.push({ ...m, phase: 0, x: 0, y: 1.15 });
  }

  // Алтын ұшқындар: баяу көтеріліп, жоғарыдан шыққанда төменнен қайта шығады
  const N = o.mode === "hero" ? 70 : 40;
  const pos = new Float32Array(N * 3);
  const speed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 6;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 4;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 2.4 - 0.4;
    speed[i] = 0.12 + Math.random() * 0.3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const tex = spark();
  const dots = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.11, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe08a }));
  s.add(dots);

  // Тар экранда медальдар бір-біріне жақындайды
  let spread = 1.5;
  const fit = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    r.setSize(w, h, false);
    cam.aspect = w / h;
    const dist = o.mode === "hero" ? 7 : 5.8;
    cam.position.set(0, 0.15, dist);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    const half = dist * Math.tan(THREE.MathUtils.degToRad(15)) * cam.aspect;
    spread = Math.min(1.5, Math.max(0.95, half * 0.62));
    if (still) draw(0, 30);
  };

  // Түсу: серіппе заңымен (жоғарыдан түсіп, сәл серпіліп тоқтайды). Сахна көрінген сәттен басталады:
  // life тек көрініп тұрғанда өседі, сондықтан төменде тұрған медаль оқушы айналдырып жеткенде түседі.
  let y = o.mode === "drop" ? 4.2 : 0, vy = 0, life = 0;
  let px = 0, py = 0, tx = 0, ty = 0;
  const still = o.still;
  function draw(dt: number, t: number) {
    life += dt;
    if (o.mode === "drop" && !still) {
      const a = -70 * y - 13 * vy;
      vy += a * dt;
      y += vy * dt;
    } else if (o.mode === "drop") y = 0;
    px += (tx - px) * Math.min(1, dt * 3);
    py += (ty - py) * Math.min(1, dt * 3);
    root.rotation.y = px * 0.28;
    root.rotation.x = py * 0.1;
    for (const m of hung) {
      m.pivot.position.set(m.x * spread, m.y + (o.mode === "drop" ? y : Math.sin(t * 0.9 + m.phase) * 0.04), 0);
      m.pivot.rotation.z = Math.sin(t * 1.25 + m.phase) * (o.mode === "drop" ? 0.05 : 0.07);
      // Түскенде екі рет айналады, кейін жарқырап бұрылып тұрады
      const turn = o.mode === "drop" && !still ? Math.PI * 4 * Math.exp(-life * 1.5) : 0;
      m.spin.rotation.y = turn + Math.sin(t * 0.55 + m.phase) * 0.42 - (o.mode === "hero" ? m.x * 0.25 : 0.2);
    }
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < N; i++) {
      let v = p.getY(i) + speed[i] * dt;
      if (v > 2.1) v = -2.1;
      p.setY(i, v);
      p.setX(i, p.getX(i) + Math.sin(t * 0.8 + i) * 0.002);
    }
    p.needsUpdate = true;
    (dots.material as THREE.PointsMaterial).opacity = 0.65 + Math.sin(t * 2) * 0.2;
    r.render(s, cam);
  }

  const ro = new ResizeObserver(fit);
  ro.observe(host);
  fit();
  const look = (e: PointerEvent) => { tx = (e.clientX / window.innerWidth) * 2 - 1; ty = (e.clientY / window.innerHeight) * 2 - 1; };
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (fine && !still) window.addEventListener("pointermove", look, { passive: true });

  let seen = true;
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
  io.observe(host);
  let raf = 0;
  if (still) draw(0, 30);
  else {
    const t0 = performance.now();
    let last = t0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || !seen) { last = now; return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      draw(dt, (now - t0) / 1000);
    };
    raf = requestAnimationFrame(frame);
  }

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    window.removeEventListener("pointermove", look);
    dispose(root);
    geo.dispose();
    (dots.material as THREE.Material).dispose();
    tex.dispose();
    env.dispose();
    r.dispose();
    el.remove();
  };
}
