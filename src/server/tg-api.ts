import "server-only";
import { randomUUID } from "node:crypto";
import { logError } from "./http";

/** Боттың токені: бот өзі бастап жазуы керек жерде ғана қажет (чекті менеджерге жіберу, доступ ашылғанын айту). */
export const canPush = () => !!process.env.TELEGRAM_TOKEN;

export type Sent = { ok: true; fileId?: string } | { ok: false; /** Адам ботты бұғаттаған не аккаунтын жойған. */ gone?: boolean; /** Telegram осынша миллисекунд күтуді сұрады. */ wait?: number };
const GONE = /blocked|deactivated|chat not found|PEER_ID_INVALID/i;

/** Хабарландырудың бір данасы. tgCall-дан айырмасы: неге жетпегенін айтады және суретті файл күйінде жүктей алады. Сервер қатесінде ғана бір рет қайталайды: желі үзілсе, хабар жетіп үлгеруі мүмкін. */
export async function tgSend(method: "sendMessage" | "sendPhoto", x: Record<string, unknown>, photo?: Uint8Array<ArrayBuffer>, again = true): Promise<Sent> {
  // FormData мәтіндегі жол ауысымын \r\n-ге айналдырады, сондықтан пішін қолмен құрылады
  const edge = `hisi-${randomUUID()}`, head = (k: string, more = "") => `--${edge}\r\nContent-Disposition: form-data; name="${k}"${more}\r\n\r\n`;
  const body = !photo ? JSON.stringify(x) : new Blob([...Object.entries(x).map(([k, v]) => `${head(k)}${typeof v === "object" ? JSON.stringify(v) : v}\r\n`), head("photo", `; filename="hisi.jpg"\r\nContent-Type: image/jpeg`), photo, `\r\n--${edge}--\r\n`]);
  const r = await fetch(`${process.env.TELEGRAM_API ?? "https://api.telegram.org"}/bot${process.env.TELEGRAM_TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": photo ? `multipart/form-data; boundary=${edge}` : "application/json" }, body, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { result?: { photo?: { file_id: string }[] }; description?: string; parameters?: { retry_after?: number } } | null | undefined;
  if (r?.ok) return { ok: true, fileId: j?.result?.photo?.at(-1)?.file_id };
  if (r?.status === 429) return { ok: false, wait: (j?.parameters?.retry_after ?? 5) * 1000 };
  if (r && r.status < 500 && GONE.test(j?.description ?? "")) return { ok: false, gone: true };
  if (r && r.status >= 500 && again) { await new Promise((go) => setTimeout(go, 500)); return tgSend(method, x, photo, false); }
  logError("[post]", `${method} кетпеді: ${r?.status ?? "желі"}`);
  return { ok: false };
}

/** Telegram-ға сұрау, жауаптың result бөлігін қайтарады. Хабар кетпесе, null қайтады, қате лақтырмайды: адам ботты бұғаттап қоюы да мүмкін. */
export async function tgCall(method: string, body: object): Promise<{ message_id?: number } | null> {
  const token = process.env.TELEGRAM_TOKEN;
  if (!token) return null;
  // Мекенжайда токен тұрады, сондықтан желі қатесінің мәтіні журналға жазылмайды
  const r = await fetch(`${process.env.TELEGRAM_API ?? "https://api.telegram.org"}/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!r?.ok) { logError("[bot]", `${method} кетпеді: ${r?.status ?? "желі"}`); return null; }
  return ((await r.json().catch(() => null)) as { result?: { message_id?: number } } | null)?.result ?? {};
}
