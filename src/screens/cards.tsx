"use client";
import { ArrowLeft, Bot, Check, Home, Layers, ListChecks, MessagesSquare, PenLine, RotateCcw, Search, ThumbsDown, ThumbsUp, Timer, User, WifiOff, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Eagle } from "@/components/eagle";
import { Confetti, Mute } from "@/components/game-bits";
import { KzMap } from "@/components/kz-map";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { CARD_HINT_MS, CARD_XP, type CardBoard, type CardCell, type CardSeat, type CardView, FIELDS, GATHER_MS, MAX_LEN, POINTS, ROOM_MAX, SHOW_MS, checkAnswer, cleanText } from "@/lib/cards";
import { type RoomDriver, useLocalRoom, useRoomSearch, useServerRoom } from "@/lib/cards-client";
import { play, refreshOverview } from "@/lib/duel-client";
import { SERVER } from "@/lib/env";
import { emote } from "@/lib/mascot";
import { asset, useNav } from "@/lib/nav";
import { useOnline } from "@/lib/online";
import { api } from "@/lib/remote";
import { useProfile } from "@/lib/store";
import { cn, fmtNum } from "@/lib/utils";

/* ───────────── Маршрут ───────────── */

/** /duel/cards: сайтта бөлме іздейді, демода бірден Бүркіт-ботпен жаттығу ашады. */
export function CardsSearch() { return SERVER ? <SearchRoom /> : <LocalRoom />; }
/** /duel/cards/bot: Бүркіт-ботпен жаттығу. */
export function CardsBot() { return SERVER ? <ServerBot /> : <LocalRoom />; }
/** /duel/c/<id>: сайттағы бөлме. */
export function CardsRoom({ id }: { id: string }) { return <ServerRoom key={id} id={id} />; }

/* ───────────── Ортақ бөлшектер ───────────── */

const SEAT = ["bg-violet", "bg-orange", "bg-teal", "bg-blue", "bg-coral"];
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/** Ойыншының белгісі: бүркеншік аттың бірінші әрпі, әр орынның өз түсі. Бот әрдайым бот болып көрінеді. */
function Face({ s, className }: { s: Pick<CardSeat, "nick" | "bot" | "seat">; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-full text-[17px] font-black text-white ring-[3px] ring-white/80", s.bot ? "bg-gold text-ink" : SEAT[s.seat % SEAT.length], className)}>
      {s.bot ? <Bot className="size-[54%]" strokeWidth={2.2} /> : s.nick.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Экранды жиі жаңартады: рендер кезінде уақыт жылжиды. */
function useTick(on: boolean, ms = 200) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [on, ms]);
}
function useClock(on: boolean, ms = 250) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => { if (!on) return; const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [on, ms]);
  return now;
}

/** Карточканың сырты: HiSi белгісі, күлгін фон, ақ жиек. */
function CardBack({ className }: { className?: string }) {
  return (
    <div className={cn("relative grid place-items-center overflow-hidden rounded-[30px] bg-violet ring-[5px] ring-white", className)} style={{ backgroundImage: "repeating-linear-gradient(45deg, rgb(255 255 255 / 0.09) 0 14px, transparent 14px 28px), radial-gradient(circle at 50% 40%, #8a5cff, #5a22d8 60%, #3a128f)" }}>
      <span className="absolute inset-3 rounded-[22px] border-2 border-dashed border-white/35" />
      <span className="grid size-[44%] place-items-center rounded-[26%] bg-white shadow-[0_14px_30px_-12px_rgb(20_16_58/0.7)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset("/brand/mark-512.png")} alt="" draggable={false} className="size-[78%] select-none" />
      </span>
      <span className="face absolute bottom-[9%] text-[13px] tracking-[0.22em] text-white/90">HiSi</span>
      <span className="absolute top-[8%] left-[10%] face text-[22px] text-sun">?</span>
      <span className="absolute right-[10%] bottom-[18%] face rotate-180 text-[22px] text-sun">?</span>
    </div>
  );
}

function Ring({ left, total, size = 54 }: { left: number; total: number; size?: number }) {
  const sec = Math.ceil(left / 1000);
  const hot = sec <= 10;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="timer" aria-label={`${sec} секунд қалды`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="10" />
        <circle cx="50" cy="50" r="42" fill="none" stroke={hot ? "var(--color-coral)" : "var(--color-sun)"} strokeWidth="10" strokeLinecap="round" strokeDasharray={263.9} strokeDashoffset={263.9 * (1 - Math.min(1, left / Math.max(1, total)))} style={{ transition: "stroke-dashoffset 0.2s linear" }} />
      </svg>
      <span className={cn("face tabular text-[19px]", hot && "text-coral", hot && sec > 0 && "beat")}>{sec}</span>
    </span>
  );
}

const Glow = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0">
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgb(90_34_216/0.6),transparent_58%)]" />
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_88%_92%,rgb(255_106_26/0.22),transparent_42%)]" />
  </div>
);

/* ───────────── Бөлме іздеу ───────────── */

const HOW: { icon: typeof Layers; title: string; text: string }[] = [
  { icon: Layers, title: "Карточка", text: "Әріп пен бес санат: батыр, қала, киім…" },
  { icon: PenLine, title: "Жаз", text: "Уақыт біткенше әр санатқа бір сөз" },
  { icon: MessagesSquare, title: "Талқыла", text: "Бір-біріңнің жауабына «Дұрыс» не «Жоқ» де" },
];

