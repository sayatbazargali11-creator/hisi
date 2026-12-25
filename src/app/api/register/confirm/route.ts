import { z } from "zod";
import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { confirmSignUp } from "@/server/signup";
import { clientKey, limit, ticketSchema } from "@/server/users";

const schema = z.object({ ticket: ticketSchema, code: z.string().regex(/^\d{6}$/, "Код алты саннан тұрады.") });

export const POST = route(async (req) => {
  const db = await getDb();
  await limit(db, `ok:ip:${clientKey(req.headers)}`, 200, 900);
  const x = await body(req, schema);
  return confirmSignUp(db, x.ticket, x.code);
});
