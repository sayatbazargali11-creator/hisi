"use client";
import { Award, BarChart3, Bell, BookOpen, CircleUser, Clapperboard, Flame, FolderOpen, Gamepad2, House, LayoutDashboard, LogOut, Medal, RotateCcw, Route, Settings, ShoppingBag, Sparkles, Swords, Trophy, Users, Zap } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { markAiNewsRead, useAiNew, useAiNewsUnread } from "@/lib/ai/news";
import { DAY, dateKey, dueQueue, indexOf, levelOf } from "@/lib/engine";
import { SERVER } from "@/lib/env";
import { useFocusRequested } from "@/lib/focus";
import { Link, usePath } from "@/lib/nav";
import { loginHref } from "@/lib/next";
import { useOnline } from "@/lib/online";
import { api, reloadContent, signOutRemote, useMovedAway, useRemoteStatus } from "@/lib/remote";
import { patchProfile, useContent, useNow, useProfile, useReady } from "@/lib/store";
import { nameOf } from "@/lib/progress";
import { isCards } from "@/lib/sections";
import { isMemberPath } from "@/lib/sections";
import { useLinks, useOpen } from "@/lib/use-sections";
import { setCourseState } from "@/lib/use-course";
import { cn, fmtDate, fmtNum } from "@/lib/utils";
import { CornerEagle } from "./corner-eagle";
import { ConsentPrompt, CourseLock } from "./course";
import { Logo } from "./logo";
import { TONE, type Tone } from "./look";
import { AppDaily } from "./reminder";
import { Button, ButtonLink } from "./ui/button";
import { Empty, PageSkeleton, Progress } from "./ui/primitives";
import { Toaster } from "./ui/toast";
import { useDismiss } from "./use-dismiss";

interface Item { href: string; label: string; icon: typeof House; tone: Tone }

/** Негізгі бөлімдер: компьютерде жоғарыда толық атымен, телефонда төменде қысқа атымен. Жабық бөлім (HiSi AI) екеуінде де көрінбейді. */
const MAIN = [
  { href: "/app", label: "Басты бет", short: "Басты", icon: House },
  { href: "/videos", label: "Менің курстарым", short: "Курстар", icon: Clapperboard },
  { href: "/ubt", label: "Материалдар", short: "Материалдар", icon: FolderOpen },
  { href: "/hisi-ai", label: "HiSi AI", short: "HiSi AI", icon: Sparkles },
  { href: "/play", label: "Ойындар", short: "Ойындар", icon: Gamepad2 },
];
/** Аватардың астындағы жеке бөлімдер. */
const MINE: Item[] = [
  { href: "/profile", label: "Менің профилім", icon: CircleUser, tone: "violet" },
  { href: "/profile#stats", label: "Статистика", icon: BarChart3, tone: "blue" },
  { href: "/achievements", label: "Жетістіктерім", icon: Award, tone: "coral" },
  { href: "/rating", label: "Рейтинг", icon: Trophy, tone: "sun" },
  { href: "/shop", label: "Магазин", icon: ShoppingBag, tone: "teal" },
  { href: "/profile?edit", label: "Баптаулар", icon: Settings, tone: "pale" },
];
/** Әкімші жеке-жеке қосып-өшіретін бөлімдер (lib/sections): өшірулісі мәзірде көрінбейді. */
const EXTRA: Item[] = [
  { href: "/journey", label: "Саяхат", icon: Route, tone: "teal" },
  { href: "/review", label: "Қайталау", icon: RotateCcw, tone: "sun" },
  { href: "/library", label: "Білім базасы", icon: BookOpen, tone: "blue" },
  { href: "/arena", label: "Арена: бір құрылғыда", icon: Users, tone: "teal" },
  { href: "/duel", label: "Дуэль", icon: Swords, tone: "orange" },
  { href: "/olympiad", label: "Олимпиада", icon: Medal, tone: "violet" },
];

const isOn = (path: string, href: string) => (href === "/app" ? path === "/app" : path === href || (href !== "/ubt" && path.startsWith(`${href}/`)) || (href === "/play" && (path.startsWith("/arena") || path.startsWith("/ubt/") || isCards(path))));

function useDue() {
  const c = useContent();
  const p = useProfile();
  const now = useNow();
  return useMemo(() => dueQueue(p.items, indexOf(c), now).length, [c, p.items, now]);
}

