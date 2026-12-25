/**
 * Келу көзі: оқушы сайтқа қай жарнамадан не беттен келгені. Таза модуль, клиент пен сервер бірдей тексереді.
 * Тек төмендегі белгілер қабылданады: сілтемедегі басқа параметр (аты, телефон, құпия белгі) сақталмайды.
 */
import { z } from "zod";

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
export type UtmKey = (typeof UTM_KEYS)[number];

/** Мәнге әріп, сан, бос орын және . _ - таңбалары ғана жарайды. Телефонға ұқсас ұзын сан мен пошта мекенжайы өтпейді. */
const clean = (x: string) => {
  const v = x.normalize("NFC").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60);
  return !v || x.includes("@") || /\d{9,}/.test(v.replace(/[ ._-]/g, "")) ? null : v;
};
const mark = z.string().max(300).transform((x) => clean(x) ?? undefined).optional();

export const sourceSchema = z.object({
  utm_source: mark, utm_medium: mark, utm_campaign: mark, utm_content: mark, utm_term: mark,
  /** Сілтеме берген сайттың аты ғана: толық мекенжайы сақталмайды */
  ref: z.string().max(120).transform((x) => (/^[a-z0-9.-]{3,80}$/i.test(x) ? x.toLowerCase() : undefined)).optional(),
  /** Алғаш ашқан беті: параметрсіз жолы */
  page: z.string().max(200).transform((x) => (/^\/[\w/-]{0,80}$/.test(x) ? x : undefined)).optional(),
});
export type Source = z.infer<typeof sourceSchema>;

/** Бос өрістерді алып тастайды: ештеңе қалмаса, null. */
export function tidySource(x: unknown): Source | null {
  const r = sourceSchema.safeParse(x);
  if (!r.success) return null;
  const out = Object.fromEntries(Object.entries(r.data).filter(([, v]) => v)) as Source;
  return Object.keys(out).length ? out : null;
}

/** Есептегі қысқа атауы: «instagram / reels», әйтпесе сайттың аты не «Тікелей». */
export const sourceName = (x: Source | null | undefined) => (x?.utm_source ? [x.utm_source, x.utm_campaign ?? x.utm_medium].filter(Boolean).join(" / ") : x?.ref ?? "Тікелей");
/** Сүзгіге арналған кілт. */
export const sourceKey = (x: Source | null | undefined) => (x?.utm_source ?? x?.ref ?? "direct").toLowerCase();

/** Беттің мекенжайынан белгілерді жинайды (браузерде). */
export function readSource(url: string, referrer: string, own: string): Source | null {
  try {
    const u = new URL(url);
    let ref: string | undefined;
    try { ref = referrer && new URL(referrer).host !== own ? new URL(referrer).host : undefined; } catch { /* сілтеме берген бет белгісіз */ }
    return tidySource({ ...Object.fromEntries(UTM_KEYS.flatMap((k) => { const v = u.searchParams.get(k); return v ? [[k, v]] : []; })), ref, page: u.pathname });
  } catch { return null; }
}
