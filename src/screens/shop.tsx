"use client";
import { Check, Lock, Medal, Move3d, Shirt, ShoppingBag, Zap } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Banner, TONE } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, Segmented } from "@/components/ui/form";
import { Reveal } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import { emote } from "@/lib/mascot";
import type { Profile } from "@/lib/progress";
import { buyRemote, wearRemote } from "@/lib/remote";
import { ITEMS, SLOTS, type ShopItem, canBuy, canWear, itemOf, spent, wallet, withItem, withWorn, wornIds } from "@/lib/shop";
import { patchProfile, useProfile } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn, fmtNum } from "@/lib/utils";
import type { Look } from "@/shop/eagle";
import type { Shelf, Wardrobe } from "@/shop/stage";

type Stage = typeof import("@/shop/stage");
const split = (s: string) => (s ? s.split(",") : []);

/** three.js тек осы бетте, бір рет жүктеледі. Логотип суреттері дайын болған соң ғана сахна ашылады. */
function useStage() {
  const [stage, setStage] = useState<Stage | null>(null);
  const [fail, setFail] = useState(false);
  useEffect(() => {
    let live = true;
    import("@/shop/stage").then(async (m) => { await m.ready; if (live) setStage(m); }, () => { if (live) setFail(true); });
    return () => { live = false; };
  }, []);
  return { stage, fail };
}

function useShelf(stage: Stage | null, still: boolean) {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [fail, setFail] = useState(false);
  useEffect(() => {
    if (!stage) return;
    let s: Shelf | null = null;
    const t = setTimeout(() => {
      try { s = stage.createShelf(still); setShelf(s); } catch { setFail(true); }
    }, 0);
    return () => { clearTimeout(t); s?.dispose(); setShelf(null); };
  }, [stage, still]);
  return { shelf, fail };
}

/** Бүркітті тұғырға шығарады. ids өзгерсе, бүркіт жаңа киімін киіп, қуанады. act — эмоцияны көрсетеді. */
function useWardrobe(stage: Stage | null, host: RefObject<HTMLDivElement | null>, ids: string) {
  const still = !!useReducedMotion();
  const [fail, setFail] = useState(false);
  const ward = useRef<Wardrobe | null>(null);
  const now = useRef(ids);
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(back.current), []);
  const act = useCallback((l: Look) => {
    ward.current?.setLook(l);
    clearTimeout(back.current);
    back.current = setTimeout(() => ward.current?.setLook("proud"), l === "dance" || l === "sleep" ? 4200 : 2800);
  }, []);
  useEffect(() => {
    now.current = ids;
    ward.current?.setWear(split(ids), true);
  }, [ids]);
  useEffect(() => {
    const el = host.current;
    if (!stage || !el) return;
    let w: Wardrobe | null = null;
    const t = setTimeout(() => {
      try { w = stage.createWardrobe(el, still, split(now.current)); ward.current = w; } catch { setFail(true); }
    }, 0);
    return () => { clearTimeout(t); w?.dispose(); ward.current = null; };
  }, [stage, still, host]);
  return { fail, act };
}

/** «Бүркітім» бөліміндегі эмоциялар: басса, бүркіт сол көңіл-күйді көрсетеді. */
const FEELINGS: { look: Look; title: string }[] = [
  { look: "heart", title: "Жүрек" }, { look: "laugh", title: "Күлкі" }, { look: "wink", title: "Көз қысу" }, { look: "wow", title: "Таңғалу" },
  { look: "think", title: "Ойлану" }, { look: "cool", title: "Көзілдірік" }, { look: "dance", title: "Би" }, { look: "shy", title: "Ұялу" },
  { look: "like", title: "Лайк" }, { look: "win", title: "Жеңіс" }, { look: "cry", title: "Жылау" }, { look: "angry", title: "Ашу" }, { look: "sleep", title: "Ұйқы" },
];

/** Затты бүркітке кигізеді не шешеді: экранда бірден көрінеді, сервер қабылдамаса, бұрынғысы қайтады. */
async function wearItem(p: Profile, item: ShopItem, on: boolean) {
  const r = canWear(p, item.id);
  if (!r.ok) { toast(r.error, "bad"); return false; }
  const before = p.shop;
  patchProfile((x) => withWorn(x, item.id, on));
  if (SERVER) {
    const err = await wearRemote(item.id, on);
    if (err) { patchProfile((x) => ({ ...x, shop: before })); toast(err, "bad"); return false; }
  }
  if (on) emote("heart", `${item.title} жарасып тұр ма? Маған ұнады!`);
  return true;
}

