import "server-only";
import { randomBytes } from "node:crypto";
import { type SQL, and, count, eq, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { type Cert, type CertRow, eraRows } from "@/lib/cert";
import { reviewOf } from "@/lib/weekly";
import { loadLive } from "./content";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";

/** Шатастыруға болатын әріптер (0/O, 1/I/L) жоқ: нөмірді қолмен теруге де ыңғайлы. */
const ABC = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const part = () => Array.from(randomBytes(4), (b) => ABC[b % ABC.length]).join("");
export const newCode = (at: number) => `HST-${new Date(at + 5 * 3_600_000).getUTCFullYear()}-${part()}-${part()}`;
export const codeSchema = z.string().trim().toUpperCase().regex(/^HST-\d{4}-[2-9A-HJ-KMNP-Z]{4}-[2-9A-HJ-KMNP-Z]{4}$/);

const C = s.ubtCertificates, G = s.gameSessions, T = s.ubtAttempts;

/** Сынаққа сертификат жазады. Бір сынаққа бір сертификат: қайта шақырылса, барын қайтарады. title бос болса — бұрынғы жаттығу сынағы. */
export async function issueCert(db: Db, userId: string, sessionId: string, x: { title: string | null; rows: CertRow[] }, at: Date): Promise<string> {
  const [{ n }] = await db.select({ n: count() }).from(G).where(and(eq(G.userId, userId), eq(G.mode, "ubt"), isNull(G.hiddenAt), lte(G.createdAt, at)));
  for (let i = 0; i < 4; i++) {
    const [r] = await db.insert(C).values({ code: newCode(at.getTime()), sessionId, userId, attempt: Math.max(1, n), rows: x.rows, title: x.title, createdAt: at }).onConflictDoNothing().returning({ code: C.code });
    if (r) return r.code;
    const [had] = await db.select({ code: C.code }).from(C).where(eq(C.sessionId, sessionId));
    if (had) return had.code;
  }
  throw new Error("сертификат нөмірі жасалмады");
}

async function readCert(db: Db, where: SQL | undefined): Promise<{ cert: Cert; name: string | null; valid: boolean } | null> {
  const [r] = await db.select({ code: C.code, title: C.title, name: C.name, attempt: C.attempt, rows: C.rows, at: G.createdAt, correct: G.correct, total: G.total, ms: G.ms, passed: G.passed, nick: s.profiles.nick, review: T.review })
    .from(C).innerJoin(G, eq(G.id, C.sessionId)).innerJoin(s.profiles, eq(s.profiles.userId, C.userId)).leftJoin(T, eq(T.sessionId, C.sessionId)).where(and(where, isNull(G.hiddenAt)));
  if (!r) return null;
  const { name, review, at, passed, ...x } = r;
  return { cert: { ...x, at: at.getTime(), passed: !!passed }, name, valid: reviewOf(review) === "ok" };
}

/** Оқушының өз сертификаты: дайын не аты-жөні бір рет жазылуы керек. Әкімшінің растауы күтілмейді. */
export type OwnCert = { state: "ready"; cert: Cert; name: string } | { state: "name"; cert: Cert; name: string };

/** Бұрынғы сынақтарға (сертификат шықпай тұрғандағы) жауаптары бойынша бірінші сұрағанда жасалады. */
export async function certForOwner(db: Db, userId: string, sessionId: string): Promise<OwnCert> {
  const mine = and(eq(C.sessionId, sessionId), eq(C.userId, userId));
  let hit = await readCert(db, mine);
  if (!hit) {
    const [x] = await db.select({ at: G.createdAt }).from(G).where(and(eq(G.id, sessionId), eq(G.userId, userId), eq(G.mode, "ubt"), isNull(G.hiddenAt)));
    if (!x) throw new HttpError(404, "Сертификат табылмады.");
    const tries = await db.select({ id: s.attempts.itemId, ok: s.attempts.correct }).from(s.attempts).where(eq(s.attempts.sessionId, sessionId));
    await issueCert(db, userId, sessionId, { title: null, rows: eraRows(await loadLive(db), tries) }, x.at);
    hit = await readCert(db, mine);
    if (!hit) throw new HttpError(404, "Сертификат табылмады.");
  }
  if (!hit.valid) throw new HttpError(404, "Бұл нәтиженің күші жойылған: сертификат берілмейді.");
  if (hit.name) return { state: "ready", cert: hit.cert, name: hit.name };
  const [u] = await db.select({ full: s.users.fullName, first: s.users.firstName }).from(s.users).where(eq(s.users.id, userId));
  return { state: "name", cert: hit.cert, name: u?.full ?? u?.first ?? "" };
}

/** Оқушы аты-жөнін растайды: сертификатқа бір рет жазылады, аккаунтында да осы мән қалады. Тіркелгенде жазғаны дайын тұрады. */
export async function nameCert(db: Db, userId: string, sessionId: string, name: string): Promise<OwnCert> {
  const own = await certForOwner(db, userId, sessionId);
  if (own.state === "ready") throw new HttpError(409, "Бұл сертификаттағы аты-жөні бекітілген. Қатесі болса, HISTORICA-ға жаз.");
  await db.transaction(async (tx) => {
    await tx.update(C).set({ name }).where(and(eq(C.sessionId, sessionId), eq(C.userId, userId), isNull(C.name)));
    await tx.update(s.users).set({ fullName: name, firstName: name }).where(eq(s.users.id, userId));
  });
  return certForOwner(db, userId, sessionId);
}

/** QR арқылы тексеру. Аты-жөні, логин, телефон қайтарылмайды: тек бүркеншік ат пен нәтиже. Күші жойылған әрекеттің нөмірі жарамсыз. */
export async function certByCode(db: Db, code: string): Promise<Cert | null> {
  const r = await readCert(db, eq(C.code, code));
  return r?.valid ? r.cert : null;
}