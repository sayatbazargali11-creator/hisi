/**
 * Дүкен: жиналған XP-ге бүркітке киім мен жабдық. Таза модуль: баға, әмиян және кию ережесін клиент те, сервер де осыдан алады.
 * Әмиян = барлық жиналған XP − дүкенге жұмсалғаны. Деңгей мен рейтинг барлық XP бойынша есептеледі, сондықтан азаймайды.
 */
import type { Profile } from "./progress";

/** Бүркіттің бір бөлігі: әр бөлікте бір-ақ зат тұрады. */
export type Slot = "head" | "top" | "outer" | "waist" | "feet" | "left" | "right" | "neck";

export const SLOTS: { id: Slot; title: string }[] = [
  { id: "head", title: "Бас киім" },
  { id: "top", title: "Көйлек" },
  { id: "outer", title: "Сырт киім" },
  { id: "waist", title: "Белдік" },
  { id: "feet", title: "Аяқ киім" },
  { id: "left", title: "Сол қолда" },
  { id: "right", title: "Оң қолда" },
  { id: "neck", title: "Медаль" },
];

export interface ShopItem {
  id: string;
  title: string;
  xp: number;
  text: string;
  slot: Slot;
  /** HiSi белгісі бар зат */
  brand?: boolean;
  /** Карточканың түсі */
  tone: "violet" | "orange" | "teal" | "coral" | "sun" | "blue";
  /** Сатылмайды: олимпиада жүлдесі ретінде ғана беріледі */
  award?: true;
}

export const SHOP: ShopItem[] = [
  { id: "tee", title: "Футболка", xp: 150, slot: "top", brand: true, tone: "violet", text: "Кеудесінде ақ HiSi логотипі бар қызғылт сары футболка." },
  { id: "cap", title: "Кепка", xp: 180, slot: "head", brand: true, tone: "sun", text: "Маңдайында HiSi қалқан-таңбасы бар кепка." },
  { id: "belt", title: "Белбеу", xp: 200, slot: "waist", tone: "teal", text: "Алтын тоғалы, әшекейлі былғары белбеу." },
  { id: "sneakers", title: "Кроссовка", xp: 260, slot: "feet", brand: true, tone: "blue", text: "Бүйірінде HiSi таңбасы мен қызғылт жолағы бар ақ кроссовка." },
  { id: "borik", title: "Бөрік", xp: 300, slot: "head", tone: "violet", text: "Жиегі аң терісімен көмкерілген, төбесінде үкісі бар бөрік." },
  { id: "sweatshirt", title: "Свитшот", xp: 320, slot: "top", brand: true, tone: "orange", text: "Кеудесінде қызғылт HiSi логотипі бар қою көк свитшот." },
  { id: "boots", title: "Етік", xp: 350, slot: "feet", tone: "sun", text: "Тұмсығы қайқы, қонышы өрнекті былғары етік." },
  { id: "sweater", title: "Свитер", xp: 400, slot: "top", brand: true, tone: "coral", text: "Қошқармүйіз өрнегі мен HiSi логотипі тоқылған жылы свитер." },
  { id: "tymaq", title: "Тымақ", xp: 450, slot: "head", tone: "orange", text: "Түлкі терісімен көмкерілген, құлақшыны бар барқыт тымақ." },
  { id: "shapan", title: "Шапан", xp: 500, slot: "outer", tone: "coral", text: "Алтын жиекті, оюлы ұзын шапан." },
  { id: "dombra", title: "Домбыра", xp: 550, slot: "left", tone: "teal", text: "Екі ішекті домбыра: бүркіт те күй тартады." },
  { id: "saber", title: "Қылыш", xp: 600, slot: "right", tone: "blue", text: "Сабы алтынмен апталған қисық қылыш." },
  { id: "shield", title: "Қалқан", xp: 650, slot: "left", tone: "violet", text: "Ортасы темір, шеті шегелі дөңгелек қалқан." },
  { id: "helmet", title: "Дулыға", xp: 800, slot: "head", tone: "sun", text: "Төбесі үшкір, желкесі торлы қорғаныспен жабылған темір дулыға." },
  { id: "armor", title: "Сауыт", xp: 1000, slot: "outer", tone: "teal", text: "Кішкене темір тақташалардан құралған жауынгер сауыты." },
];

