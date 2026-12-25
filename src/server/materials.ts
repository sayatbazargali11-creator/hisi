import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, max } from "drizzle-orm";
import { z } from "zod";
import { type AdminMaterial, MATERIAL_KINDS, MATERIAL_MIME, MAX_MATERIALS, type Material, type MaterialKind } from "@/lib/materials";
import { isMember, needMember } from "./access";
import { PART, blobSize, diskSize, removeFile, storageMode, writePart } from "./ai/files";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { contentError, isPdf, isZip, serveNamed } from "./office";
import { logAdmin } from "./rating";
import { bonusBytes } from "./settings";
import type { Me } from "./users";

/*
 * «Материалдар»: Қазақстан тарихы пәнінен оқушыларға берілетін файлдар. Файл видео бонустары тұрған жабық қоймада (Vercel Blob не сервердің дискі) сақталады,
 * сілтемесі ешқашан ашық болмайды: әр сұрауда рұқсат тексеріліп, файлды сервердің өзі береді. Бір файлдың шегі бонуспен ортақ («limits» баптауы).
 */

const M = s.materials;
const needAdmin = (me: Me) => { if (me.role !== "admin") throw new HttpError(403, "Материалды тек әкімші қосады."); };
export const materialKind = z.enum(MATERIAL_KINDS);
export const materialPath = (id: string, kind: MaterialKind) => `materials/${id}.${kind}`;
const kindOf = (file: string | null): MaterialKind => MATERIAL_KINDS.find((k) => file?.endsWith(`.${k}`)) ?? "pdf";
async function drop(b: { id: string; storage: string; file: string | null }) {
  for (const path of b.file ? [b.file] : MATERIAL_KINDS.map((k) => materialPath(b.id, k))) await removeFile(b.storage, path, b.id);
}

const title = z.string().trim().min(2, "Материалдың атауын жаз.").max(120, "Атауы 120 таңбадан аспасын.");
const topic = z.string().trim().max(80, "Тақырыбы 80 таңбадан аспасын.").transform((x) => x.replace(/\s+/g, " "));
export const materialCreateSchema = z.object({ title, topic, kind: materialKind, size: z.number().int().min(100, "Файл бос.") });
export const materialEditSchema = z.object({ title, topic, hidden: z.boolean() });

async function row(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Материал табылмады.");
  const [b] = await db.select().from(M).where(eq(M.id, id));
  if (!b) throw new HttpError(404, "Материал табылмады.");
  return b;
}

/* ───────────── Оқушыға ───────────── */

/** Атауларын тіркелген оқушының бәрі көреді, файлдың сілтемесі тек рұқсаты барға беріледі. */
export async function materialList(db: Db, me: Me): Promise<Material[]> {
  const open = await isMember(db, me);
  const rows = await db.select().from(M).where(and(isNotNull(M.file), eq(M.hidden, false))).orderBy(asc(M.n), asc(M.createdAt));
  return rows.map((b) => ({ id: b.id, title: b.title, topic: b.topic, kind: kindOf(b.file), size: b.size, url: open ? `/api/materials/${b.id}` : null }));
}

/** Файлдың өзі. Жасырылған материалды тек әкімші аша алады. */
export async function materialFile(db: Db, me: Me, id: string, req: Request, save: boolean): Promise<Response> {
  await needMember(db, me);
  const b = await row(db, id);
  if (!b.file || (b.hidden && me.role !== "admin")) throw new HttpError(404, "Материал табылмады.");
  const kind = kindOf(b.file);
  return await serveNamed(b, kind, MATERIAL_MIME[kind], "hisi-material", req, save);
}

/* ───────────── Әкімшіге ───────────── */

export async function adminMaterials(db: Db, me: Me): Promise<{ ready: boolean; maxMb: number; list: AdminMaterial[] }> {
  needAdmin(me);
  const rows = await db.select().from(M).where(isNotNull(M.file)).orderBy(asc(M.n), asc(M.createdAt));
  return {
    ready: storageMode() !== "none", maxMb: (await bonusBytes(db)) / 1024 / 1024,
    list: rows.map((b) => ({ id: b.id, title: b.title, topic: b.topic, kind: kindOf(b.file), size: b.size, url: `/api/materials/${b.id}`, hidden: b.hidden })),
  };
}

/** Үзілген жүктеудің жазбасы бір күннен кейін тазаланады: қатар жүріп жатқан басқа жүктеуге тимейді. */
const STALE = 24 * 3_600_000;

