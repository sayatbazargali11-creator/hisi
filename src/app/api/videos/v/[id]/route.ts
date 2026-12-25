import { need } from "@/server/auth";
import { body, route } from "@/server/http";
import { limit } from "@/server/users";
import { quizAnswer, quizStart, setProgress, videoActionSchema, videoView } from "@/server/videos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Сабақ беті: видео, тайм-кодтар, топтың сабақтары, сұрақтардың күйі. Жабық сабақта тек атауы мен сипаттамасы қайтады. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { db, me } = await need();
  return await videoView(db, me, (await params).id);
});

/** Қай жерге дейін көргені, сұрақтарды бастау, бір сұраққа жауап. Бәрі серверде тексеріледі. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { db, me } = await need();
  const id = (await params).id;
  const x = await body(req, videoActionSchema);
  await limit(db, `video:act:${me.id}`, 120, 60);
  switch (x.t) {
    case "progress": return await setProgress(db, me, id, x);
    case "quiz-start": return await quizStart(db, me, id);
    case "quiz-answer": return await quizAnswer(db, me, id, x.n, x.value);
  }
});
