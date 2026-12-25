// HiSi AI браузерде қолданатын файлдарды public/vendor қалтасына көшіреді (npm run build алдында өзі жүреді):
//   pdfjs/     — PDF оқу жұмысшысы, кириллица қаріптерінің картасы (cmaps), стандарт қаріптер, wasm декодерлер
//   tesseract/ — мәтін тану (OCR) жұмысшысы, ядросы және қазақ, орыс тілдерінің деректері
// Файлдар өз сайттан беріледі: сыртқы CDN-ге сұрау кетпейді.
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = join(root, "node_modules");
const out = join(root, "public", "vendor");

const files = [
  ["pdfjs-dist/build/pdf.worker.min.mjs", "pdfjs/pdf.worker.min.mjs"],
  ["pdfjs-dist/cmaps", "pdfjs/cmaps"],
  ["pdfjs-dist/standard_fonts", "pdfjs/standard_fonts"],
  ["pdfjs-dist/wasm", "pdfjs/wasm"],
  ["pdfjs-dist/iccs", "pdfjs/iccs"],
  ["tesseract.js/dist/worker.min.js", "tesseract/worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract/core/tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract/core/tesseract-core-simd-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["@tesseract.js-data/kaz/4.0.0_best_int/kaz.traineddata.gz", "tesseract/lang/kaz.traineddata.gz"],
  ["@tesseract.js-data/rus/4.0.0_best_int/rus.traineddata.gz", "tesseract/lang/rus.traineddata.gz"],
];

rmSync(out, { recursive: true, force: true });
let bytes = 0;
const size = (p) => { const s = statSync(p); if (s.isFile()) return s.size; return 0; };
for (const [from, to] of files) {
  const src = join(nm, from);
  if (!existsSync(src)) { console.error(`[vendor-ai] табылмады: ${from} (npm install жасалды ма?)`); process.exit(1); }
  const dst = join(out, to);
  mkdirSync(dirname(dst), { recursive: true });
  cpSync(src, dst, { recursive: true, filter: (p) => !/\.(map|md)$|LICENSE_?\w*$/.test(p) || /LICENSE/.test(to) });
  bytes += size(src);
}
console.log(`[vendor-ai] public/vendor дайын (${files.length} жол, ${(bytes / 1048576).toFixed(1)} МБ файлдар + қалталар)`);
