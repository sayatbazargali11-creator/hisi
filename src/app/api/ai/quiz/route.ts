import { needIn } from "@/server/auth";
import { body, route } from "@/server/http";
import { createQuiz, listQuizzes, quizSchema } from "@/server/ai/quiz";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Менің тесттерім. */
export const GET = route(async () => {
  const { db, me } = await needIn("ai");
  return { items: await listQuizzes(db, me) };
});

/** Тест құрастыру: кітаптан не интернеттен табылған үзінділер бойынша. Дұрыс жауаптар клиентке берілмейді. */
export const POST = route(async (req) => {
  const { db, me } = await needIn("ai");
  return { quiz: await createQuiz(db, me, await body(req, quizSchema), req.signal) };
});
