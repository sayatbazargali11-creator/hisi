import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { getQuiz, submitQuiz, submitSchema } from "@/server/ai/quiz";
import { limit } from "@/server/users";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Тест: тапсырылмаса — сұрақтар ғана, тапсырылса — нәтижесімен. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await needIn("ai");
  return { quiz: await getQuiz(db, me, (await params).id) };
});

/** Тапсыру. Бағаны сервер қояды, XP күндік шекпен беріледі. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await needIn("ai");
  await limit(db, `ai:quiz:submit:${me.id}`, 20, 60);
  const x = await body(req, submitSchema);
  return { result: await submitQuiz(db, me, (await params).id, x.answers) };
});
