import "server-only";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { type AdminBonus, BONUS_MIME, type Bonus, type BonusKind, MAX_BONUSES } from "@/lib/videos";
import { blobSize, diskSize, removeFile, storageMode, writePart, PART } from "./ai/files";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { contentError, isPdf, isZip, serveNamed } from "./office";
import { logAdmin } from "./rating";
import { bonusBytes } from "./settings";
import type { Me } from "./users";

/*
 * Видео астындағы бонус: PDF пен PPTX файлдар (конспект, кесте, карта, презентация). Түрі файлдың жолынан белгілі (bonus/<id>.pdf | .pptx). Файл HiSi AI кітаптары тұрған жабық қоймада сақталады
 * (Vercel Blob не сервердің дискі) және тек сабақты аша алатын оқушыға беріледі. reward = true болса, сабақ аяқталған соң ғана.
 * Бір файлдың шегі — «limits» баптауындағы bonusMb (бұрын 10 МБ, қазір 30 МБ), бір сабақта бес файлға дейін. Файл бөліктеп не Blob-қа тікелей
 * жүктеледі, сондықтан шек сервер функциясының 4,5 МБ көлеміне тірелмейді. HiSi AI оқулықтарының шегіне қатысы жоқ.
 */

const B = s.videoBonuses;
const needAdmin = (me: Me) => { if (me.role !== "admin") throw new HttpError(403, "Бонус файлдарын тек әкімші қосады."); };
const KINDS = ["pdf", "pptx"] as const satisfies readonly BonusKind[];
export const bonusKind = z.enum(KINDS);
export const bonusPath = (id: string, kind: BonusKind = "pdf") => `bonus/${id}.${kind}`;
const kindOf = (file: string | null): BonusKind => (file?.endsWith(".pptx") ? "pptx" : "pdf");
/** Файлды қоймадан алады. Бекітілмеген жазбаның түрі белгісіз: екі жолы да тазаланады. */
async function drop(b: { id: string; storage: string; file: string | null }) {
  for (const path of b.file ? [b.file] : KINDS.map((k) => bonusPath(b.id, k))) await removeFile(b.storage, path, b.id);
}

const title = z.string().trim().min(2, "Файлдың атауын жаз.").max(120, "Атауы 120 таңбадан аспасын.");
export const bonusCreateSchema = z.object({ videoId: z.uuid(), title, reward: z.boolean(), kind: bonusKind.default("pdf"), size: z.number().int().min(100, "Файл бос.") });
export const bonusEditSchema = z.object({ title, reward: z.boolean() });

async function row(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Файл табылмады.");
  const [b] = await db.select().from(B).where(eq(B.id, id));
  if (!b) throw new HttpError(404, "Файл табылмады.");
  return b;
}

/** Жазба жасалады, файл кейін жүктеліп, confirmBonus арқылы бекітіледі: оған дейін оқушыға көрінбейді. */
export async function createBonus(db: Db, me: Me, x: z.input<typeof bonusCreateSchema>): Promise<{ id: string; storage: "blob" | "disk"; path: string }> {
  needAdmin(me);
  const storage = storageMode();
  if (storage === "none") throw new HttpError(409, "Файл сақтайтын қойма қосылмаған (Vercel Blob).");
  const [v] = await db.select({ id: s.videos.id, title: s.videos.title }).from(s.videos).where(eq(s.videos.id, x.videoId));
  if (!v) throw new HttpError(404, "Видео табылмады.");
  const max = await bonusBytes(db);
  if (x.size > max) throw new HttpError(413, `Файл ${max / 1024 / 1024} МБ-тан аспасын.`);
  // Жүктелуі үзілген ескі жазбалар орын алып тұрмасын
  const old = await db.select({ id: B.id, file: B.file, storage: B.storage }).from(B).where(eq(B.videoId, x.videoId));
  if (old.filter((b) => b.file).length >= MAX_BONUSES) throw new HttpError(409, `Бір сабаққа ең көбі ${MAX_BONUSES} файл.`);
  for (const b of old) if (!b.file) { await drop(b); await db.delete(B).where(eq(B.id, b.id)); }
  const [b] = await db.insert(B).values({ videoId: x.videoId, title: x.title, reward: x.reward, size: x.size, storage, n: old.length, createdBy: me.id }).returning({ id: B.id });
  await logAdmin(db, me.id, "video.bonus.create", b.id, { video: v.title, title: x.title, size: x.size });
  return { id: b.id, storage, path: bonusPath(b.id, x.kind) };
}

