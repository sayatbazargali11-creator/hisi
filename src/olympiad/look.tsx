"use client";
/** Олимпиада бөлімінің безендіру бөлшектері: 3D медальдар, флип-сағат, қадамдар, жүлде баспалдағы, билет, дайындық, ұпай шеңбері, подиум. */
import { CalendarCheck, CalendarPlus, Check, ListChecks, PenLine, ScrollText, Ticket as TicketIcon, Trophy, Zap } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { DEGREE, type BoardRow, type OlympCard, type Prize, XP_FOR, endOf, kzClock, kzDay, leftText } from "@/lib/olympiad";
import { cn } from "@/lib/utils";
import type { MedalKind } from "./medals3d";

export type { MedalKind };
export const MEDAL_OF = { i: "gold", ii: "silver", iii: "bronze" } as const satisfies Record<"i" | "ii" | "iii", MedalKind>;
const MEDAL_NAME: Record<MedalKind, string> = { gold: "алтын медаль", silver: "күміс медаль", bronze: "қола медаль" };
const safeId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

/* ───────────── Медаль ───────────── */

const COIN: Record<MedalKind, [string, string, string]> = { gold: ["#fff1bd", "#f2b800", "#a26f00"], silver: ["#ffffff", "#c9d0da", "#7b8597"], bronze: ["#f8d2ad", "#c27a42", "#6f3f1a"] };

/** Жалпақ медаль (SVG): жүлде карточкасында, подиумда және 3D ашылмаған кезде. */
export function MedalCoin({ kind, className, style }: { kind: MedalKind; className?: string; style?: CSSProperties }) {
  const id = safeId(useId());
  const [a, b, c] = COIN[kind];
  const mark = kind === "gold" ? "I" : kind === "silver" ? "II" : "III";
  return (
    <svg viewBox="0 0 100 132" aria-hidden className={cn("block h-auto", className)} style={style}>
      <defs><radialGradient id={`m${id}`} cx="34%" cy="28%" r="78%"><stop offset="0" stopColor={a} /><stop offset="0.55" stopColor={b} /><stop offset="1" stopColor={c} /></radialGradient></defs>
      <path d="M14 0h24l22 50-16 6Z" fill="#5a22d8" />
      <path d="M86 0H62L40 50l16 6Z" fill="#4517b3" />
      <path d="M24 0h5l23 50-4 2Z" fill="#ffcb0f" />
      <path d="M76 0h-5L48 50l4 2Z" fill="#ffcb0f" />
      <circle cx="50" cy="88" r="42" fill={c} />
      <circle cx="50" cy="86" r="40" fill={`url(#m${id})`} />
      <circle cx="50" cy="86" r="31" fill="none" stroke={c} strokeOpacity="0.6" strokeWidth="2.4" strokeDasharray="0.5 5" strokeLinecap="round" />
      <text x="50" y="98" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="900" fontSize={mark.length > 2 ? 27 : 33} fill={c}>{mark}</text>
      <ellipse cx="35" cy="67" rx="13" ry="5.5" fill="#fff" opacity="0.5" transform="rotate(-38 35 67)" />
    </svg>
  );
}

