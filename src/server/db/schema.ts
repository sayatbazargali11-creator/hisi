/** HiSi дерекқоры: PostgreSQL (Neon), Drizzle ORM. */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, bigserial, boolean, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { RoundCard } from "@/lib/cards";
import type { CertRow } from "@/lib/cert";
import type { CallDraft, Consent } from "@/lib/consent";
import type { DeviceSeen } from "@/lib/device";
import type { Answer as OlympAnswer, Prize, Task as OlympTask } from "@/lib/olympiad";
import type { Audience, PostButton, PostStatus } from "@/lib/post";
import type { Source } from "@/lib/source";
import type { WeekTopic } from "@/lib/weekly";

/** manager — сату бөлімі: өтінімдер мен сертификаттар. Контентті өзгерте алмайды, прокторингті көрмейді. */
export const userRole = pgEnum("user_role", ["student", "teacher", "manager", "admin"]);
export const contentStatus = pgEnum("content_status", ["draft", "review", "published"]);
export const roomStatus = pgEnum("room_status", ["waiting", "playing", "done"]);
export const progressKind = pgEnum("progress_kind", ["lesson", "final", "daily"]);
export const duelKind = pgEnum("duel_kind", ["ranked", "friend", "bot"]);
export const duelStatus = pgEnum("duel_status", ["playing", "done", "void"]);
export const awardStatus = pgEnum("award_status", ["pending", "confirmed", "awarded"]);
export const cardKind = pgEnum("card_kind", ["random", "bot"]);
export const olympStatus = pgEnum("olymp_status", ["draft", "review", "published", "final", "cancelled"]);

const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const created = () => at("created_at").notNull().defaultNow();
const list = (name: string) => text(name).array().notNull().default(sql`'{}'::text[]`);

/* ───────────── Пайдаланушылар ───────────── */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  login: text("login").notNull(),
  /** Кодпен расталған телефон (77XXXXXXXXX). Ескі және командамен ашылған аккаунтта бос. Менеджерге тек байланысқа келісім (contact_consents) күшінде тұрғанда беріледі. */
  phone: text("phone"),
  /** Аты-жөні: тіркелгенде бір өріспен сұралады (бұрынғы аккаунттарда есімі ғана). Басқа оқушыларға ешқашан шықпайды, оларға тек бүркеншік ат көрінеді. */
  firstName: text("first_name"),
  /** Сертификатта расталған не профильде жазылған аты-жөні. Бос болса, first_name алынады. */
  fullName: text("full_name"),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("student"),
  disabled: boolean("disabled").notNull().default(false),
  /** Дербес деректі өңдеуге келісім. Саясат шыққанға дейін ашылған аккаунтта бос. */
  consent: jsonb("consent").$type<Consent>(),
  /** Келу көзі: рұқсат етілген UTM белгілері, сілтеме берген сайт, алғаш ашқан беті. Дербес дерек жазылмайды. */
  source: jsonb("source").$type<Source>(),
  /** Соңғы белсенділік: бірнеше минутта бір рет жаңарады. */
  lastSeenAt: at("last_seen_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("users_login_key").on(t.login), uniqueIndex("users_phone_key").on(t.phone), index("users_created_idx").on(t.createdAt)]);

/** Телефоны әлі расталмаған өтінімдер. Аккаунт SMS коды терілгенде не Telegram нөмірді растағанда ғана ашылады, мерзімі өткені өшіріледі. */
export const pendingUsers = pgTable("pending_users", {
  ticketHash: text("ticket_hash").primaryKey(),
  phone: text("phone").notNull(),
  login: text("login").notNull(),
  passwordHash: text("password_hash").notNull(),
  nick: text("nick").notNull(),
  grade: text("grade").notNull(),
  tries: integer("tries").notNull().default(0),
  /** Ботта осы өтінімді ашқан Telegram аккаунты. */
  tgUser: bigint("tg_user", { mode: "number" }),
  verified: boolean("verified").notNull().default(false),
  consent: jsonb("consent").$type<Consent>(),
  firstName: text("first_name"), source: jsonb("source").$type<Source>(),
  /** Қоңырауға келісім берсе ғана толады. Нөмір расталып, аккаунт ашылғанда contact_consents кестесіне көшеді. */
  call: jsonb("call").$type<CallDraft>(),
  expiresAt: at("expires_at").notNull(),
}, (t) => [index("pending_users_phone_idx").on(t.phone), index("pending_users_expires_idx").on(t.expiresAt)]);

/** Құпиясөзді қалпына келтіру өтінімдері. Билеттің ізі ғана сақталады, нөмір Telegram не SMS арқылы расталған соң жаңа құпиясөз қойылады. */
export const passwordResets = pgTable("password_resets", {
  ticketHash: text("ticket_hash").primaryKey(),
  phone: text("phone").notNull(),
  tries: integer("tries").notNull().default(0),
  /** Ботта осы өтінімді ашқан Telegram аккаунты. */
  tgUser: bigint("tg_user", { mode: "number" }),
  verified: boolean("verified").notNull().default(false),
  expiresAt: at("expires_at").notNull(),
}, (t) => [index("password_resets_phone_idx").on(t.phone), index("password_resets_expires_idx").on(t.expiresAt)]);

/** Telegram боттағы тіркелу диалогы: бір адамға бір жол. Келісім берілгенше жол ашылмайды, аяқталмағаны бір аптадан соң өшеді. step: name, grade, phone, check, done. */
export const tgDrafts = pgTable("tg_drafts", {
  tgUser: bigint("tg_user", { mode: "number" }).primaryKey(),
  step: text("step").notNull(),
  fullName: text("full_name"), grade: text("grade"),
  /** Telegram растаған өз нөмірі (77XXXXXXXXX). */
  phone: text("phone"),
  consent: jsonb("consent").$type<Consent>().notNull(),
  createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("tg_drafts_phone_idx").on(t.phone)]);

/**
 * Telegram ботқа жіберілген чектер. Аты-жөні, сыныбы, нөмірі мен келісімі чек келген сәтте көшіріледі: оқушы кейін диалогты қайта толтырса да, доступ төлеген адамға ашылады.
 * status: pending (менеджер күтіп тұр), paid (доступ берілді), rejected, replaced (оқушы басқа чекпен ауыстырды, бұл жарамайды).
 */
export const tgOrders = pgTable("tg_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tgUser: bigint("tg_user", { mode: "number" }).notNull(),
  /** Чектің түрі: photo не document. Файлдың өзі Telegram-да қалады, мұнда тек белгілері: fileId — қайта жіберуге, fileKey — қайталанған чекті тануға. */
  kind: text("kind").notNull(), status: text("status").notNull().default("pending"), amount: integer("amount").notNull(),
  fileId: text("file_id"), fileKey: text("file_key"),
  /** «Чекті ауыстыру» басылған уақыт: осыдан кейін ғана жаңа чек қабылданады. */
  swapAt: at("swap_at"),
  /** Менеджерлерге кеткен хабарлар [чат, хабар]: чек ауыстырылса, олардың батырмалары алынады. */
  messages: jsonb("messages").$type<[number, number][]>().notNull().default([]),
  /** Аккаунт өшірілсе, дербес деректері тазаланады, төлемнің өзі қалады. */
  fullName: text("full_name"), grade: text("grade"), phone: text("phone"), consent: jsonb("consent").$type<Consent>(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }), decidedAt: at("decided_at"),
  /** Шешім оқушыға хабарланған уақыт. */
  notifiedAt: at("notified_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("tg_orders_wait_key").on(t.tgUser, t.phone).where(sql`${t.status} = 'pending'`), index("tg_orders_file_idx").on(t.fileKey), index("tg_orders_status_idx").on(t.status, t.createdAt), index("tg_orders_phone_idx").on(t.phone)]);

/** Чектер келетін Telegram аккаунттары. user_id бос болса, нөмірі әлі тексерілмеген. Рөлі әр жолы users кестесінен қайта қаралады. */
export const tgStaff = pgTable("tg_staff", { tgUser: bigint("tg_user", { mode: "number" }).primaryKey(), userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }), createdAt: created() });

/**
 * Ботқа жазған адамдар: әкімші хабарландыруды осыларға жібереді. Аты жазылмайды, нөмірі ботта өзі бөліссе ғана тұрады: курс алғанын білуге және аккаунтпен бірге өшіруге керек.
 * muted_at: хабарландырудан бас тартқан (жолы сақталады, әйтпесе келесі хатында қайта қосылып кетеді). blocked_at: ботты бұғаттаған, қайта жазса тазаланады.
 */
