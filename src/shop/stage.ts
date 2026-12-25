/**
 * Дүкен сахнасы. Сөрелердегі барлық карточканы бір WebGL рендерер салады (контекст саны шектеулі),
 * әр карточка өз 2D канвасына көшірмесін алады. Затты ашқанда бөлек көрермен қосылады: оны тышқанмен
 * не саусақпен кез келген жаққа бұруға және жақындатуға болады. «Бүркітім» — киімді бүркітке кигізетін сахна.
 * Модуль тек дүкен бетінде жүктеледі.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { type Look, blob, createEagle, dispose } from "./eagle";
import { GOLD, mesh, metal } from "./kit";
import { MODELS } from "./models";

export { ready } from "./kit";

export function renderer(canvas?: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  r.outputColorSpace = THREE.SRGBColorSpace;
  // Khronos PBR Neutral: бренд түстері (қызғылт сары футболка т.б.) ағармай, өз түсінде көрінеді
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 0.95;
  r.setClearColor(0x000000, 0);
  const pmrem = new THREE.PMREMGenerator(r);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  return { r, env };
}

export function scene(env: THREE.Texture) {
  const s = new THREE.Scene();
  s.environment = env;
  s.environmentIntensity = 0.85;
  const key = new THREE.DirectionalLight(0xfff1e0, 2.3);
  key.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight(0xc7d6ff, 1.7);
  rim.position.set(4, 2.5, -5);
  s.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x2a1a4a, 0.45));
  return s;
}

function camera(aspect = 1) {
  const c = new THREE.PerspectiveCamera(30, aspect, 0.1, 50);
  c.position.set(0, 0.7, 5.6);
  c.lookAt(0, 0, 0);
  return c;
}

/** Затты ортаға қойып, айналғанда кадрдан шықпайтын өлшемге келтіреді. */
function build(id: string) {
  const model = (MODELS[id] ?? MODELS.tee)();
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  model.position.sub(box.getCenter(new THREE.Vector3()));
  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.scale.setScalar(1.3 / Math.max(Math.hypot(size.x, size.z) / 2, size.y / 2));
  return pivot;
}

export interface Shelf { add(canvas: HTMLCanvasElement, id: string, turn?: number): void; remove(canvas: HTMLCanvasElement): void; dispose(): void }

const SIZE = 420;

/** Сөре: карточкалардағы заттар баяу айналып тұрады, саусақпен көлденең сүйресе, бұрылады. */
export function createShelf(still: boolean): Shelf {
  const { r, env } = renderer();
  r.setPixelRatio(1);
  r.setSize(SIZE, SIZE, false);
  const s = scene(env);
  const cam = camera();
  type Slot = { pivot: THREE.Group; angle: number; ctx: CanvasRenderingContext2D; visible: boolean; drag: boolean; dirty: boolean; off: () => void };
  const slots = new Map<HTMLCanvasElement, Slot>();
  const io = new IntersectionObserver((list) => { for (const e of list) { const x = slots.get(e.target as HTMLCanvasElement); if (x) { x.visible = e.isIntersecting; x.dirty = true; } } }, { rootMargin: "120px" });
  let raf = 0;
  let last = 0;
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden || t - last < 30) return;
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    for (const x of slots.values()) {
      if (!x.visible) continue;
      if (!still && !x.drag) { x.angle += dt * 0.55; x.dirty = true; }
      if (!x.dirty) continue;
      x.dirty = false;
      x.pivot.rotation.y = x.angle;
      s.add(x.pivot);
      r.render(s, cam);
      s.remove(x.pivot);
      x.ctx.clearRect(0, 0, SIZE, SIZE);
      x.ctx.drawImage(r.domElement, 0, 0);
    }
  };
  raf = requestAnimationFrame(frame);
  return {
    add(canvas, id, turn = -0.5) {
      if (slots.has(canvas)) return;
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const x: Slot = { pivot: build(id), angle: turn, ctx, visible: false, drag: false, dirty: true, off: () => {} };
      // Көлденең сүйреу затты бұрады, тік сүйреу бетті айналдырады (touch-action: pan-y)
      let from = 0, a0 = 0;
      const down = (e: PointerEvent) => { x.drag = true; from = e.clientX; a0 = x.angle; canvas.dataset.dragged = ""; canvas.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => { if (!x.drag) return; const dx = e.clientX - from; if (Math.abs(dx) > 6) canvas.dataset.dragged = "1"; x.angle = a0 + dx * 0.014; x.dirty = true; };
      const up = () => { x.drag = false; };
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
      x.off = () => { canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up); };
      slots.set(canvas, x);
      io.observe(canvas);
    },
    remove(canvas) {
      const x = slots.get(canvas);
      if (!x) return;
      io.unobserve(canvas);
      x.off();
      dispose(x.pivot);
      slots.delete(canvas);
    },
    dispose() {
      cancelAnimationFrame(raf);
      io.disconnect();
      for (const c of [...slots.keys()]) this.remove(c);
      env.dispose();
      r.dispose();
    },
  };
}

