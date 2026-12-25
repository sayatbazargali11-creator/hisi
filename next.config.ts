import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  // Next.js өз жүктегішін inline скриптпен береді. wasm-unsafe-eval — PDF пен мәтін тану (OCR) модульдеріне (WebAssembly).
  // www.youtube.com, player.kinescope.io — YouTube мен Kinescope ойнатқыштарының ресми API-і (видеосабақтар: көрген жерді сақтау, тайм-кодқа өту)
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.youtube.com https://player.kinescope.io${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Видеосабақтар: видео өз сайттан, ал әкімші жүктер алдында файлдан кадр алғанда blob:
  "media-src 'self' blob:",
  // YouTube видеосабақтары: ойнатқыш youtube-nocookie.com-нан ашылады (жарнамалық бақылау cookie-лері азырақ); Kinescope ойнатқышы kinescope.io-дан
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com https://kinescope.io",
  // HiSi AI: PDF пен OCR жұмысшылары (worker) өз сайттан не blob-тан
  "worker-src 'self' blob:",
  // vercel.com — кітаптың PDF-ін Vercel Blob қоймасына тікелей жүктеу
  `connect-src 'self' https://vercel.com https://*.blob.vercel-storage.com${dev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Сол жақ төменгі бұрышта бүркіт тұрады, әзірлеу белгісі оң жаққа шығады
  devIndicators: { position: "bottom-right" },
  serverExternalPackages: ["@electric-sql/pglite", "ws"],
  turbopack: {
    root: import.meta.dirname,
    // Сервер режимінде ойын сұрақтары мен дұрыс жауаптар JS файлдарына түспейді: олар тек /api/content арқылы, оқушының құқығына қарай беріледі
    resolveAlias: process.env.NEXT_PUBLIC_HISTORICA_SERVER === "1" ? { "@/content/local": "./src/content/none.ts" } : {},
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Микрофон тек өз сайтта: HiSi AI-ға дауыспен сұрақ қою (браузердің өз рұқсатымен)
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default config;
