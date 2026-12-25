/**
 * Сол жақ төменгі бұрыштағы 3D бүркіт. Өз канвасына салынады, көзі тышқанның артынан қарайды.
 * Бүгінгі Күн тапсырмасы орындалмаса, мөлдір мұз кесегінің ішінде тоңып тұрады; орындалған соң
 * мұзға сызат түсіп, кесек сынықтарға бөлініп ұшады.
 */
import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { type Look, blob, createEagle, dispose } from "./eagle";
import { mesh, paint, tube } from "./kit";
import { renderer, scene } from "./stage";

export { ready } from "./kit";
export type Phase = "ice" | "crack" | "shatter" | "free";
export interface Buddy { setLook(l: Look): void; setWear(ids: string[]): void; setPhase(p: Phase): void; dispose(): void }

const W = 1.86, H = 2.72, D = 1.46, CY = 1.32;

/** Мұз кесегі: мөлдір қабырғалар, үстінде қар, алдыңғы бетінде біртіндеп түсетін сызат. */
function createIce() {
  const group = new THREE.Group();
  const block = new THREE.Group();
  group.add(block);
  const frost = paint(512, 512, (c) => {
    c.fillStyle = "#e6f6ff";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, r = 20 + Math.random() * 70;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,.75)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.strokeStyle = "rgba(255,255,255,.55)";
    c.lineWidth = 2;
    for (let i = 0; i < 26; i++) { const x = Math.random() * 512, y = Math.random() * 512; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (Math.random() - 0.5) * 120, y + (Math.random() - 0.5) * 120); c.stroke(); }
  });
  const iceMat = (side: THREE.Side, opacity: number) => new THREE.MeshPhysicalMaterial({ color: 0xc4e9ff, map: frost, transparent: true, opacity, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, side, depthWrite: false });
  const geo = new RoundedBoxGeometry(W, H, D, 5, 0.18);
  const back = mesh(geo, iceMat(THREE.BackSide, 0.3));
  back.renderOrder = 2;
  const front = mesh(geo, iceMat(THREE.FrontSide, 0.36));
  front.renderOrder = 3;
  back.position.y = front.position.y = CY;
  block.add(back, front);
  // Үстіндегі қар
  const snow = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0xdff3ff) });
  for (const [x, z, s] of [[-0.45, 0.2, 0.42], [0.1, -0.15, 0.5], [0.55, 0.25, 0.36], [-0.1, 0.4, 0.32], [0.62, -0.38, 0.3], [-0.6, -0.35, 0.34]]) {
    const b = mesh(new THREE.SphereGeometry(1, 24, 14), snow);
    b.scale.set(s, s * 0.32, s * 0.85);
    b.position.set(x, CY + H / 2 - 0.02, z);
    block.add(b);
  }
  // Сызаттар: алдыңғы бетте, ұзындығы drawRange арқылы өседі
  const crackMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const toXY = (x: number, y: number) => new THREE.Vector3(-W / 2 + (x / 100) * W, CY + H / 2 - (y / 100) * H, D / 2 + 0.012);
  const lines = [[[52, 0], [47, 24], [58, 40], [45, 62], [53, 100]], [[47, 24], [22, 36], [6, 58]], [[58, 40], [82, 47], [97, 70]], [[45, 62], [24, 78], [14, 100]], [[53, 82], [74, 92], [88, 100]]];
  const cracks = lines.map((l) => {
    const pts = l.map(([x, y]) => toXY(x, y));
    const m = tube(pts.flatMap((p, i) => (i ? [pts[i - 1].clone().lerp(p, 0.5), p] : [p])), 0.016, crackMat);
    m.geometry.setDrawRange(0, 0);
    block.add(m);
    return m;
  });
  // Ұшқан қар ұшқындары
  const flakes = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: 18 * 3 }, (_, i) => (i % 3 === 0 ? (Math.random() - 0.5) * 2.6 : i % 3 === 1 ? Math.random() * 3 : (Math.random() - 0.2) * 1.8)), 3)),
    new THREE.PointsMaterial({ size: 0.09, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, map: paint(32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, "#fff"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }) }),
  );
  group.add(flakes);

  type Shard = { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number };
  let shards: Shard[] = [];
  const shardMat = iceMat(THREE.FrontSide, 0.62);
  shardMat.depthWrite = true;

  return {
    group,
    crack(p: number) { for (const c of cracks) c.geometry.setDrawRange(0, Math.floor((c.geometry.index?.count ?? 0) * Math.min(1, p))); },
    shatter() {
      block.visible = false;
      flakes.visible = false;
      for (let ix = 0; ix < 3; ix++) for (let iy = 0; iy < 4; iy++) for (let iz = 0; iz < 2; iz++) {
        const c = new THREE.Vector3(-W / 2 + (ix + 0.5) * (W / 3), CY - H / 2 + (iy + 0.5) * (H / 4), -D / 2 + (iz + 0.5) * (D / 2));
        const pts = Array.from({ length: 8 }, () => new THREE.Vector3((Math.random() - 0.5) * (W / 3), (Math.random() - 0.5) * (H / 4), (Math.random() - 0.5) * (D / 2)));
        const m = mesh(new ConvexGeometry(pts), shardMat);
        m.position.copy(c);
        m.renderOrder = 3;
        const out = c.clone().sub(new THREE.Vector3(0, CY, 0)).normalize();
        shards.push({ m, v: out.multiplyScalar(2.2 + Math.random() * 1.8).add(new THREE.Vector3(0, 2.4 + Math.random() * 1.4, 1.2)), w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9), life: 0 });
        group.add(m);
      }
    },
    idle: () => shards.length === 0,
    reset() {
      block.visible = true;
      flakes.visible = true;
      for (const s of shards) { s.m.removeFromParent(); s.m.geometry.dispose(); }
      shards = [];
    },
    update(dt: number) {
      const p = flakes.geometry.attributes.position as THREE.BufferAttribute;
      if (flakes.visible) {
        for (let i = 0; i < p.count; i++) {
          let y = p.getY(i) - dt * (0.25 + (i % 3) * 0.08);
          if (y < 0) y += 3;
          p.setY(i, y);
          p.setX(i, p.getX(i) + Math.sin(y * 3 + i) * dt * 0.08);
        }
        p.needsUpdate = true;
      }
      shards = shards.filter((s) => {
        s.life += dt;
        s.v.y -= 9 * dt;
        s.m.position.addScaledVector(s.v, dt);
        s.m.rotation.x += s.w.x * dt;
        s.m.rotation.y += s.w.y * dt;
        s.m.rotation.z += s.w.z * dt;
        s.m.scale.setScalar(Math.max(0.01, 1 - Math.max(0, s.life - 0.5) * 1.6));
        if (s.life < 1.15) return true;
        s.m.removeFromParent();
        s.m.geometry.dispose();
        return false;
      });
    },
  };
}

