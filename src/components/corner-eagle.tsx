"use client";
import { ArrowRight, BellRing, Heart, Music, Snowflake, Sparkles, Star, ThumbsUp } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AI_NEW_UNTIL } from "@/lib/ai/news";
import { REMIND_DEFAULT, useReminder } from "@/lib/app-bridge";
import { SERVER } from "@/lib/env";
import { dateKey } from "@/lib/engine";
import { type Emote, lastCue, useCue } from "@/lib/mascot";
import { Link, asset } from "@/lib/nav";
import { nameOf } from "@/lib/progress";
import { wornIds } from "@/lib/shop";
import { useNow, useProfile } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn } from "@/lib/utils";
import type { Buddy } from "@/shop/buddy";
import type { Look } from "@/shop/eagle";
import { AiMark } from "./ai-mark";
import { EAGLE_SIZE, type Mood } from "./eagle";

type Fx = "heart" | "like" | "haha" | "zzz" | "spark" | "drop" | "star" | "bang" | "ask" | "steam" | "glint" | "notes" | "blush";

/**
 * Эмоция → 3D бүркіттің кейпі (look), WebGL жоқ кездегі суреті (mood), ұшып шығатын белгі және айтатын сөзі.
 */
const EMOTES: Record<Emote, { look: Look; mood: Mood; fx: Fx; say: string[] }> = {
  heart: { look: "heart", mood: "book", fx: "heart", say: ["Сені көргеніме қуаныштымын!", "Тарихты бірге зерттейміз!"] },
  like: { look: "like", mood: "book", fx: "like", say: ["Жарайсың, осылай жалғастыр!", "Керемет бастама!"] },
  laugh: { look: "laugh", mood: "win", fx: "haha", say: ["Ха-ха! Қытықтама!", "Ха-ха! Тарих та күлкілі болады!"] },
  sleep: { look: "sleep", mood: "yawn", fx: "zzz", say: ["Ұйқым келіп кетті… Бір ойын ойнайық па?"] },
  fire: { look: "fire", mood: "fire", fx: "spark", say: ["Жаңа тақырыпқа дайынмын!"] },
  sad: { look: "sad", mood: "sad", fx: "drop", say: ["Ештеңе етпейді, қайталасақ шығады."] },
  wink: { look: "wink", mood: "win", fx: "star", say: ["Екеуміздің арамыздағы құпия: ҰБТ-ға дайынбыз!", "Сен бәрін білесің ғой!"] },
  wow: { look: "wow", mood: "fire", fx: "bang", say: ["Ойпырмай! Мұны білмеппін!", "Уау! Нағыз тарихшы екенсің!"] },
  think: { look: "think", mood: "book", fx: "ask", say: ["Хм… Абылай хан қай жылы туды екен?", "Ойланайықшы…"] },
  cry: { look: "cry", mood: "cry", fx: "drop", say: ["Жылағым келіп кетті… Бірге тағы талпынайық."] },
  angry: { look: "angry", mood: "fire", fx: "steam", say: ["Ашуландырма! Қытықтай берме!", "Тым көп бастың!"] },
  cool: { look: "cool", mood: "win", fx: "glint", say: ["Мен — ең сәнді тарихшы!", "Көзілдірігім жарасты ма?"] },
  dance: { look: "dance", mood: "win", fx: "notes", say: ["Билейік! Жеңісті тойлаймыз!", "Қара жорға!"] },
  shy: { look: "shy", mood: "book", fx: "blush", say: ["Ой, ұялып қалдым…", "Мақтағаныңа рахмет!"] },
};
/** Басқан сайын келесі эмоция: бүркіттің барлық мінезін көрсетеді. */
const TAP: Emote[] = ["heart", "wink", "laugh", "wow", "dance", "like", "cool", "shy", "think"];
/** Бір орында көп басса, бүркіт ашуланады. */
const SPAM = 8;
/** Ұзақ үнсіз тұрғанда өзімен-өзі ойнайды: сөйлемейді, белгі шығармайды. */
const IDLE: Look[] = ["think", "wink", "proud"];

/** Көзі ашық суреттегі көздер: ортасы мен өлшемі суреттің үлесімен. Қабақ осының үстіне жабылады. */
const EYES: Partial<Record<Mood, [number, number, number, number][]>> = {
  book: [[0.433, 0.266, 0.2, 0.135], [0.725, 0.262, 0.13, 0.128]],
};

