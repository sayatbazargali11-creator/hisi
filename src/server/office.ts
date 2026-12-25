import "server-only";
import { serveFile } from "./ai/files";

/*
 * Әкімші жүктейтін файлдарды тексеру мен беру: видео астындағы бонус (bonus.ts) пен «Материалдар» (materials.ts) ортақ қолданады.
 * Түрі атауынан емес, мазмұнынан тексеріледі: PDF «%PDF-» таңбаларынан, PPTX пен DOCX ZIP архивтің ішіндегі файлдар тізімінен.
 */

export type OfficeKind = "pdf" | "pptx" | "docx";
interface Stored { id: string; storage: string; size: number }

/** Файл шынымен PDF пе: алғашқы бес таңбасы «%PDF-». */
export const isPdf = (b: Uint8Array) => b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;
/** PPTX пен DOCX — ZIP архив: «PK» таңбаларынан басталады. */
export const isZip = (b: Uint8Array) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

const ZIP = {
  pptx: { part: "ppt/presentation.xml", what: "PPTX презентация", app: "PowerPoint" },
  docx: { part: "word/document.xml", what: "Word құжаты (DOCX)", app: "Word" },
} as const;

/** Архивтің соңындағы файлдар тізімі: ішінде керекті құжат болуы керек (PPTX, DOCX, XLSX үшеуі де ZIP), макросы бар файл алынбайды. */
const LIST = 512 * 1024;
function zipError(kind: keyof typeof ZIP, tail: Uint8Array): string | null {
  const s = Buffer.from(tail).toString("latin1");
  const z = ZIP[kind];
  if (!s.includes("PK\x05\x06") || !s.includes(z.part)) return `Бұл ${z.what} емес.`;
  return s.includes("vbaProject.bin") ? `Ішінде макрос бар файл қабылданбайды. ${z.app}-та .${kind} етіп қайта сақта.` : null;
}

/** Жүктелген файлдың бір бөлігін қоймадан оқиды (дискіден де, Blob-тан да бірдей). */
async function bytesOf(b: Stored, path: string, from: number, to: number): Promise<Uint8Array> {
  const r = await serveFile(b.storage, path, b.id, new Request("http://file/", { headers: { Range: `bytes=${from}-${to}` } }));
  return new Uint8Array(await r.arrayBuffer());
}

/** Мазмұны айтылған түрге сай ма. Сай болса null, әйтпесе әкімшіге көрсетілетін себебі. */
export async function contentError(b: Stored, path: string, kind: OfficeKind): Promise<string | null> {
  const first = await bytesOf(b, path, 0, 7);
  if (kind === "pdf") return isPdf(first) ? null : "Бұл PDF файл емес.";
  return isZip(first) ? zipError(kind, await bytesOf(b, path, Math.max(0, b.size - LIST), b.size - 1)) : `Бұл ${kind.toUpperCase()} файл емес.`;
}

/** Файлды береді. Атауы Content-Disposition-да: save — құрылғыға жүктеу, әйтпесе PDF браузерде ашылады. PPTX пен DOCX әрқашан жүктеледі. */
export async function serveNamed(b: { id: string; title: string; storage: string; file: string | null }, kind: OfficeKind, mime: string, ascii: string, req: Request, save: boolean): Promise<Response> {
  const r = await serveFile(b.storage, b.file, b.id, req);
  const name = `${b.title.replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 100) || "HiSi"}.${kind}`;
  r.headers.set("Content-Type", mime);
  r.headers.set("Content-Disposition", `${save || kind !== "pdf" ? "attachment" : "inline"}; filename="${ascii}.${kind}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  return r;
}