/** host ішіне тышқанмен бұрылатын көрініс ашады. still болса, өздігінен айналмайды. */
function orbitView(host: HTMLElement, still: boolean, o: { target: [number, number, number]; from: [number, number, number]; min: number; max: number; speed: number }) {
  const { r, env } = renderer();
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const el = r.domElement;
  el.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab";
  el.setAttribute("aria-hidden", "true");
  host.appendChild(el);
  const s = scene(env);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(...o.from);
  const ctl = new OrbitControls(cam, el);
  ctl.target.set(...o.target);
  ctl.enableDamping = true;
  ctl.enablePan = false;
  ctl.minDistance = o.min;
  ctl.maxDistance = o.max;
  ctl.autoRotate = !still;
  ctl.autoRotateSpeed = o.speed;
  ctl.addEventListener("start", () => { ctl.autoRotate = false; el.style.cursor = "grabbing"; });
  ctl.addEventListener("end", () => { el.style.cursor = "grab"; });
  const fit = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(host);
  let raf = 0;
  let tick: (dt: number, t: number) => void = () => {};
  let last = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    tick(dt, now / 1000);
    ctl.update();
    r.render(s, cam);
  };
  raf = requestAnimationFrame(frame);
  return {
    el, s, cam,
    onTick(f: typeof tick) { tick = f; },
    stop() { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); env.dispose(); r.dispose(); el.remove(); },
  };
}

/** Үлкен көрермен: затты кез келген жаққа бұруға, жақындатуға болады. */
export function createViewer(host: HTMLElement, id: string, still: boolean) {
  const v = orbitView(host, still, { target: [0, 0, 0], from: [0, 0.7, 5.6], min: 3.4, max: 8.5, speed: 2.4 });
  const pivot = build(id);
  pivot.rotation.y = -0.5;
  v.s.add(pivot);
  return () => { v.stop(); dispose(pivot); };
}

export interface Wardrobe { setWear(ids: string[], cheer?: boolean): void; setLook(l: Look): void; dispose(): void }

/** «Бүркітім»: бүркіт тұғырда тұрады, киімін кигізгенде қуанады. Көзі тышқанның артынан қарайды. */
export function createWardrobe(host: HTMLElement, still: boolean, wear: string[]): Wardrobe {
  const v = orbitView(host, still, { target: [0, 1.32, 0], from: [1.5, 1.95, 7.1], min: 3.6, max: 10, speed: 1.4 });
  const eagle = createEagle(still);
  eagle.setWear(wear);
  const podium = mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.16, 72), new THREE.MeshPhysicalMaterial({ color: 0x2a2170, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 }));
  podium.position.y = -0.08;
  const rim = mesh(new THREE.TorusGeometry(1.2, 0.03, 10, 96), metal(GOLD, 0.25));
  rim.rotation.x = Math.PI / 2;
  const stage = new THREE.Group();
  stage.add(podium, rim, blob(1.8, 1.2, 0.4), eagle.root);
  v.s.add(stage);
  const move = (e: PointerEvent) => {
    const b = v.el.getBoundingClientRect();
    eagle.gaze((e.clientX - (b.left + b.width / 2)) / (b.width / 2), (e.clientY - (b.top + b.height * 0.3)) / (b.height / 2));
  };
  window.addEventListener("pointermove", move, { passive: true });
  v.onTick((dt, t) => eagle.update(dt, t));
  let back: ReturnType<typeof setTimeout> | undefined;
  return {
    setWear(ids, cheer) {
      eagle.setWear(ids);
      if (!cheer) return;
      eagle.setLook("heart");
      clearTimeout(back);
      back = setTimeout(() => eagle.setLook("proud"), 1500);
    },
    setLook: eagle.setLook,
    dispose() { clearTimeout(back); window.removeEventListener("pointermove", move); v.stop(); dispose(stage); },
  };
}
