"use client";
import { CalendarCheck, Crown, Hourglass, Lightbulb, Link as Chain, type LucideIcon, Map as MapIcon, Puzzle, Scale, Search, UserRoundSearch } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Eagle, type Mood } from "./eagle";

/** Бет түстері. Ақ мәтін тек күлгін, көк және қою фонда, қалғанында қою мәтін тұрады. */
export const TONE = {
  violet: "bg-violet lit", blue: "bg-blue lit", ink: "bg-ink lit", orange: "bg-orange inked", teal: "bg-teal inked", coral: "bg-coral inked", sun: "bg-sun inked", pale: "bg-mist paper", white: "bg-white paper",
} as const;
export type Tone = keyof typeof TONE;

/** Түстің өзі: жол мен белгінің жиегіне */
export const HEX: Record<Tone, string> = { violet: "var(--color-violet)", blue: "var(--color-blue)", ink: "var(--color-ink)", orange: "var(--color-orange)", teal: "var(--color-teal)", coral: "var(--color-coral)", sun: "var(--color-gold)", pale: "var(--color-mist)", white: "#fff" };

const ERAS: Tone[] = ["teal", "blue", "orange", "violet", "coral", "sun"];
export const eraTone = (n: number): Tone => ERAS[(n - 1 + ERAS.length) % ERAS.length];

const MODES: Record<string, { icon: LucideIcon; tone: Tone }> = {
  timeline: { icon: Hourglass, tone: "violet" }, who: { icon: UserRoundSearch, tone: "orange" }, map: { icon: MapIcon, tone: "teal" }, match: { icon: Chain, tone: "blue" }, detective: { icon: Search, tone: "coral" },
  quiz: { icon: Lightbulb, tone: "sun" }, truth: { icon: Scale, tone: "teal" }, puzzle: { icon: Puzzle, tone: "coral" }, boss: { icon: Crown, tone: "orange" }, daily: { icon: CalendarCheck, tone: "violet" },
};
export const modeLook = (id: string) => MODES[id] ?? MODES.quiz;

/** Ойынның белгісі: ақ дөңгелек ішінде, жолдағы аялдамаға ұқсас. */
export function ModeIcon({ id, className }: { id: string; className?: string }) {
  const { icon: Icon, tone } = modeLook(id);
  return <span aria-hidden className={cn("grid size-[92px] shrink-0 place-items-center rounded-full bg-white", className)} style={{ color: tone === "sun" ? "var(--color-ink)" : HEX[tone] }}><Icon className="size-[46%]" strokeWidth={2.3} /></span>;
}

/** Алты дәуірдің белгісі: оба, мұнара, киіз үй, ту, зымыран, Бәйтерек. */
const PAL = [["#19b9bd", "#0b7f86", "#ffcb0f"], ["#8fb4ff", "#4f83ee", "#0c50e8"], ["#ffe7cf", "#d99a63", "#ff6a1a"], ["#5a22d8", "#3c13a0", "#ffcb0f"], ["#e6e4f3", "#a29dc4", "#f5465c"], ["#cfd3ea", "#8f94b8", "#ffcb0f"]];
export function EraArt({ n }: { n: number }) {
  const k = (n - 1 + 6) % 6;
  const [a, b, c] = PAL[k];
  const art = [
    <><circle cx="70" cy="26" r="11" fill={c} /><path d="M4 80C18 44 78 44 92 80Z" fill={a} /><path d="M48 53c22 2 36 12 44 27H56Z" fill={b} /><path d="M39 58V36c0-12 16-12 16 0v22Z" fill={c} /><path d="M47 27c5 0 8 4 8 9v22h-8Z" fill={b} opacity=".55" /><path d="M43 39h3M49 39h3M44 46h7" stroke={a} strokeWidth="2.4" strokeLinecap="round" /></>,
    <><path d="M24 42 48 6l24 36Z" fill={c} /><path d="M48 6l24 36H54Z" fill={b} opacity=".5" /><path d="M36 42 48 8M48 42V8M60 42 48 8" stroke={a} strokeWidth="1.8" /><path d="M27 42h42v42H27Z" fill={a} /><path d="M56 42h13v42H56Z" fill={b} /><path d="M39 84V64c0-11 17-11 17 0v20Z" fill={c} /><path d="M27 50h42" stroke={c} strokeWidth="3" /><path d="M20 84h56" stroke={b} strokeWidth="5" strokeLinecap="round" /></>,
    <><path d="M10 46C16 20 80 20 86 46Z" fill={a} /><path d="M50 27c18 1 32 8 36 19H58Z" fill={b} opacity=".6" /><path d="M38 28c2-8 18-8 20 0Z" fill={c} /><path d="M13 46h70v36H13Z" fill={a} /><path d="M62 46h21v36H62Z" fill={b} opacity=".6" /><path d="M13 46h70v9H13Z" fill={c} /><path d="m17 53 4-5 4 5 4-5 4 5 4-5 4 5 4-5 4 5 4-5 4 5 4-5 4 5 4-5 4 5 4-5" stroke={a} strokeWidth="2" fill="none" /><path d="M39 82V60h18v22Z" fill={b} /><path d="M48 60v22" stroke={c} strokeWidth="2.5" /></>,
    <><path d="M26 90V10" stroke={b} strokeWidth="5" strokeLinecap="round" /><path d="m26 3 5 10H21Z" fill={c} /><path d="M28 18c18-8 28 8 56 0L72 36l12 18c-28 8-38-8-56 0Z" fill={a} /><path d="M56 22c9 2 17 1 28-4L72 36l12 18c-11 4-19 4-28 2Z" fill={b} opacity=".5" /><circle cx="46" cy="36" r="8" fill={c} /><path d="M26 15c-7 4-9 10-6 18" stroke={c} strokeWidth="5" strokeLinecap="round" fill="none" /></>,
    <><path d="M48 4c15 12 18 32 12 56H36C30 36 33 16 48 4Z" fill={a} /><path d="M48 4c15 12 18 32 12 56H48Z" fill={b} opacity=".55" /><path d="M35 40 20 60v12l18-10ZM61 40l15 20v12L58 62Z" fill={c} /><circle cx="48" cy="32" r="8" fill={c} /><circle cx="48" cy="32" r="4" fill={b} /><path d="M39 64h18c1 12-5 18-9 28-4-10-10-16-9-28Z" fill={c} /></>,
    <><path d="M36 86c8-14 9-30 4-46h16c-5 16-4 32 4 46Z" fill={a} /><path d="M48 40h8c-5 16-4 32 4 46H48Z" fill={b} opacity=".6" /><path d="M40 40 28 22M56 40l12-18M44 40l-6-22M52 40l6-22" stroke={a} strokeWidth="3.5" strokeLinecap="round" /><circle cx="48" cy="20" r="15" fill={c} /><path d="M48 5a15 15 0 0 1 0 30c9-8 9-22 0-30Z" fill={b} opacity=".4" /><path d="M26 88h44" stroke={b} strokeWidth="5" strokeLinecap="round" /></>,
  ];
  return art[k];
}
export const EraIcon = ({ n, className }: { n: number; className?: string }) => <svg viewBox="0 0 96 96" aria-hidden className={cn("block size-[78px] shrink-0", className)}><EraArt n={n} /></svg>;

