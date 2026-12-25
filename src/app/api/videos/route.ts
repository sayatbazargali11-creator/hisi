import { isMember, isStaff } from "@/server/access";
import { maybe } from "@/server/auth";
import { buyOf, readOffer } from "@/server/course";
import { route } from "@/server/http";
import { readSections } from "@/server/settings";
import { publicTopics, videosHome } from "@/server/videos";
import { clientKey, limit } from "@/server/users";

export const dynamic = "force-dynamic";

/** Видеосабақтар. Кірген оқушыға: бірінші блоктағы сабақ, тақырыптар, өз сабақтары. ?public=1 — қонаққа ашық тізім (видеоның мекенжайынсыз), лендингте HiSi AI көрсетілетін-көрсетілмейтіні және курстың билеті (buy). Билет доступы ашық оқушыға шықпайды. */
export const GET = route(async (req) => {
  const { db, me } = await maybe();
  if (!me || new URL(req.url).searchParams.get("public") === "1") {
    await limit(db, `video:public:${me?.id ?? clientKey(req.headers)}`, 120, 60);
    const has = !!me && !isStaff(me) && (await isMember(db, me));
    return { public: await publicTopics(db), ai: (await readSections(db)).ai, buy: has ? null : await buyOf(db, await readOffer(db)) };
  }
  return await videosHome(db, me);
});