function Card({ item, shelf, owned, worn, money, open, turn }: { item: ShopItem; shelf: Shelf | null; owned: boolean; worn: boolean; money: number; open: () => void; turn: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!shelf || !c) return;
    shelf.add(c, item.id, turn);
    return () => shelf.remove(c);
  }, [shelf, item.id, turn]);
  const short = !owned && !item.award && money < item.xp;
  return (
    <div className={cn("relative flex h-full flex-col rounded-hero p-4 sm:p-5", TONE[item.tone])}>
      <div className="relative aspect-square">
        <span aria-hidden className="absolute inset-x-[20%] bottom-[7%] h-[10%] rounded-[50%] bg-ink/30 blur-md" />
        <canvas ref={ref} onClick={(e) => { if (e.currentTarget.dataset.dragged) { e.currentTarget.dataset.dragged = ""; return; } open(); }} aria-label={`${item.title}: 3D үлгі. Бұру үшін көлденең сүйре, ашу үшін бас.`} role="img" className="relative block size-full cursor-grab touch-pan-y active:cursor-grabbing" />
        {owned && <span className="absolute top-0 left-0 flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13.5px] font-bold text-ink"><Check size={15} strokeWidth={3} aria-hidden />{worn ? "Бүркітте" : "Сенде бар"}</span>}
        {item.brand && <span className={cn("absolute top-0 right-0 flex h-7 items-center rounded-full px-2.5 text-[11.5px] font-extrabold tracking-[0.06em] text-white", item.tone === "orange" ? "bg-ink" : "bg-orange")}>HiSi</span>}
      </div>
      <p className="face mt-2 text-[23px] leading-tight">{item.title}</p>
      <p className="mt-1 line-clamp-2 text-[15px] leading-snug opacity-85">{item.text}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
        {item.award ? <span className="flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[14px] font-bold text-ink"><Medal size={15} strokeWidth={2.6} aria-hidden className="text-violet" />Жүлде</span>
          : <span className="tabular flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[15px] font-bold text-ink"><Zap size={15} strokeWidth={2.6} fill="currentColor" aria-hidden className="text-violet" />{fmtNum(item.xp)} XP</span>}
        <Button size="sm" variant={owned || item.award || short ? "outline" : "dark"} onClick={open}>{owned || item.award ? "Қарау" : short ? <><Lock size={15} strokeWidth={2.6} aria-hidden />Қарау</> : "Сатып алу"}</Button>
      </div>
    </div>
  );
}

