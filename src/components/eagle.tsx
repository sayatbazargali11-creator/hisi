"use client";
import { motion } from "motion/react";
import { type CSSProperties, useEffect, useId } from "react";
import { asset } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** Бүркіттің алты көңіл күйі. Өлшемі — түпнұсқа суреттің ені мен биіктігі. */
const SIZE = { book: [668, 816], fire: [730, 772], cry: [648, 766], sad: [634, 842], win: [880, 814], yawn: [794, 828] } as const;
export type Mood = keyof typeof SIZE;
export const EAGLE_SIZE = SIZE;

let leaning = false;
/** Тінтуір қай жақта жүрсе, бүркіттер сәл сол жаққа еңкейеді. Бүкіл бетке бір тыңдаушы жетеді. */
function useLean() {
  useEffect(() => {
    if (leaning || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    leaning = true;
    const root = document.documentElement;
    let raf = 0;
    let x = 0;
    window.addEventListener("pointermove", (e) => {
      x = (e.clientX / window.innerWidth) * 2 - 1;
      raf ||= requestAnimationFrame(() => { raf = 0; root.style.setProperty("--lean", x.toFixed(3)); });
    }, { passive: true });
  }, []);
}

/** useId-ден шыққан тұрақты сан: әр бүркіт қимылын өз сәтінен бастайды, бәрі бірдей қозғалмайды. */
const phase = (s: string) => ([...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 17) % 600) / 100;

/**
 * Бүркіт тыныс алып, көңіл күйіне қарай қимылдайды: кітап оқиды, секіреді, ашуланады, өксиді, мұңаяды, есінейді (globals.css, «Тірі бет»).
 * enter: экранға кірген сәтте шығып келеді, eager суреттер бет ашылғанда секіріп шығады. still: қимылсыз.
 * Сурет безендіру үшін тұр, мағынасы қасындағы мәтінде. sizes — экрандағы ені, соған қарай кіші не үлкен файл жүктеледі.
 */
export function Eagle({ mood, className, sizes = "420px", eager, still, enter = true }: { mood: Mood; className?: string; sizes?: string; eager?: boolean; still?: boolean; enter?: boolean }) {
  const [w, h] = SIZE[mood];
  const id = useId();
  useLean();
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset(`/eagle/${mood}.webp`)} srcSet={`${asset(`/eagle/${mood}-420.webp`)} 420w, ${asset(`/eagle/${mood}.webp`)} ${w}w`} sizes={sizes} width={w} height={h} alt="" draggable={false} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} style={still ? undefined : ({ "--d": phase(id).toFixed(2) } as CSSProperties)} className={cn("pointer-events-none block h-auto max-w-none select-none", !still && ["eagle", `eagle-${mood}`, enter && (eager ? "eagle-pop" : "eagle-in")], className)} />;
}

/** Көңіл күйі ауысқанда секіріп шығатын бүркіт. */
export function Pop({ mood, className, sizes, eager }: { mood: Mood; className?: string; sizes?: string; eager?: boolean }) {
  return (
    <motion.div key={mood} initial={{ opacity: 0, y: 34, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 24 }} style={{ transformOrigin: "50% 100%" }} className={className}>
      <Eagle mood={mood} sizes={sizes} eager={eager} enter={false} className="h-full w-full object-contain object-bottom" />
    </motion.div>
  );
}
