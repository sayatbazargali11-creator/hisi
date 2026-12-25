"use client";
import { animate, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Сан көрінген сәтте нөлден өсіп шығады, кейін өзгерсе ескі мәнінен жаңасына жүреді. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const seen = useInView(ref, { once: true });
  const calm = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || !seen) return;
    const start = from.current;
    from.current = value;
    if (calm || start === value) { el.textContent = String(value); return; }
    const run = animate(start, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => { el.textContent = String(Math.round(v)); } });
    return () => run.stop();
  }, [value, seen, calm]);
  return <span ref={ref} className={cn("tabular", className)}>{value}</span>;
}
