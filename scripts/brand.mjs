import sharp from "sharp";
// Қолдану: node scripts/brand.mjs <wordmark.png> <mark.png>
const [word, mark] = process.argv.slice(2);
// Сөзбелгі биіктігі 185 px. Ені өзгерсе, src/lib/cert.ts ішіндегі LOGO мен logo.tsx өлшемін де жаңарт.
const wm = sharp(word).resize({ height: 185 });
await wm.clone().webp({ quality: 92, alphaQuality: 100 }).toFile("public/brand/hisi.webp");
await wm.clone().png({ compressionLevel: 9 }).toFile("public/brand/hisi.png");
const circle = Buffer.from('<svg width="900" height="900"><circle cx="450" cy="450" r="449" fill="#fff"/></svg>');
const round = await sharp(mark).ensureAlpha().composite([{ input: circle, blend: "dest-in" }]).png().toBuffer();
for (const s of [512, 192, 64]) await sharp(round).resize(s, s).png().toFile(`public/brand/mark-${s}.png`);
const inner = await sharp(round).resize(400, 400).png().toBuffer();
const flat = await sharp({ create: { width: 512, height: 512, channels: 4, background: "#DE6734" } }).composite([{ input: inner, left: 56, top: 56 }]).png().toBuffer();
await sharp(flat).toFile("public/brand/maskable-512.png");
await sharp(flat).resize(180, 180).toFile("public/brand/mark-180.png");
