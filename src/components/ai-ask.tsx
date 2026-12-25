"use client";
/** Басты беттегі «HiSi AI-дан сұра» карточкасы: сұрақты жазып жіберсе, HiSi AI ашылып, сұрақ бірден жіберіледі. */
import { ArrowUp, BookOpenCheck } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ASK_MAX, askLater, openAi } from "@/lib/ai/handoff";
import { useAiNew } from "@/lib/ai/news";
import { SERVER } from "@/lib/env";
import { useNav } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { AiMark } from "./ai-mark";
import { TONE } from "./look";

const EXAMPLES = ["Қазақ хандығы қашан құрылды?", "Абылай хан кім болған?", "Алаш партиясы не үшін құрылды?"];

export function AiAsk({ className }: { className?: string }) {
  const nav = useNav();
  const fresh = useAiNew();
  const [text, setText] = useState("");
  if (!SERVER) return null;
  const go = (t: string) => {
    if (!t.trim()) return;
    askLater(t, "ai");
    openAi(() => nav.push("/hisi-ai"));
  };
  const submit = (e: FormEvent) => { e.preventDefault(); go(text); };
  return (
    <section aria-labelledby="ai-ask-title" className={cn("relative overflow-hidden rounded-hero px-5 pt-6 pb-6 sm:px-8 lg:py-7", TONE.ink, className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <span className="absolute -top-28 -left-24 size-[380px] rounded-full bg-violet/45 blur-3xl" />
        <span className="absolute -right-20 -bottom-36 size-[340px] rounded-full bg-[#7a4dff]/30 blur-3xl" />
      </div>
      <div className="relative grid items-center gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex items-start gap-4">
          <AiMark size={58} className="mt-0.5 drop-shadow-[0_6px_18px_rgb(90_34_216/0.55)]" />
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[15px] font-bold text-white/75">HiSi AI{fresh && <span className="rounded-full bg-sun px-2.5 py-0.5 text-[12.5px] font-black text-ink">Жаңа</span>}</p>
            <h2 id="ai-ask-title" className="face mt-1 text-[clamp(26px,3vw,36px)] leading-[1.05]">Тарихтан сұрағың бар ма?</h2>
            <p className="mt-2 flex items-start gap-2 text-[15.5px] leading-snug text-white/80"><BookOpenCheck size={18} strokeWidth={2.2} aria-hidden className="mt-0.5 shrink-0 text-sun" />Жауап оқулықтан алынады, кітаптың беті қоса көрсетіледі.</p>
          </div>
        </div>
        <form onSubmit={submit} className="min-w-0">
          <div className="flex h-14 items-center gap-2 paper rounded-full bg-white pr-1.5 pl-5 shadow-[0_8px_28px_rgb(0_0_0/0.25)] transition-shadow focus-within:ring-4 focus-within:ring-violet/60">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={ASK_MAX} enterKeyHint="send" aria-label="HiSi AI-ға сұрақ" placeholder="Сұрағыңды жаз…" className="h-full min-w-0 flex-1 bg-transparent text-[16.5px] outline-none placeholder:text-muted" />
            <button type="submit" disabled={!text.trim()} aria-label="HiSi AI-дан сұрау" className="grid size-11 shrink-0 place-items-center rounded-full bg-violet text-white transition-[background-color,opacity] hover:bg-[#4a17c4] disabled:opacity-35"><ArrowUp size={21} strokeWidth={2.6} /></button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((q) => <button key={q} type="button" onClick={() => go(q)} className="min-h-11 rounded-full bg-white/10 px-4 text-[15px] font-bold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">{q}</button>)}
          </div>
        </form>
      </div>
    </section>
  );
}
