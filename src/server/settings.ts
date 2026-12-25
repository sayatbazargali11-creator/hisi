import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { SECTIONS_OFF, SECTION_OFF, type SectionId, type Sections, sectionOf, sectionsSchema } from "@/lib/sections";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { logAdmin } from "./rating";
import type { Me } from "./users";

type Read = Pick<Db, "select">;

/** settings кестесіндегі бір баптау. Жоқ не бүлінген болса, бастапқы мәні. Жаңа өріс қосылса, ескі жазбада бастапқысы алынады. */
export async function readSetting<T extends object>(db: Read, key: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  const [r] = await db.select({ value: s.settings.value }).from(s.settings).where(eq(s.settings.key, key));
  if (!r) return fallback;
  const v = schema.safeParse({ ...fallback, ...(r.value as object) });
  return v.success ? v.data : fallback;
}

export async function writeSetting(db: Db, me: Me, key: string, value: object, what: string) {
  if (me.role !== "admin") throw new HttpError(403, "Баптауды тек әкімші өзгертеді.");
  await db.insert(s.settings).values({ key, value }).onConflictDoUpdate({ target: s.settings.key, set: { value, updatedAt: new Date() } });
  await logAdmin(db, me.id, what, key, value);
}

/* ───────────── Бөлімдер ───────────── */

export const readSections = (db: Read): Promise<Sections> => readSetting(db, "sections", sectionsSchema, SECTIONS_OFF);
export async function saveSections(db: Db, me: Me, x: Sections) { await writeSetting(db, me, "sections", x, "Бөлімдерді қосу-өшіру"); return x; }

/** Өшірулі бөлімнің API-і де жабық: тікелей сұрау жіберіп кіруге болмайды. */
export async function needSection(db: Read, id: SectionId) {
  if (!(await readSections(db))[id]) throw new HttpError(403, SECTION_OFF);
}
/** Хабарлама не ұсыныс жабық бөлімге апарса, оқушыға жіберілмейді. */
export const openHref = (on: Sections) => (x: { href: string }) => { const id = sectionOf(x.href); return !id || on[id]; };

/* ───────────── Шектер ───────────── */

const MB = 1024 * 1024;
/**
 * Бір бонус файлдың шегі, МБ. Бұрын 10 МБ болған, 2026-12-24 тапсырмасымен 20 МБ қосылды: 30.
 * Осы бір мән клиентке, жүктеу бөліктеріне, Blob рұқсатына және соңғы тексеруге ортақ. Әкімші «Баптау» бетінде өзгертеді.
 */
export const BONUS_MB = { was: 10, add: 20, min: 1, max: 100 } as const;
const limitsSchema = z.object({ bonusMb: z.number().int().min(BONUS_MB.min).max(BONUS_MB.max) });
export type Limits = z.infer<typeof limitsSchema>;
export { limitsSchema };
export const readLimits = (db: Read): Promise<Limits> => readSetting(db, "limits", limitsSchema, { bonusMb: BONUS_MB.was + BONUS_MB.add });
export async function saveLimits(db: Db, me: Me, x: Limits) { await writeSetting(db, me, "limits", x, "Файл шегі"); return x; }
export const bonusBytes = async (db: Read) => (await readLimits(db)).bonusMb * MB;