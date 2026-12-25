import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { quizzesOf } from "@/server/ai/quiz";
import { convPatch, conversation, deleteConversation, patchConversation } from "@/server/ai/store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await needIn("ai");
  const id = (await params).id;
  const c = await conversation(db, me, id);
  return { ...c, quizzes: await quizzesOf(db, me, id) };
});

/** Атауын өзгерту, бекіту. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("ai");
  await patchConversation(db, me, (await params).id, await body(req, convPatch));
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await needIn("ai");
  await deleteConversation(db, me, (await params).id);
  return { ok: true };
});