function SearchRoom() {
  const nav = useNav();
  const p = useProfile();
  const online = useOnline();
  const [st, cancel] = useRoomSearch(true);
  const [start] = useState(() => Date.now());
  const [snooze, setSnooze] = useState(0);
  const [bot, setBot] = useState(false);
  const now = useClock(st.phase === "search");
  const waited = st.phase === "search" ? Math.max(0, now - start) : 0;
  const found = st.phase === "search" ? st.found : st.phase === "found" ? ROOM_MAX : 1;
  // Сервердің уақытымен: ең ұзақ күткен адам 15 секунд күткенде бөлме ашылады
  const gather = st.phase === "search" && st.found >= 2 ? Math.max(0, GATHER_MS - (now - start + (st.since - st.oldest))) : null;
  const hint = st.phase === "search" && st.found < 2 && waited - snooze >= CARD_HINT_MS;
  useEffect(() => {
    if (st.phase !== "found") return;
    const t = setTimeout(() => nav.replace(`/duel/c/${st.roomId}`), 900);
    return () => clearTimeout(t);
  }, [st, nav]);
  const stop = async () => { await cancel(); nav.replace("/play"); };
  const training = async () => {
    setBot(true);
    await cancel();
    const r = await api<{ roomId: string }>("/cards", { method: "POST", body: { action: "bot" } });
    if (r.ok) nav.replace(`/duel/c/${r.data.roomId}`); else { setBot(false); toast(r.error); }
  };
  const ok = st.phase === "found";
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-ink lit">
      <Glow />
      <header className="relative flex items-center justify-between gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
        <button type="button" onClick={() => void stop()} className="inline-flex h-11 items-center gap-2 rounded-full bg-white/12 px-4 font-bold transition-colors hover:bg-white/22"><ArrowLeft size={19} strokeWidth={2.4} aria-hidden />Артқа</button>
        <p className="rounded-full bg-white/12 px-4 py-1.5 text-[14.5px] font-bold max-sm:hidden">Тарих карточкасы · 2–{ROOM_MAX} ойыншы</p>
        <Mute />
      </header>
      <main className={cn("relative mx-auto flex w-full max-w-[980px] flex-1 flex-col items-center px-4 pt-4 text-center sm:pt-6", hint ? "pb-[250px]" : "pb-10")}>
        <AnimatePresence mode="wait">
          <motion.div key={ok ? "f" : st.phase} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
            <h1 className="face text-[clamp(32px,5vw,58px)] leading-none" aria-live="polite">{ok ? "Бөлме дайын!" : st.phase === "error" ? "Іздеу тоқтады" : "Бөлме жиналуда..."}</h1>
            <p className="mx-auto mt-3 max-w-[34em] text-[17px] text-white/85">{st.phase === "error" ? st.error : ok ? "Карточка таратылып жатыр..." : "Қазақстан бойынша 2–5 ойыншы жиналады"}</p>
          </motion.div>
        </AnimatePresence>
        <div className="relative mt-4 w-full max-w-[640px]"><KzMap found={ok} /></div>
        <ul className="mt-1 flex items-start justify-center gap-2.5 sm:gap-4" aria-label={`Табылды: ${found} / ${ROOM_MAX}`}>
          {Array.from({ length: ROOM_MAX }, (_, i) => {
            const here = i < found;
            return (
              <li key={i} className="flex w-[62px] flex-col items-center gap-1.5 sm:w-[78px]">
                <AnimatePresence mode="popLayout">
                  {i === 0 ? <Face s={{ nick: p.nick, bot: false, seat: 0 }} className="size-14 text-[24px] sm:size-16 sm:text-[28px]" />
                    : here ? <motion.span key="in" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 16 }} className={cn("grid size-14 place-items-center rounded-full text-white ring-[3px] ring-white/80 sm:size-16", SEAT[i])}><User size={26} strokeWidth={2.4} aria-hidden /></motion.span>
                    : <motion.span key="wait" className="relative grid size-14 place-items-center rounded-full border-2 border-dashed border-white/40 text-white/60 sm:size-16"><span aria-hidden className="pulse-ring absolute inset-0 rounded-full ring-2 ring-sun/70" style={{ animationDelay: `${i * 0.3}s` }} />?</motion.span>}
                </AnimatePresence>
                <span className="max-w-full truncate text-[13px] font-bold text-white/85">{i === 0 ? "Сен" : here ? "Табылды" : "Күтеміз"}</span>
              </li>
            );
          })}
        </ul>
        {st.phase === "search" && <p className="tabular mt-4 text-[16px] font-bold text-white/85">Табылды: {found}/{ROOM_MAX} · Күту: {mmss(waited)}{(st.online ?? online) !== null && <> · Қазір онлайн: {st.online ?? online}</>}</p>}
        <AnimatePresence>
          {gather !== null && !ok && (
            <motion.p initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="mt-3 inline-flex items-center gap-2 rounded-full bg-sun px-4 py-2 font-black text-ink" aria-live="polite">
              <Timer size={18} strokeWidth={2.6} aria-hidden />{gather > 400 ? `Ойын ${Math.ceil(gather / 1000)} секундтан соң басталады` : "Бөлме ашылып жатыр..."}
            </motion.p>
          )}
        </AnimatePresence>
        <ol className="mt-7 grid w-full max-w-[760px] gap-2.5 text-left sm:grid-cols-3">
          {HOW.map((x, i) => (
            <li key={x.title} className="flex items-start gap-3 rounded-[22px] bg-white/10 p-3.5 ring-1 ring-white/15">
              <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-white text-violet"><x.icon size={21} strokeWidth={2.4} aria-hidden /></span>
              <span><span className="block font-black">{i + 1}. {x.title}</span><span className="block text-[14.5px] leading-snug text-white/80">{x.text}</span></span>
            </li>
          ))}
        </ol>
        <AnimatePresence>
          {hint && (
            <motion.div role="status" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="paper fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 mx-auto max-w-[520px] rounded-card bg-white p-5 text-left text-ink shadow-window">
              <p className="text-[18px] font-bold">Әзірге ешкім табылмады</p>
              <p className="mt-1 text-muted">Іздеуді жалғастыра аласың не «Бүркіт-ботпен» жаттыға аласың. Ботпен ойында XP тек боттың сөздігіндегі жауаптарға беріледі.</p>
              <div className="mt-4 flex flex-wrap gap-2.5"><Button onClick={() => setSnooze(waited)}><Search size={18} aria-hidden />Іздеуді жалғастыру</Button><Button variant="play" disabled={bot} onClick={() => void training()}><Bot size={18} aria-hidden />Бүркіт-ботпен жаттығу</Button></div>
            </motion.div>
          )}
        </AnimatePresence>
        {!ok && <Button variant="outline" size="lg" className="mt-7 bg-transparent text-white ring-white/40 hover:ring-white" onClick={() => void stop()}><X size={20} aria-hidden />Іздеуді тоқтату</Button>}
      </main>
    </div>
  );
}