/** Олимпиада жүлделері: XP-ге сатылмайды, нәтиже бекітілгенде беріледі. */
export const AWARDS: ShopItem[] = [
  { id: "medalgold", title: "Алтын медаль", xp: 0, slot: "neck", tone: "sun", award: true, text: "HiSi олимпиадасының I дәрежелі жүлдесі." },
  { id: "medalsilver", title: "Күміс медаль", xp: 0, slot: "neck", tone: "blue", award: true, text: "HiSi олимпиадасының II дәрежелі жүлдесі." },
  { id: "medalbronze", title: "Қола медаль", xp: 0, slot: "neck", tone: "orange", award: true, text: "HiSi олимпиадасының III дәрежелі жүлдесі." },
];
/** Бүркітке киюге болатын барлық зат: дүкендегісі және жүлделер. */
export const ITEMS: ShopItem[] = [...SHOP, ...AWARDS];

export type Owned = Profile["shop"];

export const itemOf = (id: string) => ITEMS.find((x) => x.id === id);
export const spent = (p: Pick<Profile, "shop">) => Object.values(p.shop ?? {}).reduce((n, x) => n + x.xp, 0);
export const wallet = (p: Pick<Profile, "xp" | "shop">) => Math.max(0, p.xp - spent(p));
/** Бүркітте тұрған заттар, бөлік ретімен. */
export const wornIds = (p: Pick<Profile, "shop">) => ITEMS.filter((x) => p.shop?.[x.id]?.worn).map((x) => x.id);

export function canBuy(p: Pick<Profile, "xp" | "shop">, id: string): { ok: true; item: ShopItem } | { ok: false; error: string } {
  const item = itemOf(id);
  if (!item) return { ok: false, error: "Мұндай зат дүкенде жоқ." };
  if (item.award) return { ok: false, error: "Бұл зат сатылмайды: олимпиада жүлдесі." };
  if (p.shop?.[id]) return { ok: false, error: "Бұл зат сенде бар." };
  const left = item.xp - wallet(p);
  if (left > 0) return { ok: false, error: `XP жетпейді: тағы ${left} XP жина.` };
  return { ok: true, item };
}

export function canWear(p: Pick<Profile, "shop">, id: string): { ok: true; item: ShopItem } | { ok: false; error: string } {
  const item = itemOf(id);
  if (!item) return { ok: false, error: "Мұндай зат дүкенде жоқ." };
  if (!p.shop?.[id]) return { ok: false, error: item.award ? "Бұл медаль олимпиадада жүлделі орын алғанда беріледі." : "Алдымен бұл затты сатып ал." };
  return { ok: true, item };
}

export const withItem = <P extends Pick<Profile, "shop">>(p: P, item: ShopItem, now: number): P => ({ ...p, shop: { ...p.shop, [item.id]: { at: now, xp: item.xp } } });

/** Затты бүркітке кигізеді не шешеді. Кигізгенде сол бөліктегі басқа зат шешіледі. */
export function withWorn<P extends Pick<Profile, "shop">>(p: P, id: string, on: boolean): P {
  const item = itemOf(id);
  if (!item || !p.shop[id]) return p;
  const shop = { ...p.shop };
  const off = (k: string) => { const rest = { ...shop[k] }; delete rest.worn; shop[k] = rest; };
  if (on) for (const x of ITEMS) if (x.slot === item.slot && shop[x.id]?.worn) off(x.id);
  if (on) shop[id] = { ...shop[id], worn: true };
  else off(id);
  return { ...p, shop };
}
