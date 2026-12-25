import "server-only";
import { createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { type SQL, and, desc, eq, ilike, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { REGIONS } from "@/lib/duel";
import { AUTO_NICK, nameIssue } from "@/lib/kz";
import { type Consent, POLICY } from "@/lib/consent";
import { toPhone } from "@/lib/phone";
import { GRADES, type Role } from "@/lib/progress";
import { type Source, sourceSchema } from "@/lib/source";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";

/* ───────────── Құпиясөз ───────────── */

const N = 2 ** 15, R = 8, P = 1, LEN = 32;
const derive = (password: string, salt: Buffer, n: number, r: number, p: number, len: number) =>
  new Promise<Buffer>((ok, no) => scryptCb(password.normalize("NFKC"), salt, len, { N: n, r, p, maxmem: 256 * n * r }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return ["scrypt", N, R, P, salt.toString("base64url"), (await derive(password, salt, N, R, P, LEN)).toString("base64url")].join("$");
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !key) return false;
  const want = Buffer.from(key, "base64url");
  return timingSafeEqual(want, await derive(password, Buffer.from(salt, "base64url"), Number(n), Number(r), Number(p), want.length));
}
/** Telegram ботта төлеп, құпиясөзін әлі қоймаған аккаунт: бұл мәнге ешқандай құпиясөз сай келмейді. */
export const UNSET = "unset";
/** Билеттің дерекқордағы ізі: билеттің өзі сақталмайды. */
export const seal = (ticket: string) => createHash("sha256").update(ticket).digest("base64url");
let decoy: Promise<string> | null = null;

/* ───────────── Жиілікті шектеу ───────────── */

export async function limit(db: Db, key: string, max: number, seconds: number, error = new HttpError(429, "Әрекет тым жиі қайталанды. Біраз күтіп, қайталап көр.")): Promise<void> {
  const now = Date.now();
  const t = s.rateLimits;
  const [r] = await db.insert(t).values({ key, hits: 1, resetAt: now + seconds * 1000 })
    .onConflictDoUpdate({ target: t.key, set: { hits: sql`case when ${t.resetAt} <= ${now} then 1 else ${t.hits} + 1 end`, resetAt: sql`case when ${t.resetAt} <= ${now} then ${now + seconds * 1000}::bigint else ${t.resetAt} end` } }).returning();
  if (r.hits > max) throw error;
}

/** IP мен телефонды шектеу кестесінде ашық сақтамау үшін олардан кілтпен жасалған із ғана алынады. */
export const trace = (x: string) => createHmac("sha256", process.env.AUTH_SECRET ?? "dev").update(x).digest("base64url").slice(0, 22);
export const clientKey = (h: Headers) => trace(h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local");

/* ───────────── Тіркелу және кіру ───────────── */

export const nickSchema = z.string().trim().regex(/^[\p{L}\p{N} ._-]{2,24}$/u, "Ойын аты 2–24 таңба: әріп, сан, бос орын.");
const gradeSchema = z.enum(GRADES, "Сыныбыңды таңда: 9, 10 не 11.");
/** Аты-жөні бір өріспен сұралады: тіркелуде, профильде және сертификатта сол бір мән. Кемі екі сөз. */
export const fullNameSchema = z.string().max(200, "Аты-жөні 80 таңбадан аспасын.").transform((x) => x.trim().replace(/\s+/g, " ")).superRefine((x, ctx) => { const e = nameIssue(x); if (e) ctx.addIssue({ code: "custom", message: e }); });
const account = z.object({
  login: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, "Логин 3–32 таңба: латын әріптері, сандар, нүкте."),
  password: z.string().min(10, "Құпиясөз кемінде 10 таңба болуы керек.").max(128),
  nick: nickSchema, grade: z.string().trim().min(1).max(40),
});
const noLogin = (x: { login: string; password: string }, ctx: z.RefinementCtx) => { if (x.password.toLowerCase().includes(x.login)) ctx.addIssue({ code: "custom", path: ["password"], message: "Құпиясөзде аккаунтыңның аты болмауы керек." }); };
/** Командамен ашылатын аккаунт (npm run db:seed): телефон сұралмайды. */
export const accountSchema = account.superRefine(noLogin);
export const ticketSchema = z.string().regex(/^[\w-]{43}$/, "Өтінім табылмады. Қайта тіркеліп көр.");
/** Саясаттың келіскен нұсқасы. Бет ескі болса, мәтіні де ескі, сондықтан қабылданбайды. */
export const agreeSchema = z.literal(POLICY, "Жалғастыру үшін құпиялылық саясатымен келіс. Белгі қойылған болса, бетті жаңартып, қайталап көр.");
export const phoneSchema = z.string().max(40).transform((x, ctx) => toPhone(x) ?? (ctx.addIssue({ code: "custom", message: "Қазақстан ұялы нөмірін жаз, мысалы: +7 707 123 45 67." }), z.NEVER));
export const passwordSchema = account.shape.password;
/** Құпиясөзде логин мен телефон болмауы керек. Қате болса, оның мәтінін қайтарады. */
export function weakPassword(password: string, login: string, phone?: string | null): string | null {
  if (password.toLowerCase().includes(login)) return "Құпиясөзде аккаунтыңның аты болмауы керек.";
  if (phone && password.replace(/\D/g, "").includes(phone.slice(1))) return "Құпиясөзде телефон нөмірің болмауы керек.";
  return null;
}
/** Сайттағы тіркелу: аты-жөні (firstName), телефоны, сыныбы, құпиясөзі және бір келісім. Логин мен рейтингтегі ат сұралмайды, оларды сервер өзі қояды. */
export const registerSchema = z.object({
  phone: phoneSchema, firstName: fullNameSchema, grade: gradeSchema, password: passwordSchema, agree: agreeSchema,
  /** Келу көзі: рұқсат етілген белгілер ғана (lib/source) */
  source: sourceSchema.nullish(),
}).superRefine((x, ctx) => {
  if (x.password.replace(/\D/g, "").includes(x.phone.slice(1))) ctx.addIssue({ code: "custom", path: ["password"], message: "Құпиясөзде телефон нөмірің болмауы керек." });
});
export const profileSchema = z.object({ nick: nickSchema, firstName: fullNameSchema, grade: gradeSchema, goalXp: z.number().int().min(10).max(1000), region: z.enum(REGIONS).nullable(), showRegion: z.boolean() }).partial().strict();

type NewUser = { login: string; passwordHash: string; nick: string; grade: string; phone?: string | null; consent?: Consent | null; role?: Role; firstName?: string | null; source?: Source | null };

/** Аккаунттың ішкі атауы. Оқушыға көрсетілмейді, телефоннан шығарылмайды: оқушы телефон нөмірімен кіреді. */
export const newLogin = () => `u${randomBytes(10).toString("hex")}`;
/** Рейтинг пен ойында аты-жөнінің орнына көрінетін ат. Оқушыдан сұралмайды. */
export const newNick = () => `${AUTO_NICK} ${randomInt(1000, 100_000)}`;

/** Логин не телефон бос болмаса, null қайтарады. Транзакция ішінде шақырылады. */
export async function insertUser(tx: Db, x: NewUser): Promise<string | null> {
  const [u] = await tx.insert(s.users).values({ login: x.login, phone: x.phone, consent: x.consent, passwordHash: x.passwordHash, role: x.role, firstName: x.firstName, source: x.source }).onConflictDoNothing().returning({ id: s.users.id });
  if (!u) return null;
  await tx.insert(s.profiles).values({ userId: u.id, nick: x.nick, grade: x.grade });
  return u.id;
}

/** Аккаунтты телефонсыз бірден ашады: тек командалар мен тесттерге арналған, API-ден шақырылмайды. */
export async function createUser(db: Db, x: z.infer<typeof accountSchema>, role: Role = "student"): Promise<string> {
  const passwordHash = await hashPassword(x.password);
  const id = await db.transaction((tx) => insertUser(tx, { ...x, passwordHash, role }));
  if (!id) throw new HttpError(409, "Бұл логин бос емес. Басқасын таңда.");
  return id;
}

/** device — қазір рұқсат етілген кірудің белгісі (server/device), тек серверде салыстырылады, сыртқа берілмейді. */
export interface Me { id: string; role: Role; nick: string; seen?: number; device?: string | null }

const SEEN_EVERY = 5 * 60_000;
/** «Соңғы белсенділік» (әкімшінің есебі): бес минутта бір реттен жиі жазылмайды. */
export async function touch(db: Db, me: Me, now = Date.now()) {
  if (now - (me.seen ?? 0) < SEEN_EVERY) return;
  await db.update(s.users).set({ lastSeenAt: new Date(now) }).where(eq(s.users.id, me.id));
}

/** Кіру өрісіне жазылған логин не телефон бір түрге келтіріледі. */
export const nameKey = (x: string) => toPhone(x) ?? x.trim().toLowerCase();

/**
 * Құпиясөз ізінің кілтпен жасалған қысқа белгісі. Ол кірген кезде токенге жазылады: құпиясөз ауысса, белгі де ауысады,
 * сондықтан басқа құрылғыдағы ескі кірулер жабылады. Белгіден құпиясөзді де, оның ізін де табу мүмкін емес.
 */
export const stampOf = (passwordHash: string) => trace(`pw:${passwordHash}`).slice(0, 16);

/** Логинмен де, расталған телефонмен де кіруге болады. Қайсысы қате екені айтылмайды. */
export async function authenticate(db: Db, name: string, password: string): Promise<(Me & { stamp: string }) | null> {
  const phone = toPhone(name);
  const by = async (where: SQL) => (await db.select().from(s.users).where(where))[0];
  const u = (await by(eq(s.users.login, name.trim().toLowerCase()))) ?? (phone ? await by(eq(s.users.phone, phone)) : undefined);
  const ok = await checkPassword(password, u?.passwordHash ?? (await (decoy ??= hashPassword(randomBytes(12).toString("hex")))));
  const me = u && ok && !u.disabled ? await findUser(db, u.id) : null;
  return me && { ...me, stamp: stampOf(u!.passwordHash) };
}

/**
 * Рөл әр сұрауда дерекқордан оқылады: рөлі алынған адамның ескі токені жұмыс істемейді.
 * stamp: токендегі құпиясөз белгісі. Ол қазіргі құпиясөзге сай келмесе, кіру жабық. Белгісі жоқ ескі токен әзірге жарай береді.
 */
export async function findUser(db: Db, id: string, stamp?: string): Promise<Me | null> {
  const [u] = await db.select({ id: s.users.id, role: s.users.role, disabled: s.users.disabled, hash: s.users.passwordHash, seen: s.users.lastSeenAt, nick: s.profiles.nick, device: s.userDevices.sid }).from(s.users).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id)).leftJoin(s.userDevices, eq(s.userDevices.userId, s.users.id)).where(eq(s.users.id, id));
  if (!u || u.disabled || (stamp !== undefined && stamp !== stampOf(u.hash))) return null;
  return { id: u.id, role: u.role, nick: u.nick, seen: u.seen?.getTime() ?? 0, device: u.device };
}