function ServerBot() {
  const nav = useNav();
  const [error, setError] = useState<string | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    void api<{ roomId: string }>("/cards", { method: "POST", body: { action: "bot" } }).then((r) => (r.ok ? nav.replace(`/duel/c/${r.data.roomId}`) : setError(r.error)));
  }, [nav]);
  return <div className="grid min-h-dvh place-items-center bg-ink lit p-6 text-center">{error ? <div><p className="text-[18px] font-bold">{error}</p><ButtonLink href="/play" className="mt-5" variant="play">Ойын беті</ButtonLink></div> : <p className="face text-[28px]">Карточка дайындалып жатыр...</p>}</div>;
}

function LocalRoom() {
  const [seed, setSeed] = useState(() => Date.now());
  return <LocalRun key={seed} seed={seed} again={() => setSeed(Date.now())} />;
}
function LocalRun({ seed, again }: { seed: number; again: () => void }) {
  const p = useProfile();
  const d = useLocalRoom(p.nick, seed);
  return <RoomView d={d} again={again} />;
}
function ServerRoom({ id }: { id: string }) {
  const d = useServerRoom(id);
  useEffect(() => () => { void refreshOverview(true); }, []);
  return <RoomView d={d} />;
}

/* ───────────── Бөлме: таныстыру → жазу → талқылау → нәтиже ───────────── */

function RoomView({ d, again }: { d: RoomDriver; again?: () => void }) {
  const v = d.view;
  const nav = useNav();
  const [quit, setQuit] = useState(false);
  useTick(!!v && v.status === "playing");
  if (!v) return <div className="grid min-h-dvh place-items-center bg-ink lit p-6 text-center">{d.error ? <div><WifiOff className="mx-auto mb-4" size={40} /><p className="text-[18px] font-bold">{d.error}</p><ButtonLink href="/play" className="mt-5" variant="play">Ойын беті</ButtonLink></div> : <p className="face text-[28px]">Бөлме жүктеліп жатыр...</p>}</div>;
  const now = d.now();
  const leave = () => { setQuit(false); if (d.local) nav.replace("/play"); else d.leave(); };
  return (
    <>
      {v.status !== "playing" ? <Final v={v} again={again} />
        : v.stage === "intro" ? <Intro v={v} now={now} onQuit={() => setQuit(true)} />
        : <Table v={v} d={d} now={now} onQuit={() => setQuit(true)} />}
      {d.error && v.status === "playing" && <p role="status" className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-fit items-center gap-2 rounded-full bg-ink px-4 py-2 font-bold text-white shadow-lg"><WifiOff size={18} aria-hidden />{d.error}</p>}
      <Dialog open={quit} onOpenChange={setQuit} title="Ойыннан шығасың ба?" text={v.kind === "bot" ? "Жаттығу тоқтайды." : "Соңғы орынға түсесің және бұл ойыннан XP алмайсың. Басқалар ойынды жалғастырады."}>
        <div className="flex flex-wrap gap-2.5"><Button variant="danger" onClick={leave}>Иә, шығамын</Button><Button variant="outline" onClick={() => setQuit(false)}>Ойынға оралу</Button></div>
      </Dialog>
    </>
  );
}

function TopBar({ v, onQuit, children }: { v: CardView; onQuit: () => void; children?: ReactNode }) {
  return (
    <header className="relative z-10 mx-auto flex w-full max-w-[1100px] items-center justify-between gap-3 px-4 pt-3 sm:px-6 sm:pt-4">
      <button type="button" onClick={onQuit} aria-label="Ойыннан шығу" className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12 hover:bg-white/22"><X size={21} strokeWidth={2.4} /></button>
      <div className="min-w-0 text-center">
        <p className="truncate text-[13px] font-bold tracking-[0.08em] text-white/70 uppercase">{v.kind === "bot" ? "Жаттығу · Бүркіт-бот" : "Тарих карточкасы"}</p>
        <p className="face tabular text-[20px] leading-tight sm:text-[23px]">{v.stage === "intro" ? `${v.rules.rounds} раунд` : `Раунд ${v.round + 1} / ${v.rules.rounds}`}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}<Mute /></div>
    </header>
  );
}

