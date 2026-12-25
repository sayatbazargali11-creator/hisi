import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Profile } from "@/lib/progress";
import { ITEMS, canBuy, canWear, withWorn } from "@/lib/shop";
import { type Db, schema as s } from "./db";
import { HttpError } from "./http";
import { readProfile } from "./progress";

export const buySchema = z.object({ item: z.string().regex(/^[a-z]{2,20}$/) });
export const wearSchema = z.object({ item: z.string().regex(/^[a-z]{2,20}$/), on: z.boolean() });

/**
 * Дүкеннен зат алады. Баға мен әмиянды сервер өзі тексереді, клиенттің айтқан бағасы ескерілмейді.
 * Бір оқушының қатар келген сұраулары кезекпен өтеді, сондықтан бір XP екі рет жұмсалмайды.
 */
export async function buy(db: Db, userId: string, itemId: string, now = Date.now()): Promise<Profile> {
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await tx.select({ id: s.profiles.userId }).from(s.profiles).where(eq(s.profiles.userId, userId)).for("update");
    const before = await readProfile(tx, userId);
    const r = canBuy(before, itemId);
    if (!r.ok) throw new HttpError(409, r.error);
    await tx.insert(s.shopPurchases).values({ userId, itemId: r.item.id, xp: r.item.xp, createdAt: new Date(now) });
    return { ...before, shop: { ...before.shop, [r.item.id]: { at: now, xp: r.item.xp } } };
  });
}

/**
 * Алынған затты бүркітке кигізеді не шешеді. Тек өз заты: сатып алынбаған затты кигізу мүмкін емес.
 * Бір бөлікте бір-ақ зат тұрады, сондықтан жаңасын кигізгенде сол бөліктегі ескісі шешіледі.
 */
export async function wear(db: Db, userId: string, itemId: string, on: boolean): Promise<Profile> {
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as Db;
    await tx.select({ id: s.profiles.userId }).from(s.profiles).where(eq(s.profiles.userId, userId)).for("update");
    const before = await readProfile(tx, userId);
    const r = canWear(before, itemId);
    if (!r.ok) throw new HttpError(409, r.error);
    const mine = and(eq(s.shopPurchases.userId, userId), eq(s.shopPurchases.itemId, r.item.id));
    if (on) {
      const same = ITEMS.filter((x) => x.slot === r.item.slot && x.id !== r.item.id).map((x) => x.id);
      if (same.length) await tx.update(s.shopPurchases).set({ worn: false }).where(and(eq(s.shopPurchases.userId, userId), inArray(s.shopPurchases.itemId, same)));
    }
    await tx.update(s.shopPurchases).set({ worn: on }).where(mine);
    return withWorn(before, r.item.id, on);
  });
}
