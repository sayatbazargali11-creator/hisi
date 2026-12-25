"use client";
import { ArrowLeft, Bot, Check, Copy, Home, ListChecks, RotateCcw, Search, Share2, Swords, UserPlus, WifiOff, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AiExplain } from "@/components/ai-explain";
import { ActiveMatch, Avatar, DuelModes, Missions, MyStats, PlayButton, RecentGames } from "@/components/duel-blocks";
import { Eagle } from "@/components/eagle";
import { Confetti, Mute } from "@/components/game-bits";
import { CardsBot, CardsRoom, CardsSearch } from "./cards";
import { KzMap } from "@/components/kz-map";
import { LeagueBadge } from "@/components/league";
import { Orb } from "@/components/look";
import { Online } from "@/components/online";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, Input } from "@/components/ui/form";
import { Card, Empty, Notice, Progress } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { type Card as PlayerCard, type DuelView, SEARCH_HINT_MS, cleanCode, leagueOf } from "@/lib/duel";
import { type Driver, fmtSec, play, refreshOverview, useLocalMatch, useSearch, useServerMatch } from "@/lib/duel-client";
import { levelOf } from "@/lib/engine";
import { SERVER } from "@/lib/env";
import { useOnline } from "@/lib/online";
import { Link, useNav } from "@/lib/nav";
import { api } from "@/lib/remote";
import { useContent, useProfile } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn, fmtNum } from "@/lib/utils";

/* ───────────── Маршрут ───────────── */

export function DuelScreen({ sub, id }: { sub?: string; id?: string }) {
  if (sub === "cards") return id === "bot" ? <CardsBot /> : <CardsSearch />;
  if (sub === "c" && id && SERVER) return <CardsRoom id={id} />;
  if (sub === "search") return SERVER ? <SearchScreen /> : <OnlySite />;
  if (sub === "friend") return SERVER ? <FriendScreen /> : <OnlySite />;
  if (sub === "bot") return SERVER ? <ServerBot /> : <LocalBot />;
  if (sub === "m" && id && SERVER) return <ServerMatch key={id} id={id} />;
  return <Hub />;
}

/** Дуэль бөлімінің басты беті. */
function Hub() {
  const cards = !useLinks().isOff("/duel/cards");
  return (
    <div className="page grid gap-4 pt-2 pb-16 sm:gap-5 lg:grid-cols-12">
      <ActiveMatch className="lg:col-span-12" />
      <section className="relative overflow-hidden rounded-hero bg-ink lit px-5 pt-7 pb-8 sm:px-10 sm:py-10 lg:col-span-8">
        <div aria-hidden className="pointer-events-none absolute inset-0"><Orb className="-top-28 -right-24 size-[520px] bg-violet/30" /><KzMap className="absolute -right-[8%] -bottom-[6%] w-[78%] opacity-45 max-sm:hidden" /></div>
        <div className="relative">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-[14.5px] font-bold"><Swords size={17} strokeWidth={2.4} aria-hidden />{cards ? "Онлайн ойын · Тарих карточкасы" : "Онлайн ойын"}</p>
          <h1 className="face mt-4 max-w-[10em] text-[clamp(34px,4.8vw,62px)] leading-[0.98]">Білімің — сенің қаруың</h1>
          <p className="mt-4 max-w-[30em] text-[17px] leading-relaxed">{cards ? "Карточкада әріп пен бес санат шығады. Уақыт біткенше жаз, сосын бәрі бір-бірінің жауабын «Дұрыс» не «Жоқ» деп талқылайды. Ең көп жауабы қабылданған жеңеді және XP алады." : "Екеуіңе бірдей сұрақтар беріледі. Дұрыс әрі жылдам жауап берген жеңеді."}</p>
          <div className="mt-8 flex flex-wrap items-start gap-4"><PlayButton />{SERVER && <Online className="mt-4" />}</div>
          {!SERVER && <p className="mt-4 max-w-[34em] text-[15px] text-white/85">Басқа ойыншылармен бөлме сайтта ғана. Мұнда «Бүркіт-бот» жаттығуы ашылады: ол әрдайым бот деп белгіленеді.</p>}
        </div>
      </section>
      <MyStats className="lg:col-span-4" />
      <DuelModes className="lg:col-span-12" />
      <Missions className="lg:col-span-5" />
      <RecentGames className="lg:col-span-7" />
    </div>
  );
}

function OnlySite() {
  return (
    <div className="page py-8">
      <Empty mood="book" title="Бұл режим сайтта жұмыс істейді" text="Нақты қарсылас, досқа шақыру және рейтинг тек сервері бар сайтта бар. Мұнда «Бүркіт-бот» жаттығуын ойнай аласың: ол рейтингке әсер етпейді." action={<><ButtonLink href="/duel/bot" size="lg">Бүркіт-ботпен жаттығу</ButtonLink><ButtonLink href="/duel" size="lg" variant="outline">Дуэль беті</ButtonLink></>} />
    </div>
  );
}

/* ───────────── Ортақ бөлшектер ───────────── */


/** Сағат: экранды 0,1 секунд сайын жаңартады. */
function useTick(on: boolean, ms = 100) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [on, ms]);
}

