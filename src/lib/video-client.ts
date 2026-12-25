"use client";
/** Видеосабақтар: браузердегі жұмыс (видеоны тексеру, кадрдан мұқаба жасау, қоймаға жүктеу). */
import { MATERIAL_KINDS, MATERIAL_MIME, type MaterialKind } from "./materials";
import { BONUS_MIME, MAX_VIDEO, VIDEO_TYPES, type VideoType } from "./videos";
import { api } from "./remote";

export interface Probe { duration: number; width: number; height: number; portrait: boolean; mime: VideoType }

const typeOf = (f: File): VideoType | null => {
  if ((VIDEO_TYPES as readonly string[]).includes(f.type)) return f.type as VideoType;
  if (/\.mp4$|\.m4v$/i.test(f.name)) return "video/mp4";
  if (/\.webm$/i.test(f.name)) return "video/webm";
  return null;
};

function once(v: HTMLVideoElement, ev: string, ms = 15000) {
  return new Promise<void>((ok, bad) => {
    const t = setTimeout(() => { done(); bad(new Error("Видео ашылмады (уақыт бітті).")); }, ms);
    const onOk = () => { done(); ok(); };
    const onBad = () => { done(); bad(new Error("Видео ашылмады: файл бүлінген не браузер бұл пішімді оқымайды.")); };
    const done = () => { clearTimeout(t); v.removeEventListener(ev, onOk); v.removeEventListener("error", onBad); };
    v.addEventListener(ev, onOk);
    v.addEventListener("error", onBad);
  });
}

/** Ұзақтығын, өлшемін тексеріп, мұқабаға 4 кадр алады. */
export async function probeVideo(file: File): Promise<{ probe: Probe; frames: string[] }> {
  const mime = typeOf(file);
  if (!mime) throw new Error("Тек MP4 не WebM видео жүктеледі.");
  if (file.size > MAX_VIDEO) throw new Error("Видео тым үлкен (500 МБ-тан аспасын).");
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.playsInline = true;
  try {
    v.src = url;
    await once(v, "loadeddata");
    const duration = Math.floor(v.duration);
    if (!Number.isFinite(v.duration) || duration < 1) throw new Error("Видеоның ұзақтығы анықталмады.");
    const probe: Probe = { duration, width: v.videoWidth, height: v.videoHeight, portrait: v.videoHeight > v.videoWidth, mime };
    const frames: string[] = [];
    for (const k of [0.12, 0.35, 0.6, 0.85]) {
      v.currentTime = Math.min(v.duration - 0.1, v.duration * k);
      await once(v, "seeked");
      frames.push(frameOf(v, probe.portrait));
    }
    return { probe, frames };
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * Кадр мұқабаға қиылады. Тік видеода 4:5 бөлік жоғарғы жағынан алынады (астыңғы жақта әдетте субтитр тұрады),
 * көлденең видеода бүкіл кадр 16:9.
 */
function frameOf(v: HTMLVideoElement, portrait: boolean): string {
  const W = v.videoWidth;
  const H = v.videoHeight;
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  if (portrait) {
    const h = Math.min(H * 0.62, (W * 5) / 4);
    const w = (h * 4) / 5;
    c.width = 480; c.height = 600;
    g.drawImage(v, (W - w) / 2, H * 0.03, w, h, 0, 0, 480, 600);
  } else {
    const h = Math.min(H, (W * 9) / 16);
    const w = (h * 16) / 9;
    c.width = 640; c.height = 360;
    g.drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, 640, 360);
  }
  return small(c, 300_000);
}

function small(c: HTMLCanvasElement, max: number) {
  let q = 0.84;
  let url = c.toDataURL("image/jpeg", q);
  while (url.length > max && q > 0.4) { q -= 0.1; url = c.toDataURL("image/jpeg", q); }
  if (url.length > max) throw new Error("Сурет тым үлкен.");
  return url;
}

/** Суретті қимай, ұзын жағын side-қа дейін кішірейтеді. Мөлдір жері ақ болады. */
export async function imageFit(file: File, side: number, max: number): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Тек JPG, PNG не WebP сурет.");
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("Сурет ашылмады."); });
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return small(c, max);
}

