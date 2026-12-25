import "server-only";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

const PGLITE = "pglite:";

/** DATABASE_DRIVER=pg болса, кәдімгі PostgreSQL сервері (өз VPS, мысалы Қазақстандағы). Әйтпесе бұрынғыдай Neon. */
export function plainPg(): boolean {
  return process.env.DATABASE_DRIVER === "pg";
}

/**
 * DATABASE_URL
 *   postgres://…      Neon (өндірістік нұсқа) немесе DATABASE_DRIVER=pg болса кәдімгі PostgreSQL
 *   pglite:./.data/db  жергілікті файлдағы PostgreSQL, бөлек сервер орнатудың қажеті жоқ
 *   pglite:memory      тек жадта, тесттерге арналған
 */
export async function connect(url: string): Promise<Db> {
  if (url.startsWith(PGLITE)) {
    const [{ PGlite }, { drizzle }] = await Promise.all([import("@electric-sql/pglite"), import("drizzle-orm/pglite")]);
    const dir = url.slice(PGLITE.length);
    if (dir !== "memory") (await import("node:fs")).mkdirSync(dir, { recursive: true });
    return drizzle({ client: dir === "memory" ? new PGlite() : new PGlite(dir), schema }) as unknown as Db;
  }
  if (plainPg()) {
    // Ұзақ жұмыс істейтін Node процесі: байланыстар пулы ашық тұрады. Көлемін DATABASE_POOL береді (әдепкі 20).
    const [{ Pool }, { drizzle }] = await Promise.all([import("pg"), import("drizzle-orm/node-postgres")]);
    const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL) || 20, idleTimeoutMillis: 30_000 });
    pool.on("error", (e: Error) => console.error("[db]", e.message));
    return drizzle({ client: pool, schema }) as unknown as Db;
  }
  const [{ Pool, neonConfig }, { drizzle }, { attachDatabasePool }] = await Promise.all([import("@neondatabase/serverless"), import("drizzle-orm/neon-serverless"), import("@vercel/functions")]);
  if (typeof WebSocket === "undefined") neonConfig.webSocketConstructor = (await import("ws")).default;
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5_000 });
  pool.on("error", (e: Error) => console.error("[db]", e.message));
  // Vercel функцияны қатырып қоймас бұрын бос байланыстар жабылады, әйтпесе келесі сұрауға үзілген байланыс тиеді
  attachDatabasePool(pool);
  return drizzle({ client: pool, schema }) as unknown as Db;
}

const g = globalThis as unknown as { __historicaDb?: Promise<Db> };

/** Бір процеске бір байланыс. Айнымалы орнатылмаса, қате анық көрінеді. */
export function getDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL орнатылмаған. .env.example файлын қара.");
  return (g.__historicaDb ??= connect(url).catch((e) => { g.__historicaDb = undefined; throw e; }));
}