/** Қазіргі уақыт күй ретінде: рендер кезінде Date.now() шақырылмайды. */
function useClock(on: boolean, ms = 500) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [on, ms]);
  return now;
}

const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/* ───────────── Іздеу ───────────── */

function SearchScreen() {
  const nav = useNav();
  const p = useProfile();
  const online = useOnline();
  const [st, cancel] = useSearch(true);
  const [snooze, setSnooze] = useState(0);
  const [bot, setBot] = useState(false);
  const now = useClock(st.phase === "search");
  const waited = st.phase === "search" ? Math.max(0, now - st.since) : 0;
  // 15 секундтан соң бот ұсынылады; «жалғастыру» басылса, тағы 15 секундтан кейін
  const hint = waited - snooze >= SEARCH_HINT_MS;
  useEffect(() => {
    if (st.phase !== "found") return;
    const t = setTimeout(() => nav.replace(`/duel/m/${st.matchId}`), 1_100);
    return () => clearTimeout(t);
  }, [st, nav]);
  const stop = async () => { await cancel(); nav.replace("/duel"); };
  const training = async () => {
    setBot(true);
    await cancel();
    const r = await api<{ matchId: string }>("/duel", { method: "POST", body: { action: "bot" } });
    if (r.ok) nav.replace(`/duel/m/${r.data.matchId}`); else { setBot(false); toast(r.error); }
  };
  const found = st.phase === "found";
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-ink lit">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgb(90_34_216/0.55),transparent_60%)]" />
      <header className="relative flex items-center justify-between gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
        <button type="button" onClick={() => void stop()} className="inline-flex h-11 items-center gap-2 rounded-full bg-white/12 px-4 font-bold transition-colors hover:bg-white/22"><ArrowLeft size={19} strokeWidth={2.4} aria-hidden />Артқа</button>
        <Mute />
      </header>
      <main className={cn("relative mx-auto flex w-full max-w-[980px] flex-1 flex-col items-center px-4 pt-4 text-center sm:pt-6", hint && st.phase === "search" ? "pb-[250px]" : "pb-10")}>
        <AnimatePresence mode="wait">
          <motion.div key={found ? "f" : "s"} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
            <h1 className="face text-[clamp(32px,5vw,58px)] leading-none" aria-live="polite">{found ? "Қарсылас табылды!" : st.phase === "error" ? "Іздеу тоқтады" : "Қарсылас ізделуде..."}</h1>
            <p className="mx-auto mt-3 max-w-[34em] text-[17px] text-white/85">{st.phase === "error" ? st.error : found ? "Дайындал: ойын бірнеше секундтан соң басталады." : "Қазақстан бойынша саған лайықты қарсылас іздеп жатырмыз"}</p>
          </motion.div>
        </AnimatePresence>
        <div className="relative mt-5 w-full max-w-[760px]"><KzMap found={found} /></div>
        <div className="mt-2 flex items-center justify-center gap-4 sm:gap-8">
          <div className="flex flex-col items-center gap-2"><Avatar nick={p.nick} className="size-16 text-[26px] sm:size-20 sm:text-[32px]" /><span className="max-w-[9em] truncate font-bold">{p.nick}</span></div>
          <span className={cn("face text-[34px] text-sun sm:text-[44px]", !found && "beat")}>VS</span>
          <div className="flex flex-col items-center gap-2">
            <span className={cn("relative grid size-16 place-items-center rounded-full text-[28px] font-black ring-4 ring-white/40 sm:size-20", found ? "bg-orange" : "bg-white/12")}>
              {!found && <span aria-hidden className="pulse-ring absolute inset-0 rounded-full ring-4 ring-sun" />}
              {found ? <Check size={34} strokeWidth={3} /> : "?"}
            </span>
            <span className="font-bold text-white/85">{found ? "Табылды" : "Қарсылас"}</span>
          </div>
        </div>
        {st.phase === "search" && <p className="tabular mt-5 text-[16px] font-bold text-white/85">Күту уақыты: {mmss(waited)}{(st.online ?? online) !== null && <> · Қазір онлайн: {st.online ?? online}</>}</p>}
        <AnimatePresence>
          {hint && st.phase === "search" && (
            <motion.div role="status" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="paper fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 mx-auto max-w-[520px] rounded-card bg-white p-5 text-left shadow-window">
              <p className="text-[18px] font-bold">Әзірге қарсылас табылмады</p>
              <p className="mt-1 text-muted">Іздеуді жалғастыра аласың не «Бүркіт-ботпен» жаттыға аласың. Бот матчы рейтингке әсер етпейді.</p>
              <div className="mt-4 flex flex-wrap gap-2.5"><Button onClick={() => setSnooze(waited)}><Search size={18} aria-hidden />Іздеуді жалғастыру</Button><Button variant="play" disabled={bot} onClick={() => void training()}><Bot size={18} aria-hidden />Бүркіт-ботпен жаттығу</Button></div>
            </motion.div>
          )}
        </AnimatePresence>
        {!found && <Button variant="outline" size="lg" className="mt-7 bg-transparent text-white ring-white/40 hover:ring-white" onClick={() => void stop()}><X size={20} aria-hidden />Іздеуді тоқтату</Button>}
      </main>
    </div>
  );
}