export const tgContacts = pgTable("tg_contacts", {
  tgUser: bigint("tg_user", { mode: "number" }).primaryKey(), phone: text("phone"),
  mutedAt: at("muted_at"), blockedAt: at("blocked_at"), createdAt: created(), lastAt: at("last_at").notNull().defaultNow(),
}, (t) => [index("tg_contacts_phone_idx").on(t.phone)]);

/** Әкімшінің Telegram хабарландырулары. status: sending, stopping (әкімші тоқтатты), done, stopped. ok, gone (ботты бұғаттаған), fail — біткен соңғы сандар. */
export const tgPosts = pgTable("tg_posts", {
  id: uuid("id").primaryKey(), text: text("text").notNull(),
  /** Сурет (base64 JPEG) жіберіліп біткенше ғана тұрады. Біріншісі жүктелген соң қалғандарына Telegram-ның file_id белгісі кетеді. */
  photo: text("photo"), fileId: text("file_id"), hasPhoto: boolean("has_photo").notNull().default(false),
  button: jsonb("button").$type<PostButton>().notNull(), audience: text("audience").$type<Audience>().notNull(), status: text("status").$type<PostStatus>().notNull().default("sending"),
  total: integer("total").notNull().default(0), ok: integer("ok").notNull().default(0), gone: integer("gone").notNull().default(0), fail: integer("fail").notNull().default(0),
  /** Жіберіп жатқан серверлік функцияның кезегі: екеуі қатар жібермейді, үзілсе, келесісі осы уақыттан кейін жалғастырады. */
  leaseUntil: at("lease_until"),
  by: uuid("by").references(() => users.id, { onDelete: "set null" }), createdAt: created(), doneAt: at("done_at"),
}, (t) => [index("tg_posts_created_idx").on(t.createdAt)]);

/** Жіберу кезегі: wait, busy, ok, gone, fail. Хабарландыру біткенде сандары tg_posts-қа жазылып, жолдары өшеді. */
export const tgSends = pgTable("tg_sends", {
  postId: uuid("post_id").notNull().references(() => tgPosts.id, { onDelete: "cascade" }), tgUser: bigint("tg_user", { mode: "number" }).notNull().references(() => tgContacts.tgUser, { onDelete: "cascade" }),
  status: text("status").notNull().default("wait"),
}, (t) => [primaryKey({ columns: [t.postId, t.tgUser] }), index("tg_sends_status_idx").on(t.postId, t.status)]);

/** Басқаларға тек бүркеншік ат көрінеді. Есімі мен толық аты-жөні users кестесінде жеке тұрады. */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  nick: text("nick").notNull(),
  grade: text("grade").notNull(),
  goalXp: integer("goal_xp").notNull().default(60),
  xp: integer("xp").notNull().default(0),
  reviews: integer("reviews").notNull().default(0),
  /** Өңір (облыс не қала). Міндетті емес, басқаларға тек show_region қосылса көрінеді. */
  region: text("region"),
  showRegion: boolean("show_region").notNull().default(false),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/* ───────────── Контент ───────────── */

