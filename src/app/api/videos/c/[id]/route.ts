import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";
import { collectionActionSchema, collectionView, setEnrolled } from "@/server/videos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Топтың беті: толық ақпараты, сабақтар тізімі (ашық-жабығы), жазылған-жазылмағаны. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await need();
  return await collectionView(db, me, (await params).id);
});

/** Топқа жазылу не жазылудан шығу. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  const x = await body(req, collectionActionSchema);
  await limit(db, `video:enroll:${me.id}`, 30, 60);
  return await setEnrolled(db, me, (await params).id, x.on);
});
