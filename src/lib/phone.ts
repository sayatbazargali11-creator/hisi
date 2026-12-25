/**
 * Қазақстан ұялы нөмірін 77XXXXXXXXX түріне келтіреді: «8 707…», «+7 (707)…», «707…» бірдей қабылданады.
 * Басқа елдің, қала телефонының және ақылы қызметтің нөмірі өтпейді, сондықтан оларға ақылы SMS кетпейді.
 */
export function toPhone(raw: string): string | null {
  const m = raw.replace(/[\s()+.-]/g, "").match(/^[78]?(7(?:0\d|47|7\d)\d{7})$/);
  return m && `7${m[1]}`;
}

export const showPhone = (x: string) => x.replace(/^7(\d{3})(\d{3})(\d{2})(\d{2})$/, "+7 $1 $2 $3 $4");

/** Beeline желісіне Mobizon-ның ортақ атауымен SMS жүрмейді. */
export const isBeeline = (phone: string) => /^77(05|71|76|77)/.test(phone);
