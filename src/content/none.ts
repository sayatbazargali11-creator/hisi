/** Сервер режиміндегі бастапқы қор: сұрақ та, жауап та жоқ (local.ts-тің орнына). */
import { achievements, modes, settings } from "./base";
import type { Content } from "./types";

export const seed: Content = {
  eras: [], chapters: [], lessons: [], questions: [], events: [], people: [], pairs: [], places: [], cases: [], puzzles: [], sources: [],
  achievements, modes, settings,
};