/** three.js медаль сахнасы: hero — үш медаль тербеліп тұрады, drop — бір медаль түсіп келеді. WebGL жоқ болса, жалпақ медаль. */
export function MedalStage({ mode, kind = "gold", className }: { mode: "hero" | "drop"; kind?: MedalKind; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const still = !!useReducedMotion();
  const [state, setState] = useState<"wait" | "on" | "flat">("wait");
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let live = true;
    let stop: (() => void) | null = null;
    import("./medals3d").then(async (m) => {
      await m.ready;
      if (!live) return;
      try { stop = m.createMedals(el, { mode, kind, still }); setState("on"); } catch { setState("flat"); }
    }, () => { if (live) setState("flat"); });
    return () => { live = false; stop?.(); };
  }, [mode, kind, still]);
  return (
    <div ref={host} aria-hidden className={cn("relative", className)}>
      {state !== "on" && (mode === "hero"
        ? <div className={cn("absolute inset-0 flex items-start justify-center gap-[4%] pt-[6%] transition-opacity duration-500", state === "wait" ? "opacity-0" : "opacity-100")}><MedalCoin kind="silver" className="sway mt-[6%] w-[22%]" /><MedalCoin kind="gold" className="sway w-[27%]" style={{ animationDelay: "-1.5s" }} /><MedalCoin kind="bronze" className="sway mt-[9%] w-[21%]" style={{ animationDelay: "-3s" }} /></div>
        : <div className={cn("absolute inset-0 grid place-items-center transition-opacity duration-500", state === "wait" ? "opacity-0" : "opacity-100")}><MedalCoin kind={kind} className="sway w-[46%]" /></div>)}
    </div>
  );
}

/* ───────────── Уақыт ───────────── */

/** Флип-сағат: әр цифр ауысқанда аударылып түседі. */
export function FlipClock({ ms, className, light }: { ms: number; className?: string; light?: boolean }) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86_400), h = Math.floor((s % 86_400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts: [number, string][] = d ? [[d, "күн"], [h, "сағат"], [m, "минут"], [sec, "секунд"]] : [[h, "сағат"], [m, "минут"], [sec, "секунд"]];
  return (
    <div role="timer" aria-label={leftText(ms)} className={cn("flex flex-wrap items-start gap-2.5 sm:gap-3.5", className)}>
      {parts.map(([v, l]) => (
        <div key={l} className="grid justify-items-center gap-1.5">
          <div className="flex gap-1">
            {[...String(v).padStart(2, "0")].map((c, j) => (
              <span key={j} className={cn("flip-cell face tabular h-[1.32em] w-[0.88em] rounded-[0.22em] text-[clamp(30px,4.2vw,52px)] leading-none", light ? "bg-ink text-white" : "bg-white/12 text-white ring-1 ring-white/16")}>
                <span key={c} className="flip-digit">{c}</span>
              </span>
            ))}
          </div>
          <span className="text-[11.5px] font-black tracking-[0.14em] uppercase opacity-70">{l}</span>
        </div>
      ))}
    </div>
  );
}

/** Жыпылықтаған «тікелей эфир» нүктесі */
export const LiveDot = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("relative inline-flex size-2.5", className)}><span className="live-ping absolute inset-0 rounded-full bg-current" /><span className="relative size-2.5 rounded-full bg-current" /></span>
);

/* ───────────── Қалай өтеді ───────────── */

export function Steps({ late }: { late?: number }) {
  const list = [
    { icon: CalendarCheck, tone: "bg-violet text-white", title: "Тіркел", text: "«Қатысамын» батырмасын бас та, күнтізбеңе қосып қой." },
    { icon: Zap, tone: "bg-sun text-ink", title: "Бір сәтте баста", text: late ? `Бәрі бір уақытта бастайды. Басталған соң ${late} минутқа дейін кіруге болады.` : "Бәрі бір уақытта бастайды. Кешігіп кіруге бірнеше минут қана беріледі." },
    { icon: PenLine, tone: "bg-teal text-ink", title: "Шеш", text: "Тест, хронология, карта, дереккөз. Жауап таңдаған сәтте сақталады." },
    { icon: Trophy, tone: "bg-orange text-ink", title: "Жүлде ал", text: "Диплом, бүркітке медаль, XP және HiSi курсына жеңілдік." },
  ];
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {list.map((x, i) => (
        <li key={x.title} className="rise group relative overflow-hidden rounded-card bg-mist p-5 sm:p-6">
          <span aria-hidden className="face tabular absolute -top-3 right-3 text-[84px] leading-none text-ink/[0.06]">0{i + 1}</span>
          <span className={cn("grid size-12 place-items-center rounded-full transition-transform duration-300 ease-out-soft group-hover:-translate-y-1 group-hover:rotate-[-8deg]", x.tone)}><x.icon size={23} strokeWidth={2.4} aria-hidden /></span>
          <h3 className="mt-4 text-[19px] font-bold">{x.title}</h3>
          <p className="mt-1 text-[15px] leading-relaxed text-muted">{x.text}</p>
        </li>
      ))}
    </ol>
  );
}

