/**
 * Сайттың SMS қызметін (Mobizon) қосады: npm run sms
 * Кілтті тексеріп, өз нөміріңе сынақ кодын жібереді, код келсе ғана Vercel-ге жазады.
 * Кілт терілгенде көрінбейді, файлға да, журналға да жазылмайды.
 */
import { randomInt } from "node:crypto";
import { isBeeline, showPhone, toPhone } from "../src/lib/phone";
import { mobizon, sendCode } from "../src/server/sms";
import { ask, stop, toVercel } from "./wizard";

console.log("HiSi: тіркелу кодын SMS-пен жіберу (mobizon.kz)\n");
const key = await ask("Mobizon API кілті (терген кезде көрінбейді): ", true);
if (!key) stop("Кілт бос.");
process.env.MOBIZON_API_KEY = key;
const acc = await mobizon("user/getOwnBalance");
if (acc.code !== 0) stop(acc.code === -1 ? "Mobizon жауап бермеді. Интернетті тексеріп, қайталап көр." : `Кілт қабылданбады (Mobizon коды: ${acc.code}). Кілтті кабинеттен қайта көшіріп көр.`);
console.log(`Кілт дұрыс. Баланс: ${acc.data?.balance ?? "?"} ${acc.data?.currency ?? ""}`);

const phone = toPhone(await ask("\nСынақ SMS-і баратын нөмір (Kcell, Activ, Tele2 не Altel): ")) ?? stop("Қазақстан ұялы нөмірі емес.");
if (isBeeline(phone)) stop("Бұл Beeline нөмірі, оған ортақ атаумен SMS жүрмейді. Басқа оператордың нөмірімен қайта баста.");
const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
const slow = await sendCode(phone, code).catch(() => stop("SMS қабылданбады, Vercel-ге ештеңе жазылған жоқ. Балансты және Mobizon кабинетіндегі хабарды тексер."));
console.log(`${showPhone(phone)} нөміріне жіберілді.${slow ? " Хабар модерацияда, 10 минутқа дейін күт." : ""}`);
for (;;) {
  const a = (await ask("Келген кодты жаз (тоқтату үшін Ctrl-C): ")).replace(/\D/g, "");
  if (a === code) break;
  console.log("  Код сәйкес келмейді, қайта жаз.");
}
const cap = Math.round(Number(await ask("Тәулігіне ең көп SMS саны [300]: "))) || 300;

toVercel({ MOBIZON_API_KEY: { value: key, secret: true }, SMS_DAILY_LIMIT: { value: String(cap) } });
console.log("\nДайын. Өзгеріс сайт келесі рет шығарылғанда күшіне енеді.");
process.exit(0);