export function createBuddy(canvas: HTMLCanvasElement, still: boolean): Buddy {
  const { r, env } = renderer(canvas);
  const s = scene(env);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
  // Бүркіт оң бұрышта тұрады, сондықтан бетке, яғни солға қарай бұрылған
  cam.position.set(-0.9, 1.75, 8.2);
  cam.lookAt(0, 1.32, 0);
  const eagle = createEagle(still);
  const ice = createIce();
  const world = new THREE.Group();
  world.rotation.y = -0.32;
  world.add(eagle.root, ice.group, blob(2.1, 1.3, 0.28));
  ice.group.visible = false;
  s.add(world);
  let phase: Phase = "free";
  let look: Look = "idle";
  let crackT = 0;
  let wake = 0;

  const fit = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    wake = 0.5;
  };
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);
  const move = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    eagle.gaze((e.clientX - (b.left + b.width / 2)) / 420, (e.clientY - (b.top + b.height * 0.3)) / 320);
    if (still) wake = 0.4;
  };
  window.addEventListener("pointermove", move, { passive: true });

  const apply = () => { eagle.setLook(phase === "ice" || phase === "crack" ? "cold" : phase === "shatter" ? "win" : look); wake = 1.2; };

  let raf = 0, last = performance.now(), acc = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    acc += dt;
    if (acc < 1 / 32) return;
    const step = acc;
    acc = 0;
    // Қозғалысты азайту қосулы болса, өзгерістен кейін ғана бірнеше кадр салынады
    if (still && wake <= 0) return;
    wake -= step;
    if (phase === "crack") { crackT = Math.min(1, crackT + step * 1.4); ice.crack(crackT); }
    if (phase === "free" && ice.group.visible && ice.idle()) { ice.reset(); ice.group.visible = false; }
    eagle.update(step, now / 1000);
    ice.update(step);
    r.render(s, cam);
  };
  raf = requestAnimationFrame(frame);

  return {
    setLook(l) { look = l; apply(); },
    setWear(ids) { eagle.setWear(ids); wake = 1; },
    setPhase(p) {
      if (p === phase) return;
      const was = phase;
      phase = p;
      if (p !== "free") ice.group.visible = true;
      if (p === "ice") { ice.reset(); crackT = 0; ice.crack(0); }
      if (p === "crack") { if (was === "free") ice.reset(); crackT = 0; }
      if (p === "shatter") { if (was === "free") ice.reset(); ice.crack(1); ice.shatter(); }
      // Сынықтар ұшып бітсін: мұз кесегі солар жерге түскен соң ғана жасырылады
      if (p === "free" && was !== "shatter") { ice.reset(); ice.group.visible = false; }
      apply();
      wake = 2;
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", move);
      dispose(world);
      env.dispose();
      r.dispose();
    },
  };
}
