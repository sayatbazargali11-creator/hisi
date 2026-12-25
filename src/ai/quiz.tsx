"use client";
/** ҰБТ форматындағы тест: құрастыру терезесі және чат ішінде тапсыру, нәтижесі қателердің түсіндірмесімен. */
import { BookOpen, Check, ExternalLink, FileQuestion, RotateCcw, X, Zap } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { makeQuiz, submitQuiz } from "@/lib/ai/client";
import { LEVELS, LEVEL_LABEL, type Level, QUIZ_COUNTS, QUIZ_SOURCES, QUIZ_SOURCE_LABEL, type QuizRef, type QuizSource, type QuizView, weekNote } from "@/lib/ai/types";
import { cn } from "@/lib/utils";
import { Btn, Field, Modal, Seg, Spinner, inputCls } from "./kit";

export function QuizBuilder({ open, onClose, theme, topic: initial, conversationId, scope, webAllowed, left, week, onDone }: { open: boolean; onClose: () => void; theme: "light" | "dark"; topic: string; conversationId: string | null; scope: string[]; webAllowed: boolean; left: number; week: { left: number; max: number } | null; onDone: (q: QuizView) => void }) {
  const [topic, setTopic] = useState(initial);
  const [count, setCount] = useState(10);
  const [level, setLevel] = useState<Level>("medium");
  const [source, setSource] = useState<QuizSource>("book");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [seen, setSeen] = useState(initial);
  if (open && initial !== seen) { setSeen(initial); setTopic(initial); setErr(null); }
  const go = async () => {
    setBusy(true); setErr(null);
    const r = await makeQuiz({ topic: topic.trim(), count, level, source, conversationId, scope: source === "web" ? undefined : scope });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    onDone(r.data.quiz);
  };
  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} title="Тест құрастыру" text="Сұрақтар тек табылған дереккөздер бойынша құралады, әр сұрақтың беті не сілтемесі көрсетіледі." theme={theme}>
      <div className="space-y-4">
        <Field label="Тақырып"><input value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 200))} placeholder="Мысалы: Қазақ хандығының құрылуы" className={inputCls} disabled={busy} /></Field>
        <div><p className="mb-1.5 text-[14px] font-bold">Сұрақ саны</p><Seg label="Сұрақ саны" value={count} onChange={setCount} items={QUIZ_COUNTS.map((v) => ({ v: v as number, label: String(v) }))} /></div>
        <div><p className="mb-1.5 text-[14px] font-bold">Деңгейі</p><Seg label="Деңгейі" value={level} onChange={setLevel} items={LEVELS.map((v) => ({ v, label: LEVEL_LABEL[v] }))} /></div>
        <div><p className="mb-1.5 text-[14px] font-bold">Дереккөз</p><Seg label="Дереккөз" value={source} onChange={setSource} items={QUIZ_SOURCES.filter((v) => webAllowed || v === "book").map((v) => ({ v, label: QUIZ_SOURCE_LABEL[v] }))} /></div>
        {err && <p role="alert" className="rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-[14px] text-ai-bad">{err}</p>}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Btn size="lg" onClick={go} disabled={busy || topic.trim().length < 2 || left <= 0}>{busy ? <><Spinner />Құрастырылуда…</> : <><FileQuestion size={18} />Құрастыру</>}</Btn>
          <span className="text-[13.5px] text-ai-muted">{busy ? "Әдетте 20–60 секунд." : left <= 0 ? (week && week.left <= 0 ? weekNote(week) : "Тест құрастыру қазір қолжетімсіз.") : week ? `Тест бір сұраққа саналады. ${weekNote(week)}` : ""}</span>
        </div>
      </div>
    </Modal>
  );
}

function RefLink({ r, openBook }: { r: QuizRef; openBook: (docId: string, page: number) => void }) {
  if (r.kind === "book") return <button type="button" onClick={() => openBook(r.docId, r.page)} className="inline-flex items-center gap-1 text-[13.5px] font-bold text-ai-accent-ink hover:underline"><BookOpen size={14} />{r.title}, {r.label ? `${r.label}-бет` : `PDF ${r.page}-бет`} ↗</button>;
  return <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[13.5px] font-bold text-ai-accent-ink hover:underline">{r.title} · {r.domain}<ExternalLink size={13} /></a>;
}

