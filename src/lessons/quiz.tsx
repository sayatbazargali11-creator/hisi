"use client";
/** Видеодан кейінгі тапсырмалар: бір-бірден ашылатын сахналар, ұпай жолағы (өту шегімен) және нәтиже. Ұпай мен дұрыс жауап серверден келеді. */
import { ArrowLeft, ArrowRight, Award, Check, Flame, Gift, Play, RotateCcw, Trophy, X, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { CountUp } from "@/components/count";
import { Eagle } from "@/components/eagle";
import { Confetti } from "@/components/game-bits";
import { Button, ButtonLink } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Link } from "@/lib/nav";
import { rightOf } from "@/lib/kz";
import { type Answer, type Mark, type TaskView, isMulti, lessonTitle, maxOf } from "@/lib/olympiad";
import { api } from "@/lib/remote";
import { cn } from "@/lib/utils";
import { PASS, QUIZ_XP, type QuizAttempt, type QuizResult, VIDEO_XP, type VideoCard, lessonHref } from "@/lib/videos";
import { EASE, SPRING, ScoreRing, lift, stagger } from "./bits";
import { STAGE, isFull } from "./games";
import { LessonStage } from "./stage";

const CTA = "shadow-[0_6px_0_#c99700] hover:-translate-y-px active:translate-y-1 active:shadow-[0_2px_0_#c99700]";

/** Тапсырманың қысқа атауы: қате кеткен жерді көрсету үшін. */
const nameOf = (t: TaskView) => ("q" in t ? t.q : "title" in t ? t.title : t.clues[0] ?? lessonTitle(t.kind));
const single = (t: TaskView) => !isMulti(t.kind) && t.kind !== "order" && t.kind !== "match" && t.kind !== "puzzle";

