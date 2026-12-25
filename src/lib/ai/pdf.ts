"use client";
/**
 * PDF-пен жұмыс (тек браузерде, керек кезде ғана жүктеледі):
 *   — кітапты жүктеу: беттің мәтіні, баспа нөмірі, тақырыптар, мәтіні жоқ (сканерленген) беттерге OCR, мұқаба;
 *   — қарау терезесі: бетті сызу және белгілеуге болатын мәтін қабаты.
 * pdf.js пен tesseract файлдары өз сайттан (/vendor/…) беріледі.
 */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { api } from "@/lib/remote";
import { density, fitScale, pageTurn } from "./fit";
import { inferLabels, isHeading, isRepeated, letterCount, locate, printedNumber, repeatedLines } from "./text";
import type { DocStatus } from "./types";

const V = "/vendor/pdfjs/";
type Pdfjs = typeof import("pdfjs-dist");
let lib: Promise<Pdfjs> | null = null;

export function pdfjs(): Promise<Pdfjs> {
  return (lib ??= import("pdfjs-dist").then((m) => { m.GlobalWorkerOptions.workerSrc = `${V}pdf.worker.min.mjs`; return m; }));
}

const common = { cMapUrl: `${V}cmaps/`, cMapPacked: true, standardFontDataUrl: `${V}standard_fonts/`, wasmUrl: `${V}wasm/`, iccUrl: `${V}iccs/`, isEvalSupported: false, enableXfa: false };

/** Файлдың өзінен (жүктеу кезінде не браузерде сақталған түпнұсқадан) ашу. */
export async function openData(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  return m.getDocument({ ...common, data: new Uint8Array(data.slice(0)) }).promise;
}

/** Серверден бөліктеп ашу: тек көрсетілетін беттер жүктеледі. */
export async function openUrl(url: string): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  return m.getDocument({ ...common, url, withCredentials: true, disableAutoFetch: true, rangeChunkSize: 262_144 }).promise;
}

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const isPdf = (buf: ArrayBuffer) => { const b = new Uint8Array(buf, 0, Math.min(5, buf.byteLength)); return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; };

/* ───────────── Беттің мәтіні ───────────── */

interface Line { y: number; h: number; text: string }

/** pdf.js мәтін бөліктерін жолдарға жинайды (жоғарыдан төмен). */
async function linesOf(page: PDFPageProxy): Promise<Line[]> {
  const tc = await page.getTextContent();
  const rows: { y: number; h: number; parts: { x: number; s: string }[] }[] = [];
  for (const it of tc.items) {
    if (!("str" in it) || !it.str) continue;
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || it.height || 0;
    const row = rows.find((r) => Math.abs(r.y - y) < Math.max(2, h * 0.45));
    if (row) { row.parts.push({ x: it.transform[4], s: it.str }); row.h = Math.max(row.h, h); }
    else rows.push({ y, h, parts: [{ x: it.transform[4], s: it.str }] });
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => ({ y: r.y, h: r.h, text: r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(" ").replace(/\s+/g, " ").replace(/(\p{L})- (\p{Ll})/gu, "$1$2").trim() })).filter((l) => l.text);
}

export interface PageOut { n: number; label: string | null; heading: string | null; text: string; ocr: boolean }

/* ───────────── OCR ───────────── */

type Worker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
let ocr: Promise<Worker> | null = null;
function ocrWorker(): Promise<Worker> {
  return (ocr ??= import("tesseract.js").then(({ createWorker }) => createWorker(["kaz", "rus"], 1, {
    workerPath: "/vendor/tesseract/worker.min.js",
    corePath: "/vendor/tesseract/core",
    langPath: "/vendor/tesseract/lang",
    gzip: true,
    workerBlobURL: false,
  })));
}
export async function stopOcr() { if (ocr) { const w = await ocr.catch(() => null); ocr = null; await w?.terminate(); } }
/** Бір бетте бірнеше кітап қатар жүктелсе, OCR жұмысшысы соңғысы біткенде ғана тоқтатылады. */
let ocrUsers = 0;