/** «Бүркітім»: тұғырдағы бүркіт және әр бөліктегі алынған заттар. Затты басса, бүркіт киеді не шешеді. */
function EagleRoom({ stage }: { stage: Stage | null }) {
  const p = useProfile();
  const host = useRef<HTMLDivElement>(null);
  const worn = wornIds(p);
  const { fail, act } = useWardrobe(stage, host, worn.join(","));
  const [busy, setBusy] = useState(false);
  const [felt, setFelt] = useState<Look | null>(null);
  const owned = ITEMS.filter((x) => p.shop[x.id]);
  const toggle = async (x: ShopItem) => {
    if (busy) return;
    setBusy(true);
    await wearItem(p, x, !p.shop[x.id]?.worn);
    setBusy(false);
  };
  return (
    <section aria-labelledby="eagle-room" className="mt-4 grid gap-5 rounded-hero bg-mist p-4 sm:mt-5 sm:p-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-8">
      <div className="relative h-[340px] overflow-hidden rounded-[26px] bg-[radial-gradient(circle_at_50%_32%,#8a5cff_0%,#5a22d8_42%,#24106a_100%)] sm:h-[420px] lg:h-[480px]">
        <div ref={host} className="absolute inset-0" />
        {fail && <p className="absolute inset-0 grid place-items-center px-6 text-center font-bold text-white">Бұл құрылғыда 3D көрініс ашылмады.</p>}
        <p className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[13.5px] font-bold whitespace-nowrap text-ink"><Move3d size={16} strokeWidth={2.4} aria-hidden />Сүйреп бұр, екі саусақпен жақындат</p>
      </div>
      <div>
        <h2 id="eagle-room" className="face flex items-center gap-2 text-[30px] leading-tight"><Shirt size={26} strokeWidth={2.4} aria-hidden className="text-violet" />Бүркітім</h2>
        <p className="mt-1.5 text-[16px] leading-snug text-muted">{owned.length ? "Алған затыңды бас: бүркіт киеді, тағы басса, шешеді. Бір бөлікте бір-ақ зат тұрады." : "Әзірге бүркітте ештеңе жоқ. Төменнен алғашқы затыңды таңда: бүркітің осында киінеді."}</p>
        <ul className="mt-4 grid gap-x-5 gap-y-3.5 sm:grid-cols-2">
          {SLOTS.map((s) => {
            const here = owned.filter((x) => x.slot === s.id);
            return (
              <li key={s.id}>
                <p className="text-[13px] font-bold tracking-[0.04em] text-muted uppercase">{s.title}</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {here.length === 0 && <span className="flex h-11 items-center text-[15px] text-muted/80">{s.id === "neck" ? "Олимпиадада жүлде алсаң беріледі" : "Әлі жоқ"}</span>}
                  {here.map((x) => {
                    const on = !!p.shop[x.id]?.worn;
                    return (
                      <button key={x.id} type="button" aria-pressed={on} disabled={busy} onClick={() => toggle(x)} className={cn("flex h-11 items-center gap-1.5 rounded-full border-2 px-4 text-[15px] font-bold transition-colors disabled:opacity-60", on ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink hover:border-ink/45")}>
                        {on && <Check size={16} strokeWidth={3} aria-hidden />}{x.title}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-5 text-[13px] font-bold tracking-[0.04em] text-muted uppercase">Көңіл-күйі</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {FEELINGS.map((f) => (
            <button key={f.look} type="button" aria-pressed={felt === f.look} disabled={fail} onClick={() => { act(f.look); setFelt(f.look); }} className={cn("flex h-11 items-center rounded-full border-2 px-4 text-[15px] font-bold transition-colors disabled:opacity-60", felt === f.look ? "border-violet bg-violet text-white" : "border-ink/15 bg-white text-ink hover:border-ink/45")}>{f.title}</button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Үлкен 3D көрермен: затты өзін не бүркітке киілген күйін көрсетеді. Сатып алу мен кию осында. */
function Detail({ item, stage }: { item: ShopItem; stage: Stage | null }) {
  const { isOff } = useLinks();
  const p = useProfile();
  const still = !!useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);
  const [view, setView] = useState<"item" | "eagle">("item");
  // Бүркітте көрсеткенде қазір киген заттары қалады, тек осы бөліктегісі ауысады
  const tryOn = [...wornIds(p).filter((id) => itemOf(id)?.slot !== item.slot), item.id].join(",");
  const { fail: eagleFail } = useWardrobe(view === "eagle" ? stage : null, host, tryOn);
  useEffect(() => {
    const el = host.current;
    if (!stage || !el || view !== "item") return;
    let stop: (() => void) | null = null;
    const t = setTimeout(() => { try { stop = stage.createViewer(el, item.id, still); } catch { setFail(true); } }, 0);
    return () => { clearTimeout(t); stop?.(); };
  }, [stage, item.id, still, view]);
  const owned = !!p.shop[item.id];
  const worn = !!p.shop[item.id]?.worn;
  const money = wallet(p);
  const left = item.xp - money;
  const buy = async () => {
    setBusy(true);
    let err: string | null = null;
    if (SERVER) err = await buyRemote(item.id);
    else {
      const r = canBuy(p, item.id);
      if (r.ok) patchProfile((x) => withItem(x, r.item, Date.now()));
      else err = r.error;
    }
    setBusy(false);
    if (err) return toast(err, "bad");
    toast(`${item.title} енді сенікі! Енді оны бүркітке кигіз.`);
    setView("eagle");
  };
  const put = async (on: boolean) => {
    setBusy(true);
    const ok = await wearItem(p, item, on);
    setBusy(false);
    if (ok) toast(on ? `${item.title} бүркітте!` : `${item.title} шешілді.`);
  };
  return (
    <div>
      <Segmented label="Көрініс" value={view} onChange={setView} items={[{ id: "item", label: "Зат" }, { id: "eagle", label: "Бүркітте" }]} className="mb-3" />
      <div className={cn("relative h-[min(52dvh,380px)] overflow-hidden rounded-[26px]", view === "item" ? TONE[item.tone] : "bg-[radial-gradient(circle_at_50%_32%,#8a5cff_0%,#5a22d8_42%,#24106a_100%)]")}>
        {view === "item" && <span aria-hidden className="absolute inset-x-[28%] bottom-[8%] h-[9%] rounded-[50%] bg-ink/30 blur-lg" />}
        <div key={view} ref={host} className="absolute inset-0" />
        {(view === "item" ? fail : eagleFail) && <p className="absolute inset-0 grid place-items-center px-6 text-center font-bold">Бұл құрылғыда 3D көрініс ашылмады.</p>}
        <p className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[13.5px] font-bold whitespace-nowrap text-ink"><Move3d size={16} strokeWidth={2.4} aria-hidden />Сүйреп бұр, екі саусақпен жақындат</p>
      </div>
      <p className="mt-4 text-[16.5px] leading-relaxed">{item.text}{view === "eagle" && !owned && <span className="text-muted">{item.award ? " Бүркітке қалай жарасатынын көріп тұрсың: бұл медаль олимпиадада жүлделі орын алғанда ғана беріледі." : " Бүркітке қалай жарасатынын көріп тұрсың: киіп жүру үшін алдымен сатып ал."}</span>}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {item.award ? <p className="text-[15px] text-muted">Сатылмайды:<br /><b className="text-[17px] text-ink">апталық олимпиаданың жүлдесі</b></p>
          : <p className="tabular text-[15px] text-muted">Бағасы <b className="text-[19px] text-ink">{fmtNum(item.xp)} XP</b><br />Әмиянда {fmtNum(money)} XP</p>}
        {owned ? (
          worn ? <Button size="lg" variant="outline" disabled={busy} onClick={() => put(false)}><Check size={19} strokeWidth={3} aria-hidden />Бүркітте · Шешу</Button>
            : <Button size="lg" disabled={busy} onClick={() => put(true)}><Shirt size={20} strokeWidth={2.4} aria-hidden />Бүркітке кигізу</Button>
        ) : item.award ? (SERVER && !isOff("/olympiad") ? <ButtonLink href="/olympiad" size="lg"><Medal size={20} strokeWidth={2.4} aria-hidden />Олимпиадаға қатысу</ButtonLink> : null)
          : left > 0 ? <ButtonLink href="/play" variant="outline">Тағы {fmtNum(left)} XP жина</ButtonLink>
          : <Button size="lg" disabled={busy} onClick={buy}><ShoppingBag size={20} strokeWidth={2.4} aria-hidden />{busy ? "Сатып алынып жатыр…" : `${fmtNum(item.xp)} XP-ге алу`}</Button>}
      </div>
    </div>
  );
}

export function ShopScreen() {
  const p = useProfile();
  const still = !!useReducedMotion();
  const [tab, setTab] = useState<"all" | "mine">("all");
  const [open, setOpen] = useState<string | null>(null);
  const { stage, fail: noLoad } = useStage();
  const { shelf, fail: noGl } = useShelf(stage, still);
  const money = wallet(p);
  const mine = ITEMS.filter((x) => p.shop[x.id]);
  const list = tab === "mine" ? mine : ITEMS;
  const item = ITEMS.find((x) => x.id === open);
  return (
    <div className="page pt-2 pb-16">
      <Banner tone="sun" mood="win" title="Магазин" text="Жинаған XP-ге бүркітіңе киім мен жабдық ал да, оған кигіз. Сатып алу деңгейіңді де, рейтингіңді де төмендетпейді." />
      <section className="mt-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-5 rounded-hero bg-ink px-6 py-6 text-white sm:mt-5 sm:px-10">
        <div>
          <p className="text-[16px] font-medium text-white/75">Әмиян</p>
          <p className="face tabular mt-1 flex items-center gap-2 text-[clamp(40px,6vw,56px)] leading-none"><Zap className="size-[0.7em] text-sun" fill="currentColor" strokeWidth={0} aria-hidden />{fmtNum(money)}<span className="text-[0.5em]">XP</span></p>
          <p className="tabular mt-2 text-[15px] text-white/75">Барлық жиналған XP: {fmtNum(p.xp)} · Дүкенге жұмсалғаны: {fmtNum(spent(p))}</p>
        </div>
        <Segmented label="Дүкен бөлімі" value={tab} onChange={setTab} items={[{ id: "all", label: "Барлық зат" }, { id: "mine", label: `Қоржыным · ${mine.length}` }]} className="bg-white/12 [&_button]:text-white [&_button[aria-selected=true]>span:first-child]:bg-white [&_button[aria-selected=true]>span:last-child]:text-ink" />
      </section>
      <EagleRoom stage={stage} />
      <p className="mt-6 flex items-center gap-2 text-[15px] font-bold text-muted"><Move3d size={18} strokeWidth={2.3} aria-hidden />{noLoad || noGl ? "3D көрініс бұл құрылғыда ашылмады, бірақ затты бәрібір алуға болады." : "Затты көлденең сүйреп бұр, басып ашсаң, жан-жағынан қарайсың және бүркітке киіп көресің."}</p>
      {list.length === 0 ? (
        <div className="mt-6 rounded-hero bg-mist px-6 py-12 text-center"><p className="face text-[24px]">Қоржының әзірге бос</p><p className="mt-2 text-muted">Алғашқы затыңды «Барлық зат» бөлімінен таңда.</p></div>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 lg:gap-5 xl:grid-cols-4">
          {list.map((x, i) => (
            <li key={x.id}>
              <Reveal delay={(i % 4) * 0.04} className="h-full">
                <Card item={x} shelf={shelf} owned={!!p.shop[x.id]} worn={!!p.shop[x.id]?.worn} money={money} open={() => setOpen(x.id)} turn={-0.5 + i * 0.35} />
              </Reveal>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!item} onOpenChange={(v) => { if (!v) setOpen(null); }} title={item?.title ?? ""}>
        {item && <Detail key={item.id} item={item} stage={stage} />}
      </Dialog>
    </div>
  );
}
