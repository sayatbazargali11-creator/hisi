"use client";
/** Видеосабақ беттерінің ортақ қозғалыстары мен белгілері: еңкею, кезекпен шығу, ойын белгілері, нәтиже шеңбері. */
import { Gift, Lock } from "lucide-react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { PointerEvent, ReactNode } from "react";
import { TONE } from "@/components/look";
import { type TaskKind, lessonTitle } from "@/lib/olympiad";
import { cn } from "@/lib/utils";
import { STAGE } from "./games";

export const EASE = [0.22, 1, 0.36, 1] as const;
export const SPRING = { type: "spring", stiffness: 360, damping: 26 } as const;

/** Балалары бірінен соң бірі көтеріліп шығады. */
export const stagger = (gap = 0.08, delay = 0.05) => ({ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } });
export const lift = { hidden: { opacity: 0, y: 26 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } };
export const pop = { hidden: { opacity: 0, scale: 0.5 }, show: { opacity: 1, scale: 1, transition: SPRING } };

/** Афиша курсорға қарай еңкейеді, үстінен жарық жүреді. Тек тінтуірмен, қозғалысты азайту қосулы болса — тұрақты. */
export function Tilt({ children, className, max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const calm = useReducedMotion();
  const px = useMotionValue(0.5), py = useMotionValue(0.5), on = useMotionValue(0);
  const soft = { stiffness: 170, damping: 18, mass: 0.6 };
  const rotateX = useSpring(useTransform(py, [0, 1], [max, -max]), soft);
  const rotateY = useSpring(useTransform(px, [0, 1], [-max, max]), soft);
  const gx = useTransform(px, (v) => v * 100), gy = useTransform(py, (v) => v * 100);
  const glare = useMotionTemplate`radial-gradient(420px circle at ${gx}% ${gy}%, rgb(255 255 255 / 0.28), transparent 60%)`;
  const opacity = useSpring(on, { stiffness: 200, damping: 30 });
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (calm || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width);
    py.set((e.clientY - r.top) / r.height);
    on.set(1);
  };
  const leave = () => { px.set(0.5); py.set(0.5); on.set(0); };
  return (
    <motion.div onPointerMove={move} onPointerLeave={leave} style={{ rotateX, rotateY, transformPerspective: 1100 }} className={cn("relative", className)}>
      {children}
      <motion.span aria-hidden style={{ background: glare, opacity }} className="pointer-events-none absolute inset-0 z-20 rounded-[inherit]" />
    </motion.div>
  );
}

/** Бір ойынның кішкентай белгісі. */
export function GameIcon({ kind, className, size = 18 }: { kind: TaskKind; className?: string; size?: number }) {
  const { icon: Icon, tone } = STAGE[kind];
  return <span title={lessonTitle(kind)} className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone === "ink" ? "bg-ink text-sun" : TONE[tone], className)}><Icon size={size} strokeWidth={2.3} aria-hidden /></span>;
}

/** Сабақта не курста кездесетін ойындар: белгілері қабаттасып тұрады. */
export function GameStack({ kinds, max = 6, className, ring = "ring-white" }: { kinds: TaskKind[]; max?: number; className?: string; ring?: string }) {
  if (!kinds.length) return null;
  const rest = kinds.length - max;
  return (
    <span className={cn("inline-flex items-center", className)} role="img" aria-label={`Ойындар: ${kinds.map(lessonTitle).join(", ")}`}>
      {kinds.slice(0, max).map((k, i) => <GameIcon key={k} kind={k} size={15} className={cn("size-8 ring-2 transition-transform duration-300 ease-out-soft group-hover/card:-translate-y-1", ring, i > 0 && "-ml-1.5")} />)}
      {rest > 0 && <span className={cn("tabular -ml-1.5 grid size-8 place-items-center rounded-full bg-mist text-[12.5px] font-black text-ink ring-2", ring)}>+{rest}</span>}
    </span>
  );
}

export function GiftChip({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full bg-sun px-3 text-[13px] font-extrabold text-ink", className)}><Gift size={15} strokeWidth={2.5} aria-hidden />Бонус файл{n > 1 ? ` · ${n}` : ""}</span>;
}

/** Видеодан кейінгі ойындар: видео көрілгенше құлыпта, көрілген сәтте бірінен соң бірі ашылады. */
export function GameLoot({ kinds, open }: { kinds: TaskKind[]; open: boolean }) {
  if (!kinds.length) return null;
  return (
    <motion.ul key={open ? "open" : "shut"} variants={stagger(0.09, 0.1)} initial={open ? "hidden" : false} animate="show" aria-label="Осы сабақтың ойындары" className="flex flex-wrap gap-2">
      {kinds.map((k) => (
        <motion.li key={k} variants={{ hidden: { opacity: 0, scale: 0.4, rotate: -25 }, show: { opacity: 1, scale: 1, rotate: 0, transition: SPRING } }}
          className={cn("flex items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-[14px] font-bold", open ? "bg-white shadow-[0_6px_16px_-10px_rgb(20_16_58/0.5)]" : "bg-white/60 text-muted")}>
          {open ? <GameIcon kind={k} size={16} className="size-8" /> : <span className="grid size-8 place-items-center rounded-full bg-line text-muted"><Lock size={14} strokeWidth={2.6} aria-label="жабық" /></span>}
          {lessonTitle(k)}
        </motion.li>
      ))}
    </motion.ul>
  );
}

/** Нәтиже шеңбері: нөлден толады. */
export function ScoreRing({ value, size = 132, stroke = 13, color, track, children }: { value: number; size?: number; stroke?: number; color: string; track: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {value > 0 && <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: Math.min(1, value / 100) }} transition={{ duration: 1.2, ease: EASE, delay: 0.15 }} />}
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}