const content = () => ({
  status: contentStatus("status").notNull().default("draft"),
  position: integer("position").notNull().default(1_000_000),
  updatedAt: at("updated_at").notNull().defaultNow(),
  updatedBy: uuid("updated_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
});
const checked = () => ({ verified: boolean("verified").notNull().default(false), sources: list("source_ids") });

export const contentSources = pgTable("content_sources", {
  id: text("id").primaryKey(), title: text("title").notNull(), kind: text("kind").notNull(), note: text("note").notNull().default(""), url: text("url"), ...content(),
});

export const historicalEras = pgTable("historical_eras", {
  id: text("id").primaryKey(), n: integer("n").notNull(), title: text("title").notNull(), span: text("span").notNull(), short: text("short").notNull(), intro: text("intro").notNull(), topics: list("topics"), ...content(), ...checked(),
});

const eraRef = () => text("era_id").notNull().references(() => historicalEras.id, { onDelete: "restrict" });

export const chapters = pgTable("chapters", {
  id: text("id").primaryKey(), era: eraRef(), n: integer("n").notNull(), title: text("title").notNull(), span: text("span").notNull(), summary: text("summary").notNull(), ...content(), ...checked(),
}, (t) => [index("chapters_era_idx").on(t.era)]);

const chapterRef = () => text("chapter_id").notNull().references(() => chapters.id, { onDelete: "restrict" });

export const lessons = pgTable("lessons", {
  id: text("id").primaryKey(), chapter: chapterRef(), n: integer("n").notNull(), title: text("title").notNull(), minutes: integer("minutes").notNull(), lead: text("lead").notNull(),
  blocks: jsonb("blocks").$type<{ h: string; p: string }[]>().notNull(), events: list("event_ids"), people: list("person_ids"), ...content(), ...checked(),
}, (t) => [index("lessons_chapter_idx").on(t.chapter)]);

export const questions = pgTable("questions", {
  id: text("id").primaryKey(), era: eraRef(), chapter: chapterRef(), kind: text("kind").notNull(), tag: text("tag").notNull(), level: integer("level").notNull(), q: text("q").notNull(), ctx: text("ctx"), explain: text("explain").notNull(), ...content(), ...checked(),
}, (t) => [index("questions_chapter_idx").on(t.chapter)]);

export const answers = pgTable("answers", {
  questionId: text("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  position: integer("position").notNull(), text: text("text").notNull(), correct: boolean("correct").notNull(),
}, (t) => [primaryKey({ columns: [t.questionId, t.position] })]);

export const historicalEvents = pgTable("historical_events", {
  id: text("id").primaryKey(), era: eraRef(), chapter: chapterRef(), year: doublePrecision("year").notNull(), label: text("label").notNull(), title: text("title").notNull(), note: text("note").notNull(), ...content(), ...checked(),
}, (t) => [index("events_year_idx").on(t.year)]);

export const historicalPeople = pgTable("historical_people", {
  id: text("id").primaryKey(), era: eraRef(), chapter: chapterRef(), name: text("name").notNull(), life: text("life").notNull(), role: text("role").notNull(), clues: list("clues"), bio: text("bio").notNull(), ...content(), ...checked(),
});

/** Жұптар: термин, астана, тұлға ісі. */
export const matchPairs = pgTable("match_pairs", {
  id: text("id").primaryKey(), era: eraRef(), chapter: chapterRef(), kind: text("kind").notNull(), a: text("a").notNull(), b: text("b").notNull(), explain: text("explain").notNull(), ...content(), ...checked(),
});

export const mapPlaces = pgTable("map_places", {
  id: text("id").primaryKey(), era: eraRef(), kind: text("kind").notNull(), name: text("name").notNull(), lon: doublePrecision("lon").notNull(), lat: doublePrecision("lat").notNull(), rx: doublePrecision("rx"), ry: doublePrecision("ry"), q: text("q").notNull(), note: text("note").notNull(), ...content(), ...checked(),
});

export const detectiveCases = pgTable("detective_cases", {
  id: text("id").primaryKey(), era: eraRef(), title: text("title").notNull(), brief: text("brief").notNull(), docs: jsonb("docs").$type<{ kind: "fact" | "source" | "fiction"; title: string; text: string }[]>().notNull(), options: list("options"), answer: integer("answer").notNull(), explain: text("explain").notNull(), ...content(), ...checked(),
});

export const puzzles = pgTable("puzzles", {
  id: text("id").primaryKey(), era: eraRef(), title: text("title").notNull(), rows: jsonb("rows").$type<[string, string, string][]>().notNull(), explain: text("explain").notNull(), ...content(), ...checked(),
});

export const gameModes = pgTable("game_modes", {
  id: text("id").primaryKey(), n: text("n").notNull(), title: text("title").notNull(), text: text("text").notNull(), skill: text("skill").notNull(), size: integer("size").notNull(), ...content(),
});

export const achievements = pgTable("achievements", {
  id: text("id").primaryKey(), title: text("title").notNull(), text: text("text").notNull(), metric: text("metric").notNull(), goal: integer("goal").notNull(), ...content(),
});

/** Кілт–мән: «rules» (XP, ҰБТ форматы) және «content_version». */
export const settings = pgTable("settings", { key: text("key").primaryKey(), value: jsonb("value").notNull(), updatedAt: at("updated_at").notNull().defaultNow() });

/* ───────────── Оқу барысы ───────────── */

const userRef = () => uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

export const gameSessions = pgTable("game_sessions", {
  /** Клиент берген id. Байланыс үзіліп, сұрау қайталанса, нәтиже екі рет есептелмейді. */
  id: uuid("id").primaryKey(), userId: userRef(), mode: text("mode").notNull(), era: text("era_id"), total: integer("total").notNull(), correct: integer("correct").notNull(), xp: integer("xp").notNull(), wrong: list("wrong"), ms: integer("ms").notNull(), passed: boolean("passed"), createdAt: created(),
  /** Мұрағатқа алынған ҰБТ нәтижесі: оқушыға да, қызметкерге де көрінбейді, сертификаты да ашылмайды. Жазба өшпейді, XP өзгермейді. */
  hiddenAt: at("hidden_at"),
}, (t) => [index("game_sessions_user_idx").on(t.userId, t.createdAt)]);

export const attempts = pgTable("attempts", {
  id: bigserial("id", { mode: "number" }).primaryKey(), sessionId: uuid("session_id").notNull().references(() => gameSessions.id, { onDelete: "cascade" }), userId: userRef(), itemId: text("item_id").notNull(), correct: boolean("correct").notNull(), hints: integer("hints").notNull().default(0), createdAt: created(),
}, (t) => [index("attempts_item_idx").on(t.itemId), index("attempts_user_idx").on(t.userId)]);

/** Әр ҰБТ сынағының сертификаты. Нөмірі QR арқылы тексеріледі, тексеру бетінде тек бүркеншік ат көрінеді. Дәуірлер бойынша нәтиже сынақ кезіндегі контентпен бекітіледі. */
export const ubtCertificates = pgTable("ubt_certificates", {
  code: text("code").primaryKey(), sessionId: uuid("session_id").notNull().references(() => gameSessions.id, { onDelete: "cascade" }), userId: userRef(), attempt: integer("attempt").notNull(), rows: jsonb("rows").$type<CertRow[]>().notNull(),
  /** Апталық сынақтың аты мен оқушы растаған толық аты-жөні: сертификат берілген сәтте бекітіледі. Ескі сертификатта бос. */
  title: text("title"), name: text("name"), createdAt: created(),
}, (t) => [uniqueIndex("ubt_certificates_session_key").on(t.sessionId), index("ubt_certificates_user_idx").on(t.userId)]);

/** Аяқталған сабақтар, Boss Level нәтижелері (%), күн тапсырмалары. */
export const userProgress = pgTable("user_progress", {
  userId: userRef(), kind: progressKind("kind").notNull(), ref: text("ref").notNull(), value: integer("value").notNull(), at: at("at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.ref] })]);

/** Интервалды қайталау кезегі: әр оқушы мен әр тапсырмаға бір жол. */
export const reviewQueue = pgTable("review_queue", {
  userId: userRef(), itemId: text("item_id").notNull(), box: integer("box").notNull(), dueAt: at("due_at").notNull(), seen: integer("seen").notNull(), ok: integer("ok").notNull(), miss: integer("miss").notNull(), lastAt: at("last_at").notNull(), lastOk: boolean("last_ok").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.itemId] }), index("review_due_idx").on(t.userId, t.dueAt)]);

export const userAchievements = pgTable("user_achievements", {
  userId: userRef(), achievementId: text("achievement_id").notNull().references(() => achievements.id, { onDelete: "cascade" }), at: at("at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.achievementId] })]);

export const xpTransactions = pgTable("xp_transactions", {
  id: bigserial("id", { mode: "number" }).primaryKey(), userId: userRef(), sessionId: uuid("session_id").references(() => gameSessions.id, { onDelete: "cascade" }), day: text("day").notNull(), amount: integer("amount").notNull(), reason: text("reason").notNull(), createdAt: created(),
}, (t) => [index("xp_user_day_idx").on(t.userId, t.day)]);

export const dailyChallenges = pgTable("daily_challenges", { day: text("day").primaryKey(), items: list("item_ids"), createdAt: created() });

/* ───────────── Арена ───────────── */

export const arenaRooms = pgTable("arena_rooms", {
  code: text("code").primaryKey(), hostId: uuid("host_id").notNull().references(() => users.id, { onDelete: "cascade" }), topic: text("topic").notNull(), count: integer("count").notNull(), items: list("item_ids"), status: roomStatus("status").notNull().default("waiting"), createdAt: created(), startedAt: at("started_at"), expiresAt: at("expires_at").notNull(),
});

export const arenaMatches = pgTable("arena_matches", {
  room: text("room_code").notNull().references(() => arenaRooms.code, { onDelete: "cascade" }), userId: userRef(), score: integer("score"), ms: integer("ms"), joinedAt: at("joined_at").notNull().defaultNow(), submittedAt: at("submitted_at"),
}, (t) => [primaryKey({ columns: [t.room, t.userId] }), index("arena_user_idx").on(t.userId)]);

/* ───────────── Қорғаныс ───────────── */

/** Сұрау жиілігін шектеу. IP мекенжайы ашық сақталмайды, тек HMAC ізі жазылады. */
export const rateLimits = pgTable("rate_limits", { key: text("key").primaryKey(), hits: integer("hits").notNull(), resetAt: bigint("reset_at", { mode: "number" }).notNull() });

/** «Қазір онлайн»: браузердің кездейсоқ белгісі мен IP-дің күн сайын ауысатын ізі. 10 минуттан соң өшіріледі. */
export const presence = pgTable("presence", { id: text("id").primaryKey(), ip: text("ip").notNull(), seenAt: bigint("seen_at", { mode: "number" }).notNull() }, (t) => [index("presence_seen_idx").on(t.seenAt), index("presence_ip_idx").on(t.ip, t.seenAt)]);

/* ───────────── Онлайн дуэль ───────────── */

const ms = (name: string) => bigint(name, { mode: "number" });

/** Кездейсоқ қарсылас кезегі. Адам секунд сайын белгі береді, seen_at ескірсе, кезектен шығады. ip — күн сайын ауысатын із. */
export const matchmakingQueue = pgTable("matchmaking_queue", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), rp: integer("rp").notNull(), ip: text("ip").notNull(), joinedAt: ms("joined_at").notNull(), seenAt: ms("seen_at").notNull(),
}, (t) => [index("queue_seen_idx").on(t.seenAt)]);

/** Матч. Уақытты тек сервер санайды: q — қазіргі сұрақ, open_at мен close_at — оның ашылып, жабылған сәті (мс). */
export const matches = pgTable("matches", {
  id: uuid("id").primaryKey().defaultRandom(), kind: duelKind("kind").notNull(), status: duelStatus("status").notNull().default("playing"),
  /** Рейтингке есептеле ме: тек кездейсоқ кезектен, бөлек желіден және жұп шегінен аспаса */
  rated: boolean("rated").notNull().default(false), count: integer("count").notNull(), seconds: integer("seconds").notNull(), seed: text("seed").notNull(),
  startAt: ms("start_at").notNull(), q: integer("q").notNull().default(0), openAt: ms("open_at").notNull(), closeAt: ms("close_at"), endedAt: ms("ended_at"),
  winnerSeat: integer("winner_seat"), endReason: text("end_reason"), voidReason: text("void_reason"), voidedBy: uuid("voided_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index("matches_status_idx").on(t.status, t.createdAt)]);

/** Ойыншы орны. Ботта user_id бос. live — матч әлі жүріп жатыр: бір адам бір уақытта бір матчта ғана бола алады. */
export const matchPlayers = pgTable("match_players", {
  matchId: uuid("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }), seat: integer("seat").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }), bot: boolean("bot").notNull().default(false),
  nick: text("nick").notNull(), region: text("region"), rp: integer("rp").notNull().default(0), ip: text("ip"),
  score: integer("score").notNull().default(0), answered: integer("answered").notNull().default(0), correct: integer("correct").notNull().default(0), correctMs: integer("correct_ms").notNull().default(0),
  result: text("result"), rpDelta: integer("rp_delta"), xp: integer("xp"), placeBefore: integer("place_before"), placeAfter: integer("place_after"),
  live: boolean("live").notNull().default(true), left: boolean("left").notNull().default(false), seenAt: ms("seen_at").notNull(), xpSaved: boolean("xp_saved").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.matchId, t.seat] }), uniqueIndex("match_players_live_key").on(t.userId).where(sql`${t.live}`), index("match_players_user_idx").on(t.userId)]);

/** Матчтың сұрақтары: мәтіні, нұсқалардың реті мен дұрыс жауабы матч ашылғанда бекітіледі, сондықтан ойын кезінде контент өзгерсе де нәтиже бұзылмайды. */
export const matchQuestions = pgTable("match_questions", {
  matchId: uuid("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }), n: integer("n").notNull(), questionId: text("question_id").notNull(),
  q: text("q").notNull(), options: list("options"), right: integer("right").notNull(), explain: text("explain").notNull(), verified: boolean("verified").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.matchId, t.n] })]);

/** Әр ойыншының әр сұраққа бір-ақ жауабы бар. at — серверге келген сәт. */
export const matchAnswers = pgTable("match_answers", {
  matchId: uuid("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }), seat: integer("seat").notNull(), n: integer("n").notNull(),
  choice: integer("choice").notNull(), at: ms("at").notNull(), ms: integer("ms").notNull(), ok: boolean("ok").notNull(), points: integer("points").notNull(),
}, (t) => [primaryKey({ columns: [t.matchId, t.seat, t.n] })]);

/** Досқа код арқылы шақыру және «Қайта ойнау» ұсынысы (guest_id мен from_match бар). */
export const duelInvites = pgTable("duel_invites", {
  code: text("code").primaryKey(), hostId: uuid("host_id").notNull().references(() => users.id, { onDelete: "cascade" }), guestId: uuid("guest_id").references(() => users.id, { onDelete: "cascade" }),
  fromMatch: uuid("from_match").references(() => matches.id, { onDelete: "cascade" }), kind: duelKind("kind").notNull(), matchId: uuid("match_id").references(() => matches.id, { onDelete: "set null" }),
  declined: boolean("declined").notNull().default(false), createdAt: ms("created_at").notNull(), expiresAt: ms("expires_at").notNull(),
}, (t) => [index("invites_from_idx").on(t.fromMatch), index("invites_host_idx").on(t.hostId)]);

/** Достар: әр достыққа екі жол. Екеуі де бір шақыру кодымен ойнаған соң ғана қосылады. */
export const friendships = pgTable("friendships", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), friendId: uuid("friend_id").notNull().references(() => users.id, { onDelete: "cascade" }), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.friendId] })]);

