import "server-only";
import { type Db, plainPg } from "./index";

/** drizzle/ папкасындағы миграцияларды ретімен қолданады. */
export async function migrateDb(db: Db, url: string, folder = "./drizzle") {
  if (url.startsWith("pglite:")) { const { migrate } = await import("drizzle-orm/pglite/migrator"); await migrate(db as unknown as Parameters<typeof migrate>[0], { migrationsFolder: folder }); return; }
  if (plainPg()) { const { migrate } = await import("drizzle-orm/node-postgres/migrator"); await migrate(db as unknown as Parameters<typeof migrate>[0], { migrationsFolder: folder }); return; }
  const { migrate } = await import("drizzle-orm/neon-serverless/migrator");
  await migrate(db as unknown as Parameters<typeof migrate>[0], { migrationsFolder: folder });
}
