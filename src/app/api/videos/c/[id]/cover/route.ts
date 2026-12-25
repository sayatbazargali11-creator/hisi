import { maybe } from "@/server/auth";
import { route } from "@/server/http";
import { collectionCover } from "@/server/videos";
import { clientKey, limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await maybe();
  await limit(db, `video:img:${me?.id ?? clientKey(req.headers)}`, 1200, 60);
  return await collectionCover(db, me, (await params).id);
});
