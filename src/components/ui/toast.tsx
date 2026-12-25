"use client";
import { AnimatePresence, motion } from "motion/react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

interface Toast { id: number; text: string; tone: "ink" | "bad" }
let list: Toast[] = [];
let n = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const EMPTY: Toast[] = [];

export function toast(text: string, tone: Toast["tone"] = "ink") {
  const id = ++n;
  list = [...list.slice(-2), { id, text, tone }];
  emit();
  setTimeout(() => { list = list.filter((t) => t.id !== id); emit(); }, 3200);
}

export function Toaster() {
  const items = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => list, () => EMPTY);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-8">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.22 }} className={cn("rounded-full px-6 py-3.5 text-[16px] font-bold text-white shadow-window", t.tone === "bad" ? "bg-bad" : "bg-ink")}>{t.text}</motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
