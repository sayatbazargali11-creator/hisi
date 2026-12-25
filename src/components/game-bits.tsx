"use client";
import { Volume2, VolumeX } from "lucide-react";
import { useMemo } from "react";
import { setMuted, useMuted } from "@/lib/duel-client";
import { cn } from "@/lib/utils";

/** Дыбысты қосып-өшіру: дуэль мен карточка ойыны бірге қолданады. */
export function Mute({ className }: { className?: string }) {
  const muted = useMuted();
  return (
    <button type="button" onClick={() => setMuted(!muted)} aria-label={muted ? "Дыбысты қосу" : "Дыбысты өшіру"} aria-pressed={!muted} className={cn("grid size-11 place-items-center rounded-full bg-white/12 transition-colors hover:bg-white/22", className)}>
      {muted ? <VolumeX size={21} strokeWidth={2.3} /> : <Volume2 size={21} strokeWidth={2.3} />}
    </button>
  );
}

const COLORS = ["#5a22d8", "#ff6a1a", "#ffcb0f", "#19b9bd", "#f5465c", "#0c50e8"];

/** Жеңіс конфеттиі: CSS анимациясы, қозғалысты азайту баптауында globals.css оны өшіреді. */
export function Confetti() {
  const bits = useMemo(() => Array.from({ length: 70 }, (_, i) => ({ left: (i * 37) % 100, dx: `${((i * 53) % 40) - 20}vw`, rot: `${((i * 97) % 720) - 360}deg`, d: `${(i % 14) * 0.08}s`, t: `${2.6 + (i % 7) * 0.25}s`, c: COLORS[i % COLORS.length], w: 7 + (i % 4) * 2 })), []);
  return <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">{bits.map((b, i) => <span key={i} className="confetti absolute -top-6 block rounded-[2px]" style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.6, background: b.c, ["--dx" as string]: b.dx, ["--rot" as string]: b.rot, ["--d" as string]: b.d, ["--t" as string]: b.t }} />)}</div>;
}