const FROZEN = "Мен мұзға қатып қалдым! Құтқару үшін бүгінгі Күн тапсырмасын орында.";
const THAW = "historica:thaw";
/** Қолданбада еске салғышты бір рет ұсынады (құрылғыда сақталады). */
const ASK = "historica:remind-ask";
const INVITE = `Ертең ұмытып кетпейік: Күн тапсырмасын орындамасаң, кешкі ${REMIND_DEFAULT}:00-де телефоныңа еске салайын ба?`;
/** HiSi AI туралы жаңалық бір рет айтылады, шақыру күніне бір реттен аспайды. */
const AI_NEWS = "historica:ai-news";
const AI_INVITE = "historica:ai-invite";
const AI_NEWS_TEXT = "Жаңалық! Енді маған тарихтан кез келген сұрақ қоюға болады: HiSi AI оқулықтан тауып, кітаптың бетін көрсетеді.";
const AI_INVITES = ["Тарихтан сұрағың бар ма? HiSi AI-ға жаз, оқулықтан тауып берем!", "Бір тақырыпты түсінбедің бе? HiSi AI қарапайым тілмен түсіндіріп береді."];
const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* жад жабық болса, анимация келесі жолы тағы көрсетіледі */ } };
const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
/** Телефонда бүркіт өздігінен сөйлемейді: сөзі беттегі батырмаларды жауып қалады. Басқанда ғана айтады. */
const quiet = () => window.matchMedia("(max-width: 639px)").matches;
/** Бір белгі бір-ақ рет көрсетіледі, сәлем күніне бір рет айтылады. */
const memo = { cue: 0, greet: "" };

type Phase = "ice" | "crack" | "shatter" | "free";
type Cta = "daily" | "remind" | "ai";

/**
 * Оң жақ төменгі бұрыштағы тірі 3D бүркіт (бетке қарап, солға бұрылып тұрады). Көзін ашып-жұмады, тышқанның артынан қарайды, басқанда жүрек,
 * лайк, күлкі көрсетеді, ұзақ қимыл болмаса ұйықтайды, дүкеннен алынған киімін киіп жүреді.
 * Бүгінгі Күн тапсырмасы орындалмайынша мұзға қатып тұрады, орындалған соң мұз жарылып, бүркіт босайды.
 * WebGL жоқ құрылғыда (не 3D жүктелгенше) бұрынғы сурет көрсетіледі.
 */
