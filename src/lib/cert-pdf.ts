/**
 * Сертификаттың PDF нұсқасы: экрандағы парақтың дәл сол фигуралары A4 бетке векторлық түрде салынады.
 * pdf-lib тек батырма басылғанда жүктеледі. Артефакт нұсқасында бұл файлдың орнына artifact/cert-pdf.ts қолданылады.
 */
import { type Face, PAGE, type Shape, qrPath, qrRuns } from "./cert";

type Bytes = Uint8Array | ArrayBuffer;
/** fonts — парақта қолданылған қаріптер, images — img фигураларының суреттері (JPEG), кілті — src. */
export interface CertFiles { fonts: Partial<Record<Face, Bytes>>; logo: Bytes; images?: Record<string, Bytes> }

export const PDF_READY = true;

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];

export async function certPdf(shapes: Shape[], files: CertFiles, meta: { title: string; subject?: string }, size: { w: number; h: number } = PAGE): Promise<Uint8Array> {
  const [{ PDFDocument, rgb, degrees }, { default: fontkit }] = await Promise.all([import("pdf-lib"), import("@pdf-lib/fontkit")]);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(meta.title);
  doc.setAuthor("HiSi");
  doc.setCreator("HiSi");
  doc.setProducer("HiSi");
  doc.setSubject(meta.subject ?? "Сынақ ҰБТ нәтижесі. Ресми ҰБТ нәтижесі емес.");
  const fonts = Object.fromEntries(await Promise.all((Object.keys(files.fonts) as Face[]).map(async (f) => [f, await doc.embedFont(files.fonts[f]!, { subset: true })] as const))) as Record<Face, Awaited<ReturnType<typeof doc.embedFont>>>;
  const logo = await doc.embedPng(files.logo);
  const images = Object.fromEntries(await Promise.all(Object.entries(files.images ?? {}).map(async ([src, b]) => [src, await doc.embedJpg(b)] as const)));
  // A4: тік не көлденең
  const [W, H] = size.w > size.h ? [841.89, 595.28] : [595.28, 841.89], k = W / size.w;
  const page = doc.addPage([W, H]);
  const Y = (y: number) => H - y * k;
  const color = (h: string) => rgb(...hex(h));
  for (const s of shapes) {
    switch (s.k) {
      case "rect": page.drawRectangle({ x: s.x * k, y: Y(s.y + s.h), width: s.w * k, height: s.h * k, color: color(s.fill), opacity: s.o }); break;
      case "line": page.drawLine({ start: { x: s.x1 * k, y: Y(s.y1) }, end: { x: s.x2 * k, y: Y(s.y2) }, thickness: s.w * k, color: color(s.color), dashArray: s.dash?.map((d) => d * k), opacity: s.o }); break;
      // drawSvgPath сызық қалыңдығын масштабпен бірге көбейтеді, сондықтан ол пиксельмен беріледі
      case "path": page.drawSvgPath(s.d, { x: 0, y: H, scale: k, ...(s.fill ? { color: color(s.fill), opacity: s.o } : {}), ...(s.w > 0 ? { borderColor: color(s.color), borderWidth: s.w, borderOpacity: s.o } : {}) }); break;
      case "logo": page.drawImage(logo, { x: s.x * k, y: Y(s.y + s.h), width: s.w * k, height: s.h * k, opacity: s.o }); break;
      case "img": page.drawImage(images[s.src], { x: s.x * k, y: Y(s.y + s.h), width: s.w * k, height: s.h * k }); break;
      case "qr": { const q = qrRuns(s.value); page.drawSvgPath(qrPath(q.runs), { x: s.x * k, y: Y(s.y), scale: (s.size / q.size) * k, color: color(s.color ?? "#111111") }); break; }
      case "text": {
        if (!s.s) break;
        const f = fonts[s.face], size = s.size * k, w = f.widthOfTextAtSize(s.s, size);
        // Тураланған мәтіннің басы бұрылған негіз сызығы бойымен жылжиды. Экранда бұрыш сағат тілімен, PDF-те керісінше.
        const shift = s.align === "c" ? w / 2 : s.align === "r" ? w : 0, a = ((s.rot ?? 0) * Math.PI) / 180;
        page.drawText(s.s, { x: s.x * k - shift * Math.cos(a), y: Y(s.y) + shift * Math.sin(a), size, font: f, color: color(s.color), opacity: s.o, ...(s.rot ? { rotate: degrees(-s.rot) } : {}) });
      }
    }
  }
  return doc.save();
}