/** Ақ дөңгелектегі дәуір белгісі, жиегі дәуір түсінде */
export function EraStop({ n, className, ring = true }: { n: number; className?: string; ring?: boolean }) {
  return <span aria-hidden className={cn("grid size-[92px] shrink-0 place-items-center rounded-full bg-white", ring && "border-[8px]", className)} style={ring ? { borderColor: HEX[eraTone(n)] } : undefined}><EraIcon n={n} className="size-[64%]" /></span>;
}

/** Бүркіттің артындағы үлкен дөңгелек */
export const Orb = ({ className }: { className?: string }) => <span aria-hidden className={cn("orb pointer-events-none absolute rounded-full bg-white/14", className)} />;

/** Түсті плитка: сол жақта мәтін, оң жақта бүркіт. */
export function Tile({ tone, href, title, text, mood, pic, className, children }: { tone: Tone; href: string; title: ReactNode; text?: ReactNode; mood: Mood; pic: string; className?: string; children?: ReactNode }) {
  return (
    <Link href={href} className={cn("rise group relative block overflow-hidden rounded-hero p-6 sm:p-7", TONE[tone], className)}>
      <h2 className="face relative z-10 max-w-[7em] text-[27px] leading-[1.08]">{title}</h2>
      {text && <p className="relative z-10 mt-2.5 max-w-[9.5em] font-medium">{text}</p>}
      {children}
      <Eagle mood={mood} sizes="300px" className={cn("absolute transition-transform duration-300 ease-out-soft group-hover:-translate-y-2", pic)} />
    </Link>
  );
}

/** Бөлімнің басындағы түсті бет: аты, қысқа түсіндірме, бүркіт. */
export function Banner({ tone, title, text, mood, children, className, top }: { tone: Tone; title: ReactNode; text?: ReactNode; mood?: Mood; children?: ReactNode; className?: string; top?: ReactNode }) {
  return (
    <section className={cn("relative rounded-hero px-5 pt-7 pb-7 sm:px-10 sm:pt-10 sm:pb-10", TONE[tone], mood && "max-sm:pb-[210px] sm:min-h-[300px]", className)}>
      {mood && <div aria-hidden className="absolute inset-0 overflow-hidden rounded-hero"><Orb className="-top-16 -right-20 size-[460px] max-sm:top-auto max-sm:-bottom-44 max-sm:size-[380px]" /><Eagle mood={mood} eager sizes="340px" className="absolute right-[3%] -bottom-5 h-[min(94%,330px)] w-auto object-contain object-right-bottom max-sm:right-1/2 max-sm:h-[208px] max-sm:translate-x-1/2 sm:max-w-[36%]" /></div>}
      <div className={cn("relative", mood && "sm:max-w-[60%]")}>
        {top}
        <h1 className="t-page">{title}</h1>
        {text && <p className="mt-4 max-w-[34em] text-[17px] leading-relaxed sm:text-[18px]">{text}</p>}
        {children}
      </div>
    </section>
  );
}