export function CornerEagle() {
  const p = useProfile();
  const name = nameOf(p);
  // Күн тапсырмасы «Басқа ойындар» бөлімінде: ол жабық болса, бүркіт мұзға қатпайды, еске салғышты да ұсынбайды
  const { ai, games: daily } = useLinks().sections;
  const now = useNow();
  const cue = useCue();
  const still = useReducedMotion();
  const day = dateKey(now);
  const key = `${p.id}:${day}`;
  const done = p.daily[day] !== undefined;
  const [seen, setSeen] = useState(() => read(THAW));
  const [step, setStep] = useState<{ key: string; n: 1 | 2 } | null>(null);
  const phase: Phase = !daily ? "free" : !done ? "ice" : seen === key ? "free" : step?.key === key ? (step.n === 1 ? "crack" : "shatter") : "ice";
  const [act, setAct] = useState<{ id: number; e: Emote } | null>(null);
  const [say, setSay] = useState<{ id: number; text: string; cta?: Cta } | null>(null);
  const remind = useReminder();
  const [sleepy, setSleepy] = useState(false);
  const [blink, setBlink] = useState(0);
  const taps = useRef(0);
  const burst = useRef<number[]>([]);
  const [idle, setIdle] = useState<Look | null>(null);
  const live = useRef<Phase>(phase);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const canvas = useRef<HTMLCanvasElement>(null);
  const buddy = useRef<Buddy | null>(null);
  const [gl, setGl] = useState(false);
  // Мұз 3D бүркіт жүктелген соң ғана жарылады (жүктелмесе, 4 секундтан кейін суреттегісі жарылады)
  const [settled, setSettled] = useState(false);
  const worn = wornIds(p).join(",");

  // 3D бүркіт бөлек жүктеледі: бет алдымен ашылып, сосын бүркіт "тіріледі"
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let off = false;
    let b: Buddy | null = null;
    const wait = setTimeout(() => setSettled(true), 4000);
    import("@/shop/buddy")
      .then(async (m) => {
        await m.ready;
        if (off) return;
        b = m.createBuddy(el, !!still);
        buddy.current = b;
        setGl(true);
        setSettled(true);
      })
      .catch(() => { if (!off) setSettled(true); /* WebGL жоқ болса, суреттегі бүркіт қала береді */ });
    return () => { off = true; clearTimeout(wait); b?.dispose(); buddy.current = null; };
  }, [still]);

  useEffect(() => { live.current = phase; }, [phase]);
  useEffect(() => { const t = timers.current; return () => Object.values(t).forEach(clearTimeout); }, []);

  const later = useCallback((name: string, f: () => void, ms: number) => { clearTimeout(timers.current[name]); timers.current[name] = setTimeout(f, ms); }, []);
  const talk = useCallback((text: string, ms = 3600, cta?: Cta) => { setSay({ id: Date.now(), text, cta }); later("say", () => setSay(null), ms); }, [later]);
  const play = useCallback((e: Emote, text?: string) => {
    setSleepy(false);
    setAct({ id: Date.now(), e });
    talk(text ?? pick(EMOTES[e].say));
    later("act", () => setAct(null), 2800);
  }, [later, talk]);

  // Күн тапсырмасы орындалды: мұз сызаттанады, жарылады, бүркіт секіріп шығады
  useEffect(() => {
    if (!daily || !done || seen === key || !settled) return;
    const t = [
      setTimeout(() => setStep({ key, n: 1 }), 900),
      setTimeout(() => setStep({ key, n: 2 }), 1900),
      setTimeout(() => { write(THAW, key); setSeen(key); memo.cue = lastCue(); play("laugh", "Рахмет! Мұз еріді, мен босадым!"); }, 2700),
    ];
    return () => t.forEach(clearTimeout);
  }, [daily, done, key, seen, settled, play]);

  // Күніне бір рет сәлемдеседі, мұзда тұрса, не істеу керегін айтады
  useEffect(() => {
    if (quiet() || memo.greet === key || (daily && done && seen !== key)) return;
    const t = setTimeout(() => {
      memo.greet = key;
      if (daily && !done) talk(FROZEN, 7000, "daily");
      else talk(`Сәлем, ${name}! Бүгін не үйренеміз?`, 3800);
    }, 900);
    return () => clearTimeout(t);
  }, [key, daily, done, seen, name, talk]);

  // HiSi AI: жаңалық бір рет (мұздағы бүркіт те айтады), кейін бүркіт бос тұрғанда күніне бір рет шақырады
  useEffect(() => {
    if (!SERVER || !ai || quiet()) return;
    const news = !read(AI_NEWS) && Date.now() < AI_NEW_UNTIL;
    if (!news && (phase !== "free" || read(AI_INVITE) === day)) return;
    const t = setTimeout(() => {
      if (news) { write(AI_NEWS, "1"); write(AI_INVITE, day); talk(AI_NEWS_TEXT, 11000, "ai"); }
      else if (live.current === "free" && read(AI_INVITE) !== day) { write(AI_INVITE, day); talk(pick(AI_INVITES), 9000, "ai"); }
    }, news ? 9500 : 45_000);
    return () => clearTimeout(t);
  }, [ai, phase, day, talk]);

  // Android қолданбасында: мұз еріген соң бір рет еске салғышты ұсынады
  const offer = daily && remind.app && !!remind.state && !remind.state.on && phase === "free";
  useEffect(() => {
    if (!offer || read(ASK)) return;
    const t = setTimeout(() => { write(ASK, "1"); talk(INVITE, 15000, "remind"); }, 5000);
    return () => clearTimeout(t);
  }, [offer, talk]);
  const accept = () => {
    remind.set(true, REMIND_DEFAULT, 0);
    talk(`Келістік! Күн тапсырмасын орындамасаң, ${REMIND_DEFAULT}:00-де еске саламын. Уақытын Күн тапсырмасы бетінде өзгертуге болады.`, 5200);
  };

  // Ойын не сатып алу кезінде берілген белгі
  useEffect(() => {
    if (!cue || cue.id <= memo.cue || phase !== "free") return;
    const t = setTimeout(() => { memo.cue = cue.id; if (Date.now() - cue.at < 90_000) play(cue.emote, cue.text); }, 450);
    return () => clearTimeout(t);
  }, [cue, phase, play]);

  // Арасында өзімен-өзі ойнайды: ойланады, көз қысады, кеудесін көтереді
  useEffect(() => {
    if (still) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        if (live.current === "free") { setIdle(pick(IDLE)); later("idle", () => setIdle(null), 2600); }
        loop();
      }, 28_000 + Math.random() * 22_000);
    };
    loop();
    return () => clearTimeout(t);
  }, [still, later]);

  // Ұзақ қимыл болмаса, бүркіт есінейді
  useEffect(() => {
    const nap = () => { if (live.current !== "free") return; setSleepy(true); if (!quiet()) talk(EMOTES.sleep.say[0], 4200); };
    const wake = () => { setSleepy(false); later("nap", nap, 60_000); };
    later("nap", nap, 60_000);
    const ev = ["pointerdown", "keydown", "scroll"] as const;
    ev.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => ev.forEach((e) => window.removeEventListener(e, wake));
  }, [later, talk]);

  const pose: Mood = phase === "ice" || phase === "crack" ? "sad" : phase === "shatter" ? "win" : act ? EMOTES[act.e].mood : sleepy ? "yawn" : "book";
  const eyes = phase === "free" && !gl ? EYES[pose] : undefined;
  const look: Look = act ? EMOTES[act.e].look : sleepy ? "sleep" : (idle ?? "idle");
  const actId = act?.id;
  useEffect(() => { buddy.current?.setPhase(phase); }, [phase, gl]);
  useEffect(() => { buddy.current?.setLook(look); }, [look, actId, gl]);
  useEffect(() => { buddy.current?.setWear(worn ? worn.split(",") : []); }, [worn, gl]);

  // Көзін ашып-жұмады: 2–6 секунд сайын, кейде екі рет қатар
  useEffect(() => {
    if (!eyes || still) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setBlink((b) => b + 1);
        if (Math.random() < 0.25) t = setTimeout(() => { setBlink((b) => b + 1); loop(); }, 280);
        else loop();
      }, 2200 + Math.random() * 3600);
    };
    loop();
    return () => clearTimeout(t);
  }, [eyes, still]);

  const tap = () => {
    if (phase === "ice") return talk(FROZEN, 7000, "daily");
    if (phase !== "free") return;
    const t = Date.now();
    burst.current = [...burst.current.filter((x) => t - x < 4000), t];
    if (burst.current.length >= SPAM) { burst.current = []; return play("angry"); }
    play(TAP[taps.current++ % TAP.length]);
  };

  const [w, h] = EAGLE_SIZE[pose];
  const cold = phase === "ice" || phase === "crack";
  return (
    <div className="buddy">
      <AnimatePresence>
        {say && !(say.cta === "remind" && remind.state?.on) && (
          <motion.div key={say.id} role="status" initial={{ opacity: 0, y: 10, scale: 0.88 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.94 }} transition={{ type: "spring", stiffness: 520, damping: 30 }} className="buddy-say">
            <p>{say.text}</p>
            {say.cta === "daily" && <Link href="/play/daily" onClick={() => setSay(null)} className="mt-2 inline-flex h-11 items-center gap-1.5 rounded-full bg-orange px-3.5 text-[14px] font-bold text-white transition-colors hover:bg-[#d94a0b]">Күн тапсырмасы<ArrowRight size={16} strokeWidth={2.6} aria-hidden /></Link>}
            {say.cta === "ai" && <Link href="/hisi-ai" onClick={() => setSay(null)} className="mt-2 inline-flex h-11 items-center gap-1.5 rounded-full bg-ink pr-3.5 pl-1 text-[14px] font-bold text-white transition-colors hover:bg-violet"><AiMark size={28} />HiSi AI-дан сұрау</Link>}
            {say.cta === "remind" && (
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={accept} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-orange px-3.5 text-[14px] font-bold text-white transition-colors hover:bg-[#d94a0b]"><BellRing size={16} strokeWidth={2.6} aria-hidden />Иә, еске сал</button>
                <button type="button" onClick={() => setSay(null)} className="h-11 rounded-full px-2.5 text-[14px] font-bold text-muted transition-colors hover:text-ink">Керек емес</button>
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" onClick={tap} aria-label={cold ? "Бүркіт мұзға қатып қалған: не істеу керек?" : "Бүркітпен ойнау"} className="buddy-btn">
        {!gl && (
          <span className="buddy-flat" style={{ aspectRatio: `${w} / ${h}` }}>
            <motion.span key={pose} initial={still ? false : { scale: 0.84, y: 8 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 520, damping: 20 }} className="block h-full origin-bottom">
              <span className={cn("relative block h-full", !cold && ["eagle", `eagle-${pose}`])}>
                {/* Суреттегі бүркіт оңға қарайды: оң бұрышта бетке қарап тұруы үшін айналы бейнеленеді */}
                <span className="relative block h-full -scale-x-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset(`/eagle/${pose}-420.webp`)} alt="" draggable={false} className={cn("block h-full w-full select-none", cold && "buddy-cold")} />
                {eyes && <span key={blink} aria-hidden className={cn("absolute inset-0", blink > 0 && "buddy-blink")}>{eyes.map(([x, y, ew, eh], i) => <i key={i} className="buddy-lid" style={{ left: `${(x - ew / 2) * 100}%`, top: `${(y - eh / 2) * 100}%`, width: `${ew * 100}%`, height: `${eh * 100}%` }} />)}</span>}
                </span>
              </span>
            </motion.span>
            {cold && <Ice crack={phase === "crack"} />}
            {phase === "shatter" && <Shards still={!!still} />}
          </span>
        )}
        <canvas ref={canvas} aria-hidden className={cn("buddy-gl transition-opacity duration-500", gl ? "opacity-100" : "opacity-0")} />
        <AnimatePresence>{act && <Effect key={act.id} fx={EMOTES[act.e].fx} />}</AnimatePresence>
      </button>
    </div>
  );
}

/** Мұз кесегі: шыны тәрізді, үстінде қар, жарылар алдында сызат түседі. */
function Ice({ crack }: { crack: boolean }) {
  return (
    <span aria-hidden className={cn("ice", crack && "ice-crack")}>
      <span className="ice-glare" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="ice-lines">
        {["M52 0 L47 24 L58 40 L45 62 L53 100", "M47 24 L22 36 L6 58", "M58 40 L82 47 L100 70", "M45 62 L24 78 L14 100", "M53 82 L74 92 L88 100"].map((d) => <path key={d} d={d} pathLength={100} />)}
      </svg>
      <span className="ice-cap" />
      <Snowflake className="ice-flake left-[8%] top-[18%] size-[18%]" strokeWidth={2.4} />
      <Snowflake className="ice-flake right-[6%] top-[46%] size-[13%] [animation-delay:1.2s]" strokeWidth={2.4} />
    </span>
  );
}

const SHARDS = [
  "polygon(0 0, 100% 20%, 40% 100%)", "polygon(20% 0, 100% 50%, 0 90%)", "polygon(0 30%, 80% 0, 100% 100%)", "polygon(50% 0, 100% 100%, 0 70%)",
  "polygon(0 0, 100% 0, 60% 100%)", "polygon(10% 10%, 100% 40%, 30% 100%)", "polygon(0 50%, 60% 0, 90% 100%)", "polygon(30% 0, 100% 80%, 0 100%)",
  "polygon(0 0, 90% 30%, 50% 100%)", "polygon(40% 0, 100% 60%, 0 100%)", "polygon(0 20%, 100% 0, 70% 100%)", "polygon(20% 0, 100% 100%, 0 60%)",
];

/** Жарылған мұздың сынықтары жан-жаққа ұшады. */
function Shards({ still }: { still: boolean }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {SHARDS.map((clip, i) => {
        const a = (i / SHARDS.length) * Math.PI * 2 - Math.PI / 2;
        const d = 48 + (i % 3) * 20;
        return (
          <motion.span key={i} className="ice-shard" style={{ clipPath: clip, left: `${22 + (i % 4) * 16}%`, top: `${12 + Math.floor(i / 4) * 26}%` }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }}
            animate={still ? { opacity: 0 } : { x: Math.cos(a) * d, y: Math.sin(a) * d + 34, rotate: (i % 2 ? 1 : -1) * (120 + i * 17), opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.8, ease: [0.2, 0.7, 0.3, 1] }} />
        );
      })}
    </span>
  );
}

/** Эмоцияның ұшып шығатын белгісі: жүрек, лайк, күлкі, ұйқы, ұшқын, тамшы. */
function Effect({ fx }: { fx: Fx }) {
  const fade = { exit: { opacity: 0, transition: { duration: 0.2 } } };
  if (fx === "heart")
    return <span aria-hidden className="pointer-events-none absolute -top-2 left-[48%]">{[0, 1, 2].map((i) => <motion.span key={i} className="absolute text-coral" initial={{ opacity: 0, y: 6, x: 0, scale: 0.3 }} animate={{ opacity: [0, 1, 1, 0], y: -54 - i * 10, x: (i - 1) * 22, scale: 1 - i * 0.18 }} transition={{ duration: 1.7, delay: i * 0.22, ease: "easeOut" }} {...fade}><Heart className="size-[22px] lg:size-[28px]" fill="currentColor" strokeWidth={1.5} /></motion.span>)}</span>;
  if (fx === "like")
    return <motion.span aria-hidden className="pointer-events-none absolute -top-6 left-[22%] grid size-10 place-items-center rounded-full border-2 border-ink bg-sun text-ink shadow-[0_4px_0_rgb(20_16_58/0.2)] lg:size-12" initial={{ scale: 0, rotate: -40 }} animate={{ scale: [0, 1.25, 1], rotate: [-40, 12, 0] }} transition={{ duration: 0.55, ease: "easeOut" }} {...fade}><ThumbsUp className="size-5 lg:size-6" strokeWidth={2.4} fill="#fff" /></motion.span>;
  if (fx === "haha")
    return <motion.span aria-hidden className="face pointer-events-none absolute -top-7 left-[4%] rotate-[-10deg] text-[17px] whitespace-nowrap text-orange [text-shadow:0_2px_0_#fff,0_-2px_0_#fff,2px_0_0_#fff,-2px_0_0_#fff] lg:text-[21px]" initial={{ scale: 0, y: 8 }} animate={{ scale: [0, 1.2, 1, 1.1, 1], y: [8, -4, 0, -3, 0] }} transition={{ duration: 0.9 }} {...fade}>ХА-ХА!</motion.span>;
  if (fx === "zzz")
    return <span aria-hidden className="face pointer-events-none absolute top-0 right-0 text-blue">{[0, 1, 2].map((i) => <motion.span key={i} className="absolute" style={{ fontSize: 14 + i * 5 }} initial={{ opacity: 0, x: 0, y: 0 }} animate={{ opacity: [0, 1, 0], x: 10 + i * 9, y: -16 - i * 16 }} transition={{ duration: 1.8, delay: i * 0.35, repeat: 1 }} {...fade}>z</motion.span>)}</span>;
  if (fx === "spark")
    return <span aria-hidden className="pointer-events-none absolute top-[20%] left-1/2">{[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return <motion.span key={i} className="absolute size-2 rounded-full bg-orange" initial={{ x: 0, y: 0, opacity: 1 }} animate={{ x: Math.cos(a) * 46, y: Math.sin(a) * 40, opacity: 0 }} transition={{ duration: 0.7, delay: 0.05 * i }} {...fade} />; })}</span>;
  if (fx === "star")
    return <motion.span aria-hidden className="pointer-events-none absolute -top-3 right-[14%] text-sun" initial={{ scale: 0, rotate: -90, opacity: 0 }} animate={{ scale: [0, 1.3, 1], rotate: [-90, 20, 0], opacity: [0, 1, 1, 0] }} transition={{ duration: 1.4, times: [0, 0.3, 0.6, 1] }} {...fade}><Star className="size-[26px] drop-shadow-[0_2px_0_#14103a] lg:size-[32px]" fill="currentColor" strokeWidth={1.6} /></motion.span>;
  if (fx === "bang")
    return <motion.span aria-hidden className="face pointer-events-none absolute -top-8 left-[42%] text-[34px] text-orange [text-shadow:0_2px_0_#fff,0_-2px_0_#fff,2px_0_0_#fff,-2px_0_0_#fff] lg:text-[42px]" initial={{ scale: 0, y: 12 }} animate={{ scale: [0, 1.4, 1, 1.15, 1], y: [12, -6, 0, -3, 0] }} transition={{ duration: 0.8 }} {...fade}>!</motion.span>;
  if (fx === "ask")
    return <span aria-hidden className="face pointer-events-none absolute -top-9 right-[6%] text-violet">{[0, 1, 2].map((i) => <motion.span key={i} className="absolute rounded-full bg-white shadow-[0_2px_0_rgb(20_16_58/0.18)]" style={{ width: 6 + i * 4, height: 6 + i * 4, right: 30 - i * 12, top: 34 - i * 12 }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.18, type: "spring", stiffness: 500, damping: 18 }} {...fade} />)}<motion.span className="absolute -top-4 -right-2 grid size-9 place-items-center rounded-full bg-white text-[24px] shadow-[0_3px_0_rgb(20_16_58/0.18)] lg:size-11 lg:text-[28px]" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: [0, -12, 12, 0] }} transition={{ delay: 0.5, duration: 0.9 }} {...fade}>?</motion.span></span>;
  if (fx === "steam")
    return <span aria-hidden className="pointer-events-none absolute -top-2 left-1/2">{[0, 1, 2, 3].map((i) => <motion.span key={i} className="absolute size-4 rounded-full bg-white/90 ring-2 ring-ink/10" style={{ left: (i % 2 ? 18 : -34) + i * 2 }} initial={{ y: 10, scale: 0.4, opacity: 0 }} animate={{ y: -34 - i * 6, scale: [0.4, 1.2, 1.5], opacity: [0, 1, 0] }} transition={{ duration: 1, delay: i * 0.16, repeat: 1 }} {...fade} />)}</span>;
  if (fx === "glint")
    return <motion.span aria-hidden className="pointer-events-none absolute top-[6%] left-[34%] text-sun" initial={{ scale: 0, rotate: 0, opacity: 0 }} animate={{ scale: [0, 1.4, 0.9, 1.2, 0], rotate: 90, opacity: [0, 1, 1, 1, 0] }} transition={{ duration: 1.3, delay: 0.45 }} {...fade}><Sparkles className="size-7 drop-shadow-[0_2px_0_#14103a] lg:size-9" fill="currentColor" strokeWidth={1.4} /></motion.span>;
  if (fx === "notes")
    return <span aria-hidden className="pointer-events-none absolute top-[8%] left-1/2">{[0, 1, 2, 3].map((i) => <motion.span key={i} className={cn("absolute", i % 2 ? "text-violet" : "text-orange")} initial={{ x: 0, y: 0, opacity: 0, rotate: 0 }} animate={{ x: (i % 2 ? 1 : -1) * (30 + i * 8), y: -40 - i * 12, opacity: [0, 1, 0], rotate: (i % 2 ? 1 : -1) * 25 }} transition={{ duration: 1.5, delay: i * 0.3, repeat: 1 }} {...fade}><Music className="size-5 lg:size-6" strokeWidth={2.6} /></motion.span>)}</span>;
  if (fx === "blush")
    return <span aria-hidden className="pointer-events-none absolute -top-1 left-[56%] text-[#ff5c80]">{[0, 1].map((i) => <motion.span key={i} className="absolute" initial={{ opacity: 0, y: 4, scale: 0.3 }} animate={{ opacity: [0, 1, 0], y: -30 - i * 12, x: i * 16, scale: 0.8 - i * 0.15 }} transition={{ duration: 1.5, delay: i * 0.3 }} {...fade}><Heart className="size-4 lg:size-5" fill="currentColor" strokeWidth={1.5} /></motion.span>)}</span>;
  return <span aria-hidden className="pointer-events-none absolute top-[34%] left-[30%]">{[0, 1].map((i) => <motion.span key={i} className="absolute block size-2.5 rounded-[50%_0_50%_50%] bg-[#5ab8ff]" style={{ rotate: "-45deg", left: i * 26 }} initial={{ y: 0, opacity: 0 }} animate={{ y: 26, opacity: [0, 1, 0] }} transition={{ duration: 1.1, delay: i * 0.35, repeat: 1 }} {...fade} />)}</span>;
}
