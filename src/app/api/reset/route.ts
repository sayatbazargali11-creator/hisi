import { z } from "zod";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { requestReset } from "@/server/reset";
import { clientKey, limit, phoneSchema } from "@/server/users";

const schema = z.object({ phone: phoneSchema });

/** «Құпиясөзді ұмыттым»: нөмірді растау өтінімі. Нөмірге аккаунт бар-жоғы жауаптан білінбейді. */
export const POST = route(async (req) => {
  const db = await getDb();
  await limit(db, `rs:ip:${clientKey(req.headers)}`, 30, 3600);
  return requestReset(db, (await body(req, schema)).phone);
});
