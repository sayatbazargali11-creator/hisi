/**
 * Басқа беттен HiSi AI-ға сұрақ жіберу: сұрақ браузердің localStorage-іне жазылады (мекенжайға емес, сонда ол сервер журналдарына,
 * браузер тарихына түспейді). HiSi AI жаңа қойындыда ашылады, сол жерде сұрақ бір рет оқылып, бірден өшіріледі.
 */
import { inApp } from "../app-bridge";

const KEY = "hisi-ai:ask";
/** Ескі сұрақ кейін кездейсоқ жіберілмеуі үшін: 5 минуттан асса, ескереміз. */
const TTL = 5 * 60_000;
/** Чаттағы сұрақтың ең ұзын мөлшері (серверде де тексеріледі). */
export const ASK_MAX = 1500;

/** HiSi AI ашылғанда қандай режиммен сұрау: "ai" — ИИ жауабы (шек бітсе, тегін іздеу), "find" — тегін іздеу. */
export type AskMode = "ai" | "find";

export function askLater(text: string, mode: AskMode = "ai") {
  const t = text.replace(/\s+\n/g, "\n").trim().slice(0, ASK_MAX);
  if (!t) return;
  try { localStorage.setItem(KEY, JSON.stringify({ text: t, mode, at: Date.now() })); } catch { /* жад жабық болса, оқушы сұрағын өзі жазады */ }
}

/** HiSi AI-ды жаңа қойындыда ашады. Браузер қойындыны ашқызбаса не бұл Android қолданбасы болса, fallback осы бетте ашады. */
export function openAi(fallback: () => void) { if (inApp() || !window.open("/hisi-ai", "_blank")) fallback(); }

export function takeAsk(): { text: string; mode: AskMode } | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    localStorage.removeItem(KEY);
    const v = JSON.parse(raw) as { text?: unknown; mode?: unknown; at?: unknown };
    if (typeof v.text !== "string" || !v.text.trim() || typeof v.at !== "number" || Date.now() - v.at > TTL) return null;
    return { text: v.text.slice(0, ASK_MAX), mode: v.mode === "find" ? "find" : "ai" };
  } catch {
    return null;
  }
}

/** Жауабы қате болған сұрақ бойынша HiSi AI-ға түсіндірме сұрауы. Дұрыс жауап сұрақ аяқталған соң ғана беріледі. */
export function explainAsk(o: { question: string; right: string; picked?: string | null }) {
  const q = o.question.replace(/\s+/g, " ").trim().slice(0, 900);
  const right = o.right.replace(/\s+/g, " ").trim().slice(0, 700);
  const picked = o.picked?.replace(/\s+/g, " ").trim().slice(0, 300);
  return [
    `Тест сұрағы: «${q}»`,
    picked ? `Мен «${picked}» деп жауап бердім, бірақ дұрыс жауап: «${right}».` : `Дұрыс жауап: «${right}».`,
    "Неге дұрыс жауап осы екенін оқулықтан түсіндірші.",
  ].join("\n");
}