/** Дискілік қоймаға бөліктеп жазу (жергілікті не өз серверде). */
export async function writeBonusPart(db: Db, me: Me, id: string, offset: number, bytes: Uint8Array): Promise<number> {
  needAdmin(me);
  const b = await row(db, id);
  if (b.storage !== "disk") throw new HttpError(400, "Бұл файл дискке жүктелмейді.");
  if (b.file) throw new HttpError(409, "Файл жүктеліп қойған.");
  if (!bytes.length || bytes.length > PART) throw new HttpError(413, "Бөлік тым үлкен.");
  if (offset === 0 && !isPdf(bytes) && !isZip(bytes)) throw new HttpError(415, "Тек PDF не PPTX файл жүктеледі.");
  if (offset + bytes.length > b.size) throw new HttpError(400, "Файлдың көлемі сәйкес емес.");
  if (offset === 0) await removeFile("disk", null, id); // жүктеу басынан қайта басталды
  return await writePart(id, offset, bytes);
}

/** Blob-қа тікелей жүктеуге рұқсат: тек әкімші, тек осы файлдың өз жолы мен көлемі. */
export async function bonusUploadRule(db: Db, me: Me, pathname: string, payload: string | null) {
  needAdmin(me);
  const b = await row(db, String(payload ?? ""));
  const kind = KINDS.find((k) => pathname === bonusPath(b.id, k));
  if (b.storage !== "blob" || b.file || !kind) throw new HttpError(403, "Бұл файлға рұқсат жоқ.");
  return { allowedContentTypes: [BONUS_MIME[kind]], maximumSizeInBytes: b.size, addRandomSuffix: false, allowOverwrite: true };
}

/** Жүктеу біткен соң: көлемі айтылғанға тең бе, мазмұны шынымен PDF не PPTX пе. Сай келмесе, файл да, жазбасы да өшеді. */
export async function confirmBonus(db: Db, me: Me, id: string, kind: BonusKind = "pdf") {
  needAdmin(me);
  const b = await row(db, id);
  if (b.file) return;
  const path = bonusPath(id, kind);
  if ((b.storage === "blob" ? await blobSize(path) : await diskSize(id)) !== b.size) throw new HttpError(409, "Файл толық жүктелмеді. Қайта жүктеп көр.");
  const why = await contentError(b, path, kind);
  if (why) { await drop(b); await db.delete(B).where(eq(B.id, id)); throw new HttpError(415, why); }
  await db.update(B).set({ file: path }).where(eq(B.id, id));
}

export async function editBonus(db: Db, me: Me, id: string, x: z.infer<typeof bonusEditSchema>) {
  needAdmin(me);
  await row(db, id);
  await db.update(B).set({ title: x.title, reward: x.reward }).where(eq(B.id, id));
  await logAdmin(db, me.id, "video.bonus.edit", id, { title: x.title, reward: x.reward });
}

export async function deleteBonus(db: Db, me: Me, id: string) {
  needAdmin(me);
  const b = await row(db, id);
  await db.delete(B).where(eq(B.id, id));
  await drop(b);
  await logAdmin(db, me.id, "video.bonus.delete", id, { title: b.title });
}

/** Видео өшірілер алдында: жазбалары каскадпен өшеді, файлдарын осы қайтарған функция қоймадан алады. */
export async function bonusCleaner(db: Db, videoId: string): Promise<() => Promise<void>> {
  const rows = await db.select({ id: B.id, storage: B.storage, file: B.file }).from(B).where(eq(B.videoId, videoId));
  return async () => { for (const b of rows) await drop(b); };
}

/** Оқушыға: сабақтың бонустары. Жабығының атауы көрінеді, сілтемесі жоқ: reward болса, сабақты аяқтаған соң ашылады. */
export async function bonusesOf(db: Db, videoId: string, done: boolean): Promise<Bonus[]> {
  const rows = await db.select().from(B).where(and(eq(B.videoId, videoId), isNotNull(B.file))).orderBy(asc(B.n), asc(B.createdAt));
  return rows.map((b) => ({ id: b.id, title: b.title, kind: kindOf(b.file), size: b.size, reward: b.reward, url: b.reward && !done ? null : `/api/videos/bonus/${b.id}` }));
}

export async function adminBonuses(db: Db): Promise<Map<string, AdminBonus[]>> {
  const rows = await db.select().from(B).where(isNotNull(B.file)).orderBy(asc(B.n), asc(B.createdAt));
  const out = new Map<string, AdminBonus[]>();
  for (const b of rows) out.set(b.videoId, [...(out.get(b.videoId) ?? []), { id: b.id, title: b.title, kind: kindOf(b.file), size: b.size, reward: b.reward }]);
  return out;
}

/** Файлдың жазбасы: сабаққа рұқсатты шақырушы тексереді (videos: lessonFor). */
export async function bonusRow(db: Db, id: string) {
  const b = await row(db, id);
  if (!b.file) throw new HttpError(404, "Файл табылмады.");
  return b;
}

/** Файлды береді: PDF браузерде ашылады не жүктеледі (save), PPTX әрқашан жүктеледі. */
export async function serveBonus(b: { id: string; title: string; storage: string; file: string | null }, req: Request, save: boolean): Promise<Response> {
  const kind = kindOf(b.file);
  return await serveNamed(b, kind, BONUS_MIME[kind], "hisi-bonus", req, save);
}
