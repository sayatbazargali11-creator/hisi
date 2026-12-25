import { need } from "@/server/auth";
import { route } from "@/server/http";
import { materialFile } from "@/server/materials";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Материалдың файлы, менеджер рұқсат берген оқушыға ғана. ?save=1 — құрылғыға жүктеу, әйтпесе PDF браузерде ашылады. */
export const GET = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  await limit(db, `material:${me.id}`, 300, 60);
  return await materialFile(db, me, (await params).id, req, new URL(req.url).searchParams.get("save") === "1");
});