/* ───────────── Досыңмен ───────────── */

function FriendScreen() {
  const nav = useNav();
  const [code, setCode] = useState<string | null>(null);
  const [join, setJoin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const c = new URLSearchParams(window.location.search).get("code"); if (c) queueMicrotask(() => setJoin(cleanCode(c))); }, []);
  useEffect(() => {
    if (!code) return;
    let live = true;
    const t = setInterval(async () => {
      const r = await api<{ matchId: string | null; expired: boolean }>(`/duel/invite/${code}`);
      if (!live) return;
      if (r.ok && r.data.matchId) { play("found"); nav.replace(`/duel/m/${r.data.matchId}`); }
      else if (r.ok && r.data.expired) { setCode(null); setErr("Кодтың мерзімі өтті. Жаңасын жаса."); }
    }, 1_500);
    return () => { live = false; clearInterval(t); };
  }, [code, nav]);
  const make = async () => {
    setBusy(true); setErr(null);
    const r = await api<{ code: string }>("/duel", { method: "POST", body: { action: "invite" } });
    setBusy(false);
    if (r.ok) setCode(r.data.code); else setErr(r.error);
  };
  const drop = async () => { if (code) await api("/duel", { method: "POST", body: { action: "uninvite", code } }); setCode(null); };
  const enter = async () => {
    setBusy(true); setErr(null);
    const r = await api<{ matchId: string }>("/duel", { method: "POST", body: { action: "join", code: join } });
    setBusy(false);
    if (r.ok) nav.replace(`/duel/m/${r.data.matchId}`); else setErr(r.error);
  };
  const link = code && typeof window !== "undefined" ? `${window.location.origin}/duel/friend?code=${code}` : "";
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "HiSi дуэлі", text: `Менімен тарихтан жарыс! Код: ${code}`, url: link });
      else { await navigator.clipboard.writeText(link); toast("Сілтеме көшірілді"); }
    } catch { /* адам бас тартты */ }
  };
  return (
    <div className="page max-w-[1100px] pt-2 pb-16">
      <Link href="/duel" className="mb-4 inline-flex items-center gap-1.5 font-bold text-muted hover:text-ink"><ArrowLeft size={18} aria-hidden />Дуэль</Link>
      <h1 className="t-page">Досыңмен ойнау</h1>
      <p className="mt-3 max-w-[48ch] text-[17px] text-muted">Код жасап, досыңа жібер не досыңның кодын енгіз. Достармен ойын рейтингке есептелмейді, бірақ XP береді және «Достарым» рейтингіне қосады.</p>
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card className="rounded-hero p-6 sm:p-8">
          <span className="grid size-13 place-items-center rounded-[18px] bg-blue text-white"><UserPlus size={26} strokeWidth={2.2} /></span>
          <h2 className="face mt-5 text-[28px]">Код жасау</h2>
          {code ? <>
            <p className="mt-2 text-muted">Досың осы кодты енгізгенде ойын бірден басталады. Код 10 минут жарамды.</p>
            <p className="face tabular mt-5 rounded-[22px] bg-mist py-5 text-center text-[44px] tracking-[0.18em]" aria-label={`Код: ${code.split("").join(" ")}`}>{code}</p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button onClick={() => { void navigator.clipboard?.writeText(code).then(() => toast("Код көшірілді")); }}><Copy size={18} aria-hidden />Көшіру</Button>
              <Button variant="soft" onClick={() => void share()}><Share2 size={18} aria-hidden />Сілтемемен бөлісу</Button>
              <Button variant="ghost" onClick={() => void drop()}>Болдырмау</Button>
            </div>
            <p className="mt-5 flex items-center gap-2.5 font-bold text-muted"><span className="relative flex size-2.5"><span className="live-ping absolute inset-0 rounded-full bg-violet" /><span className="relative size-2.5 rounded-full bg-violet" /></span>Досыңды күтіп тұрмыз...</p>
          </> : <>
            <p className="mt-2 text-muted">Алты таңбалы код шығады. Оны досыңа кез келген мессенджермен жібер.</p>
            <Button size="lg" className="mt-6" disabled={busy} onClick={() => void make()}>Код жасау</Button>
          </>}
        </Card>
        <Card className="rounded-hero p-6 sm:p-8">
          <span className="grid size-13 place-items-center rounded-[18px] bg-orange text-white"><Swords size={26} strokeWidth={2.2} /></span>
          <h2 className="face mt-5 text-[28px]">Кодпен қосылу</h2>
          <p className="mt-2 text-muted">Досың жіберген кодты енгіз.</p>
          <form className="mt-6 flex flex-wrap gap-2.5" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
            <label htmlFor="duel-code" className="sr-only">Досыңның коды</label>
            <Input id="duel-code" value={join} onChange={(e) => setJoin(cleanCode(e.target.value))} placeholder="Мысалы: K7M2QX" autoComplete="off" inputMode="text" className="face tabular min-w-0 flex-1 text-center text-[24px] tracking-[0.16em] uppercase" />
            <Button size="lg" type="submit" disabled={busy || join.length !== 6}>Қосылу</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

/* ───────────── Бот ───────────── */

function ServerBot() {
  const nav = useNav();
  const [err, setErr] = useState<string | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    void api<{ matchId: string }>("/duel", { method: "POST", body: { action: "bot" } }).then((r) => { if (r.ok) nav.replace(`/duel/m/${r.data.matchId}`); else setErr(r.error); });
  }, [nav]);
  return <div className="grid min-h-dvh place-items-center bg-ink lit p-6 text-center">{err ? <div><p className="text-[18px] font-bold">{err}</p><ButtonLink href="/duel" className="mt-5" variant="play">Дуэль беті</ButtonLink></div> : <p className="face text-[30px]">Бүркіт-бот дайындалып жатыр...</p>}</div>;
}

