/** Бір аккаунт — бір құрылғы. Оқушы жаңа құрылғыдан кірсе, алдыңғысындағы кіру сол сәтте жабылады. */

/** Ескі құрылғыға 401 жауабымен бірге келетін мәтін. Клиент осы мәтін бойынша «сессия бітті» дегеннен ажыратады. */
export const MOVED = "Бұл аккаунтқа басқа құрылғыдан кірді. Бір аккаунт бір құрылғыда ғана ашық тұрады.";

/** Соңғы кірген құрылғылар: key — браузердің кездейсоқ кодынан алынған із, label — түрі, at — соңғы кірген сәті. */
export interface DeviceSeen { key: string; label: string; at: number }
/** Менеджерге көрінетіні: қазір қай құрылғыда ашық, қашаннан бері, соңғы 30 күнде неше құрылғыдан кірген және олардың түрі (соңғысы бірінші). */
export interface DeviceInfo { label: string; since: number; many: number; seen: string[] }

export const DEVICE_DAYS = 30;
/**
 * Осыншама не одан көп болса, тізімде белгі шығады: аккаунтты бірнеше адам кезек пайдаланып жүруі мүмкін. Бұл дәлел емес, қарап шығуға себеп:
 * сайт браузерді ажыратады, сондықтан бір телефондағы Safari мен Instagram екі құрылғы болып саналады.
 */
export const DEVICE_MANY = 4;

/** «Android телефон, Chrome» бірнешеу болса, бір рет санымен жазылады. */
export function deviceNames(seen: string[]): string {
  const n = new Map<string, number>();
  for (const x of seen) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].map(([x, k]) => (k > 1 ? `${x} (${k})` : x)).join("; ");
}

const OS: [RegExp, string][] = [
  [/iPhone|iPod/, "iPhone"], [/iPad/, "iPad"], [/Android(?=.*Mobile)/, "Android телефон"], [/Android/, "Android планшет"],
  [/Windows/, "Windows компьютер"],
  // iPad-тың Safari-і өзін Mac деп таныстырады, екеуін сайт ажырата алмайды
  [/Macintosh/, "Mac не iPad"], [/CrOS/, "Chromebook"], [/Linux/, "Linux компьютер"],
];
const APP: [RegExp, string][] = [
  [/Instagram/, "Instagram"], [/FBAN|FBAV/, "Facebook"], [/TikTok|musical_ly|BytedanceWebview/i, "TikTok"], [/Telegram/i, "Telegram"], [/WhatsApp/, "WhatsApp"],
  [/YaBrowser/, "Яндекс браузер"], [/SamsungBrowser/, "Samsung браузері"], [/EdgA?\/|EdgiOS/, "Edge"], [/OPR\/|OPT\//, "Opera"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"],
];

/** Браузердің User-Agent жолынан адамға түсінікті атау: «Android телефон, Chrome». Нақты моделі алынбайды. */
export function deviceLabel(ua: string | null | undefined): string {
  const x = (ua ?? "").slice(0, 600);
  const os = OS.find(([re]) => re.test(x))?.[1], app = APP.find(([re]) => re.test(x))?.[1];
  return [os ?? "Белгісіз құрылғы", app].filter(Boolean).join(", ");
}