/* ───────────── Тарих карточкасы ───────────── */

/** Карточка ойынының кезегі: 2–5 адам жиналғанда бөлме ашылады. ip — күн сайын ауысатын із. */
export const cardQueue = pgTable("card_queue", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), ip: text("ip").notNull(), joinedAt: ms("joined_at").notNull(), seenAt: ms("seen_at").notNull(),
}, (t) => [index("card_queue_seen_idx").on(t.seenAt)]);

/** Бөлме. cards — әр раундтың әрпі мен санаттары, бөлме ашылғанда бекітіледі. stage — write, vote не show; stage_at — басталған сәті (мс). */
export const cardRooms = pgTable("card_rooms", {
  id: uuid("id").primaryKey(), kind: cardKind("kind").notNull(), status: duelStatus("status").notNull().default("playing"),
  rounds: integer("rounds").notNull(), seconds: integer("seconds").notNull(), vote: integer("vote").notNull(), letter: boolean("letter").notNull(), cards: jsonb("cards").$type<RoundCard[]>().notNull(),
  startAt: ms("start_at").notNull(), round: integer("round").notNull().default(0), stage: text("stage").notNull().default("write"), stageAt: ms("stage_at").notNull(),
  endedAt: ms("ended_at"), endReason: text("end_reason"), createdAt: created(),
}, (t) => [index("card_rooms_status_idx").on(t.status, t.createdAt)]);

/** Бөлмедегі орын. ready — «Дайын» басылған кезең (w0, v0…), ready_at — басылған сәт. live — ойын әлі жүріп жатыр. */
export const cardPlayers = pgTable("card_players", {
  roomId: uuid("room_id").notNull().references(() => cardRooms.id, { onDelete: "cascade" }), seat: integer("seat").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }), bot: boolean("bot").notNull().default(false),
  nick: text("nick").notNull(), region: text("region"), ip: text("ip"), seenAt: ms("seen_at").notNull(), ready: text("ready"), readyAt: ms("ready_at"),
  score: integer("score").notNull().default(0), accepted: integer("accepted").notNull().default(0), place: integer("place"), result: text("result"), xp: integer("xp"),
  live: boolean("live").notNull().default(true), left: boolean("left").notNull().default(false), xpSaved: boolean("xp_saved").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.roomId, t.seat] }), uniqueIndex("card_players_live_key").on(t.userId).where(sql`${t.live}`), index("card_players_user_idx").on(t.userId)]);

/** Жауап: status — автоматты тексеру (ok, empty, letter, rude), known — боттың сөздігінде бар. yes, no, accepted дауыс біткенде жазылады. */
export const cardAnswers = pgTable("card_answers", {
  roomId: uuid("room_id").notNull().references(() => cardRooms.id, { onDelete: "cascade" }), round: integer("round").notNull(), seat: integer("seat").notNull(), cat: integer("cat").notNull(),
  text: text("text").notNull(), status: text("status").notNull(), known: boolean("known").notNull().default(false), yes: integer("yes"), no: integer("no"), accepted: boolean("accepted"),
}, (t) => [primaryKey({ columns: [t.roomId, t.round, t.seat, t.cat] })]);

/** Дауыс: voter — дауыс берген орын. Өз жауабына дауыс беруге болмайды. */
export const cardVotes = pgTable("card_votes", {
  roomId: uuid("room_id").notNull().references(() => cardRooms.id, { onDelete: "cascade" }), round: integer("round").notNull(), seat: integer("seat").notNull(), cat: integer("cat").notNull(),
  voter: integer("voter").notNull(), ok: boolean("ok").notNull(),
}, (t) => [primaryKey({ columns: [t.roomId, t.round, t.seat, t.cat, t.voter] })]);

/* ───────────── Рейтинг ───────────── */

/** Апталық (w:2026-W51) және айлық (m:2026-12) кезеңдер. closed_at бос болса, кезең әлі жабылмаған. */
export const ratingPeriods = pgTable("rating_periods", { id: text("id").primaryKey(), kind: text("kind").notNull(), startsAt: ms("starts_at").notNull(), endsAt: ms("ends_at").notNull(), closedAt: ms("closed_at") }, (t) => [index("periods_end_idx").on(t.endsAt)]);

/** Әр кезеңнің өз RP есебі (0-ден төмен түспейді): апталық, айлық және барлық уақыт бір-біріне тәуелсіз. */
export const ratingScores = pgTable("rating_scores", {
  period: text("period").notNull(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), rp: integer("rp").notNull().default(0),
  games: integer("games").notNull().default(0), wins: integer("wins").notNull().default(0), draws: integer("draws").notNull().default(0), losses: integer("losses").notNull().default(0),
  answered: integer("answered").notNull().default(0), correct: integer("correct").notNull().default(0), correctMs: bigint("correct_ms", { mode: "number" }).notNull().default(0), reachedAt: ms("reached_at").notNull(),
}, (t) => [primaryKey({ columns: [t.period, t.userId] }), index("scores_period_rp_idx").on(t.period, t.rp)]);

