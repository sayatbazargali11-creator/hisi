/**
 * Бастапқы контентті дерекқорға енгізеді.
 *   npm run db:seed              бар материалға тимейді, тек жетіспейтінін қосады
 *   npm run db:seed -- --force   барлық демо материалды бастапқы қалпына қайтарады
 * ADMIN_LOGIN мен ADMIN_PASSWORD берілсе, бірінші әкімші аккаунтын да ашады.
 */
import { url } from "./env";
import { seedContent } from "../src/server/content";
import { connect } from "../src/server/db";
import { accountSchema, createUser } from "../src/server/users";

const db = await connect(url);
console.log(`${await seedContent(db, process.argv.includes("--force"))} материал енгізілді.`);
const { ADMIN_LOGIN, ADMIN_PASSWORD } = process.env;
if (ADMIN_LOGIN && ADMIN_PASSWORD) {
  const x = accountSchema.safeParse({ login: ADMIN_LOGIN, password: ADMIN_PASSWORD, nick: "Әкімші", grade: "Мұғалім" });
  if (!x.success) { console.error(x.error.issues.map((i) => i.message).join("\n")); process.exit(1); }
  await createUser(db, x.data, "admin").then(() => console.log("Әкімші аккаунты ашылды."), (e: Error) => console.log(e.message));
}
process.exit(0);