/** Ойыншылар жолағы: ұпай, дайын белгісі, қанша өріс толтырғаны, байланысы. */
function Seats({ v }: { v: CardView }) {
  return (
    <ul className="relative z-10 mx-auto flex w-full max-w-[1100px] gap-2 overflow-x-auto px-4 pt-3 pb-1 [scrollbar-width:none] sm:justify-center sm:px-6">
      {v.seats.map((s) => (
        <li key={s.seat} className={cn("flex shrink-0 items-center gap-2 rounded-full bg-white/10 py-1.5 pr-3.5 pl-1.5 ring-1 ring-white/15", s.me && "bg-white/18 ring-2 ring-sun", (s.left || !s.online) && "opacity-55")}>
          <span className="relative"><Face s={s} className="size-9 text-[15px] ring-2" />{s.ready && !(s.bot && v.stage === "write") && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -right-1 -bottom-1 grid size-[18px] place-items-center rounded-full bg-ok text-white ring-2 ring-ink"><Check size={11} strokeWidth={4} aria-label="дайын" /></motion.span>}</span>
          <span className="min-w-0 leading-tight">
            <span className="block max-w-[8.5em] truncate text-[13.5px] font-bold">{s.me ? `${s.nick} (сен)` : s.nick}{!s.online && !s.left && <WifiOff size={12} className="ml-1 inline text-coral" aria-label="байланыс үзілді" />}</span>
            <span className="block text-[12.5px] font-bold text-white/75">{s.left ? "Шығып кетті" : v.stage === "write" ? (s.bot ? "Ойланып отыр" : s.ready ? "Дайын" : `${s.filled}/${FIELDS} жазды`) : v.stage === "vote" ? (s.ready ? "Дайын" : "Дауыс беріп жатыр") : `${s.accepted} жауап`}</span>
          </span>
          <motion.span key={s.score} initial={{ scale: 1.5, color: "#ffcb0f" }} animate={{ scale: 1, color: "#ffffff" }} transition={{ duration: 0.6 }} className="face tabular ml-1 text-[20px]">{fmtNum(s.score)}</motion.span>
        </li>
      ))}
    </ul>
  );
}

function Intro({ v, now, onQuit }: { v: CardView; now: number; onQuit: () => void }) {
  const still = useReducedMotion();
  const left = Math.max(0, v.startAt - now);
  const n = Math.ceil(left / 1000);
  const last = useRef(0);
  useEffect(() => { if (n >= 1 && n <= 3 && last.current !== n) { last.current = n; play("tick"); } }, [n]);
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-ink lit">
      <Glow />
      <TopBar v={v} onQuit={onQuit} />
      <main className="relative mx-auto flex w-full max-w-[1000px] flex-1 flex-col items-center justify-center px-4 py-8 text-center">
        <ul className="flex flex-wrap items-start justify-center gap-3 sm:gap-6">
          {v.seats.map((s, i) => (
            <motion.li key={s.seat} initial={still ? false : { y: -60, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 240, damping: 15, delay: 0.1 + i * 0.14 }} className="flex w-[84px] flex-col items-center gap-2 sm:w-[110px]">
              <Face s={s} className="size-16 text-[28px] ring-4 sm:size-20 sm:text-[34px]" />
              <span className="max-w-full truncate text-[14.5px] font-bold">{s.me ? "Сен" : s.nick}</span>
              {s.bot ? <span className="-mt-1 text-[12px] font-bold text-sun">бот</span> : s.region && <span className="-mt-1 max-w-full truncate text-[12px] text-white/70">{s.region}</span>}
            </motion.li>
          ))}
        </ul>
        <div className="relative mt-9 h-[230px] w-[170px] sm:h-[270px] sm:w-[200px]" aria-hidden>
          {[0, 1, 2].map((i) => (
            <motion.div key={i} className="absolute inset-0" initial={still ? false : { y: 240, rotate: 0, opacity: 0 }}
              animate={still ? {} : { y: [240, 0, 0], opacity: 1, rotate: i === 1 ? [0, 0, -9, 9, 0] : i === 0 ? [0, 0, -14, -14, -6] : [0, 0, 14, 14, 6], x: i === 1 ? 0 : i === 0 ? [0, 0, -40, -40, -18] : [0, 0, 40, 40, 18] }}
              transition={{ duration: 2.6, delay: 0.7 + i * 0.12, ease: [0.22, 1, 0.36, 1], times: [0, 0.35, 0.6, 0.8, 1] }}>
              <CardBack className="size-full shadow-[0_30px_60px_-24px_rgb(0_0_0/0.8)]" />
            </motion.div>
          ))}
          <div className="absolute inset-0 grid place-items-center" aria-live="assertive">
            <AnimatePresence mode="popLayout">
              {n >= 1 && n <= 3 && <motion.span key={n} initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.3 }} className="face relative z-10 text-[96px] leading-none text-sun drop-shadow-[0_6px_0_rgb(20_16_58/0.7)]">{n}</motion.span>}
            </AnimatePresence>
          </div>
        </div>
        <p className="face mt-8 text-[clamp(26px,4vw,40px)] leading-tight">Карточка таратылып жатыр...</p>
        <p className="mt-2 text-[16px] text-white/80">{v.rules.rounds} раунд · жазуға {v.rules.seconds} с · талқылауға {v.rules.vote} с{v.rules.letter ? " · әр раундта жаңа әріп" : ""}</p>
      </main>
    </div>
  );
}