/** RP өзгерістерінің журналы. Матч жойылса, жазба voided болып, рейтинг осыдан қайта есептеледі. */
export const ratingTransactions = pgTable("rating_transactions", {
  id: bigserial("id", { mode: "number" }).primaryKey(), userId: userRef(), matchId: uuid("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(), reason: text("reason").notNull(), at: ms("at").notNull(), voided: boolean("voided").notNull().default(false),
}, (t) => [index("rating_tx_user_idx").on(t.userId, t.at), uniqueIndex("rating_tx_match_user_key").on(t.matchId, t.userId)]);

/** Жабылған кезеңнің мұрағаты: орын, бүркеншік ат, өңір (рұқсат болса), RP. */
export const leaderboardSnapshots = pgTable("leaderboard_snapshots", {
  period: text("period").notNull(), place: integer("place").notNull(), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  nick: text("nick").notNull(), region: text("region"), rp: integer("rp").notNull(), wins: integer("wins").notNull(), games: integer("games").notNull(),
}, (t) => [primaryKey({ columns: [t.period, t.place] }), index("snapshots_user_idx").on(t.userId)]);

/** Күн басындағы орын: кестедегі «Өзгеріс» бағаны осымен салыстырылады. */
export const rankMarks = pgTable("rank_marks", {
  period: text("period").notNull(), day: text("day").notNull(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), place: integer("place").notNull(),
}, (t) => [primaryKey({ columns: [t.period, t.day, t.userId] })]);

/** Кезең жүлдесі: бір кезеңде бір адамға бір-ақ рет. status — әкімшінің марапаттау белгісі. */
export const rewards = pgTable("rewards", {
  id: bigserial("id", { mode: "number" }).primaryKey(), userId: userRef(), period: text("period").notNull(), place: integer("place").notNull(), code: text("code").notNull(), title: text("title").notNull(),
  xp: integer("xp").notNull(), status: awardStatus("status").notNull().default("pending"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("rewards_period_user_key").on(t.period, t.userId), index("rewards_user_idx").on(t.userId)]);

/** Платформа ішіндегі хабарламалар. */
export const notifications = pgTable("notifications", {
  id: bigserial("id", { mode: "number" }).primaryKey(), userId: userRef(), title: text("title").notNull(), text: text("text").notNull(), href: text("href").notNull(), createdAt: created(), readAt: at("read_at"),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

/** Күнделікті тапсырманың XP-і бір күнде бір-ақ рет алынады. */
export const dailyMissions = pgTable("daily_missions", {
  userId: userRef(), day: text("day").notNull(), mission: text("mission").notNull(), xp: integer("xp").notNull(), at: at("at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.day, t.mission] })]);

/** Дүкеннен алынған заттар. Әмиян = жиналған XP − осындағы бағалар. XP пен рейтинг азаймайды. worn — зат қазір бүркітте. */
export const shopPurchases = pgTable("shop_purchases", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(),
  xp: integer("xp").notNull(),
  worn: boolean("worn").notNull().default(false),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.itemId] })]);

/* ───────────── Апталық олимпиада ───────────── */

/**
 * Олимпиада. tasks дұрыс жауаптарымен сақталады, оқушыға тек viewOf арқылы (жауапсыз) беріледі.
 * Мұғалім жоба жазып, тексеруге жібереді; әкімші жүлде шарттарын (prize) қойып жариялайды. Басталған соң тапсырмалар өзгермейді.
 * scored_at — ұпай есептелген сәт, final_at — әкімші нәтижені бекіткен сәт (мс).
 */
export const olympiads = pgTable("olympiads", {
  id: uuid("id").primaryKey().defaultRandom(), title: text("title").notNull(), note: text("note").notNull().default(""),
  startAt: ms("start_at").notNull(), minutes: integer("minutes").notNull(), late: integer("late").notNull().default(10),
  tasks: jsonb("tasks").$type<OlympTask[]>().notNull(), prize: jsonb("prize").$type<Prize>(), status: olympStatus("status").notNull().default("draft"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }), finalBy: uuid("final_by").references(() => users.id, { onDelete: "set null" }),
  scoredAt: ms("scored_at"), finalAt: ms("final_at"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("olympiads_start_idx").on(t.startAt)]);

/**
 * Қатысушы. nick, grade, region — тіркелген сәттегі көшірме (өңір оқушы көрсетуге рұқсат берсе ғана).
 * seed — тапсырмалар мен нұсқалардың реті, device — ашық тұрған беттің белгісінің ізі (белгінің өзі сақталмайды).
 * review: none, ok не dq (ереже бұзылды, нәтиже есепке алынбайды). degree мен place нәтиже бекітілгенде жазылады.
 */
export const olympEntries = pgTable("olymp_entries", {
  olympId: uuid("olymp_id").notNull().references(() => olympiads.id, { onDelete: "cascade" }), userId: userRef(),
  nick: text("nick").notNull(), grade: text("grade").notNull(), region: text("region"), seed: text("seed").notNull(), device: text("device"),
  registeredAt: ms("registered_at").notNull(), startedAt: ms("started_at"), submittedAt: ms("submitted_at"),
  score: integer("score"), max: integer("max"), ms: integer("ms"), answered: integer("answered"), flags: integer("flags").notNull().default(0),
  review: text("review").notNull().default("none"), reviewNote: text("review_note"), reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  degree: text("degree"), place: integer("place"), placeOf: integer("place_of"), xp: integer("xp"), diploma: text("diploma"),
  promo: text("promo"), promoOff: integer("promo_off"), promoUntil: ms("promo_until"), promoUsedAt: ms("promo_used_at"), promoUsedBy: uuid("promo_used_by").references(() => users.id, { onDelete: "set null" }),
}, (t) => [primaryKey({ columns: [t.olympId, t.userId] }), index("olymp_entries_user_idx").on(t.userId), uniqueIndex("olymp_entries_diploma_key").on(t.diploma), uniqueIndex("olymp_entries_promo_key").on(t.promo)]);

/** Әр тапсырмаға бір жауап: олимпиада біткенше өзгертуге болады. n — тапсырманың бастапқы нөмірі. */
export const olympAnswers = pgTable("olymp_answers", {
  olympId: uuid("olymp_id").notNull().references(() => olympiads.id, { onDelete: "cascade" }), userId: userRef(), n: integer("n").notNull(),
  value: jsonb("value").$type<OlympAnswer>().notNull(), at: ms("at").notNull(),
}, (t) => [primaryKey({ columns: [t.olympId, t.userId, t.n] })]);

/** Камерасыз прокторинг: тек оқиғаның түрі мен уақыты жазылады (беттен шықты, көшірді т.б.). ms — беттен тыс болған уақыт. */
export const olympEvents = pgTable("olymp_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(), olympId: uuid("olymp_id").notNull().references(() => olympiads.id, { onDelete: "cascade" }), userId: userRef(),
  kind: text("kind").notNull(), at: ms("at").notNull(), ms: integer("ms"),
}, (t) => [index("olymp_events_entry_idx").on(t.olympId, t.userId)]);

/* ───────────── Апталық ҰБТ ───────────── */

/**
 * Әкімші құрастырған апталық сынақ. status: draft — нобай, published — жарияланды (open_at келмесе, жоспарланған), closed — мерзімінен бұрын жабылды, archived — мұрағат.
 * week — аптаның дүйсенбісі (YYYY-MM-DD), attempts — әрекет саны, audience — all не course, grades — бос болса, барлық сынып.
 * version — тапсырмалардың нұсқасы: біреу бастап қойған нұсқа өзгермейді, келесі түзету жаңа нұсқа ашады.
 */
export const ubtWeeks = pgTable("ubt_weeks", {
  id: uuid("id").primaryKey().defaultRandom(), title: text("title").notNull(), note: text("note").notNull().default(""), week: text("week").notNull(),
  openAt: ms("open_at").notNull(), closeAt: ms("close_at").notNull(), minutes: integer("minutes").notNull(), attempts: integer("attempts").notNull().default(1),
  audience: text("audience").notNull().default("all"), grades: list("grades"), topics: jsonb("topics").$type<Record<string, WeekTopic>>().notNull().default(sql`'{}'::jsonb`),
  tasks: jsonb("tasks").$type<OlympTask[]>().notNull(), version: integer("version").notNull().default(1),
  status: text("status").notNull().default("draft"), publishedAt: at("published_at"),
  /** Тізімнен алынған сынақ: ешбір бетте көрінбейді, жазбасы сақталады. */
  hiddenAt: at("hidden_at"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("ubt_weeks_open_idx").on(t.openAt)]);

/** Басталған әрекетке бекітілген нұсқа: тапсырмалар, тақырыптар және берілген минут. */
export const ubtVersions = pgTable("ubt_versions", {
  weekId: uuid("week_id").notNull().references(() => ubtWeeks.id, { onDelete: "cascade" }), version: integer("version").notNull(),
  tasks: jsonb("tasks").$type<OlympTask[]>().notNull(), topics: jsonb("topics").$type<Record<string, WeekTopic>>().notNull().default(sql`'{}'::jsonb`), minutes: integer("minutes").notNull(), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.weekId, t.version] })]);

/**
 * Бір әрекет. deadline басталған сәтте бекітіледі, score қорытындыланғанша бос. session_id — ҰБТ нәтижесі (сертификат соған беріледі).
 * review: none — қабылданған (әкімшінің растауы күтілмейді), dq — әкімші күшін жойған, ok — қайтарылған. Ескі жолдардағы pending де қабылданған болып саналады (reviewOf). flags — прокторинг белгілерінің саны (техникалық оқиға кірмейді).
 */
