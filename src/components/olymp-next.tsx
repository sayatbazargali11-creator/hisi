"use client";
import { ArrowRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { type OlympCard, clockText, endOf, kzWhen, lateOf, leftText } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { cn } from "@/lib/utils";
import { LiveDot, MedalCoin } from "@/olympiad/look";

/** Басты беттегі жолақ: ең жақын олимпиада, тәулік қалғанда секунд санағышы шығады. Жарияланған олимпиада жоқ болса, ештеңе көрсетілмейді. */
export function OlympNext({ className }: { className?: string }) {
  const [x, setX] = useState<{ next: OlympCard | null; off: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<{ now: number; next: OlympCard | null }>("/olympiad?next").then((r) => { if (live && r.ok) setX({ next: r.data.next, off: r.data.now - Date.now() }); });
    return () => { live = false; };
  }, []);
  const o = x?.next;
  const at = now + (x?.off ?? 0);
  // Тәулік қалғанда әр секунд, әйтпесе минутына бір рет жаңарады
  const soon = !!o && o.startAt - at < 86_400_000;
  useEffect(() => {
    if (!o) return;
    const t = setInterval(() => setNow(Date.now()), soon ? 1000 : 30_000);
    return () => clearInterval(t);
  }, [o, soon]);
  if (!o || at >= endOf(o)) return null;
  const live = at >= o.startAt;
  const open = at < lateOf(o);
  const left = live ? (open ? lateOf(o) : endOf(o)) - at : o.startAt - at;
  return (
    <Link href={`/olympiad/${o.id}`} className={cn("night lit shine group relative isolate flex flex-wrap items-center gap-x-5 gap-y-3 overflow-hidden rounded-hero px-5 py-5 text-white transition-transform duration-300 ease-out-soft hover:-translate-y-0.5 sm:px-8", className)}>
      <span aria-hidden className="stars" />
      <MedalCoin kind="gold" className="sway relative w-11 shrink-0 sm:w-12" />
      <span className="relative min-w-[200px] flex-1">
        <span className="flex items-center gap-2 text-[14px] font-bold text-white/75">{live && <LiveDot className="text-[#5ee08f]" />}{live ? "Олимпиада жүріп жатыр" : `Апталық олимпиада · ${kzWhen(o.startAt)}`}</span>
        <span className="block text-[19px] leading-snug font-bold">{o.title}</span>
      </span>
      <span className="relative flex flex-wrap items-center gap-2.5">
        <span className="rounded-full bg-white/12 px-3.5 py-1.5 text-[14.5px] font-bold">
          {live ? (open ? "Кіру жабылуына " : "Аяқталуына ") : "Басталуына "}
          <span className="face tabular text-sun">{soon || live ? clockText(left) : leftText(left)}</span>
        </span>
        {o.mine ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5ee08f] px-3.5 py-1.5 text-[14.5px] font-bold text-ink"><Check size={16} strokeWidth={3} aria-hidden />Тіркелдің</span>
          : open && <span className="inline-flex items-center gap-1.5 rounded-full bg-orange px-4 py-1.5 text-[14.5px] font-bold text-white">Қатысамын<ArrowRight size={16} strokeWidth={2.6} aria-hidden className="transition-transform group-hover:translate-x-0.5" /></span>}
      </span>
    </Link>
  );
}