function Table({ v, d, now, onQuit }: { v: CardView; d: RoomDriver; now: number; onQuit: () => void }) {
  const left = v.endsAt ? Math.max(0, v.endsAt - now) : 0;
  const total = v.stage === "write" ? v.rules.seconds * 1000 : v.stage === "vote" ? v.rules.vote * 1000 : SHOW_MS;
  const sec = Math.ceil(left / 1000);
  const me = v.seats.find((s) => s.me)!;
  const step = `${v.round}:${v.stage}`;
  const seen = useRef({ step: "", tick: 0 });
  useEffect(() => {
    if (seen.current.step === step) return;
    seen.current.step = step;
    if (v.stage === "write") play("go");
    else if (v.stage === "vote") play("found");
    else if (v.stage === "show") { const mine = v.board?.rows.some((r) => r.some((c) => c.mine && c.accepted)); play(mine ? "ok" : "bad"); }
  }, [step, v.stage, v.board]);
  useEffect(() => { if (v.stage !== "show" && !me.ready && sec >= 1 && sec <= 5 && seen.current.tick !== sec) { seen.current.tick = sec; play("tick"); } }, [sec, v.stage, me.ready]);
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-ink lit">
      <Glow />
      <TopBar v={v} onQuit={onQuit}>{v.stage !== "show" && <Ring left={left} total={total} />}</TopBar>
      <Seats v={v} />
      <main className="relative z-10 flex flex-1 flex-col pt-4 sm:pt-6">
        {v.stage === "write" ? <Write key={v.round} v={v} d={d} left={left} total={total} /> : <Discuss key={step} v={v} d={d} left={left} />}
      </main>
    </div>
  );
}

/* ───────────── Жазу ───────────── */

function Write({ v, d, left, total }: { v: CardView; d: RoomDriver; left: number; total: number }) {
  const still = useReducedMotion();
  const card = v.card!;
  const me = v.seats.find((s) => s.me)!;
  const locked = me.ready;
  const [vals, setVals] = useState<string[]>(() => card.cats.map((_, i) => v.mine[i] ?? ""));
  const dirty = useRef(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const humans = v.seats.filter((s) => !s.bot && !s.left);
  const readyN = humans.filter((s) => s.ready).length;
  // Жазған сайын сақталады; уақыт бітуге жақын қалса, бірден жіберіледі
  useEffect(() => {
    if (!dirty.current || locked) return;
    const t = setTimeout(() => { dirty.current = false; d.write(v.round, vals); }, 900);
    return () => clearTimeout(t);
  }, [vals, locked, d, v.round]);
  useEffect(() => { if (left > 0 && left < 1_800 && dirty.current && !locked) { dirty.current = false; d.write(v.round, vals); } }, [left, locked, d, v.round, vals]);
  const filled = vals.filter((x) => cleanText(x)).length;
  const submit = () => { dirty.current = false; play("tap"); d.write(v.round, vals, true); };
  const pct = Math.min(1, left / Math.max(1, total));
  return (
    <div className="mx-auto w-full max-w-[660px] px-4 pb-12" style={{ perspective: 1600 }}>
      <motion.div initial={still ? false : { rotateY: 180, y: 60, scale: 0.9 }} animate={{ rotateY: 0, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 70, damping: 14 }} style={{ transformStyle: "preserve-3d" }} className="relative">
        <CardBack className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]" />
        <div className="paper relative overflow-hidden rounded-[34px] bg-white shadow-[0_44px_90px_-34px_rgb(0_0_0/0.85)] [backface-visibility:hidden]">
          <div className="h-2 bg-mist"><div className={cn("h-full transition-[width] duration-200 ease-linear", pct < 0.2 ? "bg-coral" : pct < 0.45 ? "bg-orange" : "bg-violet")} style={{ width: `${pct * 100}%` }} /></div>
          <div className="flex items-center gap-4 border-b-2 border-dashed border-line px-5 pt-5 pb-4 sm:gap-5 sm:px-7">
            {card.letter ? (
              <div className="relative grid size-[86px] shrink-0 place-items-center sm:size-[100px]">
                <motion.span aria-hidden className="absolute inset-[-14px] rounded-full bg-[conic-gradient(from_0deg,#ffcb0f33,transparent_12%,#ffcb0f33_25%,transparent_37%,#ffcb0f33_50%,transparent_62%,#ffcb0f33_75%,transparent_87%)]" animate={still ? {} : { rotate: 360 }} transition={{ duration: 14, repeat: Infinity, ease: "linear" }} />
                <motion.span initial={still ? false : { scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 11, delay: 0.55 }} className={cn("face relative grid size-full place-items-center rounded-full bg-sun leading-none ring-4 ring-ink shadow-[0_8px_0_rgb(20_16_58/0.25)]", card.letter.length > 2 ? "text-[30px] sm:text-[36px]" : "text-[48px] sm:text-[56px]")}>{card.letter}</motion.span>
              </div>
            ) : <span className="grid size-[76px] shrink-0 place-items-center rounded-full bg-sun ring-4 ring-ink"><Layers size={34} strokeWidth={2.4} aria-hidden /></span>}
            <div className="min-w-0">
              <p className="text-[13px] font-black tracking-[0.12em] text-violet uppercase">Раунд {v.round + 1} · карточка</p>
              <p className="face mt-1 text-[22px] leading-tight sm:text-[26px]">{card.letter ? <>«{card.letter}» әрпінен басталатын сөз жаз</> : "Әр санатқа бір жауап жаз"}</p>
              <p className="mt-1 text-[14px] font-medium text-muted">Әр қабылданған жауап +{POINTS} ұпай. Жауабыңды басқалар тексереді.</p>
            </div>
          </div>
          <ol className="grid gap-1 px-4 pt-3 pb-5 sm:px-6">
            {card.cats.map((c, i) => {
              const val = vals[i] ?? "";
              const st = cleanText(val) ? checkAnswer(val, card.key) : null;
              const id = `card-${v.round}-${i}`;
              return (
                <motion.li key={c.id} initial={still ? false : { opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.75 + i * 0.08 }} className="rounded-[20px] px-1.5 py-2">
                  <label htmlFor={id} className="flex items-center gap-2.5 text-[15.5px] font-bold">
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-black text-white", SEAT[i % SEAT.length])}>{i + 1}</span>{c.title}
                  </label>
                  <div className="relative mt-1.5">
                    <input id={id} ref={(el) => { inputs.current[i] = el; }} value={val} disabled={locked} maxLength={MAX_LEN} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint={i < card.cats.length - 1 ? "next" : "done"}
                      placeholder={card.letter ? `${card.letter.split("/")[0]}...` : `Мысалы: ${c.hint}`}
                      onChange={(e) => { dirty.current = true; const next = [...vals]; next[i] = e.target.value; setVals(next); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); inputs.current[i + 1]?.focus(); } }}
                      aria-invalid={st === "letter" || st === "rude" || undefined} aria-describedby={st && st !== "ok" ? `${id}-msg` : undefined}
                      className={cn("h-14 w-full rounded-[18px] bg-mist pr-12 pl-4 text-[18px] font-bold text-ink ring-2 ring-transparent transition-[box-shadow,background-color] outline-none placeholder:font-medium placeholder:text-muted/60 focus:bg-white focus:ring-violet disabled:opacity-75",
                        st === "ok" && "bg-ok-soft/60 ring-ok/30", (st === "letter" || st === "rude") && "bg-bad-soft/70 ring-bad/40")} />
                    <AnimatePresence>{st === "ok" && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute top-1/2 right-3 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-ok text-white"><Check size={18} strokeWidth={3.4} aria-hidden /></motion.span>}</AnimatePresence>
                  </div>
                  {st && st !== "ok" && <p id={`${id}-msg`} className="mt-1 pl-1 text-[13.5px] font-bold text-bad">{st === "rude" ? "Әдепті сөз жаз: мұндай жауап қабылданбайды." : `«${card.letter}» әрпінен басталуы керек.`}</p>}
                </motion.li>
              );
            })}
          </ol>
        </div>
      </motion.div>
      <div className="mt-5 flex flex-col items-center gap-3 text-center">
        <Button size="lg" variant="play" disabled={locked} onClick={submit} className="min-w-[240px]">{locked ? <><Check size={20} aria-hidden />Жіберілді</> : <><Check size={20} aria-hidden />Дайын — жіберу</>}</Button>
        <p className="text-[15px] font-bold text-white/80" aria-live="polite">{locked ? (humans.length > 1 ? `Басқаларды күтеміз: ${readyN}/${humans.length} дайын` : "Уақыт біткенде талқылау басталады") : `${filled}/${card.cats.length} толтырылды · уақыт біткенде жауаптар өзі жіберіледі`}</p>
      </div>
    </div>
  );
}

