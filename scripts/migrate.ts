import { url } from "./env";
import { connect } from "../src/server/db";
import { migrateDb } from "../src/server/db/migrate";

await migrateDb(await connect(url), url);
console.log("Миграция аяқталды.");
process.exit(0);