export const ubtAttempts = pgTable("ubt_attempts", {
  id: uuid("id").primaryKey().defaultRandom(), weekId: uuid("week_id").notNull().references(() => ubtWeeks.id, { onDelete: "cascade" }), version: integer("version").notNull(), userId: userRef(), no: integer("no").notNull(),
  nick: text("nick").notNull(), grade: text("grade").notNull(), seed: text("seed").notNull(), device: text("device").notNull(),
  startedAt: ms("started_at").notNull(), deadline: ms("deadline").notNull(), submittedAt: ms("submitted_at"),
  score: integer("score"), max: integer("max"), ms: integer("ms"), answered: integer("answered"), flags: integer("flags").notNull().default(0),
  review: text("review").notNull().default("none"), reviewNote: text("review_note"), reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }), reviewedAt: ms("reviewed_at"),
  sessionId: uuid("session_id").references(() => gameSessions.id, { onDelete: "set null" }),
}, (t) => [uniqueIndex("ubt_attempts_no_key").on(t.weekId, t.userId, t.no), index("ubt_attempts_user_idx").on(t.userId), index("ubt_attempts_session_idx").on(t.sessionId)]);

export const ubtAnswers = pgTable("ubt_answers", {
  attemptId: uuid("attempt_id").notNull().references(() => ubtAttempts.id, { onDelete: "cascade" }), n: integer("n").notNull(),
  value: jsonb("value").$type<OlympAnswer>().notNull(), at: ms("at").notNull(),
}, (t) => [primaryKey({ columns: [t.attemptId, t.n] })]);

/** Камерасыз прокторинг: оқиғаның түрі мен уақыты ғана. offline — байланыс үзілген техникалық оқиға, ол белгіге саналмайды. */
export const ubtEvents = pgTable("ubt_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(), attemptId: uuid("attempt_id").notNull().references(() => ubtAttempts.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), at: ms("at").notNull(), ms: integer("ms"),
}, (t) => [index("ubt_events_attempt_idx").on(t.attemptId)]);

/* ───────────── Курс, келісім, өтінім ───────────── */

/** Сатылатын курс. Видеосабақ топтары осы курсқа байланады, құқық та осы курсқа беріледі. */
export const courses = pgTable("courses", {
  id: text("id").primaryKey(), title: text("title").notNull(), text: text("text").notNull().default(""), active: boolean("active").notNull().default(true), n: integer("n").notNull().default(0), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});
const courseRef = () => text("course_id").notNull().references(() => courses.id, { onDelete: "restrict" });

/** Курс құқығы. ends_at бос болса, мерзімсіз. Әр сұрауда тексеріледі: мерзімі өтсе не қайтарып алынса, оқушы тегін режимге түседі, прогресі сақталады. */
export const courseAccess = pgTable("course_access", {
  id: uuid("id").primaryKey().defaultRandom(), userId: userRef(), courseId: courseRef(), startsAt: at("starts_at").notNull().defaultNow(), endsAt: at("ends_at"), note: text("note").notNull().default(""),
  grantedBy: uuid("granted_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }), revokedAt: at("revoked_at"), revokedBy: uuid("revoked_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }), createdAt: created(),
}, (t) => [index("course_access_user_idx").on(t.userId, t.courseId), index("course_access_course_idx").on(t.courseId, t.startsAt)]);

/**
 * «Маған курс туралы қоңырау шалуына келісемін»: телефонды растаудан да, деректі өңдеу келісімінен де бөлек, ерікті.
 * Күшінде тұрғаны — withdrawn_at бос жолы. Қайтарып алынған жол өшпейді: кім, қай мәтінге, қашан келісіп, қашан қайтарғаны сақталады.
 */
export const contactConsents = pgTable("contact_consents", {
  id: uuid("id").primaryKey().defaultRandom(), userId: userRef(), purpose: text("purpose").notNull(), version: text("version").notNull(), text: text("text").notNull(),
  by: text("by").notNull(), guardian: text("guardian"), place: text("place").notNull(), givenAt: at("given_at").notNull().defaultNow(), withdrawnAt: at("withdrawn_at"), withdrawnFrom: text("withdrawn_from"),
}, (t) => [uniqueIndex("contact_consents_live_key").on(t.userId, t.purpose).where(sql`${t.withdrawnAt} is null`), index("contact_consents_user_idx").on(t.userId)]);

/**
 * Курсқа қызығушылық карточкасы: бір оқушы мен бір курсқа бір ғана ашық карточка (closed_at бос).
 * applied_at бос болса, оқушы тек байланысқа келіскен, өтінім жібермеген. status: new, contacted, callback, enrolled, declined.
 * Карточка курсқа құқық бермейді: «enrolled» белгісі course_access күшінде тұрса ғана қойылады.
 */
export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(), userId: userRef(), courseId: courseRef(), status: text("status").notNull().default("new"), verdict: text("verdict"), appliedAt: at("applied_at"),
  prefer: text("prefer"), managerId: uuid("manager_id").references((): AnyPgColumn => users.id, { onDelete: "set null" }), note: text("note").notNull().default(""), callbackAt: at("callback_at"),
  createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(), closedAt: at("closed_at"),
}, (t) => [uniqueIndex("leads_open_key").on(t.userId, t.courseId).where(sql`${t.closedAt} is null`), index("leads_status_idx").on(t.status, t.createdAt), index("leads_manager_idx").on(t.managerId)]);

/**
 * Карточка тарихы: әр қызығушылық (apply, consent, withdraw) пен менеджердің әр әрекеті (status, note, assign, callback, call, access).
 * page — шыққан беті, ref — сабақтың не сынақтың ID-сі. key — өтінімнің қайталанбас белгісі: батырма екі рет басылса, екінші жол ашылмайды.
 */
export const leadEvents = pgTable("lead_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(), leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }), kind: text("kind").notNull(), key: text("key"),
  page: text("page"), ref: text("ref"), source: jsonb("source").$type<Source>(), detail: text("detail"), by: uuid("by").references((): AnyPgColumn => users.id, { onDelete: "set null" }), createdAt: created(),
}, (t) => [uniqueIndex("lead_events_key").on(t.key), index("lead_events_lead_idx").on(t.leadId, t.createdAt)]);

/** Әкімші әрекеттерінің журналы. */
export const adminLogs = pgTable("admin_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), action: text("action").notNull(), target: text("target").notNull(), detail: jsonb("detail"), createdAt: created(),
}, (t) => [index("admin_logs_at_idx").on(t.createdAt)]);

/* ───────────── HiSi AI ───────────── */

/**
 * Кітап не оқушының өз PDF файлы. owner_id бос болса — кітапхана кітабы (әкімші жүктейді, бәріне ашық),
 * әйтпесе тек иесіне көрінеді. status: uploading → ocr → indexing → ready (не error).
 * file — түпнұсқа PDF-тің қоймадағы жолы, storage — blob не disk. Оқушының файлы серверде сақталмайды, тек мәтіні.
 */
export const aiDocuments = pgTable("ai_documents", {
  id: uuid("id").primaryKey().defaultRandom(), ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(), author: text("author").notNull().default(""), publisher: text("publisher").notNull().default(""), year: integer("year"),
  grade: text("grade").notNull().default(""), subject: text("subject").notNull().default(""), lang: text("lang").notNull().default("kk"),
  status: text("status").notNull().default("uploading"), error: text("error"), enabled: boolean("enabled").notNull().default(true),
  pages: integer("pages").notNull().default(0), ocrPages: integer("ocr_pages").notNull().default(0), chunks: integer("chunks").notNull().default(0),
  file: text("file"), storage: text("storage"), size: bigint("size", { mode: "number" }), sha256: text("sha256"), cover: text("cover"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(), indexedAt: at("indexed_at"),
}, (t) => [index("ai_documents_owner_idx").on(t.ownerId), index("ai_documents_sha_idx").on(t.sha256)]);

/** Құжаттың әр беті: PDF-тегі нөмірі (n), баспадағы нөмірі (label), бөлім тақырыбы, мәтіні. ocr — мәтін суреттен танылды. */
export const aiDocumentPages = pgTable("ai_document_pages", {
  docId: uuid("doc_id").notNull().references(() => aiDocuments.id, { onDelete: "cascade" }), n: integer("n").notNull(),
  label: text("label"), heading: text("heading"), text: text("text").notNull(), ocr: boolean("ocr").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.docId, t.n] })]);

/** Іздеуге арналған үзінділер. norm — қазақ әріптері біріздендірілген кіші әріпті мәтін, толық мәтінді іздеу индексі содан құрылады. */
export const aiDocumentChunks = pgTable("ai_document_chunks", {
  id: bigserial("id", { mode: "number" }).primaryKey(), docId: uuid("doc_id").notNull().references(() => aiDocuments.id, { onDelete: "cascade" }),
  page: integer("page").notNull(), heading: text("heading"), text: text("text").notNull(), norm: text("norm").notNull(),
}, (t) => [index("ai_chunks_doc_idx").on(t.docId, t.page), index("ai_chunks_fts_idx").using("gin", sql`to_tsvector('simple', ${t.norm})`)]);

