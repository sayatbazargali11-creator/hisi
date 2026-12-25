"use client";
/** HiSi AI бастапқы экраны: бүркіт, сәлемдесу, сұрақ өрісі, мысал сұрақтар. */
import { ArrowUpRight, Info } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { Eagle } from "@/components/eagle";
import type { AiStatus } from "@/lib/ai/types";
import { Link } from "@/lib/nav";

export const EXAMPLES = [
  "Қазақ хандығы қалай құрылды?",
  "Абылай ханның саясатын түсіндір.",
  "ҰБТ-ға 10 тест сұрағын құрастыр.",
  "Алтын Орда неге ыдырады?",
  "Кенесары көтерілісінің себептері қандай?",
  "Маған тарихи даталарды жаттауға көмектес.",
];

const rise = (i: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.32, delay: 0.05 * i, ease: [0.22, 1, 0.36, 1] as const } });

/**
 * find — тегін іздеу режимі таңдалған (не ИИ қолжетімсіз), quizOn — тест құрастыруға болады,
 * canAsk — қандай да бір режим жұмыс істейді (әйтпесе мысалдар өшірулі).
 */
export function Home({ nick, status, admin, composer, hint, find, quizOn, canAsk, onExample }: { nick: string; status: AiStatus | null; admin: boolean; composer: ReactNode; hint: string; find: boolean; quizOn: boolean; canAsk: boolean; onExample: (q: string) => void }) {
  const off = status && !status.ready;
  const examples = EXAMPLES.filter((q) => quizOn || !/тест/i.test(q));
  return (
    <div className="mx-auto flex w-full max-w-[780px] flex-col px-4 pt-[clamp(16px,6vh,72px)] pb-10 sm:px-6">
      <motion.div {...rise(0)} className="flex items-end gap-4">
        <div className="relative w-[84px] shrink-0 sm:w-[104px]" aria-hidden>
          <span className="absolute inset-x-2 bottom-0 h-3 rounded-full bg-ai-accent/20 blur-md" />
          <Eagle mood="book" sizes="104px" eager className="relative w-full" />
        </div>
        <div className="pb-2">
          <p className="text-[17px] font-bold text-ai-accent-ink">Сәлем, {nick}!</p>
          <h1 className="font-display text-[clamp(30px,5vw,44px)] leading-[1.05] font-black tracking-[-0.035em]">Бүгін нені зерттейміз?</h1>
        </div>
      </motion.div>
      <motion.p {...rise(1)} className="mt-3 max-w-[560px] text-[16.5px] leading-relaxed text-ai-muted">
        {find ? "Тарих туралы сұрағыңды жаз. Оқулықтардан керек беттер мен үзінділерді тауып, сөздерін белгілеп беремін." : status?.web ? "Тарих туралы сұрағыңды қой. Жауапты сенімді дереккөздерден тауып, түсіндіріп беремін." : "Тарих туралы сұрағыңды қой. Жауапты оқулықтан тауып, түсіндіріп беремін және кітаптың қай бетінде жазылғанын көрсетемін."}
      </motion.p>
      {off && (
        <motion.div {...rise(2)} role="status" className="mt-5 flex gap-3 rounded-[18px] border border-ai-line bg-ai-warn-soft p-4 text-[15px] leading-relaxed">
          <Info size={20} className="mt-0.5 shrink-0 text-ai-warn" aria-hidden />
          <div>
            <p className="font-bold">ИИ жауаптары әзірге қосылмаған</p>
            {admin
              ? <p className="text-ai-muted">Серверде ANTHROPIC_API_KEY кілті қойылмаған. Оны Vercel баптауларына қосқан соң HiSi AI сұрақтарға жауап бере бастайды. Оған дейін оқушылар кітаптан тегін іздей алады. Кітапхананы толтыру: <Link href="/admin/hisi-ai" className="font-bold text-ai-accent-ink underline">Басқару панелі → HiSi AI</Link>.</p>
              : <p className="text-ai-muted">Қазір кітаптан тегін іздеу жұмыс істейді: сұрағыңды жаз, оқулықтағы керек беттер мен үзінділерді тауып беремін.</p>}
          </div>
        </motion.div>
      )}
      <motion.div {...rise(2)} className="mt-6">{composer}</motion.div>
      {hint && <p className={status?.week ? "tabular mt-2.5 px-2 text-[15px] font-bold" : "mt-2 px-2 text-[13px] text-ai-muted"}>{hint}</p>}
      {/* Мысалдар торы бағанның еніне қарай (PDF ашық тұрса да сыяды), тар жерде көлденең жылжиды */}
      <motion.div {...rise(3)} className="@container mt-8">
        <p className="mb-3 text-[13px] font-bold tracking-wide text-ai-muted uppercase">Мысалы, былай сұра</p>
        <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] @lg:mx-0 @lg:grid @lg:grid-cols-2 @lg:overflow-visible @lg:px-0 @3xl:grid-cols-3">
          {examples.map((q, i) => (
            <li key={q} className="w-[230px] shrink-0 snap-start @lg:w-auto">
              <button type="button" disabled={!canAsk} onClick={() => onExample(q)} className="group flex h-full min-h-[112px] w-full flex-col justify-between rounded-[20px] border border-ai-line bg-ai-panel p-4 text-left transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-ai-accent/50 hover:shadow-[0_14px_30px_-20px_rgb(10_8_30/0.5)] disabled:pointer-events-none disabled:opacity-50">
                <span className="flex items-center justify-between text-[13px] font-black text-ai-accent-ink tabular-nums">{String(i + 1).padStart(2, "0")}<ArrowUpRight size={17} className="text-ai-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ai-accent-ink" aria-hidden /></span>
                <span className="mt-3 text-[15.5px] leading-snug font-bold">{q}</span>
              </button>
            </li>
          ))}
        </ul>
      </motion.div>
      <p className="mt-8 text-center text-[12.5px] leading-relaxed text-ai-muted">{find ? "Тегін іздеу кітаптың өз сөздерін көрсетеді: оларды ИИ жазған жоқ." : status?.web ? "HiSi AI қателесуі мүмкін: маңызды деректерді дереккөздегі бетпен салыстыр." : "HiSi AI тек оқулықтан жауап береді, бірақ қателесуі мүмкін: жауапты кітаптың бетімен салыстыр."} Бұл ресми ҰБТ жауаптары емес.</p>
    </div>
  );
}