/** Сабақтың нәтижесі: алдымен нақты сан мен қатенің түсіндірмесі, содан кейін келесі сабақ. */
export function ResultCard({ r, collectionId, attempt, noQuiz, next, gifts = 0, party, onRetry, onReview, onVideo }: {
  r: QuizResult; collectionId: string; attempt?: QuizAttempt; noQuiz?: boolean; next?: VideoCard;
  /** Осы сабақты аяқтағанда ашылатын бонус файлдардың саны. */
  gifts?: number; party?: boolean; onRetry?: () => void; onReview?: () => void; onVideo?: () => void;
}) {
  const tasks = attempt?.tasks ?? [];
  const wrong = tasks.filter((t) => { const m = attempt?.marks[t.n]; return !m || m.got < m.max; });
  const summary = tasks.length ? rightOf(tasks.length - wrong.length, tasks.length, tasks.every(single) ? "сұрақтың" : "тапсырманың") : "";
  const text = !r.passed
    ? `Сабақтан өту үшін кемі ${PASS}% керек. Түсіндірмелерді оқып, қайта тапсыр.`
    : r.xp > 0
      ? (noQuiz ? "Видео көрілді, сабақ аяқталды." : `XP бірінші тапсырудың нәтижесіне қарай: видео үшін ${VIDEO_XP}, тапсырма үшін ${QUIZ_XP}-ға дейін.`)
      : "Бұл сабақтың XP-і бұрын берілген: қайта тапсырғанда XP қосылмайды.";
  return (
    <section id="lesson-quiz" aria-live="polite" className={cn("relative isolate scroll-mt-24 overflow-hidden rounded-[32px] p-6 sm:p-10", r.passed ? "night lit" : "paper bg-mist")}>
      {r.passed && <span aria-hidden className="stars -z-10" />}
      {r.passed && party && <Confetti />}
      <motion.div variants={stagger(0.12, 0.1)} initial="hidden" animate="show" className="flex flex-wrap items-center gap-x-9 gap-y-6">
        {!noQuiz && (
          <motion.div variants={lift}>
            <ScoreRing value={r.percent} color={r.passed ? "var(--color-sun)" : "var(--color-coral)"} track={r.passed ? "rgb(255 255 255 / 0.16)" : "var(--color-line)"}>
              <span className="face text-[30px]"><CountUp value={Math.round(r.percent)} />%</span>
            </ScoreRing>
          </motion.div>
        )}
        <motion.div variants={lift} className="min-w-0 flex-[1_1_300px]">
          <h2 className="face text-[clamp(28px,4vw,46px)] leading-[1.02] tracking-[-0.02em]">{!r.passed ? "Тағы бір рет көр" : r.finished ? "Курс аяқталды!" : "Сабақ аяқталды!"}</h2>
          {summary && <p className="mt-3 text-[19px] leading-snug font-bold sm:text-[21px]">{summary}</p>}
          <p className="tabular mt-3 flex flex-wrap items-center gap-2 text-[16px] font-bold">
            {r.xp > 0 && <motion.span initial={{ scale: 0, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...SPRING, delay: 0.75 }} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-sun px-4 text-[20px] font-black text-ink"><Zap size={19} fill="currentColor" aria-hidden />+<CountUp value={r.xp} /> XP</motion.span>}
            {!noQuiz && <span className={cn("rounded-full px-3.5 py-2", r.passed ? "bg-white/12" : "bg-white")}>{r.got} / {r.max} ұпай · өту шегі {PASS}%</span>}
            {r.passed && gifts > 0 && <a href="#lesson-bonus" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-ink"><Gift size={18} strokeWidth={2.5} aria-hidden />Бонус файл ашылды</a>}
          </p>
          <p className={cn("mt-4 max-w-[60ch] text-[16px] leading-relaxed", r.passed ? "text-white/78" : "text-muted")}>{text}</p>
        </motion.div>
        <Eagle mood={r.passed ? "win" : "sad"} sizes="190px" className="mx-auto w-[128px] shrink-0 sm:w-[176px]" />
      </motion.div>

      {wrong.length > 0 && (
        <div className="paper mt-8 rounded-[26px] bg-white p-5 text-ink sm:p-7">
          <h3 className="text-[19px] font-bold">Мынаны тағы бір қарап шық</h3>
          <ul className="mt-3 divide-y divide-line">
            {wrong.map((t) => <li key={t.n} className="py-3 first:pt-0 last:pb-0"><p className="text-[16.5px] leading-snug font-bold">{nameOf(t)}</p>{attempt?.marks[t.n]?.note && <p className="mt-1 max-w-[70ch] text-[16px] leading-relaxed whitespace-pre-line">{attempt.marks[t.n].note}</p>}</li>)}
          </ul>
          {onReview && <button type="button" onClick={onReview} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[16px] font-bold text-violet hover:underline">Дұрыс жауаптарды көру<ArrowRight size={18} aria-hidden /></button>}
        </div>
      )}

      {r.passed && r.next && !r.finished && (
        <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.55 }}>
          <Link href={lessonHref(collectionId, r.next)} className="group mt-8 flex flex-col gap-4 overflow-hidden rounded-[26px] bg-white/10 p-3 ring-1 ring-white/15 transition-colors ring-inset hover:bg-white/16 sm:flex-row sm:items-center sm:gap-6">
            <span className="relative block aspect-video w-full shrink-0 overflow-hidden rounded-[18px] bg-violet sm:w-[260px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {next?.cover && <img src={next.cover} alt="" className="size-full object-cover transition-transform duration-500 ease-out-soft group-hover:scale-[1.05]" />}
              <span aria-hidden className="absolute inset-0 grid place-items-center"><span className="glow grid size-14 place-items-center rounded-full bg-sun text-ink"><Play size={22} fill="currentColor" className="translate-x-0.5" /></span></span>
            </span>
            <span className="min-w-0 flex-1 px-2 pb-2 sm:px-0 sm:pb-0">
              <span className="block text-[16px] font-bold text-sun">Келесі сабаққа өту</span>
              <span className="face mt-1 block text-[clamp(20px,2.4vw,28px)] leading-[1.12]">{r.next.no}. {r.next.title}</span>
            </span>
            <ArrowRight size={28} strokeWidth={2.4} aria-hidden className="mr-4 hidden shrink-0 transition-transform duration-300 group-hover:translate-x-1.5 sm:block" />
          </Link>
        </motion.div>
      )}

      <div className="mt-7 flex flex-wrap gap-2.5">
        {r.passed && r.cert && <ButtonLink href={`/videos/${collectionId}/certificate`} variant="play" size="lg" className={CTA}><Award size={21} aria-hidden />Сертификатты алу</ButtonLink>}
        {r.passed && !r.next && <ButtonLink href="/videos" variant={r.cert ? "ghost" : "play"} size="lg" className={r.cert ? "text-white hover:bg-white/12 hover:text-white" : CTA}>Менің курстарым</ButtonLink>}
        {!r.passed && onRetry && <Button variant="play" size="lg" className={CTA} onClick={onRetry}><RotateCcw size={18} aria-hidden />Қайта тапсыру</Button>}
        {!r.passed && onVideo && <Button variant="outline" size="lg" onClick={onVideo}>Видеоны қайта қарау</Button>}
        {onReview && wrong.length === 0 && <Button variant="ghost" className={cn(r.passed && "text-white hover:bg-white/12 hover:text-white")} onClick={onReview}>Жауаптарды қарау</Button>}
        {r.passed && onRetry && <Button variant="ghost" className="text-white hover:bg-white/12 hover:text-white" onClick={onRetry}><RotateCcw size={17} aria-hidden />Қайта тапсыру</Button>}
        {r.passed && onVideo && <Button variant="ghost" className="text-white hover:bg-white/12 hover:text-white" onClick={onVideo}><ArrowLeft size={17} aria-hidden />Видеоға қайту</Button>}
      </div>
    </section>
  );
}

const full = (m: Mark | undefined) => !!m && m.got >= m.max;

/** Жиналған ұпай мен өту шегі бір жолақта: жолақ белгіге жетсе, сабақтан өтесің. */
function PassBar({ got, max }: { got: number; max: number }) {
  const v = max ? Math.min(1, got / max) : 0;
  const ok = got * 100 >= PASS * max;
  return (
    <div className="min-w-0 flex-[1_1_220px]">
      <div className="tabular mb-1.5 flex justify-between gap-3 text-[14.5px] font-bold"><span><CountUp value={got} /> / {max} ұпай</span><span className={ok ? "text-ok" : "text-muted"}>{ok ? "Өту шегінен астың" : `Өту шегі ${PASS}%`}</span></div>
      <div role="progressbar" aria-label="Жиналған ұпай" aria-valuemin={0} aria-valuemax={max} aria-valuenow={got} className="relative h-3 rounded-full bg-line">
        <motion.span initial={false} animate={{ width: `${v * 100}%` }} transition={{ duration: 0.8, ease: EASE }} className={cn("block h-full rounded-full transition-colors duration-500", ok ? "bg-ok" : "bg-violet")} />
        <span aria-hidden className={cn("absolute -top-1 h-5 w-1 -translate-x-1/2 rounded-full ring-2 ring-white transition-colors", ok ? "bg-ok" : "bg-ink")} style={{ left: `${PASS}%` }} />
      </div>
    </div>
  );
}

const slide = {
  in: (d: number) => ({ opacity: 0, x: 70 * d, scale: 0.98 }),
  on: { opacity: 1, x: 0, scale: 1 },
  out: (d: number) => ({ opacity: 0, x: -70 * d, scale: 0.98 }),
};
/** Хронологияда бастапқы рет те жауап: оқушы ештеңені жылжытпай-ақ тексере алады. */
const initial = (t: TaskView): Answer | undefined => (t.kind === "order" ? t.items.map((_, i) => i) : undefined);

/**
 * Тапсырмалар бір-бірден: жауапты таңдап «Тексеру» басылады, сервер ұпай мен дұрыс жауапты қайтарады (жауап өзгертілмейді).
 * Соңғысынан кейін «Нәтижені көру» шығады.
 */
export function QuizPanel({ id, collectionId, title, start, next, gifts, onResult, onRetry, onVideo }: {
  id: string; collectionId: string; title: string; start: QuizAttempt; next?: VideoCard; gifts: number; onResult: (r: QuizResult) => void; onRetry: () => void; onVideo: () => void;
}) {
  const [a, setA] = useState(start);
  const order = a.tasks;
  const [[i, dir], setAt] = useState<[number, number]>(() => [Math.max(0, order.findIndex((t) => a.answers[t.n] === undefined)), 1]);
  const [draft, setDraft] = useState<Record<number, Answer>>({});
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"play" | "result" | "review">(start.result ? "result" : "play");
  const [party, setParty] = useState(!start.result);
  const [told, setTold] = useState(!!start.result);
  /** Босс пен Daily-дің соққылары көрсетіліп жатқанда нәтижесі жоғарғы жолақта ерте көрінбейді. */
  const [hold, setHold] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);

  /** Нәтиже туралы бетке бір-ақ рет айтылады (XP хабары, сабақтың күйі жаңарады). */
  const tell = () => { if (a.result && !told) { setTold(true); onResult(a.result); } };
  const top = () => box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const go = (j: number) => { setHold(null); setAt(([x]) => [j, j >= x ? 1 : -1]); top(); };
  const back = () => { tell(); onVideo(); };

  if (mode === "result" && a.result) return <ResultCard r={a.result} collectionId={collectionId} attempt={a} next={next} gifts={gifts} party={party} onRetry={onRetry} onVideo={onVideo} onReview={() => { setParty(false); setAt([0, 1]); setMode("review"); }} />;
  if (!order.length) return null;
  const task = order[Math.min(i, order.length - 1)];
  const answered = a.answers[task.n] !== undefined;
  const mark = a.marks[task.n];
  const shown = (n: number): Mark | undefined => (n === hold ? undefined : a.marks[n]);
  const value = answered ? a.answers[task.n] : draft[task.n] ?? initial(task);
  const left = order.findIndex((t, j) => j > i && a.answers[t.n] === undefined);
  const after = left >= 0 ? left : order.findIndex((t) => a.answers[t.n] === undefined);
  let streak = 0;
  for (let j = i; j >= 0 && full(shown(order[j].n)); j--) streak++;

  const check = async () => {
    if (value === undefined || !isFull(value)) { toast("Алдымен жауапты толық таңда.", "bad"); return; }
    setBusy(true);
    const r = await api<{ mark: Mark; result: QuizResult | null }>(`/videos/v/${id}`, { method: "POST", body: { t: "quiz-answer", n: task.n, value } });
    setBusy(false);
    if (!r.ok) { toast(r.error, "bad"); return; }
    if (task.kind === "boss" || task.kind === "daily") setHold(task.n);
    setA((x) => ({ ...x, answers: { ...x.answers, [task.n]: value }, marks: { ...x.marks, [task.n]: r.data.mark }, result: r.data.result }));
  };
  const show = () => { tell(); setMode("result"); top(); };

  return (
    <section id="lesson-quiz" ref={box} aria-label="Сабақ тапсырмалары" className="scroll-mt-24">
      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button variant="outline" size="sm" onClick={mode === "review" ? () => setMode("result") : back}><ArrowLeft size={17} aria-hidden />{mode === "review" ? "Нәтижеге қайту" : "Видеоға қайту"}</Button>
        <h2 className="face min-w-0 flex-[1_1_240px] truncate text-[21px]">{mode === "review" ? "Жауаптарым" : title}</h2>
        <PassBar got={order.reduce((n, t) => n + (shown(t.n)?.got ?? 0), 0)} max={order.reduce((n, t) => n + maxOf(t), 0)} />
      </div>
      <ol className="mb-5 flex flex-wrap items-center gap-3.5" aria-label="Тапсырмалар тізімі">
        {order.map((t, j) => {
          const m = shown(t.n), on = j === i, { icon: Icon } = STAGE[t.kind];
          return (
            <li key={t.n}>
              <button type="button" onClick={() => go(j)} aria-current={on ? "step" : undefined} title={lessonTitle(t.kind)} aria-label={`${j + 1}. ${lessonTitle(t.kind)}${m ? `, ${m.got} / ${m.max} ұпай` : ""}`}
                className={cn("relative grid size-11 place-items-center rounded-full transition-[scale,background-color,color] duration-300", m ? (full(m) ? "bg-ok text-white" : m.got > 0 ? "bg-[#f59e0b] text-ink" : "bg-bad text-white") : on ? "bg-ink text-white" : "bg-mist text-muted hover:text-ink", on && "scale-110")}>
                {on && <motion.span aria-hidden layoutId={`at-${id}`} transition={SPRING} className="absolute -inset-1.5 rounded-full ring-[3px] ring-violet" />}
                {m ? <span className="pop-in">{full(m) ? <Check size={20} strokeWidth={3.2} aria-hidden /> : m.got > 0 ? <span className="tabular text-[15px] font-black">{m.got}</span> : <X size={20} strokeWidth={3.2} aria-hidden />}</span> : <Icon size={20} strokeWidth={2.2} aria-hidden />}
              </button>
            </li>
          );
        })}
        <AnimatePresence>{mode === "play" && streak > 1 && <motion.li key="streak" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={SPRING} className="tabular ml-1 inline-flex h-11 items-center gap-1.5 rounded-full bg-orange px-4 text-[15.5px] font-black text-ink"><Flame size={18} strokeWidth={2.6} aria-hidden className="beat" />{streak} қатарынан</motion.li>}</AnimatePresence>
      </ol>
      <div className="overflow-x-clip">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={`${mode}-${task.n}`} custom={dir} variants={slide} initial="in" animate="on" exit="out" transition={{ duration: 0.3, ease: EASE }}>
            <LessonStage task={task} i={i} total={order.length} value={value} streak={mode === "play" ? streak : 0} mark={answered ? mark : undefined}
              onSettled={() => setHold(null)} onChange={answered || mode === "review" ? undefined : (v) => setDraft((d) => ({ ...d, [task.n]: v }))}
              footer={(settled) => (
                <div className="mt-7 flex min-h-[58px] flex-wrap items-center gap-2.5">
                  {!answered && mode === "play" && <Button variant="play" size="lg" className={cn(CTA, "bg-white shadow-[0_6px_0_rgb(20_16_58/0.28)] hover:bg-white active:shadow-[0_2px_0_rgb(20_16_58/0.28)] max-sm:w-full")} onClick={() => void check()} disabled={busy || !isFull(value)}>{busy ? "Тексеріліп жатыр…" : "Тексеру"}</Button>}
                  {answered && settled && mode === "play" && (after >= 0
                    ? <Button variant="dark" size="lg" className="shadow-[0_6px_0_rgb(0_0_0/0.35)] active:translate-y-1 active:shadow-[0_2px_0_rgb(0_0_0/0.35)] max-sm:w-full" onClick={() => go(after)}>Келесі тапсырма<ArrowRight size={19} aria-hidden /></Button>
                    : a.result && <Button variant={STAGE[task.kind].tone === "sun" ? "dark" : "play"} size="lg" className={cn(STAGE[task.kind].tone === "sun" ? "shadow-[0_6px_0_rgb(0_0_0/0.35)] active:translate-y-1 active:shadow-[0_2px_0_rgb(0_0_0/0.35)]" : CTA, "max-sm:w-full")} onClick={show}><Trophy size={19} aria-hidden />Нәтижені көру</Button>)}
                  {mode === "review" && i < order.length - 1 && <Button variant="dark" size="lg" onClick={() => go(i + 1)}>Келесі<ArrowRight size={18} aria-hidden /></Button>}
                </div>
              )} />
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