/** Чат. scope — осы чатта іздеу шектелген құжаттар (бос болса, барлық кітап). */
export const aiConversations = pgTable("ai_conversations", {
  id: uuid("id").primaryKey().defaultRandom(), userId: userRef(), title: text("title").notNull(), pinned: boolean("pinned").notNull().default(false),
  scope: jsonb("scope").$type<string[]>().notNull().default(sql`'[]'::jsonb`), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("ai_conversations_user_idx").on(t.userId, t.updatedAt)]);

/**
 * Хабар. Жауаптың мәтінінде ⟦n⟧ белгілері бар, дереккөздері ai_sources кестесінде.
 * status: done, stopped (оқушы тоқтатты), error, nobook (кітаптардан табылмады), refusal.
 * cache_key — бірдей алғашқы сұраққа сақталған жауапты қайта қолдануға.
 */
export const aiMessages = pgTable("ai_messages", {
  id: uuid("id").primaryKey().defaultRandom(), conversationId: uuid("conversation_id").notNull().references(() => aiConversations.id, { onDelete: "cascade" }), userId: userRef(),
  role: text("role").notNull(), text: text("text").notNull(), mode: text("mode").notNull(), style: text("style").notNull(), status: text("status").notNull().default("done"),
  attach: jsonb("attach").$type<{ kind: "image" | "pdf" | "quote"; name: string; docId?: string; page?: number }[]>().notNull().default(sql`'[]'::jsonb`),
  cacheKey: text("cache_key"), ms: integer("ms"), createdAt: created(),
}, (t) => [index("ai_messages_conv_idx").on(t.conversationId, t.createdAt), index("ai_messages_cache_idx").on(t.cacheKey)]);

/**
 * Жауаптың дереккөзі (сілтемесі). Тек осы жауапты дайындағанда шынымен табылған кітап беті не сайт сақталады:
 * сервер әр сілтемені сол сұрауда алынған іздеу нәтижелерімен салыстырады.
 */
export const aiSources = pgTable("ai_sources", {
  id: bigserial("id", { mode: "number" }).primaryKey(), messageId: uuid("message_id").notNull().references(() => aiMessages.id, { onDelete: "cascade" }), n: integer("n").notNull(),
  kind: text("kind").notNull(), docId: uuid("doc_id").references(() => aiDocuments.id, { onDelete: "set null" }), page: integer("page"), label: text("label"), heading: text("heading"),
  url: text("url"), title: text("title").notNull(), domain: text("domain"), age: text("age"), quote: text("quote").notNull().default(""), trusted: boolean("trusted").notNull().default(false),
}, (t) => [index("ai_sources_message_idx").on(t.messageId), index("ai_sources_doc_idx").on(t.docId)]);

/** Кітаптағы бетбелгілер. */
export const aiBookmarks = pgTable("ai_bookmarks", {
  userId: userRef(), docId: uuid("doc_id").notNull().references(() => aiDocuments.id, { onDelete: "cascade" }), page: integer("page").notNull(), note: text("note").notNull().default(""), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.docId, t.page] })]);

/** Сақталғандар (answer — жауап, quote — кітаптан үзінді) мен конспектілер (note). */
export const aiNotes = pgTable("ai_notes", {
  id: uuid("id").primaryKey().defaultRandom(), userId: userRef(), kind: text("kind").notNull(), title: text("title").notNull(), body: text("body").notNull(),
  sources: jsonb("sources").notNull().default(sql`'[]'::jsonb`), messageId: uuid("message_id").references(() => aiMessages.id, { onDelete: "set null" }),
  docId: uuid("doc_id").references(() => aiDocuments.id, { onDelete: "set null" }), page: integer("page"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("ai_notes_user_idx").on(t.userId, t.kind, t.updatedAt)]);

/** Жауапқа баға: 1 не -1. */
export const aiFeedback = pgTable("ai_feedback", {
  messageId: uuid("message_id").notNull().references(() => aiMessages.id, { onDelete: "cascade" }), userId: userRef(), value: integer("value").notNull(), reason: text("reason"), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.messageId, t.userId] })]);

/** API шығыны: әр сұрау бір жол. cost — микродоллар (1 USD = 1 000 000). day — Қазақстан уақытымен күн. */
export const aiUsage = pgTable("ai_usage", {
  id: bigserial("id", { mode: "number" }).primaryKey(), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), kind: text("kind").notNull(), day: text("day").notNull(),
  model: text("model").notNull(), inTokens: integer("in_tokens").notNull().default(0), outTokens: integer("out_tokens").notNull().default(0), cacheRead: integer("cache_read").notNull().default(0), cacheWrite: integer("cache_write").notNull().default(0),
  searches: integer("searches").notNull().default(0), cost: integer("cost").notNull().default(0), ms: integer("ms").notNull().default(0), ok: boolean("ok").notNull().default(true), createdAt: created(),
}, (t) => [index("ai_usage_day_idx").on(t.day), index("ai_usage_user_idx").on(t.userId, t.day)]);

/** Апта жолы: тегін оқушының сұрауы осы жолды құлыптап барып орын алады, сондықтан екі құрылғыдан қатар келген 5-ші мен 6-шы сұрақтың біреуі ғана өтеді. */
export const aiWeeks = pgTable("ai_weeks", { userId: userRef(), week: text("week").notNull(), createdAt: created() }, (t) => [primaryKey({ columns: [t.userId, t.week] })]);

/**
 * Апталық есеп: әр хабарға бір жол. id-ді браузер береді (request ID): байланыс үзіліп, сұрау қайталанса, бұрынғы жауап қайтады, екінші рет есептелмейді.
 * state: held — орын алынды, done — жауап сақталды (дәл сол транзакцияда), released — жауап сақталмады, орын қайтарылды.
 */
export const aiRequests = pgTable("ai_requests", {
  userId: userRef(), id: uuid("id").notNull(), week: text("week").notNull(), kind: text("kind").notNull().default("chat"), state: text("state").notNull().default("held"), free: boolean("free").notNull().default(true),
  conversationId: uuid("conversation_id").references(() => aiConversations.id, { onDelete: "set null" }), askId: uuid("ask_id").references(() => aiMessages.id, { onDelete: "set null" }), messageId: uuid("message_id").references(() => aiMessages.id, { onDelete: "set null" }), quizId: uuid("quiz_id"),
  heldAt: ms("held_at").notNull(), doneAt: ms("done_at"),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index("ai_requests_week_idx").on(t.userId, t.week)]);

/**
 * AI құрастырған тест. questions дұрыс жауаптарымен сақталады, оқушыға тапсырғанша жауапсыз беріледі.
 * answers, score, xp — тапсырған соң толады (бір тест бір рет тапсырылады).
 */
export const aiQuizzes = pgTable("ai_quizzes", {
  id: uuid("id").primaryKey().defaultRandom(), userId: userRef(), conversationId: uuid("conversation_id").references(() => aiConversations.id, { onDelete: "set null" }),
  topic: text("topic").notNull(), level: text("level").notNull(), source: text("source").notNull(),
  questions: jsonb("questions").$type<{ q: string; options: string[]; answer: number; explain: string; ref: unknown }[]>().notNull(),
  answers: jsonb("answers").$type<number[]>(), score: integer("score"), total: integer("total").notNull(), xp: integer("xp"), createdAt: created(), submittedAt: at("submitted_at"),
}, (t) => [index("ai_quizzes_user_idx").on(t.userId, t.createdAt), index("ai_quizzes_conv_idx").on(t.conversationId)]);

/* ───────────── Видеосабақтар ───────────── */

/**
 * Видеосабақтар тобы (мысалы, «Тарих видеосабақтары» не «Жасанды интеллект түсіндіретін сабақтар»).
 * ai — видеоларды жасанды интеллект түсіндіреді: оқушыға белгі мен ескерту көрсетіледі. info — топ бетіндегі толық сипаттама.
 * cover — data:image (бос болса, алғашқы видеоның мұқабасы қолданылады). Оқушыға тек «published» топ көрінеді.
 */
