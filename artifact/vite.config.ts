import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: at("."),
  base: "./",
  publicDir: at("../public"),
  plugins: [
    react(),
    // Артефакт оқшауланған жақтауда ашылады, сондықтан қарапайым скрипт сенімдірек
    { name: "plain-script", enforce: "post", apply: "build", transformIndexHtml: { order: "post", handler: (h) => h.replace("type=\"module\" crossorigin", "defer").replace("stylesheet\" crossorigin", "stylesheet\"") } },
    // pdf.js пен OCR файлдары (public/vendor, ~20 МБ) тек сайтқа керек: артефактқа салынбайды
    { name: "no-ai-vendor", apply: "build", closeBundle: () => rmSync(at("./dist/vendor"), { recursive: true, force: true }) },
  ],
  css: { postcss: at("..") },
  resolve: {
    alias: [
      { find: "@/lib/nav", replacement: at("./nav.tsx") },
      { find: "@/lib/cert-pdf", replacement: at("./cert-pdf.ts") },
      { find: "@/lib/ai/pdf", replacement: at("./ai-pdf.ts") },
      { find: /^@\//, replacement: `${at("../src")}/` },
    ],
  },
  define: { "process.env.NEXT_PUBLIC_HISTORICA_SERVER": '""' },
  server: { port: 4173, strictPort: true },
  build: {
    outDir: at("./dist"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { onLog: (level, log, next) => { if (log.code !== "EMPTY_IMPORT_META") next(level, log); }, output: { format: "iife", codeSplitting: false, entryFileNames: "app.js", assetFileNames: (x) => (x.names?.[0]?.endsWith(".css") ? "app.css" : "fonts/[name][extname]") } },
  },
});
