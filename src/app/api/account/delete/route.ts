import { z } from "zod";
import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { deleteUser, limit } from "@/server/users";

const schema = z.object({ password: z.string().min(1).max(128) });

/** Аккаунтты иесінің өзі өшіреді. Құпиясөз қайта сұралады: ашық қалған телефоннан бөтен адам өшіріп тастамауы керек. */
export const POST = route(async (req) => {
  const { db, me } = await need();
  await limit(db, `del:${me.id}`, 10, 900);
  await deleteUser(db, me, (await body(req, schema)).password);
});