/** Жазба жасалады, файл кейін жүктеліп, confirmMaterial арқылы бекітіледі: оған дейін ешкімге көрінбейді. */
export async function createMaterial(db: Db, me: Me, x: z.output<typeof materialCreateSchema>): Promise<{ id: string; storage: "blob" | "disk"; path: string }> {
  needAdmin(me);
  const storage = storageMode();
  if (storage === "none") throw new HttpError(409, "Файл сақтайтын қойма қосылмаған (Vercel Blob).");
  const most = await bonusBytes(db);
  if (x.size > most) throw new HttpError(413, `Файл ${most / 1024 / 1024} МБ-тан аспасын.`);
  if ((await db.$count(M, isNotNull(M.file))) >= MAX_MATERIALS) throw new HttpError(409, `Ең көбі ${MAX_MATERIALS} материал. Жаңасын қосу үшін ескісін өшір.`);
  const old = await db.select({ id: M.id, file: M.file, storage: M.storage }).from(M).where(and(isNull(M.file), lt(M.createdAt, new Date(Date.now() - STALE))));
  for (const b of old) { await drop(b); await db.delete(M).where(eq(M.id, b.id)); }
  const [last] = await db.select({ n: max(M.n) }).from(M);
  const [b] = await db.insert(M).values({ title: x.title, topic: x.topic, size: x.size, storage, n: (last?.n ?? -1) + 1, createdBy: me.id }).returning({ id: M.id });
  await logAdmin(db, me.id, "material.create", b.id, { title: x.title, topic: x.topic, size: x.size });
  return { id: b.id, storage, path: materialPath(b.id, x.kind) };
}

/** Дискілік қоймаға бөліктеп жазу (жергілікті не өз серверде). */
export async function writeMaterialPart(db: Db, me: Me, id: string, offset: number, bytes: Uint8Array): Promise<number> {
  needAdmin(me);
  const b = await row(db, id);
  if (b.storage !== "disk") throw new HttpError(400, "Бұл файл дискке жүктелмейді.");
  if (b.file) throw new HttpError(409, "Файл жүктеліп қойған.");
  if (!bytes.length || bytes.length > PART) throw new HttpError(413, "Бөлік тым үлкен.");
  if (offset === 0 && !isPdf(bytes) && !isZip(bytes)) throw new HttpError(415, "Тек PDF, PPTX не DOCX файл жүктеледі.");
  if (offset + bytes.length > b.size) throw new HttpError(400, "Файлдың көлемі сәйкес емес.");
  if (offset === 0) await removeFile("disk", null, id); // жүктеу басынан қайта басталды
  return await writePart(id, offset, bytes);
}

/** Blob-қа тікелей жүктеуге рұқсат: тек әкімші, тек осы файлдың өз жолы мен көлемі. */
export async function materialUploadRule(db: Db, me: Me, pathname: string, payload: string | null) {
  needAdmin(me);
  const b = await row(db, String(payload ?? ""));
  const kind = MATERIAL_KINDS.find((k) => pathname === materialPath(b.id, k));
  if (b.storage !== "blob" || b.file || !kind) throw new HttpError(403, "Бұл файлға рұқсат жоқ.");
  return { allowedContentTypes: [MATERIAL_MIME[kind]], maximumSizeInBytes: b.size, addRandomSuffix: false, allowOverwrite: true };
}

/** Жүктеу біткен соң: көлемі айтылғанға тең бе, мазмұны айтылған түрге сай ма. Сай келмесе, файл да, жазбасы да өшеді. */
export async function confirmMaterial(db: Db, me: Me, id: string, kind: MaterialKind) {
  needAdmin(me);
  const b = await row(db, id);
  if (b.file) return;
  const path = materialPath(id, kind);
  if ((b.storage === "blob" ? await blobSize(path) : await diskSize(id)) !== b.size) throw new HttpError(409, "Файл толық жүктелмеді. Қайта жүктеп көр.");
  const why = await contentError(b, path, kind);
  if (why) { await drop(b); await db.delete(M).where(eq(M.id, id)); throw new HttpError(415, why); }
  await db.update(M).set({ file: path }).where(eq(M.id, id));
}

export async function editMaterial(db: Db, me: Me, id: string, x: z.output<typeof materialEditSchema>) {
  needAdmin(me);
  await row(db, id);
  await db.update(M).set({ title: x.title, topic: x.topic, hidden: x.hidden }).where(eq(M.id, id));
  await logAdmin(db, me.id, "material.edit", id, { title: x.title, topic: x.topic, hidden: x.hidden });
}

/** Реті: экрандағы тізім толық келеді, сол қалпында сақталады. Тізімде жоқ жазбаға тимейді. */
export async function orderMaterials(db: Db, me: Me, ids: string[]) {
  needAdmin(me);
  const known = new Set((await db.select({ id: M.id }).from(M).where(inArray(M.id, ids))).map((x) => x.id));
  const list = [...new Set(ids)].filter((id) => known.has(id));
  await db.transaction(async (tx) => { for (const [n, id] of list.entries()) await tx.update(M).set({ n }).where(eq(M.id, id)); });
  await logAdmin(db, me.id, "material.order", "all", { n: list.length });
}

export async function deleteMaterial(db: Db, me: Me, id: string) {
  needAdmin(me);
  const b = await row(db, id);
  await db.delete(M).where(eq(M.id, id));
  await drop(b);
  await logAdmin(db, me.id, "material.delete", id, { title: b.title });
}