export const videoCollections = pgTable("video_collections", {
  id: uuid("id").primaryKey().defaultRandom(), title: text("title").notNull(), description: text("description").notNull().default(""), info: text("info").notNull().default(""),
  tone: text("tone").notNull().default("violet"), ai: boolean("ai").notNull().default(false), cover: text("cover"), n: integer("n").notNull().default(0),
  /** Барлық сабағын өткен оқушыға сертификат беріледі. Сабақтары әлі толық салынбаған курста өшіріп қояды. */
  certs: boolean("certs").notNull().default(true),
  /** Осы топтың ақылы сабақтарын ашатын курс */
  courseId: text("course_id").notNull().default("historica").references(() => courses.id, { onDelete: "restrict" }),
  status: contentStatus("status").notNull().default("draft"), createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});

/**
 * Видео. file — қоймадағы жолы, storage — blob не disk; файл толық жүктелмейінше file бос және видео оқушыға көрінбейді.
 * cover — видеодан алынған кадр (data:image). chapters — тайм-кодтар (секунд пен атауы).
 */
export const videos = pgTable("videos", {
  id: uuid("id").primaryKey().defaultRandom(), collectionId: uuid("collection_id").notNull().references(() => videoCollections.id, { onDelete: "restrict" }),
  title: text("title").notNull(), description: text("description").notNull().default(""), era: text("era"), duration: integer("duration").notNull(), portrait: boolean("portrait").notNull().default(true),
  file: text("file"), storage: text("storage"), mime: text("mime").notNull(), size: bigint("size", { mode: "number" }).notNull(), cover: text("cover"),
  chapters: jsonb("chapters").$type<{ t: number; title: string }[]>().notNull().default(sql`'[]'::jsonb`), n: integer("n").notNull().default(0),
  /** Видеодан кейінгі сұрақтар (олимпиаданың тапсырма түрлері). */
  tasks: jsonb("tasks").$type<OlympTask[]>().notNull().default(sql`'[]'::jsonb`),
  /** free мен free_tasks — бұрынғы ақылы нұсқадан қалған бағандар: сайттың барлық сабағы ашық, сондықтан қазір қолданылмайды. */
  free: boolean("free").notNull().default(false), freeTasks: jsonb("free_tasks").$type<number[]>(),
  /** Сабақ мақсаты мен мұғалімнің аты: бос болса, көрсетілмейді. */
  goal: text("goal").notNull().default(""), teacher: text("teacher").notNull().default(""),
  status: contentStatus("status").notNull().default("draft"), createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("videos_collection_idx").on(t.collectionId, t.n)]);

/**
 * Видео астындағы бонус PDF файлдар. file — қоймадағы жолы (толық жүктелмейінше бос, оқушыға көрінбейді), storage — blob не disk.
 * reward — сабақ аяқталған соң ғана ашылады. Файлдың өзі HiSi AI кітаптары тұрған жабық қоймада: bonus/<id>.pdf.
 */
export const videoBonuses = pgTable("video_bonuses", {
  id: uuid("id").primaryKey().defaultRandom(), videoId: uuid("video_id").notNull().references(() => videos.id, { onDelete: "cascade" }),
  title: text("title").notNull(), size: integer("size").notNull(), storage: text("storage").notNull(), file: text("file"), reward: boolean("reward").notNull().default(false), n: integer("n").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(),
}, (t) => [index("video_bonuses_video_idx").on(t.videoId, t.n)]);

/**
 * «Материалдар» бөліміндегі файлдар: әкімші Қазақстан тарихы пәнінен оқушыларға береді (PDF, PPTX, DOCX). topic — тақырыбы (бос болуы мүмкін), n — реті,
 * hidden — оқушыға уақытша көрінбейді. file — жабық қоймадағы жолы (materials/<id>.<түрі>), толық жүктелмейінше бос.
 */
export const materials = pgTable("materials", {
  id: uuid("id").primaryKey().defaultRandom(), title: text("title").notNull(), topic: text("topic").notNull().default(""), size: integer("size").notNull(), storage: text("storage").notNull(), file: text("file"),
  hidden: boolean("hidden").notNull().default(false), n: integer("n").notNull().default(0), createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(),
}, (t) => [index("materials_order_idx").on(t.n)]);

/** 0012-дегі «сақтау» белгісі. 0014-тен бастап қолданылмайды («Менің видеосабақтарым» — жазылған топтар), кесте бос. */
export const videoSaves = pgTable("video_saves", {
  userId: userRef(), videoId: uuid("video_id").notNull().references(() => videos.id, { onDelete: "cascade" }), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.videoId] }), index("video_saves_user_idx").on(t.userId, t.createdAt)]);

/**
 * Оқушының қазір кіріп тұрған құрылғысы: бір аккаунт бір құрылғыда ғана ашық. sid — соңғы кірудің кездейсоқ белгісі, токендегісі осыған сай келмесе, кіру жабық.
 * recent — соңғы 30 күнде кірген құрылғылары: кездейсоқ кодтың ізі, түрі, уақыты. Аккаунтпен бірге өшеді.
 */
export const userDevices = pgTable("user_devices", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), sid: text("sid").notNull(), label: text("label").notNull(), since: at("since").notNull(),
  recent: jsonb("recent").$type<DeviceSeen[]>().notNull().default(sql`'[]'::jsonb`),
});

/** Топқа жазылу: топ «Менің видеосабақтарым» бөліміне түседі, сабақтар ретімен ашылады. doneAt — барлық сабақ аяқталды. */
export const videoEnrollments = pgTable("video_enrollments", {
  userId: userRef(), collectionId: uuid("collection_id").notNull().references(() => videoCollections.id, { onDelete: "cascade" }), createdAt: created(), doneAt: at("done_at"),
}, (t) => [primaryKey({ columns: [t.userId, t.collectionId] }), index("video_enrollments_user_idx").on(t.userId, t.createdAt)]);

/**
 * Видеокурсты аяқтау сертификаты: әр оқушыға әр курстан бір рет. Мәліметі (курстың аты, сабақ саны, ұзақтығы, нәтижесі) берілген сәтте бекітіледі.
 * name — оқушы бір рет растаған толық аты-жөні; тексеру бетінде көрсетілмейді.
 */
export const courseCerts = pgTable("course_certs", {
  code: text("code").primaryKey(), userId: userRef(), collectionId: uuid("collection_id").references(() => videoCollections.id, { onDelete: "set null" }),
  title: text("title").notNull(), lessons: integer("lessons").notNull(), seconds: integer("seconds").notNull(), got: integer("got").notNull(), max: integer("max").notNull(), teacher: text("teacher").notNull().default(""),
  name: text("name"), createdAt: created(),
}, (t) => [uniqueIndex("course_certs_user_course_key").on(t.userId, t.collectionId)]);

/** Сұрақтарға бір тапсыру: seed — араластыру, sig — сұрақтардың белгісі (әкімші өзгертсе, тапсыру қайта басталады). */
export interface VideoAttempt { seed: string; sig: string; answers: Record<string, OlympAnswer>; got: number | null; max: number | null; xp: number | null }

/**
 * Сабақ барысы. pos — соңғы тоқтаған жері (секунд), seen — шынымен көрілген аралықтар, done — видеоның 90%-ы көрілді (сұрақтар ашылды).
 * quiz — соңғы тапсыру, tries — аяқталған тапсыру саны, firstGot/firstMax — бірінші тапсырудың нәтижесі (XP соған қарай),
 * completedAt — сабақ аяқталды (сұрақтардан өтті), xp — сабақ үшін берілген XP.
 */
export const videoProgress = pgTable("video_progress", {
  userId: userRef(), videoId: uuid("video_id").notNull().references(() => videos.id, { onDelete: "cascade" }), pos: integer("pos").notNull().default(0), done: boolean("done").notNull().default(false), updatedAt: at("updated_at").notNull().defaultNow(),
  seen: jsonb("seen").$type<[number, number][]>().notNull().default(sql`'[]'::jsonb`), quiz: jsonb("quiz").$type<VideoAttempt>(), tries: integer("tries").notNull().default(0),
  firstGot: integer("first_got"), firstMax: integer("first_max"), completedAt: at("completed_at"), xp: integer("xp").notNull().default(0),
  /** Есеп үшін: бетін ашқан, көруді бастаған, жартысына және 90%-ға жеткен сәттері. Бұл өрістер қосылғанға дейінгі сабақта бос («Дерек жоқ»). */
  openedAt: at("opened_at"), startedAt: at("started_at"), halfAt: at("half_at"), watchedAt: at("watched_at"),
  /** Соңғы көру сәті (мс) мен көруге есептеуге болатын уақыт қоры: секіру мен қайталау пайызды өсірмейді. */
  tickAt: ms("tick_at"), credit: integer("credit").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.videoId] }), index("video_progress_user_idx").on(t.userId, t.updatedAt)]);
