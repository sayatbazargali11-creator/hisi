import { needMember } from "@/server/access";
import { need } from "@/server/auth";
import { needGame } from "@/server/course";
import { body, route } from "@/server/http";
import { runSchema, saveRun } from "@/server/progress";
import { limit } from "@/server/users";

/** Ойын нәтижесі, менеджер рұқсат берген оқушыдан ғана. Клиент тек жауаптарды жібереді, XP мен прогресті сервер есептейді. */
export const POST = route(async (req) => {
  const { db, me } = await need();
  await limit(db, `run:${me.id}`, 60, 60);
  await needMember(db, me);
  const run = await body(req, runSchema);
  await needGame(db, run.mode, run.lesson);
  return { profile: await saveRun(db, me.id, run) };
});