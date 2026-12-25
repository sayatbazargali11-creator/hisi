import "server-only";
import { and, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { COURSE, MEMBER_ONLY } from "@/lib/course";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import type { Me } from "./users";

/*
 * Видеосабақтар мен ойындарды менеджер рұқсат берген оқушы ғана ашады: course_access кестесінде күшінде тұрған жол болуы керек (рұқсатты server/sales береді).
 * Тіркелу, «Тегін диагностика», нәтижелер мен сертификаттар бәріне ашық. Әр сұрауда қайта тексеріледі: рұқсат жабылса, прогресс пен XP сақталады.
 */

const A = s.courseAccess;
type Read = Pick<Db, "select">;

/** Қызметкер: мұғалім, менеджер, әкімші. */
export const isStaff = (me: Pick<Me, "role">) => me.role !== "student";

/** Күшінде тұрған жол: басталған, мерзімі өтпеген, қайтарып алынбаған. */
export const activeNow = (courseId: string, now: number) => and(eq(A.courseId, courseId), isNull(A.revokedAt), lte(A.startsAt, new Date(now)), or(isNull(A.endsAt), gt(A.endsAt, new Date(now))));

export async function activeAccess(db: Read, userId: string, courseId = COURSE, now = Date.now()): Promise<boolean> {
  return (await db.select({ id: A.id }).from(A).where(and(eq(A.userId, userId), activeNow(courseId, now))).limit(1)).length > 0;
}

/** Рұқсаты күшінде тұрған оқушылар: оқушы → қашан ашылған. ids бос болса, бәрі. */
export async function accessOf(db: Read, ids?: string[], now = Date.now()): Promise<Map<string, number>> {
  const rows = await db.select({ id: A.userId, at: sql<string>`min(${A.startsAt})` }).from(A).where(and(ids ? inArray(A.userId, ids) : undefined, activeNow(COURSE, now))).groupBy(A.userId);
  return new Map(rows.map((r) => [r.id, new Date(r.at).getTime()]));
}

/** Видеосабақтар мен ойындар ашық па. */
export const isMember = async (db: Read, me: Pick<Me, "id" | "role">, now = Date.now()) => isStaff(me) || (await activeAccess(db, me.id, COURSE, now));
export async function needMember(db: Read, me: Pick<Me, "id" | "role">) { if (!(await isMember(db, me))) throw new HttpError(403, MEMBER_ONLY); }

export async function courseRow(db: Read, id: string) {
  const [c] = await db.select().from(s.courses).where(eq(s.courses.id, id));
  if (!c) throw new HttpError(404, "Курс табылмады.");
  return c;
}
