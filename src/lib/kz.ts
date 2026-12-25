/** Тіркелгенде рейтинг пен ойынға сервер өзі қоятын ат: «Тарихшы 4821». Нақты есім басқа оқушыларға шықпайды. */
export const AUTO_NICK = "Тарихшы";
/** Оқушы бұл атты әлі өзгертпеген: қызметкерлердің кестесінде оны көрсетудің қажеті жоқ. */
export const isAutoNick = (nick: string) => new RegExp(`^${AUTO_NICK} \\d{4,5}$`).test(nick);

/** Аты-жөнінің қатесі не null. Тіркелу, профиль және сертификат бір ережемен тексереді: тегі мен аты, тек әріп. */
export function nameIssue(x: string): string | null {
  const t = x.trim();
  if (t.length < 5) return "Аты-жөніңді толық жаз.";
  if (t.length > 80) return "Аты-жөні 80 таңбадан аспасын.";
  if (!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(t)) return "Аты-жөні тек әріптен тұрсын.";
  return /\s/.test(t) ? null : "Тегің мен атыңды толық жаз.";
}

/** Санға жалғанатын қосымшалар: «3 сұрақтың 2-еуіне», «6-ауы», «8-і», «10-ына». */
const TENS: Record<number, string> = { 1: "ы", 2: "сы", 3: "ы", 4: "ы", 5: "і", 6: "ы", 7: "і", 8: "і", 9: "ы" };
const UNITS: Record<number, string> = { 1: "і", 2: "сі", 3: "і", 4: "і", 5: "і", 6: "сы", 7: "сі", 8: "і", 9: "ы" };

function ending(n: number): string {
  if (n >= 1 && n <= 7) return n === 6 ? "ауы" : "еуі";
  const u = n % 10;
  if (u) return UNITS[u];
  const t = Math.floor((n % 100) / 10);
  return t ? TENS[t] : "і";
}

/** «2-еуі», «6-ауы», «8-і», «12-сі». */
export const ofThem = (n: number) => `${n}-${ending(n)}`;
/** «2-еуіне», «6-ауына», «9-ына». */
export const toThem = (n: number) => { const e = ending(n); return `${n}-${e}${e.endsWith("ы") ? "на" : "не"}`; };

/** «3 сұрақтың 2-еуіне дұрыс жауап бердің.» */
export function rightOf(right: number, total: number, noun = "сұрақтың"): string {
  if (total <= 0) return "";
  if (right >= total) return total === 1 ? "Сұраққа дұрыс жауап бердің." : `${total} ${noun} бәріне дұрыс жауап бердің.`;
  if (right <= 0) return total === 1 ? "Бұл жолы жауабың дұрыс болмады." : `${total} ${noun} ешқайсысына дұрыс жауап берілмеді.`;
  return `${total} ${noun} ${toThem(right)} дұрыс жауап бердің.`;
}