/* ───────────── Жүлде ───────────── */

const TIERS = [
  { k: "i", kind: "gold", bg: "bg-[linear-gradient(150deg,#fff4c8,#ffd23d)]" },
  { k: "ii", kind: "silver", bg: "bg-[linear-gradient(150deg,#fbfcfe,#d6dce6)]" },
  { k: "iii", kind: "bronze", bg: "bg-[linear-gradient(150deg,#feeadb,#eeb487)]" },
  { k: "part", kind: null, bg: "bg-[linear-gradient(150deg,#f3f1fb,#e2dbfa)]" },
] as const;

/** Жүлде баспалдағы: әр дәреженің шегі, курсқа жеңілдігі, XP-сы және сыйы. */
export function PrizeLadder({ p }: { p: Prize }) {
  const need = { i: `${p.th.i}% және жоғары`, ii: `${p.th.ii}%-дан`, iii: `${p.th.iii}%-дан`, part: "кемі бір тапсырмаға жауап" };
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {TIERS.map((t) => (
        <div key={t.k} className={cn("rise relative isolate flex flex-col overflow-hidden rounded-card p-5 text-ink transition-transform duration-300 ease-out-soft hover:-translate-y-1", t.bg, t.k === "i" && "shine")}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-black tracking-[0.14em] uppercase opacity-60">{t.k === "part" ? "Әр қатысушыға" : "Жүлдегерге"}</p>
              <p className="face mt-1 text-[25px] leading-tight">{DEGREE[t.k].short}</p>
              <p className="mt-0.5 text-[14.5px] font-medium opacity-80">{need[t.k]}</p>
            </div>
            {t.kind ? <MedalCoin kind={t.kind} className="sway w-[52px] shrink-0" /> : <span className="grid size-[52px] shrink-0 place-items-center rounded-full bg-white text-violet"><ScrollText size={26} strokeWidth={2.3} aria-hidden /></span>}
          </div>
          <div className="mt-auto flex items-end justify-between gap-2 pt-5">
            <p>
              <span className="face tabular block text-[36px] leading-none">{p.off[t.k] ? `−${p.off[t.k]}%` : "—"}</span>
              <span className="text-[13px] font-bold opacity-70">курсқа жеңілдік</span>
            </p>
            <span className="tabular rounded-full bg-white/75 px-2.5 py-1 text-[13.5px] font-black">+{XP_FOR[t.k]} XP</span>
          </div>
          <p className="mt-3 border-t border-ink/10 pt-3 text-[14px] font-medium">{t.kind ? `Диплом және бүркітке ${MEDAL_NAME[t.kind]}` : "Қатысушы сертификаты"}</p>
        </div>
      ))}
    </div>
  );
}

/* ───────────── Билет ───────────── */

