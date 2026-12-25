import { z } from "zod";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { resendCode } from "@/server/signup";
import { clientKey, limit, ticketSchema } from "@/server/users";

const schema = z.object({ ticket: ticketSchema });

export const POST = route(async (req) => {
  const db = await getDb();
  await limit(db, `up:ip:${clientKey(req.headers)}`, 60, 3600);
  return resendCode(db, (await body(req, schema)).ticket);
});
