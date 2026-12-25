/** Платформадағы барлық оқу материалының ортақ үлгілері. Клиент те, сервер де осыған сүйенеді. */

export type Status = "draft" | "review" | "published";
export type Tag = "date" | "person" | "event" | "term" | "state";

interface Base {
  id: string;
  status: Status;
  /** Мұғалім тексерген материал ғана true болады. Демо контент әдепкіде тексерілмеген. */
  verified?: boolean;
  sources?: string[];
}

export interface Era extends Base {
  n: number;
  title: string;
  span: string;
  short: string;
  intro: string;
  topics: string[];
}

export interface Chapter extends Base {
  era: string;
  n: number;
  title: string;
  span: string;
  summary: string;
}

export interface Lesson extends Base {
  chapter: string;
  n: number;
  title: string;
  minutes: number;
  lead: string;
  blocks: { h: string; p: string }[];
  /** Сабаққа кіретін оқиғалар мен тұлғалардың id-і */
  events: string[];
  people: string[];
}

export interface Question extends Base {
  era: string;
  chapter: string;
  kind: "mcq" | "tf" | "context";
  tag: Tag;
  level: 1 | 2 | 3;
  q: string;
  /** Контекстік тапсырманың мәтіні */
  ctx?: string;
  options: string[];
  /** options ішіндегі дұрыс жауаптың реті */
  answer: number;
  explain: string;
}

export interface HEvent extends Base {
  era: string;
  chapter: string;
  /** Реттеуге арналған жыл. Б.з.б. жылдар теріс сан, бір жыл ішіндегі рет бөлшекпен беріледі. */
  year: number;
  label: string;
  title: string;
  note: string;
}

export interface Person extends Base {
  era: string;
  chapter: string;
  name: string;
  life: string;
  role: string;
  clues: string[];
  bio: string;
}

export interface Pair extends Base {
  era: string;
  chapter: string;
  kind: "term" | "capital" | "deed";
  a: string;
  b: string;
  explain: string;
}

export interface Place extends Base {
  era: string;
  kind: "city" | "capital" | "geo" | "region";
  name: string;
  lon: number;
  lat: number;
  /** Аймақтың шамамен алынған радиусы (градуспен), тек region үшін */
  rx?: number;
  ry?: number;
  q: string;
  note: string;
}

export interface CaseDoc {
  kind: "fact" | "source" | "fiction";
  title: string;
  text: string;
}

export interface Case extends Base {
  era: string;
  title: string;
  brief: string;
  docs: CaseDoc[];
  options: string[];
  answer: number;
  explain: string;
}

export interface Puzzle extends Base {
  era: string;
  title: string;
  /** Әр жол: дата, оқиға, нәтиже */
  rows: [string, string, string][];
  explain: string;
}

export interface Source {
  id: string;
  status: Status;
  title: string;
  kind: "book" | "primary" | "web" | "law";
  note: string;
  url?: string;
}

export interface Achievement {
  id: string;
  status: Status;
  title: string;
  text: string;
  metric: "lessons" | "games" | "mastered" | "xp" | "eras" | "finals" | "daily" | "reviews" | "perfect" | "arena" | "modes" | "people";
  goal: number;
}

export interface GameMode {
  id: string;
  status: Status;
  n: string;
  title: string;
  text: string;
  skill: string;
  size: number;
}

export interface Settings {
  id: "settings";
  xpFirst: number;
  xpReview: number;
  xpLesson: number;
  xpFinal: number;
  xpDaily: number;
  finalPass: number;
  ubtCount: number;
  ubtMinutes: number;
  ubtPass: number;
  ubtContext: number;
  ubtNote: string;
}

export interface Content {
  eras: Era[];
  chapters: Chapter[];
  lessons: Lesson[];
  questions: Question[];
  events: HEvent[];
  people: Person[];
  pairs: Pair[];
  places: Place[];
  cases: Case[];
  puzzles: Puzzle[];
  sources: Source[];
  achievements: Achievement[];
  modes: GameMode[];
  settings: Settings;
}

export type Collection = Exclude<keyof Content, "settings">;
export type ItemOf<C extends Collection> = Content[C][number];
