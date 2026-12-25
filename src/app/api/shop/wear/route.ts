import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { wear, wearSchema } from "@/server/shop";
import { limit } from "@/server/users";

/** Алынған затты бүркітке кигізу не шешу. Сервер заттың оқушыда бар-жоғын тексереді. */
export const POST = route(async (req) => {
  const { db, me } = await need();
  await limit(db, `wear:${me.id}`, 60, 60);
  const x = await body(req, wearSchema);
  return { profile: await wear(db, me.id, x.item, x.on) };
});
