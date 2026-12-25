import type { Collection, Content } from "./types";

/** Осы элементке байланған басқа элементтер. Бос болмаса, өшіруге болмайды. Клиент те, сервер де тексереді. */
export function dependents(k: Collection, id: string, c: Content): string[] {
  const out: string[] = [];
  const add = (n: number, label: string) => { if (n) out.push(`${n} ${label}`); };
  const inEra = (l: { era: string }[]) => l.filter((x) => x.era === id).length;
  const inChapter = (l: { chapter: string }[]) => l.filter((x) => x.chapter === id).length;
  if (k === "eras") {
    add(inEra(c.chapters), "тарау"); add(inEra(c.questions), "сұрақ"); add(inEra(c.events), "оқиға"); add(inEra(c.people), "тұлға");
    add(inEra(c.pairs), "жұп"); add(inEra(c.places), "карта нысаны"); add(inEra(c.cases), "іс"); add(inEra(c.puzzles), "пазл");
  }
  if (k === "chapters") { add(inChapter(c.lessons), "сабақ"); add(inChapter(c.questions), "сұрақ"); add(inChapter(c.events), "оқиға"); add(inChapter(c.people), "тұлға"); add(inChapter(c.pairs), "жұп"); }
  if (k === "events") add(c.lessons.filter((x) => x.events.includes(id)).length, "сабақ");
  if (k === "people") add(c.lessons.filter((x) => x.people.includes(id)).length, "сабақ");
  if (k === "sources") add([...c.eras, ...c.chapters, ...c.lessons, ...c.questions, ...c.events, ...c.people, ...c.pairs, ...c.places, ...c.cases, ...c.puzzles].filter((x) => x.sources?.includes(id)).length, "материал");
  return out;
}

/** Элемент сілтейтін, бірақ жоқ id-лер. Сақтау алдында тексеріледі. */
export function missingRefs(k: Collection, item: Record<string, unknown>, c: Content): string[] {
  const has = (l: { id: string }[], id: unknown) => l.some((x) => x.id === id);
  const bad: string[] = [];
  if ("era" in item && !has(c.eras, item.era)) bad.push("era");
  if ("chapter" in item && !has(c.chapters, item.chapter)) bad.push("chapter");
  if ("era" in item && "chapter" in item && !bad.length && c.chapters.find((x) => x.id === item.chapter)?.era !== item.era) bad.push("chapter");
  if (k === "lessons") {
    if ((item.events as string[]).some((x) => !has(c.events, x))) bad.push("events");
    if ((item.people as string[]).some((x) => !has(c.people, x))) bad.push("people");
  }
  if (Array.isArray(item.sources) && item.sources.some((x) => !has(c.sources, x))) bad.push("sources");
  return bad;
}