/* ───────────── Талқылау және раунд нәтижесі ───────────── */

function Discuss({ v, d, left }: { v: CardView; d: RoomDriver; left: number }) {
  const b = v.board!;
  const me = v.seats.find((s) => s.me)!;
  const show = v.stage === "show";
  const gained = show ? b.rows.reduce((n, r) => n + r.filter((c) => c.mine && c.accepted).length, 0) * POINTS : 0;
  const humans = v.seats.filter((s) => !s.bot && !s.left);
  const readyN = humans.filter((s) => s.ready).length;
  return (
    <div className="mx-auto w-full max-w-[860px] px-4 pb-12">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-4 text-center">
        <h1 className="face text-[clamp(28px,4.4vw,44px)] leading-tight">{show ? "Раунд нәтижесі" : "Ортақ талқылау"}</h1>
        <p className="mx-auto mt-1.5 max-w-[36em] text-[16px] text-white/85">{show ? (gained ? `Саған +${gained} ұпай! Келесі раунд ${Math.ceil(left / 1000)} секундтан соң.` : `Бұл раундта ұпай болмады. Келесі раунд ${Math.ceil(left / 1000)} секундтан соң.`) : "Басқалардың жауабы дұрыс па? «Дұрыс» не «Жоқ» деп бас. Дауыс бермесең не дауыс тең болса, жауап қабылданады."}</p>
      </motion.div>
      <BoardView b={b} seats={v.seats} mode={show ? "show" : "vote"} locked={me.ready} onVote={(seat, cat, ok) => { play("tap"); d.vote(b.round, seat, cat, ok); }} />
      {!show && (
        <div className="mt-5 flex flex-col items-center gap-3 text-center">
          <Button size="lg" variant="play" disabled={me.ready} onClick={() => { play("tap"); d.ready(b.round, "vote"); }} className="min-w-[240px]"><Check size={20} aria-hidden />{me.ready ? "Дауысым берілді" : "Дайын"}</Button>
          <p className="text-[15px] font-bold text-white/80" aria-live="polite">{humans.length > 1 ? `Дайын: ${readyN}/${humans.length}` : "Бот өз сөздігіндегі жауаптарға дауыс береді"}</p>
        </div>
      )}
    </div>
  );
}

