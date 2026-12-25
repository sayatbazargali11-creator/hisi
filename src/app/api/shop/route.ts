import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { buy, buySchema } from "@/server/shop";
import { limit } from "@/server/users";

/** Дүкеннен зат алу. Клиент тек заттың атын жібереді, бағасы мен әмиянды сервер тексереді. */
export const POST = route(async (req) => {
  const { db, me } = await need();
  await limit(db, `shop:${me.id}`, 20, 60);
  const x = await body(req, buySchema);
  return { profile: await buy(db, me.id, x.item) };
});
