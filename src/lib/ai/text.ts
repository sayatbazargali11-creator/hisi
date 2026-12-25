/**
 * HiSi AI мәтін құралдары: қазақ/орыс мәтінін іздеуге дайындау, сөз түбірін табу, синонимдер,
 * беттерді үзінділерге бөлу, баспа нөмірін анықтау. Таза функциялар: серверде де, браузерде де, тесттерде де жұмыс істейді.
 */

/** Қазақ әріптерін орыс әріптеріне біріздендіру: «Қасымұлы» мен «Касымулы», «Жәңгір» мен «Жангир» бірдей ізделеді. */
const FOLD: Record<string, string> = { ә: "а", ғ: "г", қ: "к", ң: "н", ө: "о", ұ: "у", ү: "у", і: "и", һ: "х", ё: "е", ъ: "", ь: "" };

/** Кіші әріп, біріздендірілген әріптер, тыныс белгісіз, бір бос орынмен. */
export function fold(s: string): string {
  return s.normalize("NFC").toLowerCase().replace(/[әғқңөұүіһёъь]/g, (c) => FOLD[c] ?? c).replace(/[^a-zа-я0-9]+/g, " ").trim();
}

/** Сұраққа мағына қоспайтын сөздер (біріздендірілген түрде). */
const STOP = new Set([
  // қазақша
  "калай", "неге", "не", "нени", "кандай", "ким", "кимдер", "кашан", "кай", "кайда", "канша", "туралы", "жане", "мен", "бен", "пен", "мына", "мынау", "бул", "сол", "осы", "ол", "олар", "оны", "оган", "ушин", "ма", "ме", "ба", "бе", "па", "пе", "айт", "айтып", "бер", "берши", "маган", "бизге", "кыскаша", "толык", "тусиндир", "тусиндирип", "тусиндириниз", "керек", "болды", "болган", "болып", "еди", "жайлы", "барлык", "тагы", "де", "да", "та", "те", "ия", "сен", "сиз", "биз",
  // сұрақтың «пішіні»: тақырыпты білдірмейді, жалғыз өзі кез келген бетке сәйкес келе береді
  "жыл", "жылы", "жылдары", "кезде", "кезинде", "уакытта",
  // орысша
  "как", "что", "почему", "когда", "кто", "где", "какой", "какая", "какие", "такое", "и", "в", "во", "на", "о", "об", "про", "для", "это", "этот", "эта", "расскажи", "объясни", "пожалуйста", "был", "была", "были", "ли", "же", "по", "из", "с", "со", "к", "у", "а", "но", "или", "мне", "нам", "год", "году", "годы", "годах",
]);

/** Жалғаулар мен жұрнақтар (біріздендірілген түрде), ұзыны бірінші. */
const SUFFIX = [
  // қазақ
  "лардын", "лердин", "дардын", "дердин", "тардын", "тердин", "ларга", "лерге", "ларда", "лерде", "лардан", "лерден", "ларды", "лерди", "лары", "лери",
  "нын", "нин", "дын", "дин", "тын", "тин", "нан", "нен", "дан", "ден", "тан", "тен", "нда", "нде", "мен", "бен", "пен", "лар", "лер", "дар", "дер", "тар", "тер",
  "лык", "лик", "дык", "дик", "тык", "тик", "шы", "ши", "га", "ге", "ка", "ке", "на", "не", "ны", "ни", "ды", "ди", "ты", "ти", "да", "де", "та", "те", "сы", "си", "гы", "ги", "кы", "ки",
  // орыс
  "ами", "ями", "ого", "его", "ому", "ему", "ыми", "ими", "ой", "ей", "ий", "ый", "ая", "яя", "ое", "ее", "ую", "юю", "ах", "ях", "ам", "ям", "ов", "ев", "ом", "ем",
];

