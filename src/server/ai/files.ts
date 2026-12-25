import "server-only";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { HttpError } from "../http";

/**
 * Кітаптардың түпнұсқа PDF файлдары қайда сақталады:
 *   blob — Vercel Blob (BLOB_READ_WRITE_TOKEN қойылса), жабық (private) режимде;
 *   disk — сервердің дискі (жергілікті тексеру, өз VPS), AI_FILES_DIR не ./.data/files;
 *   none — Vercel-де Blob қосылмаған: файл сақталмайды, кітап мәтінмен ғана ашылады.
 */
export type Storage = "blob" | "disk" | "none";
export const storageMode = (): Storage => (process.env.BLOB_READ_WRITE_TOKEN?.trim() ? "blob" : process.env.VERCEL ? "none" : "disk");

// Дискідегі қойма тек жергілікті не өз серверде: Vercel-ге жариялағанда бүкіл жоба функцияға қосылып кетпесін (turbopackIgnore)
const dir = () => resolve(/* turbopackIgnore: true */ process.env.AI_FILES_DIR?.trim() || "./.data/files");
/** Файл аты тек құжаттың id-інен құралады: жолға бөгде таңба кірмейді. */
const diskPath = (docId: string) => { if (!/^[0-9a-f-]{36}$/.test(docId)) throw new HttpError(400, "Құжат табылмады."); return join(/* turbopackIgnore: true */ dir(), `${docId}.pdf`); };
export const blobPath = (docId: string) => `books/${docId}.pdf`;

export const MAX_FILE = 300 * 1024 * 1024;
/** Дискке бір сұраумен жіберілетін бөлік (Vercel-дің 4,5 МБ шегінен аз). */
export const PART = 3 * 1024 * 1024;

/** Дискке файлдың келесі бөлігін жазады. offset — сервердегі қазіргі көлемге тең болуы керек (қайталанған бөлік екі рет жазылмайды). */
export async function writePart(docId: string, offset: number, bytes: Uint8Array): Promise<number> {
  await mkdir(dir(), { recursive: true });
  const p = diskPath(docId);
  const size = await stat(p).then((x) => x.size, () => 0);
  if (offset !== size) {
    if (offset + bytes.length === size) return size; // бұл бөлік бұрын жазылған
    throw new HttpError(409, "Файл бөлігі ретімен келмеді. Жүктеуді қайта баста.");
  }
  if (size + bytes.length > MAX_FILE) throw new HttpError(413, "Файл тым үлкен (300 МБ-тан аспасын).");
  await appendFile(p, bytes);
  return size + bytes.length;
}

export async function diskSize(docId: string): Promise<number> {
  return stat(diskPath(docId)).then((x) => x.size, () => 0);
}

export async function removeFile(storage: string | null, file: string | null, docId: string) {
  try {
    if (storage === "disk") await rm(diskPath(docId), { force: true });
    else if (storage === "blob" && file) { const { del } = await import("@vercel/blob"); await del(file); }
  } catch (e) { console.error("[ai] файлды өшіру", e instanceof Error ? e.message : e); }
}

/** Range сұрауын талдайды: «bytes=0-65535». */
function range(h: string | null, size: number): [number, number] | null {
  const m = h && /^bytes=(\d*)-(\d*)$/.exec(h.trim());
  if (!m) return null;
  let a = m[1] === "" ? NaN : Number(m[1]);
  let b = m[2] === "" ? size - 1 : Number(m[2]);
  if (Number.isNaN(a)) { a = Math.max(0, size - b); b = size - 1; }
  if (a > b || a >= size) return null;
  return [a, Math.min(b, size - 1)];
}

const base = { "Content-Type": "application/pdf", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" };

/** Файлды бөліктеп береді: pdf.js тек керек беттерді жүктейді. Рұқсатты шақырушы тексереді. */
export async function serveFile(storage: string | null, file: string | null, docId: string, req: Request): Promise<Response> {
  const want = req.headers.get("range");
  if (storage === "disk") {
    const p = diskPath(docId);
    const size = await stat(p).then((x) => x.size, () => -1);
    if (size < 0) throw new HttpError(404, "Файл табылмады.");
    const r = range(want, size);
    if (want && !r) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const [a, b] = r ?? [0, size - 1];
    const body = Readable.toWeb(createReadStream(p, { start: a, end: b })) as ReadableStream;
    return new Response(body, { status: r ? 206 : 200, headers: { ...base, "Content-Length": String(b - a + 1), ...(r ? { "Content-Range": `bytes ${a}-${b}/${size}` } : {}) } });
  }
  if (storage === "blob" && file) {
    const { get } = await import("@vercel/blob");
    const res = await get(file, { access: "private", headers: want ? { Range: want } : undefined });
    if (!res || !res.stream) throw new HttpError(404, "Файл табылмады.");
    const cr = res.headers.get("content-range");
    const len = res.headers.get("content-length");
    return new Response(res.stream, { status: cr ? 206 : 200, headers: { ...base, ...(len ? { "Content-Length": len } : {}), ...(cr ? { "Content-Range": cr } : {}) } });
  }
  throw new HttpError(404, "Бұл кітаптың PDF файлы серверде сақталмаған. Мәтінмен ашылады.");
}

/** Blob-қа жүктелген файлдың бар екенін және көлемін тексереді. */
export async function blobSize(file: string): Promise<number | null> {
  const { head } = await import("@vercel/blob");
  try { return (await head(file)).size; } catch { return null; }
}