/** Соңғы әкімші кетіп қалса, сайтты басқаратын адам қалмайды. Екі әкімші қатар кетсе де, кемінде біреуі қалады. */
async function notLastAdmin(tx: Db, id: string, message: string) {
  const admins = await tx.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.role, "admin"), eq(s.users.disabled, false))).for("update");
  if (admins.length === 1 && admins[0].id === id) throw new HttpError(409, message);
}

/** Аккаунтты бүкіл нәтижесімен бірге біржола өшіреді: келісімді қайтару осы. */
export async function deleteUser(db: Db, who: Me, password: string): Promise<void> {
  const [u] = await db.select({ phone: s.users.phone, hash: s.users.passwordHash }).from(s.users).where(eq(s.users.id, who.id));
  if (!u || !(await checkPassword(password, u.hash))) throw new HttpError(400, "Құпиясөз қате.");
  await db.transaction(async (tx) => {
    await notLastAdmin(tx, who.id, "Сен сайттың жалғыз әкімшісісің. Алдымен басқа әкімші тағайында.");
    if (u.phone) { await tx.delete(s.pendingUsers).where(eq(s.pendingUsers.phone, u.phone)); await tx.delete(s.passwordResets).where(eq(s.passwordResets.phone, u.phone)); await tx.delete(s.tgDrafts).where(eq(s.tgDrafts.phone, u.phone)); await tx.delete(s.tgContacts).where(eq(s.tgContacts.phone, u.phone)); await tx.update(s.tgOrders).set({ fullName: null, grade: null, phone: null, consent: null, fileId: null }).where(eq(s.tgOrders.phone, u.phone)); }
    await tx.delete(s.users).where(eq(s.users.id, who.id));
  });
}

