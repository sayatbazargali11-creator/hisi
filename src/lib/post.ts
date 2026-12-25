/** Telegram хабарландыруы: әкімші панелінен ботқа жазған адамдарға кетеді. Шектері мен атаулары серверге де, бетке де ортақ. */

/** Telegram шегі: жай хабар 4096, суреттің астындағы жазу 1024 таңба. */
export const TEXT_MAX = 3500, CAPTION_MAX = 1000;
/** Суреттің base64 жазуының шегі (шамамен 370 КБ JPEG). */
export const PHOTO_MAX = 500_000;
export const LABEL_MAX = 40;

export type Audience = "all" | "new" | "member";
export const AUDIENCE: Record<Audience, string> = { all: "Ботқа жазғандардың бәрі", new: "Курс алмағандар", member: "Курс алғандар" };

/** kurs — боттағы тіркелу мен төлемді бірден ашады, site — HiSi сайты, link — әкімшінің өз сілтемесі. */
export type PostButton = { kind: "none" | "kurs" | "site" } | { kind: "link"; label: string; url: string };
export const BUTTON_TEXT = { kurs: "Курсты алу", site: "Сайтқа кіру" } as const;
/** Әр хабарландырудың ең астында тұрады. */
export const MUTE_TEXT = "Хабарландыру керек емес";

export type PostStatus = "sending" | "stopping" | "done" | "stopped";
export interface PostDraft { text: string; photo: string | null; button: PostButton; audience: Audience }
export interface PostRow { id: string; text: string; hasPhoto: boolean; button: PostButton; audience: Audience; status: PostStatus; total: number; ok: number; gone: number; fail: number; by: string | null; at: number; /** Жіберуші үзіліп қалған, жалғастыру керек. */ idle: boolean }
export interface PostsState {
  /** Боттың токені қосулы. */ ready: boolean;
  /** Боттағы сату қосулы: «Курсты алу» батырмасын қоюға болады. */ sale: boolean;
  /** Әкімшінің өз Telegram-ы ботқа қосылған: байқап көруге болады. */ linked: boolean;
  counts: Record<Audience, number>; muted: number; blocked: number; posts: PostRow[];
}
