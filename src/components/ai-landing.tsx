"use client";
/**
 * Лендингтегі HiSi AI бөлігі: чаттың көрнекі мысалы (экранға кірген кезде бір рет «жазылады»).
 * Мысал нақты жауап емес: үстінде «Көрнекі мысал» деп жазылған.
 */
import { ArrowUp, BookOpen } from "lucide-react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AiMark } from "./ai-mark";

const QUESTION = "Қазақ хандығы қашан құрылды?";
/** Жауап бөліктері: b — қалың, c — сілтеме белгісі. */
const ANSWER: { t: string; b?: boolean; c?: number }[] = [
  { t: "Қазақ хандығы XV ғасырдың ортасында құрылды. Құрылған жылы ретінде көбіне " },
  { t: "1465 жыл", b: true },
  { t: " аталады." },
  { t: "", c: 1 },
  { t: " Хандықтың негізін Керей мен Жәнібек сұлтандар қалады." },
  { t: "", c: 1 },
];
const TOTAL = ANSWER.reduce((n, x) => n + x.t.length, 0);

export function AiDemo() {
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, amount: 0.4 });
  const still = useReducedMotion();
  const [step, setStep] = useState(0);
  const [chars, setChars] = useState(0);
  const go = still ? (seen ? 4 : 0) : step;
  const n = still ? TOTAL : chars;

  useEffect(() => {
    if (!seen || still) return;
    const t = [setTimeout(() => setStep(1), 300), setTimeout(() => setStep(2), 1000), setTimeout(() => setStep(3), 2000)];
    return () => t.forEach(clearTimeout);
  }, [seen, still]);
  useEffect(() => {
    if (step !== 3 || still) return;
    if (chars >= TOTAL) { const t = setTimeout(() => setStep(4), 350); return () => clearTimeout(t); }
    const t = setTimeout(() => setChars((c) => Math.min(TOTAL, c + 3)), 28);
    return () => clearTimeout(t);
  }, [step, chars, still]);

  // Жауаптың көрінетін бөлігі (жазылып жатқандай)
  let left = n;
  const parts: ReactNode[] = [];
  ANSWER.forEach((x, i) => {
    if (x.c) { if (left > 0 || n >= TOTAL) parts.push(<sup key={i} className="mx-0.5 rounded-[5px] bg-soft px-1 text-[11px] font-bold text-violet">{x.c}</sup>); return; }
    if (left <= 0) return;
    const s = x.t.slice(0, left);
    left -= x.t.length;
    parts.push(x.b ? <strong key={i}>{s}</strong> : <span key={i}>{s}</span>);
  });

  return (
    <div ref={box} className="paper relative rounded-hero bg-white p-4 shadow-[0_30px_80px_rgb(0_0_0/0.35)] sm:p-6" aria-label="HiSi AI чатының көрнекі мысалы" role="figure">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-3.5">
        <p className="flex items-center gap-2.5 text-[17px] font-black"><AiMark size={32} />HiSi AI</p>
        <span className="rounded-full bg-mist px-3 py-1 text-[13px] font-bold">Көрнекі мысал</span>
      </div>
      <div className="min-h-[360px] py-5 sm:min-h-[340px]">
        {go >= 1 && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end"><p className="max-w-[85%] rounded-[20px] rounded-br-[6px] bg-soft px-4 py-2.5 text-[16px]">{QUESTION}</p></motion.div>}
        {go >= 2 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 flex items-start gap-3">
            <AiMark size={30} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              {go === 2 ? <p className="flex items-center gap-2 py-1 text-[15px] text-muted"><span className="ai-dots inline-flex gap-0.5 text-violet"><span>•</span><span>•</span><span>•</span></span>Оқулықтан іздеп жатыр…</p>
                : <p className="text-[16px] leading-relaxed">{parts}</p>}
              {go >= 4 && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-[18px] border border-line p-3.5">
                  <p className="text-[12.5px] font-bold tracking-wide text-muted uppercase">Кітаптағы беттері</p>
                  <p className="mt-2 flex items-center gap-2 text-[15px]"><span className="grid size-5 shrink-0 place-items-center rounded-[6px] bg-soft text-[11px] font-bold text-violet">1</span><BookOpen size={15} aria-hidden className="shrink-0 text-muted" /><span className="min-w-0"><span className="font-bold">Қазақстан тарихы, оқулық</span> <span className="whitespace-nowrap text-muted">· 12-бет</span></span></p>
                  <span className="ai-halo mt-3 inline-flex h-9 items-center rounded-full bg-soft px-3.5 text-[14px] font-bold text-violet">PDF ашу · 12-бет ↗</span>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </div>
      <div aria-hidden className="flex h-13 items-center gap-2 rounded-full border border-line bg-mist pr-1.5 pl-4 text-[15px] text-muted">
        <span className="flex-1 truncate">Кез келген сұрағыңды қой…</span>
        <span className="grid size-10 place-items-center rounded-full bg-violet text-white"><ArrowUp size={19} strokeWidth={2.6} /></span>
      </div>
    </div>
  );
}
