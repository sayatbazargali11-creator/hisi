"use client";
import { useOnline } from "@/lib/online";
import { cn } from "@/lib/utils";
import { CountUp } from "./count";

/** «Қазір онлайн». Сервер режимі болмаса не сан әлі келмесе, ештеңе көрінбейді: ойдан шығарылған сан болмайды. */
export function Online({ className }: { className?: string }) {
  const n = useOnline();
  if (n === null) return null;
  return (
    <span title="Соңғы бір минутта сайтты ашып отырғандар" className={cn("paper relative z-10 flex w-fit items-center gap-2.5 rounded-full bg-white py-2 pr-4 pl-3.5 text-[15px] leading-tight font-bold shadow-[0_10px_24px_-14px_rgb(20_16_58/0.55)]", className)}>
      <span aria-hidden className="relative flex size-2.5 shrink-0"><span className="live-ping absolute inset-0 rounded-full bg-[#1fbf62]" /><span className="relative size-2.5 rounded-full bg-[#1fbf62]" /></span>
      <span>Қазір онлайн: <CountUp value={n} /></span>
    </span>
  );
}