/** Бір бетті тануға ең көп уақыт: одан асса, бет өткізіліп кетеді (жүктеу тұрып қалмасын). */
const OCR_PAGE_MS = 90_000;
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((ok, bad) => {
    const t = setTimeout(() => bad(new Error("ocr-timeout")), ms);
    p.then((v) => { clearTimeout(t); ok(v); }, (e: unknown) => { clearTimeout(t); bad(e); });
  });
}

async function canvasOf(page: PDFPageProxy, width: number): Promise<HTMLCanvasElement> {
  const v1 = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / v1.width });
  const c = document.createElement("canvas");
  c.width = Math.round(viewport.width);
  c.height = Math.round(viewport.height);
  await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport }).promise;
  return c;
}

/** Сканерленген бетті тану: бет 1700 пиксель енімен сызылып, tesseract (қазақ + орыс) оқиды. */
async function ocrPage(page: PDFPageProxy): Promise<string> {
  const w = await ocrWorker();
  const c = await canvasOf(page, 1700);
  const r = await w.recognize(c);
  c.width = c.height = 0;
  return r.data.text.replace(/[ \t]+/g, " ").replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2").replace(/\n{3,}/g, "\n\n").trim();
}

/** Мұқаба: бірінші бет, 360 пиксель енімен JPEG. */
export async function coverOf(pdf: PDFDocumentProxy): Promise<string | null> {
  try {
    const c = await canvasOf(await pdf.getPage(1), 360);
    let q = 0.78;
    let url = c.toDataURL("image/jpeg", q);
    while (url.length > 150_000 && q > 0.4) { q -= 0.12; url = c.toDataURL("image/jpeg", q); }
    return url.length <= 150_000 ? url : null;
  } catch { return null; }
}

/* ───────────── Жүктеу ───────────── */

export interface Meta { title: string; author: string; publisher: string; year: number | null; grade: string; subject: string; lang: "kk" | "ru" | "en" }
export interface Step { stage: DocStatus | "file"; done: number; total: number; text: string }

const MAX_LIBRARY = 300 * 1024 * 1024;
const BATCH = 20;

/**
 * Кітапхана оқулығын жүктеу (тек әкімші): файл тексеріледі, серверде жазба ашылады, түпнұсқа қоймаға жіберіледі,
 * әр беттің мәтіні шығарылады (мәтіні жоқ бетке OCR), сервер индекстейді, векторлар есептеледі.
 * Оқушының жеке файлын жүктеу өшірілген: оны сервер де қабылдамайды (server/ai/docs).
 */