/* ───────────── Әкімшіге арналған тізім ───────────── */

export async function listUsers(db: Db, search = "") {
  const q = search.trim().slice(0, 40).replace(/[%_\\]/g, "\\$&");
  return db.select({ id: s.users.id, nick: s.profiles.nick, grade: s.profiles.grade, role: s.users.role, xp: s.profiles.xp, sessions: sql<number>`(select count(*)::int from ${s.gameSessions} where ${s.gameSessions.userId} = ${s.users.id})` })
    .from(s.users).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id)).where(q ? ilike(s.profiles.nick, `%${q}%`) : undefined).orderBy(desc(s.users.createdAt)).limit(500);
}

export async function setRole(db: Db, who: Me, id: string, role: Role) {
  if (who.role !== "admin") throw new HttpError(403, "Рөлді тек әкімші өзгерте алады.");
  await db.transaction(async (tx) => {
    if (role !== "admin") await notLastAdmin(tx, id, "Соңғы әкімшінің рөлін өзгертуге болмайды.");
    const r = await tx.update(s.users).set({ role }).where(and(eq(s.users.id, id), ne(s.users.role, role))).returning({ id: s.users.id });
    if (!r.length && !(await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.id, id))).length) throw new HttpError(404, "Пайдаланушы табылмады.");
  });
}
