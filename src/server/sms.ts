import "server-only";
import { isBeeline } from "@/lib/phone";
import { HttpError } from "./http";

/** Mobizon API шақыруы. code 0 — сәтті, -1 — байланыс не жауап қатесі, қалғаны — Mobizon қатесінің коды. */
export async function mobizon(method: string, fields: Record<string, string> = {}): Promise<{ code: number; data?: Record<string, unknown> }> {
  try {
    const url = new URL(`/service/${method}`, process.env.MOBIZON_URL || "https://api.mobizon.kz");
    url.search = new URLSearchParams({ output: "json", api: "v1", apiKey: process.env.MOBIZON_API_KEY ?? "" }).toString();
    const r = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(12_000), body: new URLSearchParams(fields) });
    const x = (await r.json()) as { code?: unknown; data?: Record<string, unknown> };
    return { code: typeof x.code === "number" ? x.code : -1, data: x.data };
  } catch { return { code: -1 }; } // қате мәтінінде кілті бар мекенжай болуы мүмкін, сондықтан ол еш жерге жазылмайды
}

const smsOn = () => !!process.env.MOBIZON_API_KEY && !!process.env.AUTH_SECRET;
const reach = (phone: string) => !isBeeline(phone) || !!process.env.MOBIZON_SENDER;
/** Осы нөмірге SMS жіберуге бола ма. */
export const canSms = (phone: string) => smsOn() && reach(phone);

/** Бот та, SMS те бапталмаса, тіркелу растаусыз ашылып кетпейді, жабық тұрады. */
export function needSms(phone: string): void {
  if (!smsOn()) {
    console.error("[sms] MOBIZON_API_KEY немесе AUTH_SECRET орнатылмаған");
    throw new HttpError(503, "Тіркелу уақытша жабық: нөмірді растау қызметі әлі қосылмаған.");
  }
  if (!reach(phone)) throw new HttpError(422, "Beeline нөміріне код әзірге жіберілмейді. Kcell, Activ, Tele2 не Altel нөмірін жаз.");
}

/** Кодты жібереді. true — хабар модерацияда, бірнеше минут кешігеді. Журналға нөмір де, код та жазылмайды. */
export async function sendCode(phone: string, code: string): Promise<boolean> {
  const from = process.env.MOBIZON_SENDER;
  // 70 таңбадан аспайды, сондықтан бір SMS болып есептеледі
  const r = await mobizon("message/sendSmsMessage", { recipient: phone, text: `HiSi коды: ${code}. Ешкімге айтпа.`, "params[validity]": "60", ...(from && { from }) });
  if (r.code === 0 && r.data?.messageId) return Number(r.data.status) !== 2;
  console.error("[sms]", r.code);
  throw new HttpError(502, "Код жіберілмеді. Нөмірді тексеріп, бір минуттан соң қайталап көр.");
}