export async function ingest(file: File, o: { meta: Meta; onStep: (s: Step) => void; signal?: AbortSignal; onCreated?: (id: string) => void }): Promise<{ id: string; status: DocStatus }> {
  const step = o.onStep;
  if (file.size > MAX_LIBRARY) throw new Error("Файл тым үлкен (300 МБ-тан аспасын).");
  const buf = await file.arrayBuffer();
  if (!isPdf(buf)) throw new Error("Бұл PDF файл емес.");
  step({ stage: "uploading", done: 0, total: 1, text: "Файл тексерілуде…" });
  const pdf = await openData(buf).catch(() => { throw new Error("PDF ашылмады: файл бүлінген не құпиясөзбен жабылған."); });
  const total = pdf.numPages;
  const hash = await sha256(buf);
  const made = await api<{ id: string; storage: "blob" | "disk" | null }>("/ai/docs", { method: "POST", body: { library: true, meta: o.meta, size: file.size, sha256: hash, pages: total } });
  if (!made.ok) throw new Error(made.error);
  const id = made.data.id;
  o.onCreated?.(id);
  const fail = async (msg: string) => { await api(`/ai/docs/${id}`, { method: "POST", body: { t: "error", message: msg } }); };
  ocrUsers++;
  let released = false;
  const releaseOcr = async () => { if (released) return; released = true; if (--ocrUsers <= 0) { ocrUsers = 0; await stopOcr(); } };
  try {
    // 1. Түпнұсқа файл
    if (made.data.storage === "blob") {
      step({ stage: "file", done: 0, total: file.size, text: "PDF қоймаға жүктелуде…" });
      const { upload } = await import("@vercel/blob/client");
      await upload(`books/${id}.pdf`, file, { access: "private", handleUploadUrl: "/api/ai/upload", clientPayload: id, contentType: "application/pdf", multipart: file.size > 20 * 1024 * 1024, abortSignal: o.signal, onUploadProgress: (p) => step({ stage: "file", done: p.loaded, total: p.total, text: "PDF қоймаға жүктелуде…" }) });
      const ok = await api(`/ai/docs/${id}`, { method: "POST", body: { t: "file" } });
      if (!ok.ok) throw new Error(ok.error);
    } else if (made.data.storage === "disk") {
      const PART = 3 * 1024 * 1024;
      for (let at = 0; at < buf.byteLength; at += PART) {
        if (o.signal?.aborted) throw new Error("Жүктеу тоқтатылды.");
        step({ stage: "file", done: at, total: buf.byteLength, text: "PDF серверге жүктелуде…" });
        const r = await fetch(`/api/ai/docs/${id}/part?offset=${at}`, { method: "PUT", body: buf.slice(at, at + PART), headers: { "Content-Type": "application/octet-stream" }, credentials: "same-origin", signal: o.signal });
        if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Файл жүктелмеді.");
      }
      const ok = await api(`/ai/docs/${id}`, { method: "POST", body: { t: "file" } });
      if (!ok.ok) throw new Error(ok.error);
    }

    // 2. Мұқаба
    const cover = await coverOf(pdf);
    if (cover) await api(`/ai/docs/${id}`, { method: "POST", body: { t: "cover", cover } });

    // 3. Беттердің мәтіні. Алдымен үлгі беттерден әр бетте қайталанатын жолдар (су белгісі, колонтитул) анықталады:
    // олар мәтіннен алынады, ал қалғаны бос бет сканерленген деп саналып, OCR-ға жіберіледі.
    step({ stage: "indexing", done: 0, total, text: "Кітаптың құрылымы тексерілуде…" });
    const sample: string[][] = [];
    const picks = total <= 40 ? Array.from({ length: total }, (_, i) => i + 1) : [...new Set(Array.from({ length: 40 }, (_, i) => 1 + Math.round((i * (total - 1)) / 39)))];
    for (const n of picks) {
      if (o.signal?.aborted) throw new Error("Жүктеу тоқтатылды.");
      const page = await pdf.getPage(n);
      sample.push((await linesOf(page)).map((l) => l.text));
      page.cleanup();
    }
    const rep = repeatedLines(sample);
    let labels: (string | null)[] | null = null;
    try { labels = await pdf.getPageLabels(); } catch { /* белгісі жоқ */ }
    const found: (number | null)[] = [];
    let ocrCount = 0;
    let batch: PageOut[] = [];
    const heights: number[] = [];
    const send = async (status: "ocr" | "indexing") => {
      if (!batch.length) return;
      const r = await api(`/ai/docs/${id}`, { method: "POST", body: { t: "pages", status, pages: batch } });
      if (!r.ok) throw new Error(r.error);
      batch = [];
    };
    // Қалған уақыт: бір беттің орташа уақыты × қалған беттер (OCR баяу: компьютерге қарай бір бетке бірнеше секунд)
    const t0 = Date.now();
    const eta = (n: number) => {
      if (n <= 3) return "";
      const min = Math.round((((Date.now() - t0) / (n - 1)) * (total - n + 1)) / 60_000);
      return min >= 1 ? ` · шамамен ${min} мин қалды, бетті жаппа` : " · бір минуттай қалды";
    };
    for (let n = 1; n <= total; n++) {
      if (o.signal?.aborted) throw new Error("Жүктеу тоқтатылды.");
      const page = await pdf.getPage(n);
      const lines = (await linesOf(page)).filter((l) => !isRepeated(l.text, rep));
      lines.forEach((l) => heights.push(l.h));
      const median = heights.length ? [...heights].sort((a, b) => a - b)[Math.floor(heights.length / 2)] : 10;
      let text = lines.map((l) => l.text).join("\n");
      let isOcr = false;
      if (letterCount(text) < 30) {
        step({ stage: "ocr", done: n - 1, total, text: `Мәтін танылуда: ${n}/${total}-бет${eta(n)}` });
        try {
          const t = (await withTimeout(ocrPage(page), OCR_PAGE_MS)).split("\n").filter((l) => !isRepeated(l, rep)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
          if (letterCount(t) > letterCount(text)) { text = t; isOcr = true; ocrCount++; }
        } catch (e) {
          // Бет бос қалады. Бір бетте ұзақ тұрып қалса, OCR жұмысшысы қайта іске қосылады да, жүктеу жалғасады.
          if (e instanceof Error && e.message === "ocr-timeout") await stopOcr();
        }
      } else step({ stage: "indexing", done: n - 1, total, text: `Беттер оқылуда: ${n}/${total}` });
      const textLines = isOcr ? text.split("\n").filter(Boolean) : lines.map((l) => l.text);
      found.push(printedNumber(textLines));
      const head = isOcr ? textLines.slice(0, 3).find((l) => isHeading(l, 0, 1)) : lines.slice(0, 6).find((l) => isHeading(l.text, l.h, median))?.text;
      const out: PageOut = { n, label: null, heading: head ? head.slice(0, 200) : null, text: text.slice(0, 30_000), ocr: isOcr };
      batch.push(out);
      page.cleanup();
      // OCR баяу жүреді: танылған беттер серверге жиірек жіберіледі (5 беттен), мәтіні бар кітап — 20 беттен
      if (batch.length >= (ocrCount ? 5 : BATCH)) await send(ocrCount ? "ocr" : "indexing");
    }
    await send("indexing");
    // Баспа нөмірлері барлық бет оқылған соң анықталады: тек нөмірлер жіберіледі
    const lab = inferLabels(found, labels);
    const marks = lab.map((l, i) => ({ n: i + 1, label: l ? String(l).slice(0, 16) : null })).filter((x) => x.label);
    for (let i = 0; i < marks.length; i += 1000) {
      const r = await api(`/ai/docs/${id}`, { method: "POST", body: { t: "labels", labels: marks.slice(i, i + 1000) } });
      if (!r.ok) throw new Error(r.error);
    }
    await releaseOcr();

    // 4. Индекс
    step({ stage: "indexing", done: total, total, text: "Индекстелуде…" });
    const ix = await api<{ status: DocStatus; left: number }>(`/ai/docs/${id}`, { method: "POST", body: { t: "index" } });
    if (!ix.ok) throw new Error(ix.error);
    let { status, left } = ix.data;
    const all = left;
    let note = "";
    while (status === "indexing" && left > 0) {
      if (o.signal?.aborted) throw new Error("Жүктеу тоқтатылды.");
      step({ stage: "indexing", done: all - left, total: all, text: `Мағыналық индекс: ${all - left}/${all}` });
      const e = await api<{ status: DocStatus; left: number; note?: string }>(`/ai/docs/${id}`, { method: "POST", body: { t: "embed" } });
      if (!e.ok) throw new Error(e.error);
      ({ status, left } = e.data);
      if (e.data.note) note = e.data.note;
    }
    // Voyage істемесе, кітап бәрібір дайын: іздеу сөз бойынша жүреді, себебі әкімшіге айтылады
    step({ stage: "ready", done: 1, total: 1, text: note ? `Дайын (мағыналық индекссіз). ${note}` : "Дайын" });
    return { id, status };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Жүктеу кезінде қате шықты.";
    await fail(msg);
    throw e;
  } finally {
    await releaseOcr();
    void pdf.loadingTask.destroy();
  }
}

/* ───────────── Қарау терезесі ───────────── */

export interface Drawn { parts: string[]; divs: HTMLElement[]; width: number; height: number }
/** room — бетке берілген нақты ен (CSS пиксель), zoom — оқушының масштабы, turn — оқушы бұрған бұрыш (файлдың /Rotate мәнінен бөлек). */
export interface Fit { room: number; zoom?: number; turn?: number }

/**
 * Бетті canvas-қа сызып, үстіне мәтін қабатын қояды. Бұрыш viewport-та бір-ақ рет ескеріледі, canvas CSS-пен бұрылмайды.
 * signal — бет не ені ауысса, сызуды тоқтатады. before — экрандағы бет ауысар алдындағы сәт (оқу орнын есте сақтауға).
 */
export async function drawPage(pdf: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, layer: HTMLDivElement, fit: Fit, signal?: AbortSignal, before?: () => void): Promise<Drawn> {
  const m = await pdfjs();
  const page = await pdf.getPage(n);
  if (signal?.aborted) throw cancelled();
  const rotation = pageTurn(page.rotate, fit.turn ?? 0);
  const viewport = page.getViewport({ scale: fitScale(page.getViewport({ scale: 1, rotation }).width, fit.room, fit.zoom), rotation });
  const cssW = Math.floor(viewport.width), cssH = Math.floor(viewport.height);
  const dpr = density(cssW, cssH, window.devicePixelRatio);
  // Әр сызу өз canvas-ында жүреді, экрандағысына дайын сурет қана көшіріледі. Бұрын екі сызу бір canvas-қа қатар түсетін:
  // екіншісі өлшемін өзгерткенде біріншісінің түрлендіруі жойылып, бет төңкеріліп, кішірейіп қалатын.
  const buf = document.createElement("canvas");
  buf.width = Math.floor(viewport.width * dpr);
  buf.height = Math.floor(viewport.height * dpr);
  const box = document.createElement("div");
  const task = page.render({ canvas: buf, canvasContext: buf.getContext("2d")!, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
  const tl = new m.TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport });
  const cancel = () => { task.cancel(); tl.cancel(); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    await Promise.all([task.promise, tl.render()]);
    if (signal?.aborted) throw cancelled();
    before?.();
    canvas.width = buf.width;
    canvas.height = buf.height;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.getContext("2d")!.drawImage(buf, 0, 0);
  } finally {
    signal?.removeEventListener("abort", cancel);
    buf.width = buf.height = 0; // телефонда жады бірден босасын
  }
  // pdf.js мәтінді беттің бұрылмаған координатасымен береді: қабат бұрылмаған өлшеммен қойылып, canvas-тың үстіне CSS-пен бір рет бұрылады (globals.css)
  const [x0, y0, x1, y1] = viewport.viewBox;
  const total = (rotation % 180 ? viewport.height : viewport.width) / (x1 - x0);
  layer.style.width = `${(x1 - x0) * total}px`;
  layer.style.height = `${(y1 - y0) * total}px`;
  layer.dataset.mainRotation = String(rotation);
  layer.style.setProperty("--total-scale-factor", String(total));
  const end = document.createElement("div");
  end.className = "endOfContent";
  layer.replaceChildren(...box.childNodes, end);
  return { parts: tl.textContentItemsStr, divs: tl.textDivs, width: cssW, height: cssH };
}

const cancelled = () => Object.assign(new Error("Сызу тоқтатылды"), { name: "RenderingCancelledException" });
/** Сызу әдейі тоқтатылды ма (бет не ені ауысты): бұл қате емес. */
export const isCancelled = (e: unknown) => e instanceof Error && (e.name === "RenderingCancelledException" || e.name === "AbortException" || e.name === "AbortError");

/** Дәйексөзге сәйкес мәтін бөліктерін жарықтандырады, біріншісіне айналдырады. */
export function highlight(d: Drawn, quote: string | null): HTMLElement | null {
  d.divs.forEach((x) => x.classList.remove("ai-hit"));
  if (!quote) return null;
  const idx = locate(d.parts, quote);
  idx.forEach((i) => d.divs[i]?.classList.add("ai-hit"));
  return idx.length ? d.divs[idx[0]] ?? null : null;
}

export type { PDFDocumentProxy };
