/** Кіргеннен не тіркелгеннен кейін қайтатын бет. Тек сайттың өз ішіндегі белгілі бөлімдері: сыртқы мекенжай өтпейді. */
const OK = /^\/(app|videos|ubt|hisi-ai|play|profile|rating|shop|achievements|admin|journey|lesson|review|library|arena|duel|olympiad)(\/[A-Za-z0-9-]{1,64}){0,4}$/;

export const safeNext = (x: string | null | undefined): string | null => (x && OK.test(x) ? x : null);
/** Тіркелу пішінін бірден ашатын сілтеме. */
export const signUpHref = "/login?new=1";
export const loginHref = (to: string) => (safeNext(to) && to !== "/app" ? `/login?next=${encodeURIComponent(to)}` : "/login");