/**
 * Сөз түбірі: жалғауларды кезекпен алып тастайды (түбір кемінде 4 әріп қалады).
 * «Кенесарының» → «кенесар», «хандығы» → «ханды». Іздеуде түбірдің басы бойынша (префикспен) сәйкестік қаралады,
 * сондықтан түбір сәл қысқа шықса да, сөздің барлық тұлғасы табылады.
 */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 4 || /^\d+$/.test(w)) return w;
  for (let i = 0; i < 3; i++) {
    const s = SUFFIX.find((x) => x.length > 1 && w.endsWith(x) && w.length - x.length >= 4);
    if (!s) break;
    w = w.slice(0, -s.length);
  }
  // Соңғы бір дауысты әріп (орыс жалғауы не тәуелдік) бір рет қана, түбір кемінде 5 әріп қалса
  if (w.length >= 6 && /[ыиаяуюео]$/.test(w)) w = w.slice(0, -1);
  // Қазақ тіліндегі дауыссыз алмасуы (қ→ғ, к→г, п→б): «хандық» / «хандығы» бір түбірден табылсын
  if (w.length > 4 && /[кгпб]$/.test(w)) w = w.slice(0, -1);
  return w;
}

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20, xxi: 21 };

/**
 * Тарихи атаулардың нұсқалары: қазақша, орысша, ескі жазылуы. Сұрақта біреуі кездессе, қалғандары да ізделеді.
 * Кілттер мен мәндер біріздендірілген түрде.
 */
const VARIANTS: string[][] = [
  ["алтын орда", "золотая орда", "жоши улысы", "улус джучи"],
  ["казак хандыгы", "казахское ханство", "казак хандык"],
  ["ак орда", "белая орда"],
  ["кок орда", "синяя орда"],
  ["абылай", "аблай", "абылай хан", "абулмансур"],
  ["кенесары", "кенесары касымулы", "кенесары касымов"],
  ["жонгар", "джунгар", "ойрат", "калмак", "джунгарское ханство"],
  ["актабан шубырынды", "годы великого бедствия"],
  ["алаш", "алаш орда", "алашорда", "алаш партиясы"],
  ["желтоксан", "декабрьские события", "желтоксан окигасы"],
  ["тауелсиздик", "независимость"],
  ["жанибек", "джанибек", "аз жанибек"],
  ["керей", "гирей", "керей хан"],
  ["тауке", "тауке хан", "жети жаргы", "жеты жаргы"],
  ["есим хан", "есим", "еским хан", "ески жол"],
  ["касым хан", "касым", "касым ханнын аска жолы"],
  ["хакназар", "хакназар хан", "хак назар"],
  ["тауекел", "тауекел хан"],
  ["кенесары котерилиси", "восстание кенесары", "улт азаттык котерилис"],
  ["исатай", "махамбет", "исатай таиманулы"],
  ["сырым датулы", "сырым", "срым датов"],
  ["жангир", "жангир хан", "бокей ордасы", "букеевская орда", "ишки орда"],
  ["отырар", "отрар"],
  ["тюрк каганаты", "турки каганаты", "тюркский каганат", "туркий каганат"],
  ["карахан", "караханиды", "караханидское государство"],
  ["саки", "сактар", "сакские племена"],
  ["гунну", "гундар", "хунну"],
  ["усундер", "усуни", "усун"],
  ["кангюй", "канлы", "кангар"],
  ["моголстан", "могулистан"],
  ["ногай ордасы", "ногайская орда", "ногай"],
  ["ашаршылык", "голод", "голодомор"],
  ["ужымдастыру", "коллективизация"],
  ["тын игеру", "освоение целины", "целина"],
  ["семеи полигоны", "семипалатинский полигон", "ядролык полигон"],
  ["ұлы отан согысы", "улы отан согысы", "великая отечественная война"],
  ["бириншы дуниежузилик согыс", "первая мировая война"],
  ["екинши дуниежузилик согыс", "вторая мировая война"],
  ["1916 жылгы улт азаттык котерилис", "восстание 1916 года", "1916 котерилис"],
];

/** Сұраққа нұсқа атауларды қосады. */
export function expand(q: string): string[] {
  const f = fold(q);
  const out: string[] = [];
  for (const group of VARIANTS) {
    const g = group.map(fold);
    if (g.some((v) => new RegExp(`(^| )${v.split(" ").map((w) => (w.length > 4 ? stem(w) : w)).join("[а-я]* ")}`).test(f))) for (const v of g) if (!f.includes(v)) out.push(v);
  }
  return out;
}

export interface Terms {
  /** Түбірлер (префикспен ізделеді). */
  stems: string[];
  /** Жылдар мен сандар (дәл ізделеді). */
  numbers: string[];
  /** Нұсқа атаулар: әрқайсысы бірнеше сөзден тұрады. */
  variants: string[][];
}