/** Жүктелген суретті мұқабаға келтіреді: w×h-қа толтырып, ортасынан қиып, JPEG. */
export async function imageCover(file: File, w: number, h: number): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Тек JPG, PNG не WebP сурет.");
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("Сурет ашылмады."); });
  const k = Math.max(w / bmp.width, h / bmp.height);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(bmp, (w - bmp.width * k) / 2, (h - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  bmp.close();
  return small(c, 300_000);
}

/**
 * YouTube суретін (data:image/jpeg) мұқабаға келтіреді: шетіндегі қара жолақтарды (4:3 суреттегі 16:9 видео, Shorts-тың
 * екі жағы) алып тастап, w×h-қа ортасынан қияды. data: сілтемесі fetch-сіз ашылады (CSP connect-src тек өз сайт).
 */
export async function thumbCover(dataUrl: string, w: number, h: number): Promise<string> {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" })).catch(() => { throw new Error("YouTube суреті ашылмады."); });
  const W = bmp.width;
  const H = bmp.height;
  const c0 = document.createElement("canvas");
  c0.width = W; c0.height = H;
  const g0 = c0.getContext("2d", { willReadFrequently: true })!;
  g0.drawImage(bmp, 0, 0);
  const px = g0.getImageData(0, 0, W, H).data;
  /** Жол не баған түгел дерлік қара ма (орташа жарықтығы 18-ден аз). */
  const dark = (x0: number, y0: number, dx: number, dy: number, n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) { const k = ((y0 + dy * i) * W + (x0 + dx * i)) * 4; s += px[k] + px[k + 1] + px[k + 2]; }
    return s / (n * 3) < 18;
  };
  let top = 0; let bottom = H - 1; let left = 0; let right = W - 1;
  while (top < H / 3 && dark(0, top, 1, 0, W)) top++;
  while (bottom > (H * 2) / 3 && dark(0, bottom, 1, 0, W)) bottom--;
  while (left < W / 3 && dark(left, top, 0, 1, bottom - top + 1)) left++;
  while (right > (W * 2) / 3 && dark(right, top, 0, 1, bottom - top + 1)) right--;
  const sw = right - left + 1;
  const sh = bottom - top + 1;
  const k = Math.max(w / sw, h / sh);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(bmp, left, top, sw, sh, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  bmp.close();
  return small(c, 300_000);
}

export const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`);

const OFFICE = { pptx: { app: "PowerPoint", old: "ppt" }, docx: { app: "Word", old: "doc" } } as const;
/** Файлдың түрін атауынан емес, алғашқы таңбаларынан анықтайды. PPTX пен DOCX — ZIP архив, сондықтан атауы да қаралады; ішін сервер тексереді. */
async function fileKind<K extends MaterialKind>(file: File, kinds: readonly K[]): Promise<K> {
  const h = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const found = String.fromCharCode(...h) === "%PDF-" ? "pdf" : h[0] === 0x50 && h[1] === 0x4b ? (["pptx", "docx"] as const).find((k) => file.name.toLowerCase().endsWith(`.${k}`)) : undefined;
  const hit = kinds.find((k) => k === found);
  if (hit) return hit;
  for (const k of ["pptx", "docx"] as const) {
    if ((kinds as readonly MaterialKind[]).includes(k) && h[0] === 0xd0 && h[1] === 0xcf && new RegExp(`\\.${OFFICE[k].old}x?$`, "i").test(file.name)) throw new Error(`Бұл ескі .${OFFICE[k].old} не құпиясөзі бар файл. ${OFFICE[k].app}-та құпиясөзсіз .${k} етіп сақтап, қайта жүкте.`);
  }
  throw new Error(`Тек ${kinds.map((k) => k.toUpperCase()).join(", ").replace(/, ([^,]+)$/, " не $1")} файл жүктеледі.`);
}
function sizeCheck(file: File, maxMb: number) {
  if (file.size <= maxMb * 1024 * 1024) return;
  const k = (["pptx", "docx"] as const).find((x) => file.name.toLowerCase().endsWith(`.${x}`));
  throw new Error(`Файл ${maxMb} МБ-тан аспасын, мынаның көлемі ${fmtSize(file.size)}.${k ? ` ${OFFICE[k].app}-та суреттерді сығып көр (Сурет пішімі → Суреттерді сығу).` : ""}`);
}
interface Slot { id: string; storage: "blob" | "disk"; path: string }
/** Файлды қоймаға жібереді: Blob болса тікелей Vercel Blob-қа, әйтпесе 3 МБ бөліктермен серверге (part — бөлік қабылдайтын мекенжай). */
async function send(file: File, x: Slot, mime: string, part: string, onProgress: (part: number) => void): Promise<void> {
  if (x.storage === "blob") {
    const { upload } = await import("@vercel/blob/client");
    await upload(x.path, file, { access: "private", handleUploadUrl: "/api/admin/videos/upload", clientPayload: x.id, contentType: mime, onUploadProgress: (p) => onProgress(p.loaded / p.total) });
  } else {
    const PART = 3 * 1024 * 1024;
    for (let at = 0; at < file.size; at += PART) {
      onProgress(at / file.size);
      const r = await fetch(`${part}?offset=${at}`, { method: "PUT", body: file.slice(at, at + PART), headers: { "Content-Type": "application/octet-stream" }, credentials: "same-origin" });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Файл жүктелмеді.");
    }
  }
  onProgress(1);
}

/** Бонус файл: жазба жасап, файлды қоймаға жүктеп, серверде бекітеді. Файл шынымен PDF не PPTX екенін сервер тексереді. */
export async function uploadBonus(file: File, x: { videoId: string; title: string; reward: boolean }, maxMb: number, onProgress: (part: number) => void): Promise<void> {
  sizeCheck(file, maxMb);
  const kind = await fileKind(file, ["pdf", "pptx"]);
  const made = await api<Slot>("/admin/videos", { method: "POST", body: { t: "bonus-create", data: { ...x, kind, size: file.size } } });
  if (!made.ok) throw new Error(made.error);
  await send(file, made.data, BONUS_MIME[kind], `/api/admin/videos/bonus/${made.data.id}/part`, onProgress);
  const ok = await api("/admin/videos", { method: "POST", body: { t: "bonus-confirm", id: made.data.id, kind } });
  if (!ok.ok) throw new Error(ok.error);
}

/** «Материалдар» бөлімінің файлы: PDF, PPTX не DOCX. */
export async function uploadMaterial(file: File, x: { title: string; topic: string }, maxMb: number, onProgress: (part: number) => void): Promise<void> {
  sizeCheck(file, maxMb);
  const kind = await fileKind(file, MATERIAL_KINDS);
  const made = await api<Slot>("/admin/materials", { method: "POST", body: { t: "create", data: { ...x, kind, size: file.size } } });
  if (!made.ok) throw new Error(made.error);
  await send(file, made.data, MATERIAL_MIME[kind], `/api/admin/materials/${made.data.id}/part`, onProgress);
  const ok = await api("/admin/materials", { method: "POST", body: { t: "confirm", id: made.data.id, kind } });
  if (!ok.ok) throw new Error(ok.error);
}

/** Видео файлын қоймаға жүктеп, серверде бекітеді. Blob болса тікелей Vercel Blob-қа, әйтпесе 3 МБ бөліктермен серверге. */
export async function uploadVideo(file: File, id: string, storage: "blob" | "disk", mime: VideoType, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<void> {
  if (storage === "blob") {
    const { upload } = await import("@vercel/blob/client");
    await upload(`videos/${id}.${mime === "video/webm" ? "webm" : "mp4"}`, file, {
      access: "private", handleUploadUrl: "/api/admin/videos/upload", clientPayload: id, contentType: mime, multipart: file.size > 20 * 1024 * 1024, abortSignal: signal,
      onUploadProgress: (p) => onProgress(p.loaded, p.total),
    });
  } else {
    const PART = 3 * 1024 * 1024;
    for (let at = 0; at < file.size; at += PART) {
      if (signal?.aborted) throw new Error("Жүктеу тоқтатылды.");
      onProgress(at, file.size);
      const r = await fetch(`/api/admin/videos/${id}/part?offset=${at}`, { method: "PUT", body: file.slice(at, at + PART), headers: { "Content-Type": "application/octet-stream" }, credentials: "same-origin", signal });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Файл жүктелмеді.");
    }
  }
  onProgress(file.size, file.size);
  const ok = await api("/admin/videos", { method: "POST", body: { t: "video-confirm", id } });
  if (!ok.ok) throw new Error(ok.error);
}