function LocalBot() {
  const [seed, setSeed] = useState(() => Date.now());
  return <LocalRun key={seed} seed={seed} again={() => setSeed(Date.now())} />;
}

function LocalRun({ seed, again }: { seed: number; again: () => void }) {
  const c = useContent();
  const p = useProfile();
  const d = useLocalMatch(c, p.nick, seed);
  return <MatchView d={d} again={again} />;
}

function ServerMatch({ id }: { id: string }) {
  const d = useServerMatch(id);
  useEffect(() => () => { void refreshOverview(true); }, []);
  return <MatchView d={d} />;
}

/* ───────────── Матч: VS → сұрақтар → нәтиже ───────────── */

function MatchView({ d, again }: { d: Driver; again?: () => void }) {
  const v = d.view;
  const nav = useNav();
  const [quit, setQuit] = useState(false);
  useTick(!!v && v.status === "playing");
  if (!v) return <div className="grid min-h-dvh place-items-center bg-ink lit p-6 text-center">{d.error ? <div><WifiOff className="mx-auto mb-4" size={40} /><p className="text-[18px] font-bold">{d.error}</p><ButtonLink href="/duel" className="mt-5" variant="play">Дуэль беті</ButtonLink></div> : <p className="face text-[28px]">Матч жүктеліп жатыр...</p>}</div>;
  const now = d.now();
  const leave = () => { setQuit(false); if (v.kind === "bot" && d.local) nav.replace("/duel"); else d.leave(); };
  return (
    <>
      {v.status !== "playing" ? <Results v={v} d={d} again={again} />
        : v.phase === "vs" || now < v.startAt ? <Versus v={v} now={now} onQuit={() => setQuit(true)} />
        : <Game v={v} d={d} now={now} onQuit={() => setQuit(true)} />}
      {d.error && v.status === "playing" && <p role="status" className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-fit items-center gap-2 rounded-full bg-ink px-4 py-2 font-bold text-white shadow-lg"><WifiOff size={18} aria-hidden />{d.error}</p>}
      <Dialog open={quit} onOpenChange={setQuit} title="Ойыннан шығасың ба?" text={v.kind === "bot" ? "Жаттығу тоқтайды, рейтингке ештеңе әсер етпейді." : v.rated ? "Матч жеңіліс болып саналады: −15 RP. Қарсылас жеңеді." : "Матч жеңіліс болып саналады, қарсылас жеңеді."}>
        <div className="flex flex-wrap gap-2.5"><Button variant="danger" onClick={leave}>Иә, шығамын</Button><Button variant="outline" onClick={() => setQuit(false)}>Ойынға оралу</Button></div>
      </Dialog>
    </>
  );
}

function PlayerSide({ c, side, delay }: { c?: PlayerCard; side: "left" | "right"; delay: number }) {
  if (!c) return null;
  const l = leagueOf(c.rp);
  return (
    <motion.div initial={{ x: side === "left" ? "-120%" : "120%", opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 140, damping: 18, delay }}
      className={cn("relative w-full max-w-[340px] overflow-hidden rounded-hero p-6 text-center sm:p-7", side === "left" ? "bg-violet lit" : "bg-orange inked")}>
      <Orb className="-top-20 -right-20 size-[240px]" />
      <div className="relative">
        <Avatar nick={c.nick} bot={c.bot} tone={side === "left" ? "ink" : "violet"} className="mx-auto size-20 text-[34px] sm:size-24 sm:text-[40px]" />
        <p className="face mt-4 truncate text-[28px] leading-tight">{c.nick}</p>
        {c.bot ? <p className="mt-1 font-bold">Жаттығу боты · рейтингке әсер етпейді</p> : c.region && <p className="mt-1 font-medium">{c.region}</p>}
        {!c.bot && (
          <div className="mt-4 grid grid-cols-2 gap-2 text-left">
            <p className="col-span-2 flex items-center gap-2.5 rounded-[18px] bg-white/18 px-3 py-2"><LeagueBadge id={l.id} size={34} /><span><span className="block text-[13px] font-medium">Лига</span><span className="block font-bold">{l.name} · {fmtNum(c.rp)} RP</span></span></p>
            <p className="rounded-[18px] bg-white/18 px-3 py-2"><span className="block text-[13px] font-medium">Деңгей</span><span className="block font-bold">{c.level ?? "—"}</span></p>
            <p className="rounded-[18px] bg-white/18 px-3 py-2"><span className="block text-[13px] font-medium">Жеңіс</span><span className="block font-bold">{c.winRate === null ? "—" : `${c.winRate}%`}</span></p>
            <p className="col-span-2 rounded-[18px] bg-white/18 px-3 py-2"><span className="block text-[13px] font-medium">Тәжірибе</span><span className="block font-bold">{fmtNum(c.xp ?? 0)} XP</span></p>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function Versus({ v, now, onQuit }: { v: DuelView; now: number; onQuit: () => void }) {
  const left = Math.max(0, v.startAt - now);
  const n = Math.ceil(left / 1000);
  const last = useRef(0);
  useEffect(() => { if (n >= 1 && n <= 3 && last.current !== n) { last.current = n; play("tick"); } }, [n]);
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-ink lit">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgb(90_34_216/0.55)_0_49.6%,rgb(255_106_26/0.45)_50.4%_100%)]" />
      <header className="relative flex items-center justify-between px-4 pt-4 sm:px-8 sm:pt-6">
        <button type="button" onClick={onQuit} aria-label="Ойыннан шығу" className="grid size-11 place-items-center rounded-full bg-white/12 hover:bg-white/22"><X size={21} strokeWidth={2.4} /></button>
        <p className="rounded-full bg-white/12 px-4 py-1.5 text-[14.5px] font-bold">{v.kind === "bot" ? "Жаттығу матчы" : v.kind === "friend" ? "Доспен дуэль" : v.rated ? "Рейтингтік дуэль" : "Рейтингсіз дуэль"} · {v.count} сұрақ</p>
        <Mute />
      </header>
      <main className="relative mx-auto flex w-full max-w-[1000px] flex-1 flex-col items-center justify-center gap-6 px-4 py-8 md:flex-row md:gap-10">
        <PlayerSide c={v.cards?.[0]} side="left" delay={0.05} />
        <div className="flex flex-col items-center">
          <motion.span initial={{ scale: 3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.5 }} className="face text-[64px] leading-none text-sun drop-shadow-[0_6px_0_rgb(20_16_58/0.6)] sm:text-[88px]">VS</motion.span>
          <div className="mt-3 h-[84px]" aria-live="assertive">
            <AnimatePresence mode="popLayout">
              {n >= 1 && n <= 3 && <motion.span key={n} initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.3 }} className="face block text-[76px] leading-none">{n}</motion.span>}
            </AnimatePresence>
          </div>
        </div>
        <PlayerSide c={v.cards?.[1]} side="right" delay={0.25} />
      </main>
    </div>
  );
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function Game({ v, d, now, onQuit }: { v: DuelView; d: Driver; now: number; onQuit: () => void }) {
  const q = v.question;
  const total = v.seconds * 1000;
  const left = v.closeAt === null ? Math.max(0, v.openAt + total - now) : 0;
  const sec = Math.ceil(left / 1000);
  const r = v.reveal;
  const started = v.q === 0 && now - v.openAt < 1_000 && now >= v.openAt;
  const seen = useRef({ q: -1, reveal: -1, go: false });
  useEffect(() => {
    if (v.q === 0 && !seen.current.go && now >= v.openAt) { seen.current.go = true; play("go"); }
    if (r && seen.current.reveal !== v.q) { seen.current.reveal = v.q; if (r.mine !== null) play(r.mine === r.right ? "ok" : "bad"); }
  }, [v.q, r, now, v.openAt]);
  const timerTone = sec <= 5 && !r ? "text-coral" : "";
  return (
    <div className="flex min-h-dvh flex-col bg-mist paper">
      <header className="bg-ink lit">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between gap-3 px-4 pt-3 sm:px-6">
          <button type="button" onClick={onQuit} aria-label="Ойыннан шығу" className="grid size-10 place-items-center rounded-full bg-white/12 hover:bg-white/22"><X size={20} strokeWidth={2.4} /></button>
          <p className="tabular text-[15px] font-bold">{v.q + 1} / {v.count} сұрақ</p>
          <Mute className="size-10" />
        </div>
        <div className="mx-auto grid max-w-[1100px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 pt-3 pb-4 sm:px-6">
          <ScoreSide nick={v.me.nick} score={v.me.score} tone="ink" />
          <div className="relative grid size-[74px] place-items-center sm:size-[86px]">
            <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden><circle cx="50" cy="50" r="44" fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="9" /><circle cx="50" cy="50" r="44" fill="none" stroke={sec <= 5 ? "var(--color-coral)" : "var(--color-sun)"} strokeWidth="9" strokeLinecap="round" strokeDasharray={276.5} strokeDashoffset={276.5 * (1 - left / total)} style={{ transition: "stroke-dashoffset 0.1s linear" }} /></svg>
            <span className={cn("face tabular text-[30px] sm:text-[36px]", timerTone, sec <= 5 && !r && sec > 0 && "beat")} role="timer" aria-label={`${sec} секунд қалды`}>{r ? <Check size={30} strokeWidth={3} /> : sec}</span>
          </div>
          <ScoreSide nick={v.opp.nick} score={v.opp.score} bot={v.opp.bot} tone="orange" right offline={!v.opp.online} />
        </div>
        <div className="h-1.5 bg-white/15"><div className="h-full bg-sun transition-[width] duration-500" style={{ width: `${((v.q + (r ? 1 : 0)) / v.count) * 100}%` }} /></div>
      </header>
      <main className="mx-auto flex w-full max-w-[900px] flex-1 flex-col px-4 pt-6 pb-10 sm:px-6 sm:pt-9">
        <AnimatePresence>{started && <motion.p initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0, scale: 1.4 }} className="face pointer-events-none fixed inset-x-0 top-[38%] z-40 text-center text-[clamp(44px,9vw,96px)] text-orange drop-shadow-[0_6px_0_rgb(20_16_58/0.25)]">БАСТАЛДЫ!</motion.p>}</AnimatePresence>
        {q && (
          <motion.div key={q.n} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }}>
            <Card className="rounded-hero p-6 sm:p-8">
              <p className="text-[21px] leading-snug font-bold sm:text-[25px]">{q.q}</p>
              {!q.verified && <p className="mt-3 text-[13.5px] font-medium text-muted">Демо материал, мұғалімнің тексеруін күтеді</p>}
            </Card>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {q.options.map((o, i) => {
                const mine = (r ? r.mine : v.myChoice) === i;
                const right = r?.right === i;
                const theirs = r?.theirs === i;
                const locked = v.myChoice !== null || !!r || left <= 0;
                return (
                  <motion.button key={i} type="button" disabled={locked} onClick={() => { play("tap"); d.answer(q.n, i); }}
                    animate={r && right ? { scale: [1, 1.03, 1] } : r && mine && !right ? { x: [0, -6, 5, -3, 0] } : {}} transition={{ duration: 0.4 }}
                    className={cn("relative flex min-h-[84px] items-center gap-4 rounded-[24px] bg-white p-4 text-left text-[17.5px] leading-snug font-bold ring-2 ring-line transition-[box-shadow,background-color,transform] duration-200 sm:min-h-[96px] sm:text-[19px]",
                      !locked && "btn-3d hover:ring-violet",
                      mine && !r && "bg-soft ring-4 ring-violet",
                      r && right && "bg-ok-soft ring-4 ring-ok", r && mine && !right && "bg-bad-soft ring-4 ring-bad", r && !right && !mine && "opacity-60")}>
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-[14px] text-[16px] font-black", r && right ? "bg-ok text-white" : r && mine ? "bg-bad text-white" : mine ? "bg-violet text-white" : "bg-mist")}>{LETTERS[i]}</span>
                    <span className="flex-1">{o}</span>
                    {theirs && <span className="absolute -top-2.5 right-3 inline-flex items-center gap-1 rounded-full bg-orange px-2.5 py-0.5 text-[12.5px] font-black text-white">{v.opp.bot ? <Bot size={13} /> : null}Қарсылас</span>}
                    {mine && r && <span className="absolute -top-2.5 left-3 rounded-full bg-ink px-2.5 py-0.5 text-[12.5px] font-black text-white">Сен{r.myPoints ? ` +${r.myPoints}` : ""}</span>}
                  </motion.button>
                );
              })}
            </div>
            <p className="mt-5 min-h-7 text-center text-[16px] font-bold text-muted" aria-live="polite">
              {r ? (r.mine === null ? "Уақыт бітті: бұл сұраққа жауап бермедің" : r.mine === r.right ? `Дұрыс! +${r.myPoints} ұпай` : "Қате жауап")
                : v.myChoice !== null ? (v.oppAnswered ? "Қарсыласың жауап берді" : "Қарсыласыңның жауабын күтеміз...")
                : v.oppAnswered ? "Қарсыласың жауап берді" : !v.opp.online && !v.opp.bot ? "Қарсыластың байланысы үзілді. 15 секунд күтеміз..." : ""}
            </p>
            {r && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><Notice tone="soft" className="mt-2 text-[15.5px]"><b>Түсіндірме.</b> {r.explain}</Notice></motion.div>}
          </motion.div>
        )}
      </main>
    </div>
  );
}

