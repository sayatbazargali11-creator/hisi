"use client";
import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import { cn, fmtNum } from "@/lib/utils";
import { Eagle, type Mood } from "../eagle";

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cn("paper rounded-card bg-mist", className)} {...p} />;
}

export function Badge({ className, tone = "mist", ...p }: ComponentProps<"span"> & { tone?: "mist" | "soft" | "ok" | "bad" | "line" }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[14px] font-bold whitespace-nowrap",
        { mist: "bg-ink/8 text-ink", soft: "bg-soft text-brand-dark", ok: "bg-ok-soft text-ok", bad: "bg-bad-soft text-bad", line: "border text-muted" }[tone],
        className,
      )}
      {...p}
    />
  );
}

/** Прогресс жолағы. Түсі фонға қарай өзгереді (--bar, --track). */
export function Progress({ value, className, label, thick }: { value: number; className?: string; label?: string; thick?: boolean }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div role="progressbar" aria-label={label ?? "Прогресс"} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className={cn("w-full overflow-hidden rounded-full bg-(--track)", thick ? "h-3" : "h-2", className)}>
      <div className="h-full rounded-full bg-(--bar) transition-[width] duration-500 ease-out-soft" style={{ width: `${v}%` }} />
    </div>
  );
}

/** Дөңгелек прогресс */
export function Ring({ value, size = 56, stroke = 7, children, className }: { value: number; size?: number; stroke?: number; children?: ReactNode; className?: string }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  return (
    <div className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bar)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(100, Math.max(0, value)) / 100)} className="transition-[stroke-dashoffset] duration-700 ease-out-soft" style={{ opacity: value > 0 ? 1 : 0 }} />
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Экранға шыққанда саналатын сан */
export function Counter({ value, className, suffix = "" }: { value: number; className?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true });
  const still = useReducedMotion();
  const from = useRef(0);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (still) { from.current = value; queueMicrotask(() => setN(value)); return; }
    const a = animate(from.current, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1], onUpdate: setN });
    from.current = value;
    return () => a.stop();
  }, [seen, value, still]);
  return <span ref={ref} className={cn("tabular", className)}>{fmtNum(n)}{suffix}</span>;
}

/** Жұмсақ пайда болу. delay қатар тұрған карточкаларға арналған. */
export function Reveal({ children, delay = 0, className, y = 14 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -40px 0px" }} transition={{ duration: 0.34, delay: Math.min(delay, 0.3), ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

export function PageHead({ title, text, aside }: { title: ReactNode; text?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5 pb-8">
      <div className="max-w-[720px]">
        <h1 className="t-page">{title}</h1>
        {text && <p className="mt-3.5 max-w-[60ch] text-[17px] leading-relaxed text-muted">{text}</p>}
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2.5">{aside}</div>}
    </header>
  );
}

export function SectionHead({ title, text, aside, className }: { title: ReactNode; text?: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2", className)}>
      <div>
        <h2 className="t-section">{title}</h2>
        {text && <p className="mt-1.5 text-muted">{text}</p>}
      </div>
      {aside}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="page space-y-5 py-4" role="status" aria-label="Жүктеліп жатыр">
      <Skeleton className="h-[380px] rounded-hero" />
      <Skeleton className="h-[320px] rounded-hero" />
      <div className="grid gap-5 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-52 rounded-hero" />)}</div>
    </div>
  );
}

/** Бос күй: не болғанын және әрі қарай не істеуге болатынын айтады */
export function Empty({ title, text, action, className, mood = "sad" }: { title: string; text: string; action?: ReactNode; className?: string; mood?: Mood }) {
  return (
    <div className={cn("paper flex flex-col items-center overflow-hidden rounded-hero bg-mist px-6 pt-9 pb-11 text-center", className)}>
      <Eagle mood={mood} sizes="200px" className="mb-6 h-[190px] w-auto" />
      <p className="t-section">{title}</p>
      <p className="mt-3 max-w-[46ch] text-[17px] leading-relaxed text-muted">{text}</p>
      {action && <div className="mt-7 flex flex-wrap justify-center gap-2.5">{action}</div>}
    </div>
  );
}

export function Notice({ children, tone = "mist", className }: { children: ReactNode; tone?: "mist" | "soft" | "bad" | "ok"; className?: string }) {
  return <div className={cn("rounded-[20px] px-5 py-3.5 text-[15px] leading-relaxed", { mist: "bg-mist text-muted", soft: "bg-soft text-brand-dark", bad: "bg-bad-soft text-bad", ok: "bg-ok-soft text-ok" }[tone], className)}>{children}</div>;
}
