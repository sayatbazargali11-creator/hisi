"use client";
/** Бір ойынның сахнасы: түсі мен белгісі түріне қарай, ішінде ойынның өзі, тексерілген соң бүркіттің жауабы мен түсіндірме. */
import { Flame } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type CSSProperties, type ReactNode, useState } from "react";
import { Pop } from "@/components/eagle";
import { TONE } from "@/components/look";
import { type Answer, KIND, type Mark, type TaskKind, type TaskView, isMulti, lessonTitle } from "@/lib/olympiad";
import { cn } from "@/lib/utils";
import { LessonBody, STAGE } from "./games";

const PRAISE = ["Дұрыс!", "Дәл солай!", "Керемет!", "Жарайсың!"];
const SPRING = { type: "spring", stiffness: 380, damping: 26 } as const;

/** Дұрыс жауаптың экранда қалай көрсетілгені ойынның түріне қарай әр түрлі. */
const where = (k: TaskKind) => (k === "order" || k === "match" || k === "puzzle" ? "Дұрысы қате жолдардың астында жазылған." : k === "map" || k === "point" ? "Дұрыс орын жасыл белгімен көрсетілді." : "Дұрыс жауап жасылмен белгіленді.");

function Verdict({ mark, n, streak, kind }: { mark: Mark; n: number; streak: number; kind: TaskKind }) {
  const full = mark.got >= mark.max, part = !full && mark.got > 0;
  return (
    <motion.div role="status" initial={{ opacity: 0, y: 46, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SPRING} className="paper relative mt-9 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 rounded-[28px] bg-white p-4 pr-5 shadow-[0_20px_40px_-22px_rgb(20_16_58/0.7)] sm:gap-x-5 sm:p-5">
      <Pop mood={full ? "win" : part ? "book" : "sad"} sizes="110px" className="-mt-12 h-[104px] w-[82px] sm:row-span-2 sm:-mt-14 sm:h-[128px] sm:w-[104px]" />
        <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5", full && !mark.note && "self-center sm:row-span-2")}>
          <p className={cn("face text-[23px] leading-tight sm:text-[27px]", full ? "text-ok" : part ? "text-[#8a5a00]" : "text-bad")}>{full ? PRAISE[n % PRAISE.length] : part ? "Жартылай дұрыс" : "Қате болды"}</p>
          <motion.span initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...SPRING, delay: 0.18 }} className={cn("tabular rounded-full px-3 py-1 text-[15px] font-black", full ? "bg-sun text-ink" : "bg-mist")}>{full ? `+${mark.got} ұпай` : `${mark.got} / ${mark.max} ұпай`}</motion.span>
          {full && streak > 1 && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...SPRING, delay: 0.32 }} className="tabular inline-flex items-center gap-1.5 rounded-full bg-orange px-3 py-1 text-[15px] font-black text-ink"><Flame size={16} strokeWidth={2.8} aria-hidden className="beat" />Қатарынан {streak}</motion.span>}
        </div>
        {mark.note ? <p className="col-span-2 mt-2 max-w-[70ch] sm:col-span-1 sm:col-start-2 text-[16px] leading-relaxed whitespace-pre-line">{mark.note}</p> : !full && <p className="col-span-2 mt-1.5 text-[15.5px] sm:col-span-1 sm:col-start-2 text-muted">{where(kind)} Есіңде сақта: нәтижеден кейін де қайта қарай аласың.</p>}
    </motion.div>
  );
}

export function LessonStage({ task, i, total, value, onChange, mark, streak = 0, footer, onSettled }: {
  task: TaskView; i: number; total: number; value: Answer | undefined; onChange?: (a: Answer) => void; mark?: Mark; streak?: number;
  /** settled: босс пен Daily-де соққылар көрсетіліп біткенше false */
  footer?: (settled: boolean) => ReactNode;
  /** Босс пен Daily-дің соққылары көрсетіліп біткенде */
  onSettled?: () => void;
}) {
  const { icon: Icon, tone } = STAGE[task.kind];
  const series = task.kind === "boss" || task.kind === "daily";
  const [played, setPlayed] = useState(false);
  const settled = !series || played || !mark;
  const night = tone === "ink";
  return (
    <div className={cn("relative isolate overflow-clip rounded-[32px] p-5 sm:p-8", night ? "night lit" : TONE[tone])} style={{ "--pick": night ? "var(--color-sun)" : "var(--color-ink)", "--pick-ink": night ? "var(--color-ink)" : "#fff" } as CSSProperties}>
      <Icon aria-hidden strokeWidth={1.6} className="orb pointer-events-none absolute -top-10 -right-10 -z-10 size-56 opacity-12 sm:size-72" />
      <header className="mb-7 flex flex-wrap items-center gap-x-4 gap-y-2">
        <motion.span aria-hidden initial={{ scale: 0.4, rotate: -35 }} animate={{ scale: 1, rotate: 0 }} transition={SPRING} className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-ink"><Icon size={27} strokeWidth={2.3} /></motion.span>
        <div className="min-w-0 flex-1"><p className="text-[18px] leading-tight font-black">{lessonTitle(task.kind)}</p><p className="mt-0.5 text-[14.5px] font-medium text-muted">{KIND[task.kind].hint}</p></div>
        <p className="tabular max-w-[92px] text-right text-[14.5px] leading-snug font-bold sm:max-w-none"><span className="block">{i + 1} / {total}</span><span className="block text-muted">{isMulti(task.kind) ? `әр сұраққа ${task.points} ұпай` : `${task.points} ұпай`}</span></p>
      </header>
      <LessonBody task={task} value={value} onChange={onChange} review={mark} onSettled={() => { setPlayed(true); onSettled?.(); }} />
      <AnimatePresence>{mark && settled && <Verdict key="v" kind={task.kind} mark={mark} n={task.n} streak={streak} />}</AnimatePresence>
      {footer?.(settled)}
    </div>
  );
}