function ScoreSide({ nick, score, tone, right, bot, offline }: { nick: string; score: number; tone: "ink" | "orange"; right?: boolean; bot?: boolean; offline?: boolean }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 sm:gap-3", right && "flex-row-reverse text-right")}>
      <Avatar nick={nick} bot={bot} tone={tone === "ink" ? "violet" : "orange"} className="size-11 text-[18px] ring-2 sm:size-13" />
      <div className="min-w-0">
        <p className="truncate text-[14px] font-bold sm:text-[16px]">{nick}{offline && <WifiOff size={14} className="ml-1 inline text-coral" aria-label="байланыс үзілді" />}</p>
        <motion.p key={score} initial={{ scale: 1.35 }} animate={{ scale: 1 }} className="face tabular text-[26px] leading-none sm:text-[32px]">{fmtNum(score)}</motion.p>
      </div>
    </div>
  );
}

/* ───────────── Нәтиже ───────────── */

function Results({ v, d, again }: { v: DuelView; d: Driver; again?: () => void }) {
  const nav = useNav();
  const p = useProfile();
  const res = v.result!;
  const [review, setReview] = useState(false);
  const outcome = res.voided ? "void" : res.result ?? "draw";
  const played = useRef(false);
  useEffect(() => { if (!played.current) { played.current = true; play(outcome === "win" ? "win" : outcome === "loss" ? "lose" : "tap"); } }, [outcome]);
  useEffect(() => { if (v.rematch?.state === "started" && v.rematch.matchId) nav.replace(`/duel/m/${v.rematch.matchId}`); }, [v.rematch, nav]);
  const title = { win: "Жеңіс құтты болсын!", loss: "Келесі жолы жеңіске жетесің!", draw: "Тең ойын!", void: "Матч есептелмеді" }[outcome];
  const mood = outcome === "win" ? "win" : outcome === "loss" ? "sad" : "book";
  const answered = res.review.filter((x) => x.myMs !== null);
  const avg = answered.length ? answered.reduce((s, x) => s + (x.myMs ?? 0), 0) / answered.length : null;
  const right = res.review.filter((x) => x.mine === x.right).length;
  const before = res.rpBefore, after = res.rpDelta === null ? null : before + res.rpDelta;
  const upLeague = after !== null && leagueOf(after).n > leagueOf(before).n;
  const lv = levelOf(p.xp);
  const fromPct = res.xp ? Math.max(0, lv.pct - (res.xp / Math.max(1, (lv.next?.from ?? p.xp) - lv.from)) * 100) : lv.pct;
  const [pct, setPct] = useState(fromPct);
  useEffect(() => { const t = setTimeout(() => setPct(lv.pct), 500); return () => clearTimeout(t); }, [lv.pct]);
  const place = res.placeAfter && res.placeBefore ? res.placeBefore - res.placeAfter : null;
  const reason = res.reason === "leave" ? (outcome === "win" ? "Қарсылас ойыннан шықты." : "Сен ойыннан шықтың.") : null;
  const rm = v.rematch;
  return (
    <div className="min-h-dvh bg-mist paper">
      {outcome === "win" && <Confetti />}
      <section className={cn("relative overflow-hidden px-4 pt-8 pb-10 text-center sm:pt-12", outcome === "win" ? "bg-violet lit" : outcome === "loss" ? "bg-ink lit" : "bg-blue lit")}>
        <Orb className="-top-24 -left-24 size-[420px]" />
        <div className="relative mx-auto max-w-[900px]">
          <p className="text-[15px] font-bold text-white/85">{v.kind === "bot" ? "Жаттығу матчы · рейтингке әсер етпейді" : v.kind === "friend" ? "Доспен дуэль · рейтингсіз" : v.rated ? "Рейтингтік дуэль" : "Рейтингке есептелмейді: бір желіден кірдіңдер не бүгін бір-біріңмен 3 рет ойнадыңдар"}</p>
          <motion.h1 initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 15 }} className="face mt-2 text-[clamp(34px,6vw,68px)] leading-none">{title}</motion.h1>
          {(reason || res.voided) && <p className="mt-3 font-bold">{res.voided ?? reason}</p>}
          <div className="mt-6 flex items-end justify-center gap-4 sm:gap-10">
            <div className="flex flex-col items-center gap-2"><Avatar nick={v.me.nick} className="size-16 text-[26px] ring-4 ring-white/50" tone="violet" /><span className="max-w-[8em] truncate font-bold">{v.me.nick}</span></div>
            <p className="face tabular pb-6 text-[clamp(44px,8vw,80px)] leading-none">{fmtNum(v.me.score)}<span className="mx-2 text-white/50 sm:mx-4">:</span>{fmtNum(v.opp.score)}</p>
            <div className="flex flex-col items-center gap-2"><Avatar nick={v.opp.nick} bot={v.opp.bot} className="size-16 text-[26px] ring-4 ring-white/50" tone="orange" /><span className="max-w-[8em] truncate font-bold">{v.opp.nick}</span></div>
          </div>
          <Eagle mood={mood} eager sizes="200px" className="mx-auto mt-2 h-[150px] w-auto sm:h-[180px]" />
        </div>
      </section>
      <main className="mx-auto -mt-6 max-w-[980px] px-4 pb-16">
        <div className="relative grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Fact label="Дұрыс жауап" value={`${right} / ${v.count}`} />
          <Fact label="Орташа жауап уақыты" value={avg === null ? "—" : fmtSec(avg)} />
          <Fact label="Тәжірибе" value={res.xp === null ? "..." : `+${res.xp} XP`} tone="text-violet" />
          <Fact label="Рейтинг" value={res.rpDelta === null ? "Әсер етпейді" : `${res.rpDelta > 0 ? "+" : ""}${res.rpDelta} RP`} tone={res.rpDelta && res.rpDelta > 0 ? "text-ok" : res.rpDelta && res.rpDelta < 0 ? "text-bad" : ""} />
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Card className="rounded-card p-5">
            <p className="tabular flex justify-between font-bold"><span>{lv.n}-деңгей · {lv.title}</span><span>{fmtNum(p.xp)} XP</span></p>
            <Progress value={pct} thick className="mt-3" label="Келесі деңгейге дейін" />
            {place !== null && <p className="mt-4 text-[17px] font-bold">{place > 0 ? <span className="text-ok">↑ {place} орын</span> : place < 0 ? <span className="text-bad">↓ {-place} орын</span> : "Апталық орның өзгермеді"}<span className="font-medium text-muted"> · апталық рейтингте {res.placeAfter}-орын</span></p>}
            {res.placeAfter && !res.placeBefore && <p className="mt-4 text-[17px] font-bold">Апталық рейтингке кірдің: {res.placeAfter}-орын</p>}
          </Card>
          {after !== null && (
            <Card className="relative overflow-hidden rounded-card p-5">
              {upLeague && <motion.p initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mb-2 font-black text-orange">Жаңа лига!</motion.p>}
              <div className="flex items-center gap-4">
                <motion.div initial={upLeague ? { scale: 0.3, rotate: -30 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 180, damping: 12, delay: 0.3 }}><LeagueBadge id={leagueOf(after).id} size={72} /></motion.div>
                <div><p className="face text-[24px]">{leagueOf(after).name} лигасы</p><p className="text-muted">{fmtNum(after)} RP{leagueOf(after).next ? ` · ${leagueOf(after).next!.name} лигасына дейін ${leagueOf(after).left}` : ""}</p></div>
              </div>
            </Card>
          )}
        </div>
        {rm?.from === "opp" && rm.state === "waiting" && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[24px] bg-sun px-5 py-4 inked">
            <RotateCcw size={22} aria-hidden /><p className="min-w-0 flex-1 font-bold">{v.opp.nick} қайта ойнауды ұсынды</p>
            <Button onClick={() => d.accept?.()}>Қабылдау</Button><Button variant="outline" onClick={() => d.decline?.()}>Бас тарту</Button>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2.5">
          {v.kind === "bot" ? <Button size="lg" variant="play" onClick={() => (again ? again() : nav.replace("/duel/bot"))}><RotateCcw size={20} aria-hidden />Қайта ойнау</Button>
            : <Button size="lg" variant="play" disabled={rm?.from === "me" && rm.state === "waiting"} onClick={() => d.rematch?.()}><RotateCcw size={20} aria-hidden />{rm?.from === "me" && rm.state === "waiting" ? "Ұсыныс жіберілді..." : rm?.from === "me" && rm.state === "declined" ? "Қарсылас бас тартты" : "Қайта ойнау"}</Button>}
          {SERVER && <Button size="lg" onClick={() => nav.replace("/duel/search")}><Search size={20} aria-hidden />Жаңа қарсылас</Button>}
          <Button size="lg" variant="outline" aria-expanded={review} onClick={() => setReview((x) => !x)}><ListChecks size={20} aria-hidden />Жауаптарды талдау</Button>
          <ButtonLink size="lg" variant="ghost" href="/app"><Home size={20} aria-hidden />Басты бет</ButtonLink>
        </div>
        <AnimatePresence>
          {review && (
            <motion.ol initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-5 grid gap-3 overflow-hidden">
              {res.review.map((x) => (
                <li key={x.n}><Card className="rounded-card p-5">
                  <p className="text-[13.5px] font-bold text-muted">{x.n + 1}-сұрақ{!x.verified && " · Демо материал, мұғалімнің тексеруін күтеді"}</p>
                  <p className="mt-1 text-[18px] font-bold">{x.q}</p>
                  <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {x.options.map((o, i) => <li key={i} className={cn("flex items-start gap-2 rounded-[14px] px-3 py-2 text-[15.5px]", i === x.right ? "bg-ok-soft font-bold text-ok" : i === x.mine ? "bg-bad-soft text-bad" : "bg-mist")}><span className="font-black">{LETTERS[i]}</span><span className="flex-1">{o}</span>{i === x.mine && <span className="text-[12px] font-black">СЕН</span>}{i === x.theirs && <span className="text-[12px] font-black text-orange">ҚАРСЫЛАС</span>}</li>)}
                  </ul>
                  <p className="mt-3 text-[15px] text-muted">{x.mine === null ? "Жауап берілмеді." : `Сенің ұпайың: ${x.myPoints}${x.myMs !== null ? ` · ${fmtSec(x.myMs)}` : ""}.`} {x.explain}</p>
                  {x.mine !== x.right && <AiExplain leave tone="soft" ask={{ question: x.q, right: x.options[x.right], picked: x.mine === null ? null : x.options[x.mine] }} className="mt-3" />}
                </Card></li>
              ))}
            </motion.ol>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

const Fact = ({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) => (
  <Card className="rounded-card p-4 text-center sm:p-5"><p className="text-[14px] font-medium text-muted">{label}</p><p className={cn("face tabular mt-1 text-[24px] leading-tight sm:text-[28px]", tone)}>{value}</p></Card>
);