/** Күнделікті серия: XP жиналған қатар күндер (бүгін не кеше аяқталатын). */
function useStreak() {
  const p = useProfile();
  const now = useNow();
  return useMemo(() => {
    if (!now) return 0;
    let n = 0;
    // Бүгін әлі ойнамаса, серия кешеден саналады
    for (let i = (p.xpDays[dateKey(now)] ?? 0) > 0 ? 0 : 1; (p.xpDays[dateKey(now - i * DAY)] ?? 0) > 0; i++) n++;
    return n;
  }, [p.xpDays, now]);
}

const pop = { initial: { opacity: 0, y: -8, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6, scale: 0.98 }, transition: { duration: 0.2 } };

interface Note { id: string; title: string; text: string; href: string; fresh: boolean }

/** Хабарламалар: сервердегі хабар, жетістік және ашық бөлімдердің еске салулары. */
function Notifications() {
  const c = useContent();
  const p = useProfile();
  const now = useNow();
  const due = useDue();
  const { sections } = useLinks();
  const [open, setOpen] = useState(false);
  const [server, setServer] = useState<Note[]>([]);
  const aiNew = useAiNew() && sections.ai;
  const aiUnread = useAiNewsUnread();
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    // Жабық бөлімнің шақыруларын сервердің өзі жібермейді
    const load = async () => { const r = await api<{ list: { id: number; title: string; text: string; href: string; fresh: boolean }[] }>("/notifications"); if (live && r.ok) setServer(r.data.list.map((x) => ({ ...x, id: `n${x.id}` }))); };
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 90_000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const list = useMemo(() => {
    const out: Note[] = server.slice(0, 6);
    if (!now) return out;
    if (aiNew && SERVER) out.unshift({ id: "ai-new", title: "Жаңа: HiSi AI", text: "Тарихтан сұрақ қой: жауап оқулықтан алынады, кітаптың беті көрсетіледі.", href: "/hisi-ai", fresh: aiUnread });
    if (due && sections.review) out.push({ id: "due", title: `${due} тапсырма қайталауға дайын`, text: "Есте сақтаудың ең қолайлы уақыты келді.", href: "/review", fresh: false });
    Object.entries(p.achievements).sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([id, at]) => {
      const a = c.achievements.find((x) => x.id === id);
      if (a) out.push({ id, title: `Жетістік: ${a.title}`, text: fmtDate(at), href: "/achievements", fresh: at > p.readUpTo });
    });
    return out;
  }, [c, p, now, due, server, aiNew, aiUnread, sections.review]);
  const dot = list.some((x) => x.fresh);
  const toggle = () => {
    if (!open && dot) {
      patchProfile((x) => ({ ...x, readUpTo: Date.now() }));
      if (aiNew) markAiNewsRead();
      if (server.some((x) => x.fresh)) { void api("/notifications", { method: "POST" }); setServer((l) => l.map((x) => ({ ...x, fresh: false }))); }
    }
    setOpen((x) => !x);
  };
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label={dot ? "Хабарламалар, жаңасы бар" : "Хабарламалар"} aria-expanded={open} onClick={toggle} className="relative grid size-11 place-items-center rounded-full bg-mist transition-colors hover:bg-soft">
        <Bell size={20} strokeWidth={2.2} />
        {dot && <span className="absolute top-2 right-2 size-3 rounded-full bg-coral ring-2 ring-white" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div {...pop} className="paper absolute top-[calc(100%+10px)] right-0 z-50 max-h-[calc(100dvh-160px)] w-[min(360px,calc(100vw-28px))] origin-top-right overflow-y-auto rounded-card bg-white p-2.5 shadow-window max-sm:-right-[52px]">
            {list.length === 0 && <p className="px-4 py-6 text-center text-muted">Жаңа хабарлама жоқ.</p>}
            {list.map((x) => (
              <Link key={x.id} href={x.href} onClick={() => setOpen(false)} className="block rounded-[20px] px-4 py-3 transition-colors hover:bg-mist">
                <p className="leading-snug font-bold">{x.fresh && <span className="mr-2 inline-block size-2 rounded-full bg-coral align-middle" />}{x.title}</p>
                <p className="mt-0.5 text-[15px] text-muted">{x.text}</p>
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const MenuLink = ({ href, label, icon: Icon, tone, close, badge }: Item & { close: () => void; badge?: number }) => (
  <Link href={href} onClick={close} className="flex min-h-[48px] items-center gap-3 rounded-[16px] px-2.5 font-bold transition-colors hover:bg-mist"><span className={cn("grid size-9 shrink-0 place-items-center rounded-[12px]", TONE[tone])}><Icon size={19} strokeWidth={2.2} aria-hidden /></span><span className="flex-1">{label}</span>{!!badge && <span className="tabular grid h-6 min-w-6 place-items-center rounded-full bg-sun px-1.5 text-[13px]">{badge}</span>}</Link>
);

/** Оң жақ жоғарыдағы аватар (телефонда да): профиль, статистика, рейтинг, дүкен, баптаулар және шығу. */
function Me({ path }: { path: string }) {
  const p = useProfile();
  const due = useDue();
  const { shown } = useLinks();
  const lv = levelOf(p.xp);
  const [open, setOpen] = useState(false);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const close = () => setOpen(false);
  const extra = shown(EXTRA);
  const on = MINE.some((x) => isOn(path, x.href.split(/[?#]/)[0]));
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label={`Профиль: ${nameOf(p)}`} aria-expanded={open} onClick={() => setOpen((x) => !x)} className={cn("grid size-11 place-items-center rounded-full text-[17px] font-bold text-white transition-colors hover:bg-violet", on ? "bg-violet" : "bg-ink")}>{nameOf(p).slice(0, 1).toUpperCase()}</button>
      <AnimatePresence>
        {open && (
          <motion.div {...pop} className="paper absolute top-[calc(100%+10px)] right-0 z-50 max-h-[calc(100dvh-160px)] w-[min(300px,calc(100vw-28px))] origin-top-right overflow-y-auto rounded-card bg-white p-2.5 shadow-window lg:max-h-[calc(100dvh-100px)]">
            <div className="mb-1.5 rounded-[18px] bg-mist px-3.5 py-3"><p className="truncate text-[17px] font-bold">{nameOf(p)}</p><p className="tabular text-[14.5px] text-muted">{lv.n}-деңгей · {lv.title} · {fmtNum(p.xp)} XP</p><Progress value={lv.pct} className="mt-2" label="Келесі деңгейге дейін" /></div>
            {MINE.map((x) => <MenuLink key={x.href} {...x} close={close} />)}
            {extra.length > 0 && <p className="px-3 pt-3 pb-1 text-[14px] font-bold text-muted">Басқа бөлімдер</p>}
            {extra.map((x) => <MenuLink key={x.href} {...x} close={close} badge={x.href === "/review" ? due : undefined} />)}
            {p.role !== "student" && <><div className="my-1.5 border-t border-line" /><MenuLink href="/admin" label="Басқару панелі" icon={LayoutDashboard} tone="ink" close={close} /></>}
            {SERVER && <><div className="my-1.5 border-t border-line" /><button type="button" onClick={() => { close(); void signOutRemote(); }} className="flex min-h-[48px] w-full items-center gap-3 rounded-[16px] px-2.5 font-bold text-bad transition-colors hover:bg-bad-soft"><span className="grid size-9 place-items-center rounded-[12px] bg-bad-soft"><LogOut size={19} strokeWidth={2.2} aria-hidden /></span>Шығу</button></>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function OnlineDot() {
  const n = useOnline();
  if (n === null) return null;
  return <span title="Қазір сайтта отырғандар" className="tabular flex h-9 items-center gap-2 rounded-full bg-[#e5f8ec] px-3 text-[14px] font-bold text-[#0d7a3c] max-2xl:hidden"><span aria-hidden className="relative flex size-2.5"><span className="live-ping absolute inset-0 rounded-full bg-[#1fbf62]" /><span className="relative size-2.5 rounded-full bg-[#1fbf62]" /></span>{fmtNum(n)}<span className="sr-only"> адам онлайн</span></span>;
}

function Chips() {
  const p = useProfile();
  const streak = useStreak();
  const lv = levelOf(p.xp);
  return (
    <div className="flex items-center gap-1.5 lg:max-xl:hidden">
      <Link href="/profile#stats" aria-label={`${lv.n}-деңгей, ${p.xp} XP`} className="tabular flex h-11 items-center gap-1.5 rounded-full bg-soft px-3 text-[14px] font-bold text-brand-dark transition-colors hover:bg-[#dcd0fb]"><Zap size={16} strokeWidth={2.5} aria-hidden fill="currentColor" />{fmtNum(p.xp)}<span className="max-sm:hidden"> XP</span></Link>
      <span title="Күнделікті серия: XP жиналған қатар күндер" aria-label={`Күнделікті серия: ${streak} күн`} className={cn("tabular flex h-11 items-center gap-1 rounded-full px-3 text-[14px] font-bold max-[359px]:hidden", streak ? "bg-[#fff0e6] text-[#c2410c]" : "bg-mist text-muted")}><Flame size={16} strokeWidth={2.5} aria-hidden fill={streak ? "currentColor" : "none"} />{streak}</span>
    </div>
  );
}

function Header({ path }: { path: string }) {
  const [compact, setCompact] = useState(false);
  const aiNew = useAiNew();
  const { shown } = useLinks();
  useEffect(() => {
    const f = () => setCompact(window.scrollY > 24);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header className={cn("paper sticky top-0 z-30 border-b bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-shadow duration-300", compact ? "border-line shadow-[0_8px_24px_-18px_rgb(20_16_58/0.45)]" : "border-line/70")}>
      <div className={cn("mx-auto flex max-w-[1440px] items-center gap-3 px-[clamp(14px,2vw,24px)] transition-[height] duration-300 ease-out-soft lg:gap-4", compact ? "h-[60px]" : "h-[68px] lg:h-[78px]")}>
        <Link href="/app" aria-label="HiSi, басты бет" className="shrink-0 py-2"><Logo className={cn("transition-[width] duration-300", compact ? "w-[63px] lg:w-[73px]" : "w-[67px] lg:w-[84px]")} /></Link>
        <nav aria-label="Негізгі мәзір" className="flex flex-1 items-center max-lg:hidden xl:ml-3">
          {shown(MAIN).map(({ href, label }) => {
            const on = isOn(path, href);
            return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("relative flex h-11 items-center px-2.5 text-[15px] font-bold whitespace-nowrap transition-colors xl:px-3.5 xl:text-[16px]", on ? "text-violet" : "text-ink/80 hover:text-ink")}>
                {on && <motion.span layoutId="nav-active" aria-hidden className="absolute inset-0 rounded-full bg-soft" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative">{label}</span>
                {href === "/hisi-ai" && aiNew && <span className="relative ml-1.5 rounded-full bg-sun px-1.5 py-px text-[11px] leading-[1.35] font-black text-ink">Жаңа</span>}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 max-lg:ml-auto">
          <OnlineDot />
          <Chips />
          <Notifications />
          <Me path={path} />
        </div>
      </div>
    </header>
  );
}

/** Телефондағы төменгі мәзір: негізгі бөлімдер үнемі көрініп тұрады, профиль жоғарғы оң жақта. */
function TabBar({ path }: { path: string }) {
  const { shown } = useLinks();
  const list = shown(MAIN);
  return (
    <nav aria-label="Мобильді мәзір" className="paper fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
      <div className="mx-auto grid max-w-[620px] px-1" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
        {list.map(({ href, short, label, icon: Icon }) => {
          const on = isOn(path, href);
          return (
            <Link key={href} href={href} aria-label={label} aria-current={on ? "page" : undefined} className={cn("relative flex h-[64px] flex-col items-center justify-center gap-1 text-[12px] font-bold tracking-[-0.01em] whitespace-nowrap transition-colors min-[380px]:text-[13px]", on ? "text-violet" : "text-muted")}>
              {on && <motion.span layoutId="tab-active" aria-hidden className="absolute top-0 h-1 w-8 rounded-b-full bg-violet" />}
              <Icon size={23} strokeWidth={2.2} aria-hidden />{short}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function Motion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}<Toaster /></MotionConfig>;
}

/** Бұрыштағы бүркіт тек жеке беттерде тұрады: оқу беттері мен «Ойындарда» батырмалар мен сынақ карточкасын жаппасын. */
const BUDDY = /^\/(profile|rating|shop|achievements|journey|library)(\/|$)/;

/** Оқу платформасының қаңқасы: жоғарғы мәзір, телефондағы төменгі қойындылар. */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePath();
  const ready = useReady();
  const remote = useRemoteStatus();
  const moved = useMovedAway();
  const { isOff } = useLinks();
  // Ойын мен сынақ кезінде экран тапсырмаға ғана арналады
  const asked = useFocusRequested();
  // Уақытша жабық бөлім (lib/sections): беті де ашылмайды, ескі сілтемемен кірген адам не болғанын көреді
  const off = isOff(path);
  // Менеджер рұқсат бермеген оқушыға ойын беттерінің орнында курсқа шақыратын блок тұрады (видеосабақ беттері құлыпты өздері көрсетеді)
  const open = useOpen();
  const shut = !open && !off && isMemberPath(path);
  const focus = (asked || /^\/(play\/[^/]+|lesson|ubt|review)\/[^/]+/.test(path) || /^\/duel\/(search|bot|m|cards|c)(\/|$)/.test(path)) && !off && !shut;
  // HiSi AI экран биіктігіне сыяды: компьютерде сайттың хидері, телефонда төменгі батырмалар орнында қалады
  const ai = /^\/hisi-ai(\/|$)/.test(path) && !off;
  const live = ready && remote === "ready";
  // Telegram-нан қайтып келгенде рұқсат қайта сұралады: менеджер ашқан болса, бетті жаңартпай-ақ бәрі ашылады. Сынақ кезінде тексерілмейді
  const wait = live && !open && !focus;
  useEffect(() => {
    if (!wait) return;
    let at = Date.now();
    const again = () => {
      if (document.visibilityState !== "visible" || Date.now() - at < 5000) return;
      at = Date.now();
      void reloadContent();
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => { document.removeEventListener("visibilitychange", again); window.removeEventListener("focus", again); };
  }, [wait]);
  // Рұқсат ашылса да, жабылса да, курсқа шақыру қайта сұралады: Telegram батырмасы жабық оқушыға, WhatsApp батырмасы ашық оқушыға шығады
  useEffect(() => { setCourseState(null); }, [open]);
  if (remote === "guest" || remote === "error")
    return (
      <div className="page grid min-h-dvh content-center gap-6 py-10">
        <Link href="/" aria-label="HiSi, ашық бетке" className="justify-self-center"><Logo /></Link>
        {moved
          ? <Empty mood="book" title="Аккаунтыңа басқа құрылғыдан кірді" text="Бір аккаунт бір құрылғыда ғана ашық тұрады. Нәтижелерің сақталып тұр. Осы құрылғыдан кірсең, басқасындағы кіру жабылады. Кірген сен болмасаң, кіру бетіндегі «Құпиясөзді ұмыттым» арқылы құпиясөзіңді ауыстыр." action={<><ButtonLink href={loginHref(path)} size="lg">Осы құрылғыдан кіру</ButtonLink><ButtonLink href="/" size="lg" variant="outline">Басты бет</ButtonLink></>} />
          : remote === "guest"
          ? <Empty mood="book" title="Алдымен аккаунтыңа кір" text="Сабақты толық көріп, нәтижеңді сақтау үшін кіру керек. Аккаунтың болмаса, бір минутта тіркелесің: сен таңдаған бет сосын өзі ашылады." action={<><ButtonLink href={loginHref(path)} size="lg">Кіру не тіркелу</ButtonLink><ButtonLink href="/" size="lg" variant="outline">Басты бет</ButtonLink></>} />
          : <Empty title="Сервермен байланыс жоқ" text="Интернетті тексер де, бетті жаңарт. Сақталған прогресс жоғалмайды." action={<Button size="lg" onClick={() => location.reload()}>Бетті жаңарту</Button>} />}
      </div>
    );
  const buddy = live && !focus && !ai && BUDDY.test(path) && !off && open;
  return (
    <div className={cn("flex flex-col", ai ? "h-dvh overflow-hidden max-lg:pt-[env(safe-area-inset-top)] max-lg:pb-[calc(64px+env(safe-area-inset-bottom))]" : "min-h-dvh")}>
      {!focus && (ai ? <div className="shrink-0 max-lg:hidden"><Header path={path} /></div> : <Header path={path} />)}
      <main className={cn("flex-1", ai && "min-h-0", !focus && !ai && (buddy ? "pt-4 max-lg:pb-[calc(230px+env(safe-area-inset-bottom))] lg:pt-6 lg:pb-56" : "pt-4 max-lg:pb-[calc(96px+env(safe-area-inset-bottom))] lg:pt-6 lg:pb-20"))}>
        {!ready || remote === "loading" ? <PageSkeleton /> : off ? (
          <div className="page py-10"><Empty mood="yawn" title="Бұл бөлім уақытша жабық" text="Нәтижелерің сақталып тұр." action={<><ButtonLink href="/app" size="lg">Басты бетке</ButtonLink><ButtonLink href="/play" size="lg" variant="outline">Ойындарға</ButtonLink></>} /></div>
        ) : (
          <motion.div key={open ? path : `${path}#`} className={ai ? "h-full" : undefined} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>{shut ? <div className="page pt-1 pb-12 lg:pt-2"><CourseLock from="game" title={/^\/(play|duel|arena)/.test(path) ? "Ойындар" : "Сабақтар"} /></div> : children}</motion.div>
        )}
      </main>
      {!focus && <TabBar path={path} />}
      {buddy && <CornerEagle />}
      {live && <AppDaily />}
      {live && !focus && <ConsentPrompt />}
    </div>
  );
}
