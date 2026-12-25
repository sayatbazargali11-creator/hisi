import fs from "node:fs";

/** .env.local пен .env файлдарын оқиды. Ортада бар айнымалыға тимейді. */
for (const f of [".env.local", ".env"]) if (fs.existsSync(f)) process.loadEnvFile(f);

export const url = process.env.DATABASE_URL ?? "";
if (!url) { console.error("DATABASE_URL орнатылмаған. .env.example файлын .env.local деп көшіріп, толтыр."); process.exit(1); }
