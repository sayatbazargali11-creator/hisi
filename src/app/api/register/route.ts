import { getDb } from "@/server/db";
import { body, route } from "@/server/http";
import { requestSignUp } from "@/server/signup";
import { clientKey, limit, registerSchema } from "@/server/users";

export const POST = route(async (req) => {
  const db = await getDb();
  // Бір сыныптағы оқушылар ортақ желіден тіркелуі мүмкін, сондықтан шек сыныпқа жетерлік
  await limit(db, `up:ip:${clientKey(req.headers)}`, 60, 3600);
  return requestSignUp(db, await body(req, registerSchema));
});
