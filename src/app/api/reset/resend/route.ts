import { z } from "zod";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { resendReset } from "@/server/reset";
import { clientKey, limit, ticketSchema } from "@/server/users";

const schema = z.object({ ticket: ticketSchema });

export const POST = route(async (req) => {
  const db = await getDb();
  await limit(db, `rs:ip:${clientKey(req.headers)}`, 30, 3600);
  return resendReset(db, (await body(req, schema)).ticket);
});
