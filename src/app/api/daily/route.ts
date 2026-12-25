import { isMember } from "@/server/access";
import { need } from "@/server/auth";
import { route } from "@/server/http";
import { dailyDone, dayOf } from "@/server/progress";
import { readSections } from "@/server/settings";
import { limit } from "@/server/users";

/**
 * Бүгінгі (UTC+5) Күн тапсырмасы орындалды ма. Android қолданбасының еске салғышы хабарлама
 * көрсетер алдында сұрайды: сынақты сайттан не басқа құрылғыдан өткен оқушыны мазаламайды.
 * Рұқсаты жоқ оқушыға да, Күн тапсырмасы («Басқа ойындар» бөлімі) жабық кезде де еске салынбайды: орындайтын тапсырмасы жоқ.
 */
export const GET = route(async () => {
  const { db, me } = await need();
  await limit(db, `daily:${me.id}`, 30, 3600);
  const now = Date.now();
  return { day: dayOf(now), done: !(await readSections(db)).games || !(await isMember(db, me, now)) || (await dailyDone(db, me.id, now)) };
});
