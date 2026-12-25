import { z } from "zod";
import { offerSchema } from "@/lib/course";
import { sectionsSchema } from "@/lib/sections";
import { need } from "@/server/auth";
import { buyOf, readOffer, saveOffer } from "@/server/course";
import type { Db } from "@/server/db";
import { body, route } from "@/server/http";
import { BONUS_MB, limitsSchema, readLimits, readSections, saveLimits, saveSections } from "@/server/settings";

export const dynamic = "force-dynamic";

async function all(db: Db) {
  const offer = await readOffer(db);
  return { offer, buy: await buyOf(db, offer), sections: await readSections(db), limits: await readLimits(db), bonus: BONUS_MB };
}

/** Әкімші баптаулары: ұсыныс мәтіні, шектер және бөлімдер. */
export const GET = route(async () => all((await need("admin")).db));

export const PUT = route(async (req) => {
  const { db, me } = await need("admin");
  const x = await body(req, z.object({ offer: offerSchema.optional(), sections: sectionsSchema.optional(), limits: limitsSchema.optional() }));
  if (x.offer) await saveOffer(db, me, x.offer);
  if (x.sections) await saveSections(db, me, x.sections);
  if (x.limits) await saveLimits(db, me, x.limits);
  return all(db);
});

