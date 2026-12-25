/** «Ойындар» бетіндегі төрт жаттығу. Бет те, ашық беттегі таныстыру да осы тізімнен алады. icon — components/look: ModeIcon. */
export const PRACTICE = [
  { id: "dates", href: "/play/drill/dates", icon: "timeline", title: "Тарихи даталар", skill: "Хронология" },
  { id: "map", href: "/play/map/all", icon: "map", title: "Карта", skill: "Кеңістік" },
  { id: "context", href: "/play/drill/context", icon: "detective", title: "Контекстік тапсырма", skill: "Мәтінмен жұмыс" },
  { id: "people", href: "/play/drill/people", icon: "who", title: "Тарихи тұлғалар", skill: "Тұлғалар" },
] as const;
export type PracticeId = (typeof PRACTICE)[number]["id"];

/** Қалған ойындардың топтары: әкімші «Басқа ойындар» бөлімін қосса ғана көрінеді (lib/sections: OTHER_GAMES). */
export const GAME_GROUPS = [
  { id: "time", title: "Уақыт пен кеңістік", text: "Оқиғаның ретін, датасын және картадағы орнын есте сақта.", modes: ["timeline", "map"] },
  { id: "people", title: "Тұлғалар мен оқиғалар", text: "Адамдарды, ұғымдарды және оқиғалардың байланысын таны.", modes: ["who", "match", "detective", "puzzle"] },
  { id: "check", title: "Біліміңді тексер", text: "Жылдам сынақтан бастап бір дәуірдің қорытынды ойынына дейін.", modes: ["quiz", "truth", "boss", "daily"] },
] as const;
export type GameGroupId = (typeof GAME_GROUPS)[number]["id"];
