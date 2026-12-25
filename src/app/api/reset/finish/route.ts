import { z } from "zod";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { finishReset } from "@/server/reset";
import { clientKey, limit, passwordSchema, ticketSchema } from "@/server/users";

const schema = z.object({ ticket: ticketSchema, password: passwordSchema });

/** Нөмірі расталған өтінімге жаңа құпиясөз қояды. */
export const POST = route(async (req) => {
  const db = await getDb();
  await limit(db, `rs:end:ip:${clientKey(req.headers)}`, 30, 900);
  const x = await body(req, schema);
  return finishReset(db, x.ticket, x.password);
});