/** Сұрақты іздеу терминдеріне айналдырады. */
export function terms(q: string): Terms {
  const f = fold(q);
  const words = f.split(" ").filter(Boolean);
  const stems: string[] = [];
  const numbers: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^\d{1,4}$/.test(w)) { numbers.push(w); continue; }
    // «XV ғасыр» / «XV век» → 15
    if (ROMAN[w] && /^(гасыр|гасырда|гасырдын|век|века|веке)/.test(words[i + 1] ?? "")) { numbers.push(String(ROMAN[w])); continue; }
    if (w.length < 3 || STOP.has(w)) continue;
    const s = stem(w);
    if (!stems.includes(s)) stems.push(s);
  }
  const variants = expand(q).map((v) => v.split(" ").filter((w) => !STOP.has(w)).map((w) => (/^\d+$/.test(w) ? w : stem(w))).filter(Boolean)).filter((v) => v.length);
  return { stems: stems.slice(0, 12), numbers: numbers.slice(0, 6), variants: variants.slice(0, 8) };
}

/** Postgres tsquery-дің қауіпсіз бөлігі: тек кирилл, латын әріптері мен сандар. */
const lex = (w: string, prefix: boolean) => `'${w.replace(/[^a-zа-я0-9]/g, "")}'${prefix ? ":*" : ""}`;

/**
 * to_tsquery('simple', …) үшін мәтін. all=true — барлық термин болуы керек (дәл іздеу), әйтпесе кез келгені (кең іздеу).
 * Нұсқа атаулар әрқашан «немесе» арқылы қосылады.
 */
export function tsQuery(t: Terms, all: boolean): string | null {
  const parts = [...t.stems.map((s) => lex(s, true)), ...t.numbers.map((n) => lex(n, false))].filter((x) => x.length > 2);
  const alts = t.variants.map((v) => `(${v.map((w) => lex(w, !/^\d+$/.test(w))).join(" & ")})`);
  if (!parts.length && !alts.length) return null;
  const main = parts.length ? `(${parts.join(all ? " & " : " | ")})` : "";
  return [main, ...alts].filter(Boolean).join(" | ");
}

/** Үзіндіде сұрақ терминдерінің қаншасы бар: 0…1. Қайта сұрыптауға (rerank) қолданылады. */
export function coverage(t: Terms, norm: string): number {
  const words = norm.split(" ");
  const all = [...t.stems, ...t.numbers];
  if (!all.length) return 0;
  let hit = 0;
  for (const s of t.stems) if (words.some((w) => w.startsWith(s))) hit++;
  for (const n of t.numbers) if (words.includes(n)) hit++;
  return hit / all.length;
}

/* ───────────── Үзінділерге бөлу ───────────── */