/** Бір раундтың барлық жауабы санат бойынша. vote — дауыс батырмалары, show — шешім мөрі. */
function BoardView({ b, seats, mode, locked, onVote }: { b: CardBoard; seats: CardSeat[]; mode: "vote" | "show"; locked?: boolean; onVote?: (seat: number, cat: number, ok: boolean | null) => void }) {
  const still = useReducedMotion();
  let k = 0;
  return (
    <ol className="grid gap-3">
      {b.cats.map((c, cat) => (
        <li key={c.id} className="paper overflow-hidden rounded-[26px] bg-white shadow-[0_24px_50px_-30px_rgb(0_0_0/0.8)]">
          <p className="flex items-center gap-2.5 border-b border-line bg-mist px-4 py-2.5 font-bold sm:px-5">
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-black text-white", SEAT[cat % SEAT.length])}>{cat + 1}</span>
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            {b.letter && <span className="face rounded-full bg-sun px-2.5 py-0.5 text-[15px] ring-2 ring-ink">{b.letter}</span>}
          </p>
          <ul className="divide-y divide-line">
            {b.rows[cat].map((x) => {
              const s = seats.find((y) => y.seat === x.seat);
              if (!s) return null;
              const i = k++;
              return (
                <motion.li key={x.seat} initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(1.2, i * 0.035) }} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5", x.mine && "bg-soft/45")}>
                  <span className="flex min-w-0 basis-[8.5rem] items-center gap-2"><Face s={s} className="size-8 text-[14px] ring-2" /><span className="truncate text-[14px] font-bold text-muted">{x.mine ? "Сен" : s.nick}</span></span>
                  <Answer x={x} />
                  <span className="ml-auto flex items-center gap-2">{mode === "vote" ? <VoteButtons x={x} cat={cat} locked={!!locked} onVote={onVote} /> : <Verdict x={x} delay={still ? 0 : 0.2 + Math.min(1.4, i * 0.06)} />}</span>
                </motion.li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function Answer({ x }: { x: CardCell }) {
  if (x.status === "empty") return <span className="min-w-0 flex-1 text-[16px] font-medium text-muted/70">— жауап жоқ</span>;
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <span className={cn("text-[18px] font-black break-words", x.status !== "ok" && "text-muted line-through decoration-2")}>{x.text}</span>
      {x.status === "letter" && <span className="rounded-full bg-bad-soft px-2 py-0.5 text-[12px] font-bold text-bad">әріп сәйкес емес</span>}
      {x.status === "rude" && <span className="rounded-full bg-bad-soft px-2 py-0.5 text-[12px] font-bold text-bad">әдепсіз сөз</span>}
    </span>
  );
}

function VoteButtons({ x, cat, locked, onVote }: { x: CardCell; cat: number; locked: boolean; onVote?: (seat: number, cat: number, ok: boolean | null) => void }) {
  if (x.status !== "ok") return null;
  if (x.mine) return <span className="rounded-full bg-mist px-3 py-1.5 text-[13px] font-bold text-muted">Сенің жауабың</span>;
  const pick = (ok: boolean) => onVote?.(x.seat, cat, x.vote === ok ? null : ok);
  return (
    <>
      <button type="button" disabled={locked} aria-pressed={x.vote === true} onClick={() => pick(true)} className={cn("inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14.5px] font-black ring-2 transition-colors disabled:opacity-60", x.vote === true ? "bg-ok text-white ring-ok" : "bg-white text-ok ring-ok/35 hover:ring-ok")}><ThumbsUp size={16} strokeWidth={2.6} aria-hidden />Дұрыс</button>
      <button type="button" disabled={locked} aria-pressed={x.vote === false} onClick={() => pick(false)} className={cn("inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[14.5px] font-black ring-2 transition-colors disabled:opacity-60", x.vote === false ? "bg-bad text-white ring-bad" : "bg-white text-bad ring-bad/35 hover:ring-bad")}><ThumbsDown size={16} strokeWidth={2.6} aria-hidden />Жоқ</button>
    </>
  );
}

function Verdict({ x, delay }: { x: CardCell; delay: number }) {
  if (x.status === "empty") return null;
  const ok = !!x.accepted;
  return (
    <>
      {x.status === "ok" && <span className="tabular flex items-center gap-2 text-[13.5px] font-bold text-muted"><span className="inline-flex items-center gap-1"><ThumbsUp size={14} aria-label="дұрыс" />{x.yes ?? 0}</span><span className="inline-flex items-center gap-1"><ThumbsDown size={14} aria-label="жоқ" />{x.no ?? 0}</span></span>}
      <motion.span initial={{ scale: 2.2, rotate: -18, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 14, delay }}
        className={cn("face inline-flex h-9 items-center gap-1 rounded-[12px] border-[3px] px-2.5 text-[16px] tracking-[0.04em] uppercase", ok ? "border-ok text-ok" : "border-bad text-bad")}>
        {ok ? <><Check size={16} strokeWidth={3.4} aria-hidden />+{POINTS}</> : <><X size={16} strokeWidth={3.4} aria-hidden />Жоқ</>}
      </motion.span>
    </>
  );
}

/* ───────────── Ойын соңы ───────────── */

function Final({ v, again }: { v: CardView; again?: () => void }) {
  const nav = useNav();
  const me = v.seats.find((s) => s.me)!;
  const [review, setReview] = useState(false);
  const outcome = v.voided ? "void" : me.result ?? "loss";
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    play(outcome === "win" ? "win" : outcome === "loss" ? "lose" : "tap");
    // Бұрыштағы бүркіт келесі бетте ойынның нәтижесіне қарай жауап береді
    if (outcome === "win") emote("dance", "Жеңіс! Сен нағыз тарихшысың!");
    else if (outcome === "draw") emote("wink", "Тең түстіңдер! Келесі жолы жеңесің.");
    else if (outcome === "loss") emote("cry", "Ештеңе етпейді, келесі карточкада жеңесің!");
  }, [outcome]);
  const order = [...v.seats].sort((a, b) => (a.place ?? 9) - (b.place ?? 9) || b.score - a.score);
  const podium = [order[1], order[0], order[2]].filter(Boolean) as CardSeat[];
  const title = { win: "Жеңіс құтты болсын!", draw: "Тең ойын!", loss: me.left ? "Сен ойыннан шықтың" : `${me.place ?? "—"}-орын!`, void: "Ойын есепке алынбады" }[outcome];
  const reason = v.reason === "left" && outcome === "win" ? "Басқалар ойыннан шығып кетті." : null;
  const playAgain = () => (again ? again() : nav.replace(v.kind === "bot" ? "/duel/cards/bot" : "/duel/cards"));
  return (
    <div className="min-h-dvh bg-mist paper">
      {outcome === "win" && <Confetti />}
      <section className={cn("relative overflow-hidden px-4 pt-8 pb-12 text-center text-white sm:pt-12", outcome === "win" ? "bg-violet lit" : outcome === "draw" ? "bg-blue lit" : "bg-ink lit")}>
        <Glow />
        <div className="relative mx-auto max-w-[900px]">
          <p className="text-[15px] font-bold text-white/85">{v.kind === "bot" ? "Жаттығу · Бүркіт-бот" : "Тарих карточкасы"} · {v.rules.rounds} раунд</p>
          <motion.h1 initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 15 }} className="face mt-2 text-[clamp(34px,6vw,68px)] leading-none">{title}</motion.h1>
          {(reason || v.voided) && <p className="mt-3 font-bold">{v.voided ?? reason}</p>}
          {!v.voided && (
            <ol className="mx-auto mt-8 flex max-w-[560px] items-end justify-center gap-2.5 sm:gap-4" aria-label="Жеңімпаздар тұғыры">
              {podium.map((s) => {
                const h = s.place === 1 ? "h-[132px] sm:h-[156px]" : s.place === 2 ? "h-[100px] sm:h-[118px]" : "h-[76px] sm:h-[90px]";
                return (
                  <motion.li key={s.seat} initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 160, damping: 16, delay: s.place === 1 ? 0.5 : s.place === 2 ? 0.25 : 0.1 }} className="flex w-[30%] max-w-[170px] flex-col items-center">
                    <Face s={s} className={cn("mb-2", s.place === 1 ? "size-[72px] text-[30px] ring-4 ring-sun" : "size-14 text-[24px]")} />
                    <span className="max-w-full truncate text-[14.5px] font-bold">{s.me ? "Сен" : s.nick}</span>
                    <span className="face tabular text-[22px] leading-tight">{fmtNum(s.score)}</span>
                    <span className={cn("mt-1.5 grid w-full place-items-start justify-center rounded-t-[20px] pt-2", h, s.place === 1 ? "bg-sun text-ink" : "bg-white/20")}><span className="face text-[34px] leading-none sm:text-[40px]">{s.place}</span></span>
                  </motion.li>
                );
              })}
            </ol>
          )}
          <Eagle mood={outcome === "win" ? "win" : outcome === "draw" ? "book" : outcome === "void" ? "sad" : "cry"} eager sizes="200px" className="mx-auto mt-4 h-[130px] w-auto sm:h-[160px]" />
        </div>
      </section>
      <main className="mx-auto -mt-6 max-w-[980px] px-4 pb-16">
        <div className="relative grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Fact label="Орын" value={v.voided ? "—" : `${me.place ?? "—"} / ${v.seats.length}`} />
          <Fact label="Ұпай" value={fmtNum(me.score)} />
          <Fact label="Қабылданған жауап" value={`${me.accepted}`} />
          <Fact label="Тәжірибе" value={me.xp === null ? (v.voided || me.left ? "—" : "...") : `+${me.xp} XP`} tone="text-violet" />
        </div>
        {order.length > 3 && (
          <ol className="mt-3 grid gap-2 rounded-card bg-white p-3 sm:p-4">
            {order.slice(3).map((s) => <li key={s.seat} className="flex items-center gap-3 rounded-[16px] bg-mist px-3 py-2"><span className="face w-7 text-center text-[20px]">{s.place}</span><Face s={s} className="size-9 text-[15px] ring-2" /><span className="min-w-0 flex-1 truncate font-bold">{s.me ? "Сен" : s.nick}{s.left && <span className="ml-2 text-[13px] text-muted">шығып кетті</span>}</span><span className="face tabular text-[20px]">{fmtNum(s.score)}</span></li>)}
          </ol>
        )}
        <p className="mt-3 rounded-[20px] bg-white px-4 py-3 text-[14.5px] text-muted">
          {v.kind === "bot" ? <>Бүркіт-ботпен ойында XP тек боттың сөздігінде бар, қабылданған жауапқа беріледі (+{CARD_XP.answer}), жеңіс бонусы жоқ. Боттың сөздігі мұғалімнің тексеруін күтеді.</>
            : <>XP: қабылданған әр жауапқа +{CARD_XP.answer}, жеңіске +{CARD_XP.win}, тең ойынға +{CARD_XP.draw}. Бір күнде бұл ойыннан {CARD_XP.day} XP-тен артық жиналмайды. Рейтингке (RP) әсер етпейді.</>}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button size="lg" variant="play" onClick={playAgain}><RotateCcw size={20} aria-hidden />Тағы ойнау</Button>
          {!!v.review?.length && <Button size="lg" variant="outline" aria-expanded={review} onClick={() => setReview((x) => !x)}><ListChecks size={20} aria-hidden />Жауаптарды қарау</Button>}
          <ButtonLink size="lg" variant="ghost" href="/app"><Home size={20} aria-hidden />Басты бет</ButtonLink>
        </div>
        <AnimatePresence>
          {review && v.review && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-5 grid gap-6 overflow-hidden">
              {v.review.map((b) => (
                <section key={b.round}>
                  <h2 className="face mb-2.5 text-[24px]">{b.round + 1}-раунд{b.letter ? ` · «${b.letter}»` : ""}</h2>
                  <BoardView b={b} seats={v.seats} mode="show" />
                </section>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

const Fact = ({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) => (
  <div className="rounded-card bg-white p-4 text-center shadow-[0_18px_40px_-28px_rgb(20_16_58/0.5)] sm:p-5"><p className="text-[14px] font-medium text-muted">{label}</p><p className={cn("face tabular mt-1 text-[24px] leading-tight sm:text-[28px]", tone)}>{value}</p></div>
);
