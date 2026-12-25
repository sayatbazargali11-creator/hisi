/**
 * Telegram ботты сайтқа қосады: npm run telegram
 * Vercel-ге боттың аты, Telegram сұрауларын танитын жаңа құпия және токен түседі. Екеуі де жасырын айнымалы, кейін ашып көруге болмайды.
 * Токен чекті менеджерге жіберуге және доступ ашылғанын оқушыға жазуға керек. Осыдан кейін сайтты бірден қайта шығар: оған дейін бот жауап бермейді.
 */
import { randomBytes } from "node:crypto";
import { ask, stop, toVercel } from "./wizard";

const SITE = process.env.SITE_URL || "https://historica-platform.vercel.app";
const HOOK = `${SITE}/api/telegram`;

console.log("HiSi: Telegram ботты сайтқа қосу\n");
const token = await ask("@BotFather берген токен (терген кезде көрінбейді): ", true);
if (!/^\d{5,}:[\w-]{30,}$/.test(token)) stop("Бұл токенге ұқсамайды. Ол мынадай болады: 1234567890:AA… Ботфатердегі хабардан толық көшір.");

/** Токен мекенжайдың ішінде тұрады, сондықтан желі қатесінің мәтіні көрсетілмейді. */
async function bot<T>(method: string, body: object = {}): Promise<T> {
  const r = await fetch(`${process.env.TELEGRAM_API || "https://api.telegram.org"}/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
    .then((x) => x.json() as Promise<{ ok: boolean; result: T; error_code?: number; description?: string }>).catch(() => null);
  if (!r) return stop("Telegram жауап бермеді. Интернетті тексеріп, қайталап көр.");
  if (!r.ok) return stop(r.error_code === 401 || r.error_code === 404 ? "Токен қабылданбады. Ботфатерден қайта көшіріп көр." : `Telegram қатесі: ${r.description ?? r.error_code}`);
  return r.result;
}

const me = await bot<{ username: string; first_name: string }>("getMe");
const { url } = await bot<{ url: string }>("getWebhookInfo");
if (url && url !== HOOK) stop(`@${me.username} боты басқа қызметке қосулы (${new URL(url).host}). Оны бұзып алмас үшін @BotFather арқылы жаңа бот аш.`);
console.log(`Бот табылды: ${me.first_name} (@${me.username}).`);
if (!/^(иә|иа|и|да|yes|y)$/i.test(await ask("Бұл бот тек HiSi сайтына арналған ба? [иә/жоқ]: "))) stop("Тоқтатылды, ештеңе өзгерген жоқ. @BotFather арқылы жаңа бот аш.");

const secret = randomBytes(32).toString("base64url");
toVercel({ TELEGRAM_BOT: { value: me.username }, TELEGRAM_SECRET: { value: secret, secret: true }, TELEGRAM_TOKEN: { value: token, secret: true } });
await bot("setWebhook", { url: HOOK, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
await bot("setMyDescription", { description: "HiSi: Қазақстан тарихынан видеосабақтар мен ойындар.\n\nОсы жерде тіркеліп, доступ аласың, сайтқа тіркелгенде нөміріңді растайсың.\n\nТөмендегі Start батырмасын бас." });

console.log(`\nДайын: @${me.username} боты сайтқа қосылды. Енді сайтты бірден қайта шығар: оған дейін бот жауап бермейді.`);
process.exit(0);
