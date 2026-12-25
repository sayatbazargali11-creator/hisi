import type { Content, Lesson } from "@/content/types";
import { TOPIC_DONE, chapterProgress } from "./engine";
import type { Profile } from "./store";

export interface Step { href: string; title: string; label: string; era: string; kind: "lesson" | "boss" | "done" }

/** Оқушының келесі қадамы: бірінші аяқталмаған сабақ, кейін дәуірдің қорытынды сынағы. */
export function nextStep(c: Content, p: Profile): Step {
  for (const e of c.eras) {
    const chs = c.chapters.filter((x) => x.era === e.id);
    for (const ch of chs) {
      const l = c.lessons.find((x) => x.chapter === ch.id && !p.lessons[x.id]);
      if (l) return { href: `/lesson/${l.id}`, title: l.title, label: e.title, era: e.id, kind: "lesson" };
    }
    if (chs.length && (p.finals[e.id] ?? 0) < c.settings.finalPass) return { href: `/play/boss/${e.id}`, title: "Boss Level", label: e.title, era: e.id, kind: "boss" };
  }
  return { href: "/play", title: "Тегін диагностика", label: "Барлық дәуір аяқталды", era: "", kind: "done" };
}

export const topicsDone = (c: Content, p: Profile) => c.chapters.filter((x) => chapterProgress(c, p, x.id) >= TOPIC_DONE).length;

export function neighbours(c: Content, l: Lesson): Lesson | undefined {
  const order = c.eras.flatMap((e) => c.chapters.filter((x) => x.era === e.id).flatMap((x) => c.lessons.filter((y) => y.chapter === x.id)));
  return order[order.findIndex((x) => x.id === l.id) + 1];
}

export const MODE_LABEL: Record<string, string> = {
  timeline: "Уақыт машинасы", who: "Мен кіммін?", map: "Тарихи карта", match: "Сәйкестендіру", detective: "Тарихи детектив", quiz: "Білім сынағы", truth: "Дұрыс немесе бұрыс", puzzle: "Тарихи пазл", boss: "Boss Level", daily: "Daily Challenge",
  lesson: "Сабақ", retry: "Қателермен жұмыс", arena: "Арена", review: "Қайталау", ubt: "ҰБТ сынағы", topic: "ҰБТ: тақырып", dates: "Тарихи даталар", people: "Тарихи тұлғалар", context: "Контекстік тапсырма", mistakes: "ҰБТ: қателер",
};
