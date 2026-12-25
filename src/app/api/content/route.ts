import { isMember } from "@/server/access";
import { maybe, need } from "@/server/auth";
import { contentFor, dailyFor, loadAll, publish } from "@/server/content";
import { route } from "@/server/http";
import { dayOf } from "@/server/progress";
import { readSections } from "@/server/settings";

export const dynamic = "force-dynamic";

/**
 * Оқу контенті. Сұрақтар мен жауаптар адамның құқығына қарай сүзіледі: қонаққа да, рұқсаты жоқ оқушыға да — жоқ, менеджер рұқсат берген оқушыға — бәрі (open).
 * ?all=1 — жоба мен тексерудегі материал, тек мұғалім мен әкімшіге.
 */
export const GET = route(async (req) => {
  const full = new URL(req.url).searchParams.get("all") === "1";
  const day = dayOf(Date.now());
  if (full) {
    const { db } = await need("teacher");
    const all = await loadAll(db);
    return { content: all, daily: { day, ids: await dailyFor(db, day, publish(all)) }, sections: await readSections(db), open: true };
  }
  const { db, me } = await maybe();
  const sections = await readSections(db);
  const open = !!me && (await isMember(db, me));
  return { ...(await contentFor(db, open, sections.journey, day)), sections, open };
});