const utc = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Тіркелген оқушының билеті: күні, уақыты және күнтізбеге қосу. */
export function Ticket({ o, nick, grade, className }: { o: OlympCard; nick: string; grade: string; className?: string }) {
  const page = typeof location === "undefined" ? "" : `${location.origin}/olympiad/${o.id}`;
  const about = `HiSi апталық олимпиадасы бәріне бір сәтте басталады. Басталған соң ${o.late} минутқа дейін кіруге болады. ${page}`;
  const google = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`HiSi олимпиадасы: ${o.title}`)}&dates=${utc(o.startAt)}/${utc(endOf(o))}&details=${encodeURIComponent(about)}`;
  const ics = () => {
    const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
    const body = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HiSi//Olympiad//KK", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      `UID:olymp-${o.id}@historica`, `DTSTAMP:${utc(Date.now())}`, `DTSTART:${utc(o.startAt)}`, `DTEND:${utc(endOf(o))}`,
      `SUMMARY:${esc(`HiSi олимпиадасы: ${o.title}`)}`, `DESCRIPTION:${esc(about)}`, `URL:${page}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc("HiSi олимпиадасы 15 минуттан соң басталады")}`, "TRIGGER:-PT15M", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
    a.download = "hisi-olimpiada.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  return (
    <div className={cn("settle relative grid overflow-hidden rounded-[26px] bg-sun text-ink shadow-[0_18px_40px_-24px_rgb(20_16_58/0.6)] sm:grid-cols-[minmax(0,1fr)_230px]", className)}>
      <span aria-hidden className="ticket-notch top-[-14px] right-[216px] hidden sm:block" />
      <span aria-hidden className="ticket-notch bottom-[-14px] right-[216px] hidden sm:block" />
      <div className="relative p-5 sm:p-7">
        <p className="flex items-center gap-2 text-[12.5px] font-black tracking-[0.16em] uppercase"><TicketIcon size={17} strokeWidth={2.4} aria-hidden />Қатысушы билеті</p>
        <p className="face mt-2 truncate text-[clamp(26px,3vw,34px)] leading-tight">{nick}</p>
        <p className="font-bold opacity-70">{grade}</p>
        <dl className="mt-5 grid grid-cols-3 gap-3 text-[15px]">
          <div><dt className="text-[11.5px] font-black tracking-[0.12em] uppercase opacity-55">Күні</dt><dd className="font-bold">{kzDay(o.startAt)}</dd></div>
          <div><dt className="text-[11.5px] font-black tracking-[0.12em] uppercase opacity-55">Басталуы</dt><dd className="tabular font-bold">{kzClock(o.startAt)}</dd></div>
          <div><dt className="text-[11.5px] font-black tracking-[0.12em] uppercase opacity-55">Ұзақтығы</dt><dd className="font-bold">{o.minutes} мин</dd></div>
        </dl>
      </div>
      <div className="grid content-center justify-items-start gap-3 border-t-2 border-dashed border-ink/25 p-5 sm:justify-items-center sm:border-t-0 sm:border-l-2 sm:p-6">
        <span className="stamp inline-flex items-center gap-1.5 rounded-[10px] border-[3px] border-ok bg-white/40 px-3 py-1 text-[15px] font-black tracking-wide text-ok uppercase"><Check size={17} strokeWidth={3.4} aria-hidden />Тіркелдің</span>
        <div className="flex flex-wrap gap-2 sm:justify-center">
          <a href={google} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-btn bg-ink px-3.5 text-[14px] font-bold text-white transition-colors hover:bg-violet"><CalendarPlus size={16} strokeWidth={2.4} aria-hidden />Google Күнтізбе</a>
          <button type="button" onClick={ics} className="inline-flex h-10 items-center rounded-btn bg-white/70 px-3.5 text-[14px] font-bold transition-colors hover:bg-white">.ics файлы</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Дайындық ───────────── */

const PREP = ["Телефон не ноутбук зарядталған", "Интернет тұрақты", "Олимпиаданы бір құрылғыда, бір бетте ашамын", "Хабарламалар үнсіз режимде"];

/** Олимпиада алдындағы тексеру тізімі: белгілер тек осы бетте, ешқайда жіберілмейді. */
export function Checklist({ className }: { className?: string }) {
  const [on, setOn] = useState<boolean[]>(() => PREP.map(() => false));
  const n = on.filter(Boolean).length;
  return (
    <section className={cn("rounded-card bg-mist p-5 sm:p-6", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[18px] font-bold"><ListChecks size={21} aria-hidden />Дайындал</h2>
        <span className="tabular text-[14px] font-bold text-muted">{n} / {PREP.length}</span>
      </div>
      <ul className="mt-3 grid gap-2">
        {PREP.map((t, i) => (
          <li key={t}>
            <button type="button" aria-pressed={on[i]} onClick={() => setOn((x) => x.map((v, j) => (j === i ? !v : v)))}
              className={cn("flex w-full items-center gap-3 rounded-[16px] px-3.5 py-3 text-left text-[15.5px] font-medium transition-colors duration-200", on[i] ? "bg-ok-soft text-ok" : "bg-white hover:bg-soft")}>
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full ring-2 transition-colors", on[i] ? "pop-in bg-ok text-white ring-ok" : "ring-line")}>{on[i] && <Check size={16} strokeWidth={3.2} aria-hidden />}</span>
              {t}
            </button>
          </li>
        ))}
      </ul>
      {n === PREP.length && <p className="settle mt-3 text-[15px] font-bold text-ok">Дайынсың! Басталарда осы бетке кел.</p>}
    </section>
  );
}

/* ───────────── Нәтиже ───────────── */

/** Пайыз шеңбері: ашылғанда нөлден толады. */
export function ScoreRing({ percent, className, children }: { percent: number; className?: string; children?: ReactNode }) {
  const calm = useReducedMotion();
  const id = safeId(useId());
  const R = 52, C = 2 * Math.PI * R;
  return (
    <div className={cn("relative grid place-items-center", className)}>
      <svg viewBox="0 0 120 120" aria-hidden className="absolute inset-0 size-full -rotate-90">
        <defs><linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffcb0f" /><stop offset="1" stopColor="#ff6a1a" /></linearGradient></defs>
        <circle cx="60" cy="60" r={R} fill="none" stroke="rgb(255 255 255 / 0.13)" strokeWidth="9" />
        <motion.circle cx="60" cy="60" r={R} fill="none" stroke={`url(#r${id})`} strokeWidth="9" strokeLinecap="round" strokeDasharray={C}
          initial={{ strokeDashoffset: calm ? C * (1 - percent / 100) : C }} animate={{ strokeDashoffset: C * (1 - Math.min(100, percent) / 100) }} transition={{ duration: calm ? 0 : 1.5, ease: [0.22, 1, 0.36, 1], delay: 0.25 }} />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

const STEP = [{ h: "h-[118px] sm:h-[140px]", bg: "bg-sun", kind: "gold" }, { h: "h-[86px] sm:h-[104px]", bg: "bg-[#dfe4ec]", kind: "silver" }, { h: "h-[66px] sm:h-[78px]", bg: "bg-[#efc29c]", kind: "bronze" }] as const;

/** Сыныптың алғашқы үш орны: ортада бірінші, солда екінші, оңда үшінші. */
export function Podium({ rows, className }: { rows: BoardRow[]; className?: string }) {
  const top = rows.filter((r) => r.place <= 3).sort((a, b) => a.place - b.place).slice(0, 3);
  if (!top.length) return null;
  const order = [top[1], top[0], top[2]].map((r, i) => ({ r, k: [1, 0, 2][i] }));
  return (
    <div className={cn("grid grid-cols-3 items-end gap-2 overflow-hidden sm:gap-3", className)}>
      {order.map(({ r, k }) => r ? (
        <div key={k} className="grid min-w-0 justify-items-center">
          <MedalCoin kind={STEP[k].kind} className="pop-in mb-1 w-9 sm:w-11" style={{ animationDelay: `${0.7 + k * 0.15}s` }} />
          <p className={cn("max-w-full truncate px-1 text-center text-[14.5px] font-bold sm:text-[16px]", r.me && "text-violet")}>{r.nick}{r.me && " (сен)"}</p>
          <p className="tabular text-[13px] font-bold text-muted">{r.got} / {r.max}</p>
          <div className={cn("podium-up mt-2 grid w-full place-items-start justify-center rounded-t-[18px] pt-2", STEP[k].h, STEP[k].bg)} style={{ animationDelay: `${(2 - k) * 0.12}s` }}>
            <span className="face tabular text-[32px] leading-none text-ink/80 sm:text-[40px]">{r.place}</span>
          </div>
        </div>
      ) : <div key={k} />)}
    </div>
  );
}
