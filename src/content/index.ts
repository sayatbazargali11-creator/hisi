import { era1 } from "./era1";
import { era2 } from "./era2";
import { era3 } from "./era3";
import { era4 } from "./era4";
import { era5 } from "./era5";
import { era6 } from "./era6";
import { achievements, cases, modes, places, puzzles, settings, sources } from "./extra";
import type { Content } from "./types";

const packs = [era1, era2, era3, era4, era5, era6];

/** Платформаның бастапқы контенті. Деректер базасын толтыратын seed те осыны қолданады. */
export const seed: Content = {
  eras: packs.map((p) => p.era),
  chapters: packs.flatMap((p) => p.chapters),
  lessons: packs.flatMap((p) => p.lessons),
  questions: packs.flatMap((p) => p.questions),
  events: packs.flatMap((p) => p.events),
  people: packs.flatMap((p) => p.people),
  pairs: packs.flatMap((p) => p.pairs),
  places,
  cases,
  puzzles,
  sources,
  achievements,
  modes,
  settings,
};

export * from "./types";