export function QuizCard({ quiz, onChange, openBook, onRetry }: { quiz: QuizView; onChange: (q: QuizView) => void; openBook: (docId: string, page: number) => void; onRetry?: (q: QuizView) => void }) {
  const [answers, setAnswers] = useState<number[]>(() => quiz.questions.map(() => -1));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const res = quiz.result;
  const done = answers.filter((a) => a >= 0).length;
  const submit = async () => {
    setBusy(true); setErr(null);
    const r = await submitQuiz(quiz.id, answers);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    onChange({ ...quiz, result: r.data.result });
  };
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} aria-label={`Тест: ${quiz.topic}`} className="rounded-[22px] border border-ai-line bg-ai-panel p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-start gap-3">
        <span className="grid size-10 place-items-center rounded-[14px] bg-ai-accent-soft text-ai-accent-ink"><FileQuestion size={20} /></span>
        <div className="min-w-0 flex-1"><p className="text-[12.5px] font-bold tracking-wide text-ai-muted uppercase">Тест · {LEVEL_LABEL[quiz.level]} · {QUIZ_SOURCE_LABEL[quiz.source]}</p><h3 className="font-display text-[19px] leading-tight font-black tracking-[-0.02em]">{quiz.topic}</h3></div>
        {!res && <span className="rounded-full bg-ai-raise px-3 py-1 text-[13px] font-bold tabular-nums">{done}/{quiz.questions.length}</span>}
      </header>
      {res && (
        <div className="mb-4 grid gap-3 rounded-[18px] bg-ai-raise p-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="flex items-baseline gap-2"><span className="font-display text-[44px] leading-none font-black tabular-nums">{res.percent}%</span><span className="text-[15px] text-ai-muted tabular-nums">{res.score}/{res.total}</span></div>
          <div className="space-y-1 text-[14.5px]">
            <p>{res.percent >= 85 ? "Тамаша нәтиже! Тақырыпты жақсы меңгерген." : res.percent >= 60 ? "Жақсы. Қателерді қарап, тағы бір рет қайталап шық." : "Тақырыпты қайталау керек. Төмендегі түсіндірмелер мен беттерді оқып шық."}</p>
            {res.xp > 0 ? <p className="inline-flex items-center gap-1 font-bold text-ai-accent-ink"><Zap size={15} fill="currentColor" />+{res.xp} XP прогреске қосылды</p> : <p className="text-[13px] text-ai-muted">XP берілмеді: кемінде 5 сұрақ, әр сұраққа ойлануға уақыт керек, бір күнде 20 XP-ке дейін беріледі.</p>}
            {res.revise.length > 0 && <p className="text-[13.5px] text-ai-muted"><b className="text-ai-ink">Қайталау керек:</b> {res.revise.join("; ")}</p>}
          </div>
        </div>
      )}
      <ol className="space-y-3">
        {quiz.questions.map((q, i) => {
          const item = res?.items[i];
          return (
            <li key={i} className={cn("rounded-[18px] border p-3.5", item ? (item.ok ? "border-ai-ok/40 bg-ai-ok-soft/50" : "border-ai-bad/40 bg-ai-bad-soft/40") : "border-ai-line")}>
              <p className="mb-2.5 font-bold"><span className="mr-1.5 text-ai-muted tabular-nums">{i + 1}.</span>{q.q}</p>
              <div role="radiogroup" aria-label={`${i + 1}-сұрақ`} className="grid gap-1.5 sm:grid-cols-2">
                {q.options.map((o, j) => {
                  const chosen = item ? item.chosen === j : answers[i] === j;
                  const right = item && item.answer === j;
                  return (
                    <button key={j} type="button" role="radio" aria-checked={chosen} disabled={!!res || busy} onClick={() => setAnswers((a) => a.map((x, k) => (k === i ? j : x)))}
                      className={cn("flex min-h-[44px] items-center gap-2.5 rounded-[14px] border px-3 py-2 text-left text-[15px] transition-colors",
                        right ? "border-ai-ok bg-ai-ok-soft font-bold" : item && chosen ? "border-ai-bad bg-ai-bad-soft" : chosen ? "border-ai-accent bg-ai-accent-soft font-bold" : "border-ai-line hover:bg-ai-raise", res && "cursor-default")}>
                      <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-[12px] font-black", chosen || right ? "border-transparent bg-ai-ink text-ai-panel" : "border-ai-line text-ai-muted")}>{right ? <Check size={13} /> : item && chosen ? <X size={13} /> : "ABCDE"[j]}</span>
                      <span>{o}</span>
                    </button>
                  );
                })}
              </div>
              {item && (
                <div className="mt-2.5 space-y-1 text-[14px]">
                  {!item.ok && item.chosen < 0 && <p className="font-bold text-ai-bad">Жауап берілмеді.</p>}
                  {item.explain && <p><b>Түсіндірме:</b> {item.explain}</p>}
                  {item.ref && <RefLink r={item.ref} openBook={openBook} />}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {err && <p role="alert" className="mt-3 rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-[14px] text-ai-bad">{err}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!res && <Btn size="lg" onClick={submit} disabled={busy || done === 0}>{busy ? <Spinner /> : <Check size={18} />}Тапсыру</Btn>}
        {!res && done < quiz.questions.length && <span className="text-[13.5px] text-ai-muted">Жауапсыз сұрақ қате саналады.</span>}
        {res && onRetry && <Btn tone="soft" onClick={() => onRetry(quiz)}><RotateCcw size={17} />Жаңа тест құрастыру</Btn>}
      </div>
    </motion.section>
  );
}