/** Мәтінді сөйлемдерге бөледі (нүкте, сұрақ, леп белгісінен кейін бас әріп келсе). */
export function sentences(text: string): string[] {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return [];
  return t.split(/(?<=[.!?…])\s+(?=[«"(]?[A-ZА-ЯӘҒҚҢӨҰҮІҺЁ0-9])/u).map((s) => s.trim()).filter(Boolean);
}

export interface PageText { n: number; text: string; heading: string | null }
export interface Chunk { page: number; heading: string | null; text: string; norm: string }

/**
 * Беттерді іздеуге арналған үзінділерге бөледі: бір үзінді бір беттің ішінде (дереккөзде бет нөмірі нақты болуы үшін),
 * шамамен 600–1100 таңба, сөйлем ортасынан кесілмейді. Тақырып алдыңғы беттен жалғасады.
 */
export function chunkPages(pages: PageText[], size = 1000): Chunk[] {
  const out: Chunk[] = [];
  let heading: string | null = null;
  for (const p of [...pages].sort((a, b) => a.n - b.n)) {
    if (p.heading) heading = p.heading;
    const sents = sentences(p.text);
    let cur = "";
    const flush = () => { const text = cur.trim(); if (text.length >= 40) out.push({ page: p.n, heading, text, norm: fold(`${heading ?? ""} ${text}`) }); cur = ""; };
    for (const s of sents) {
      // Өте ұзын «сөйлем» (тізім, кесте) бөлшектеніп кіреді
      const pieces = s.length > size * 1.4 ? s.match(new RegExp(`.{1,${size}}(\\s|$)`, "gu")) ?? [s] : [s];
      for (const piece of pieces) {
        if (cur && cur.length + piece.length > size) flush();
        cur += (cur ? " " : "") + piece.trim();
      }
    }
    flush();
  }
  return out;
}

/** Дереккөз ретінде Claude-қа берілетін үзіндіні 2–3 сөйлемдік блоктарға бөледі: дәйексөз нақтырақ көрсетіледі. */
export function blocks(text: string, max = 320): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of sentences(text)) {
    if (cur && cur.length + s.length > max) { out.push(cur); cur = ""; }
    cur += (cur ? " " : "") + s;
  }
  if (cur) out.push(cur);
  return out.length ? out : [text];
}

/* ───────────── Тегін іздеу: үзіндінің керек жері ───────────── */

/** Мәтінде осы түбір бар ма: сан мен қысқа сөз (хан, аз) дәл, қалғаны сөздің басымен салыстырылады. */
const hasStem = (words: string[], s: string) => (/^\d+$/.test(s) || s.length < 4 ? words.includes(s) : words.some((w) => w.startsWith(s)));

/**
 * Мәтіндегі сөзді тексеретін функция. Сұрақтың түбірлері мен жылдары әрқашан ескеріледі,
 * ал нұсқа атау (мысалы «керей хан») тек мәтінде толық кездессе: әйтпесе «хан» сияқты жалпы сөз бәрін белгілеп тастайды.
 */
export function matcher(t: Terms, text: string): (word: string) => boolean {
  const words = fold(text).split(" ");
  const extra = new Set<string>();
  for (const v of t.variants) if (v.every((s) => hasStem(words, s))) for (const s of v) extra.add(s);
  const ex = [...extra];
  return (word) => fold(word).split(" ").some((f) => {
    if (!f) return false;
    if (/^\d+$/.test(f)) return t.numbers.includes(f) || extra.has(f);
    return f.length >= 3 && (t.stems.some((s) => f.startsWith(s)) || ex.some((s) => (s.length < 4 ? f === s : f.startsWith(s))));
  });
}

/** Бір сөз сұрақ терминіне сай ма (сөздің өзі ғана қаралады). «1465-жылы» сияқты сөздің әр бөлігі тексеріледі. */
export const hitWord = (t: Terms, word: string): boolean => matcher(t, word)(word);

/**
 * Тегін іздеуде үзінді сұраққа қаншалықты сай: 0…1. Сұрақ терминдерінің үлесі,
 * мәтінде нұсқа атау толық кездессе (мысалы сұрақта «Аблай», кітапта «Абылай») — бір термин қосылады.
 */
export function relevance(t: Terms, text: string): number {
  const norm = fold(text);
  const all = t.stems.length + t.numbers.length;
  const words = norm.split(" ");
  const variant = t.variants.some((v) => v.every((s) => hasStem(words, s)));
  if (!all) return variant ? 1 : 0;
  return Math.min(1, coverage(t, norm) + (variant ? 1 / all : 0));
}

/**
 * Үзіндіден сұраққа ең сай сөйлемді және оның көршілерін алады (шамамен max таңба).
 * Нәтиже — мәтіннің өз бөлігі: қарау терезесі оны беттен тауып белгілей алады.
 */
export function snippet(text: string, t: Terms, max = 360): string {
  const ss = sentences(text);
  if (ss.length <= 1) return (ss[0] ?? text).slice(0, Math.max(max, 600));
  const hit = matcher(t, text);
  const score = (s: string) => {
    let n = 0;
    for (const w of s.split(" ")) if (hit(w)) n++;
    return coverage(t, fold(s)) * 10 + Math.min(n, 6);
  };
  let best = 0;
  let top = -1;
  ss.forEach((s, i) => { const v = score(s); if (v > top) { top = v; best = i; } });
  let a = best, b = best;
  let len = ss[best].length;
  // Алдымен келесі сөйлем (ой сонда жалғасады), сыймаса алдыңғысы
  while (len < max) {
    const next = b + 1 < ss.length ? ss[b + 1].length : Infinity;
    const prev = a > 0 ? ss[a - 1].length : Infinity;
    if (next !== Infinity && len + next <= max * 1.25) { b++; len += next + 1; }
    else if (prev !== Infinity && len + prev <= max * 1.25) { a--; len += prev + 1; }
    else break;
  }
  return ss.slice(a, b + 1).join(" ");
}

/** Мәтінді бөліктерге бөледі: сұрақ терминіне сай сөздер hit=true (интерфейсте белгіленеді). */
export function markTerms(text: string, t: Terms): { s: string; hit: boolean }[] {
  const out: { s: string; hit: boolean }[] = [];
  const match = matcher(t, text);
  for (const part of text.split(/([\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*)/u)) {
    if (!part) continue;
    const hit = /[\p{L}\p{N}]/u.test(part) && match(part);
    const last = out[out.length - 1];
    if (last && last.hit === hit) last.s += part;
    else out.push({ s: part, hit });
  }
  return out;
}

/* ───────────── PDF беттері ───────────── */

/** Беттің жоғарғы не төменгі жолындағы жалғыз сан — баспадағы бет нөмірі. */
export function printedNumber(lines: string[]): number | null {
  const edge = [...lines.slice(0, 2), ...lines.slice(-2)].map((l) => l.trim());
  for (const l of edge) {
    const m = /^(?:[-–—]\s*)?(\d{1,4})(?:\s*[-–—])?$/.exec(l);
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * Баспа нөмірлерін толтырады: табылған нөмірлердің көбі «PDF беті − k» болса, қалған беттерге де солай қойылады.
 * labels — PDF-тің өз белгілері (болса, солар бірінші).
 */
export function inferLabels(found: (number | null)[], labels?: (string | null)[] | null): (string | null)[] {
  // PDF-те беттің өз белгілері бар және олар жай реттік нөмір емес — солар қолданылады
  if (labels && labels.length === found.length && labels.filter(Boolean).length > found.length * 0.6 && !labels.every((l, i) => l === String(i + 1))) return labels.map((l) => l || null);
  const offsets = new Map<number, number>();
  found.forEach((v, i) => { if (v !== null) offsets.set(i + 1 - v, (offsets.get(i + 1 - v) ?? 0) + 1); });
  let best: [number, number] | null = null;
  for (const e of offsets) if (!best || e[1] > best[1]) best = e;
  const known = found.filter((v) => v !== null).length;
  if (!best || best[1] < Math.max(3, known * 0.5)) return found.map((v) => (v === null ? null : String(v)));
  const k = best[0];
  return found.map((v, i) => { const guess = i + 1 - k; return v !== null && v === guess ? String(v) : guess >= 1 ? String(guess) : v !== null ? String(v) : null; });
}

/** Жол тақырып па: үлкен қаріп не «§ 12», «12-тарау», «Глава 3» сияқты белгі. */
export function isHeading(line: string, height: number, median: number): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 120) return false;
  if (/^(§\s*\d+|\d{1,2}\s*[-–]\s*(тарау|тақырып|бөлім|сабақ)|(тарау|бөлім|глава|параграф|тема)\s+\d+)/iu.test(t)) return true;
  return height >= median * 1.3 && /\p{L}{3}/u.test(t) && !/[,;]$/.test(t);
}

/** Мәтіннің неше пайызы әріп: OCR керек пе екенін бағалауға. */
export const letterCount = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

/* ───────────── Әр бетте қайталанатын жолдар ───────────── */

/** Жолдың «қаңқасы»: тек әріптер, кіші әріппен (сандар мен белгілер алынады). */
export const lineKey = (s: string) => (s.toLowerCase().replace(/ё/g, "е").match(/\p{L}+/gu) ?? []).join(" ");
const keyLen = (k: string) => k.replace(/ /g, "").length;

/**
 * Кітаптың көп бетінде қайталанатын жолдар: су белгісі («Все учебники Казахстана ищите на сайтах…»), сайт жарнамасы,
 * колонтитул. Сканерленген кітапта мәтін қабатында тек осындай жол болады да, бет «мәтіні бар» болып көрініп, OCR өтпей қалады;
 * мәтіні бар кітапта олар іздеуді бұзады. pages — үлгідегі әр беттің жолдары: кемінде 4 бет керек,
 * жол беттердің share үлесінде (әдепкі 60%) кездессе, қайталанатын деп саналады.
 */
export function repeatedLines(pages: string[][], share = 0.6): Set<string> {
  const out = new Set<string>();
  if (pages.length < 4) return out;
  const count = new Map<string, number>();
  for (const lines of pages) for (const k of new Set(lines.map(lineKey))) if (keyLen(k) >= 8) count.set(k, (count.get(k) ?? 0) + 1);
  for (const [k, c] of count) if (c / pages.length >= share) out.add(k);
  return out;
}

function bigrams(s: string): Map<string, number> {
  const t = s.replace(/ /g, "");
  const m = new Map<string, number>();
  for (let i = 0; i < t.length - 1; i++) { const b = t.slice(i, i + 2); m.set(b, (m.get(b) ?? 0) + 1); }
  return m;
}
function dice(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  let both = 0;
  let all = 0;
  for (const [k, v] of A) { both += Math.min(v, B.get(k) ?? 0); all += v; }
  for (const v of B.values()) all += v;
  return all ? (2 * both) / all : 0;
}

/** Екі жолдың ең ұзын ортақ бөлігі (бос орынсыз, әріп саны). */
function commonRun(a: string, b: string): number {
  const x = a.replace(/ /g, "");
  const y = b.replace(/ /g, "");
  let best = 0;
  let prev = new Array<number>(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const cur = new Array<number>(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) if (x[i - 1] === y[j - 1]) { cur[j] = prev[j - 1] + 1; if (cur[j] > best) best = cur[j]; }
    prev = cur;
  }
  return best;
}

/**
 * Жол қайталанатын жолдардың біріне сәйкес пе. OCR қателері ескеріледі: екі әріптік тіркестердің ұқсастығы
 * не ұзын ортақ бөлік (мысалы, «OKULYK.COM» суреттен «ОКІЛІ ҮК.СОМ» болып оқылса да, жолдың басы сәйкес келеді).
 * Жол су белгісінен әлдеқайда ұзын болса (су белгісі мен мәтін бір жолға қосылған), ол алынбайды.
 */
export function isRepeated(line: string, rep: Set<string>): boolean {
  if (!rep.size) return false;
  const k = lineKey(line);
  if (!k) return false;
  if (rep.has(k)) return true;
  const kl = keyLen(k);
  if (kl < 10) return false;
  for (const r of rep) {
    const rl = keyLen(r);
    if (kl > rl * 1.5) continue;
    if (r.includes(k)) return true; // су белгісінің бір бөлігі
    if (k.includes(r) && kl <= rl * 1.3) return true; // су белгісі + бірер артық әріп
    if (dice(k, r) >= 0.7) return true;
    const run = commonRun(k, r);
    if (run >= 20 && run >= 0.6 * Math.min(kl, rl)) return true;
  }
  return false;
}

/* ───────────── Қарау терезесінде белгілеу ───────────── */

/**
 * Беттің мәтін бөліктерінің (span) ішінен дәйексөзге сәйкес келетіндерін табады.
 * Бос орын мен әріп айырмашылығына төзімді: біріздендірілген мәтінде дәйексөздің басы мен соңы ізделеді.
 * Қайтарады: белгіленетін бөліктердің индекстері.
 */
export function locate(parts: string[], quote: string): number[] {
  const want = fold(quote);
  if (want.length < 8) return [];
  let joined = "";
  const owner: number[] = [];
  parts.forEach((p, i) => { const f = fold(p); if (!f) return; if (joined) { joined += " "; owner.push(i); } for (let k = 0; k < f.length; k++) owner.push(i); joined += f; });
  const head = want.slice(0, Math.min(48, want.length));
  let start = joined.indexOf(head);
  if (start < 0) {
    // Дәйексөздің бірінші бөлігі табылмаса, ортасынан ізделеді
    const mid = want.slice(Math.floor(want.length / 3), Math.floor(want.length / 3) + 32);
    start = mid.length >= 12 ? joined.indexOf(mid) : -1;
    if (start < 0) return [];
  }
  const tail = want.slice(-Math.min(40, want.length));
  const endAt = joined.indexOf(tail, start);
  const end = endAt >= 0 ? endAt + tail.length : Math.min(joined.length, start + want.length);
  const hit = new Set<number>();
  for (let k = start; k < end; k++) if (owner[k] !== undefined) hit.add(owner[k]);
  return [...hit].sort((a, b) => a - b);
}

/** Сұрақтан қысқа тақырып (чаттың атауы). */
export function titleOf(q: string): string {
  const t = q.replace(/\s+/g, " ").trim().replace(/[?!.]+$/, "");
  return t.length > 60 ? `${t.slice(0, 57).replace(/\s+\S*$/, "")}…` : t || "Жаңа чат";
}
