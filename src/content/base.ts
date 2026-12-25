/** Режимдер, жетістіктер мен баптаулар. Сұрақ пен жауап жоқ, сондықтан браузерге беруге болады. */
import type { Achievement, GameMode, Settings } from "./types";

const pub = { status: "published" as const };

export const modes: GameMode[] = [
  { id: "timeline", ...pub, n: "01", title: "Уақыт машинасы", text: "Оқиғаларды хронологиялық ретпен орналастыр.", skill: "Хронология", size: 3 },
  { id: "who", ...pub, n: "02", title: "Мен кіммін?", text: "Белгілер арқылы тарихи тұлғаны тап.", skill: "Тұлғалар", size: 5 },
  { id: "map", ...pub, n: "03", title: "Тарихи карта", text: "Қала, астана және аумақтарды картадан көрсет.", skill: "Кеңістік", size: 6 },
  { id: "match", ...pub, n: "04", title: "Сәйкестендіру", text: "Дата, тұлға, астана және терминді жұбымен қос.", skill: "Байланыс", size: 3 },
  { id: "detective", ...pub, n: "05", title: "Тарихи детектив", text: "Айғақтарды ашып, қай оқиға екенін анықта.", skill: "Талдау", size: 2 },
  { id: "quiz", ...pub, n: "06", title: "Білім сынағы", text: "Төрт жауап, бір дұрыс шешім, толық түсіндірме.", skill: "Білім", size: 10 },
  { id: "truth", ...pub, n: "07", title: "Дұрыс немесе бұрыс", text: "Тұжырым шындыққа сай ма? Тез шешім қабылда.", skill: "Сыни ойлау", size: 10 },
  { id: "puzzle", ...pub, n: "08", title: "Тарихи пазл", text: "Дата, оқиға және нәтижені бір тізбекке жина.", skill: "Себеп-салдар", size: 2 },
  { id: "boss", ...pub, n: "09", title: "Boss Level", text: "Дәуір бойынша қорытынды сынақ. Бірнеше механика бір ойында.", skill: "Қорытынды", size: 12 },
  { id: "daily", ...pub, n: "10", title: "Daily Challenge", text: "Күніне бес тапсырма. Өткізіп алсаң да ештеңе жоғалмайды.", skill: "Күнделікті", size: 5 },
];

export const achievements: Achievement[] = [
  { id: "a1", ...pub, title: "Алғашқы қадам", text: "Бірінші сабақты аяқта", metric: "lessons", goal: 1 },
  { id: "a2", ...pub, title: "Ізденуші", text: "Алты сабақты аяқта", metric: "lessons", goal: 6 },
  { id: "a3", ...pub, title: "Толық жол", text: "Барлық 24 сабақты аяқта", metric: "lessons", goal: 24 },
  { id: "a4", ...pub, title: "Ойын басталды", text: "Бірінші ойынды аяқта", metric: "games", goal: 1 },
  { id: "a5", ...pub, title: "Табанды ойыншы", text: "Жиырма бес ойынды аяқта", metric: "games", goal: 25 },
  { id: "a6", ...pub, title: "Жан-жақты", text: "Сегіз түрлі режимді ойнап көр", metric: "modes", goal: 8 },
  { id: "a7", ...pub, title: "Мінсіз нәтиже", text: "Бір ойында барлық жауапты дұрыс бер", metric: "perfect", goal: 1 },
  { id: "a8", ...pub, title: "Жүз дерек", text: "Жүз тапсырманы дұрыс орындап, жинаққа қос", metric: "mastered", goal: 100 },
  { id: "a9", ...pub, title: "Тұлғатанушы", text: "Он бес тарихи тұлғаны тани біл", metric: "people", goal: 15 },
  { id: "a10", ...pub, title: "Дәуір иесі", text: "Бір дәуірдің Boss Level сынағынан өт", metric: "finals", goal: 1 },
  { id: "a11", ...pub, title: "Алты дәуір", text: "Алты дәуірдің де қорытынды сынағынан өт", metric: "finals", goal: 6 },
  { id: "a12", ...pub, title: "Есте сақтау шебері", text: "Елу тапсырманы мерзімінде қайтала", metric: "reviews", goal: 50 },
  { id: "a13", ...pub, title: "Күн тәртібі", text: "Жеті күнгі тапсырманы орында. Күндер қатар болуы міндетті емес", metric: "daily", goal: 7 },
  { id: "a14", ...pub, title: "Арена қатысушысы", text: "Үш сайысқа қатыс", metric: "arena", goal: 3 },
];

export const settings: Settings = {
  id: "settings", xpFirst: 10, xpReview: 5, xpLesson: 40, xpFinal: 100, xpDaily: 30, finalPass: 70,
  ubtCount: 20, ubtMinutes: 40, ubtPass: 5, ubtContext: 6,
  ubtNote: "Бұл — жаттығу форматы. Ресми талапты Ұлттық тестілеу орталығының сайтынан (testcenter.kz) тексер.",
};
