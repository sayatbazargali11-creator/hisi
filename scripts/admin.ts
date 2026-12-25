/**
 * Тіркелген пайдаланушыны әкімші етеді: npm run db:admin -- <логин немесе телефон>
 * Құпиясөз сұралмайды: адам алдымен сайтта өзі тіркеледі.
 */
import { url } from "./env";
import { eq } from "drizzle-orm";
import { connect, schema as s } from "../src/server/db";
import { toPhone } from "../src/lib/phone";

const arg = process.argv[2]?.trim() ?? "";
if (!arg) { console.error("Логинді не телефонды жаз: npm run db:admin -- <логин немесе телефон>"); process.exit(1); }
const phone = toPhone(arg);
const db = await connect(url);
const [u] = await db.update(s.users).set({ role: "admin" }).where(phone ? eq(s.users.phone, phone) : eq(s.users.login, arg.toLowerCase())).returning({ login: s.users.login, role: s.users.role });
if (!u) { console.error(phone ? "Бұл телефонмен тіркелген аккаунт табылмады. Алдымен сайтта тіркел." : `«${arg}» логині табылмады. Алдымен сайтта тіркел.`); process.exit(1); }
console.log(`${u.login}: ${u.role}`);
process.exit(0);
