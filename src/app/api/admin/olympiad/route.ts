import { z } from "zod";
import { metaSchema, promoSchema, tasksSchema } from "@/lib/olympiad";
import { need } from "@/server/auth";
import { HttpError, body, route } from "@/server/http";
import { adminList, checkPromo, createOlymp, managerOf, saveManager, usePromo } from "@/server/olympiad";

export const dynamic = "force-dynamic";

/** Олимпиадалар тізімі (мұғалім мен әкімші). ?promo=КОД — промокодты тексеру (тек әкімші). */
export const GET = route(async (req) => {
  const url = new URL(req.url);
  const promo = url.searchParams.get("promo");
  if (promo !== null) {
    const { db } = await need("admin");
    const code = promoSchema.safeParse(promo);
    if (!code.success) throw new HttpError(422, code.error.issues[0].message);
    return { promo: await checkPromo(db, code.data) };
  }
  const { db, me } = await need("teacher");
  return { list: await adminList(db), manager: me.role === "admin" ? await managerOf(db) : undefined, now: Date.now() };
});

const act = z.discriminatedUnion("t", [
  z.object({ t: z.literal("create"), meta: metaSchema, tasks: tasksSchema }),
  z.object({ t: z.literal("promo"), code: promoSchema }),
  z.object({ t: z.literal("manager"), manager: z.string().max(40).nullable() }),
]);

export const POST = route(async (req) => {
  const x = await body(req, act);
  switch (x.t) {
    case "create": { const { db, me } = await need("teacher"); return { id: await createOlymp(db, me, x.meta, x.tasks) }; }
    case "promo": { const { db, me } = await need("admin"); return { promo: await usePromo(db, me, x.code) }; }
    case "manager": {
      const { db, me } = await need("admin");
      try { return { manager: await saveManager(db, me, x.manager) }; } catch (e) {
        if (e instanceof z.ZodError) throw new HttpError(422, e.issues[0].message);
        throw e;
      }
    }
  }
});
