"use client";
import { ArrowRight, Info, RotateCcw, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiExplain, type ExplainAsk } from "@/components/ai-explain";
import { Eagle, type Mood, Pop } from "@/components/eagle";
import { Orb, TONE, type Tone } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/form";
import { Counter, Empty } from "@/components/ui/primitives";
import type { Content } from "@/content/types";
import { type Answer, type Graded, type ItemStat, apply, grade, indexOf, levelOf } from "@/lib/engine";
import { useNav } from "@/lib/nav";
import { type Outcome, finishSession, getState, liveContent, useContent } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn, fmtTime } from "@/lib/utils";
import { type Task, tasksFromIds } from "./tasks";
import { TaskView } from "./views";

/** Арена ойыны бөлек қабатта жүреді, сондықтан оның айналымын да жоғары қайтарамыз */
const toTop = () => { document.querySelector("[data-scroll]")?.scrollTo({ top: 0 }); window.scrollTo({ top: 0, behavior: "instant" }); };

export const TYPE_LABEL: Record<Task["type"], string> = {
  quiz: "Білім сынағы", truth: "Дұрыс немесе бұрыс", timeline: "Уақыт машинасы", who: "Мен кіммін?", map: "Тарихи карта", region: "Тарихи карта", match: "Сәйкестендіру", case: "Тарихи детектив", puzzle: "Тарихи пазл",
};

function explain(task: Task, c: Content, wrong: string[]): { text: string; sources: string[]; verified: boolean } {
  switch (task.type) {
    case "quiz":
    case "truth": return { text: task.quiz.explain, sources: task.quiz.sources ?? [], verified: !!task.quiz.verified };
    case "timeline": return { text: wrong.length ? "Әр карточканың астында датасы мен қысқа түсіндірмесі шықты. Оқиғалардың арасындағы байланысқа назар аудар." : "Барлық оқиға өз орнында. Карточкадағы түсіндірмелерді оқып, даталарды бекіт.", sources: [...new Set(task.events.flatMap((x) => x.sources ?? []))], verified: task.events.every((x) => x.verified) };
    case "who": return { text: task.person.bio, sources: task.person.sources ?? [], verified: !!task.person.verified };
    case "map":
    case "region": return { text: task.place.note, sources: task.place.sources ?? [], verified: !!task.place.verified };
    case "match": {
      const idx = indexOf(c);
      const ids = wrong.length ? wrong : task.left.slice(0, 2).map((x) => x.id);
      const list = task.left.map((x) => (task.kind === "date" ? c.events : c.pairs).find((y) => y.id === x.id));
      return { text: ids.map((id) => idx.get(id)?.detail).filter(Boolean).join(" "), sources: [...new Set(list.flatMap((x) => x?.sources ?? []))], verified: list.every((x) => x?.verified) };
    }
    case "case": return { text: task.item.explain, sources: task.item.sources ?? [], verified: !!task.item.verified };
    case "puzzle": return { text: task.item.explain, sources: task.item.sources ?? [], verified: !!task.item.verified };
  }
}

/** Қате жауаптан кейін HiSi AI-ға жіберілетін сұрақ пен дұрыс жауап (дұрыс жауап экранда ашылып тұрған кезде ғана). */
function askOf(task: Task): ExplainAsk {
  switch (task.type) {
    case "quiz":
    case "truth": return { question: [task.quiz.ctx, task.type === "truth" ? `«${task.quiz.q}» — шын ба, жалған ба?` : task.quiz.q].filter(Boolean).join("\n"), right: task.quiz.options[task.quiz.right] };
    case "timeline": return { question: "Оқиғаларды уақыт ретімен орналастыр: " + task.events.map((e) => e.title).join("; "), right: [...task.events].sort((a, b) => a.year - b.year).map((e) => `${e.label} — ${e.title}`).join("; ") };
    case "who": return { question: `Мен кіммін? ${task.person.clues.join(" ")}`, right: task.person.name };
    case "map":
    case "region": return { question: task.place.q || `Картадан тап: ${task.place.name}`, right: task.place.name };
    case "match": return { question: `Сәйкестендір: ${task.title}`, right: task.left.map((x) => `${x.text} — ${task.right.find((r) => r.id === x.id)?.text ?? ""}`).join("; ") };
    case "case": return { question: `${task.item.title}. ${task.item.brief}`, right: task.item.options[task.item.answer] };
    case "puzzle": return { question: `Тарихи пазл: ${task.item.title}`, right: task.item.rows.map((r) => r.join(" — ")).join("; ") };
  }
}

/** Дереккөз жолы. `fold`: телефонда екі жолға жиналады, басқанда толық ашылады. */
export function SourceLine({ ids, verified, fold, className }: { ids: string[]; verified: boolean; fold?: boolean; className?: string }) {
  const c = useContent();
  const [open, setOpen] = useState(false);
  const list = ids.map((id) => c.sources.find((s) => s.id === id)?.title).filter(Boolean);
  return (
    <p className={cn("flex gap-2 text-[14.5px] leading-relaxed text-muted", className)}>
      <Info size={17} strokeWidth={2.1} className="mt-[3px] shrink-0" aria-hidden />
      <span onClick={fold ? () => setOpen((x) => !x) : undefined} className={cn(fold && !open && "max-sm:line-clamp-2")}>{verified ? "Мұғалім тексерген." : "Демо материал, мұғалімнің тексеруін күтеді."}{list.length ? ` Дереккөз: ${list.join("; ")}.` : ""}</span>
    </p>
  );
}

export interface PlayerProps {
  title: string;
  mode: string;
  era?: string;
  lesson?: string;
  tasks: Task[];
  exit: string;
  /** Маршрут ауыспайтын жерде (Арена) шығуды осы өңдейді */
  onExit?: () => void;
  /** Нәтиже экранындағы негізгі батырма қайда апарады */
  next?: { href: string; label: string };
  onAgain?: () => void;
  onDone?: (o: Outcome) => void;
  /** Нәтиже экранына қосымша блок */
  extra?: (o: Outcome) => ReactNode;
}

export function Player({ title, mode, era, lesson, tasks, exit, onExit, next, onAgain, onDone, extra }: PlayerProps) {
  const c = useContent();
  const nav = useNav();
  const [i, setI] = useState(0);
  const [fb, setFb] = useState<{ ok: boolean; right: number; total: number; xp: number; wrong: string[] } | null>(null);
  const [xp, setXp] = useState(0);
  const [out, setOut] = useState<Outcome | null>(null);
  const [leave, setLeave] = useState(false);
  const answers = useRef<Answer[]>([]);
  const stats = useRef<Record<string, ItemStat>>({});
  const t0 = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { t0.current = Date.now(); }, []);
  const task = tasks[i];
  const quit = () => (onExit ? onExit() : nav.push(exit));

  const submit = useCallback((a: Answer[]) => {
    const live = liveContent();
    const s = getState();
    const idx = indexOf(live);
    const graded: Graded[] = a.flatMap((x) => grade(live, x));
    let gain = 0;
    for (const g of graded) {
      const r = apply(stats.current[g.id] ?? s.profiles[s.current].items[g.id], g, idx.get(g.id)?.level ?? 1, Date.now(), live.settings);
      stats.current[g.id] = r.stat;
      gain += r.xp;
    }
    answers.current.push(...a);
    const right = graded.filter((g) => g.ok).length;
    setXp((x) => x + gain);
    setFb({ ok: right === graded.length && graded.length > 0, right, total: graded.length, xp: gain, wrong: graded.filter((g) => !g.ok).map((g) => g.id) });
  }, []);

  const finish = useCallback(() => {
    const o = finishSession({ mode, era, lesson, answers: answers.current, ms: Date.now() - t0.current });
    setOut(o);
    onDone?.(o);
    toTop();
  }, [mode, era, lesson, onDone]);

  const forward = useCallback(() => {
    if (i + 1 >= tasks.length) return finish();
    setFb(null);
    setI(i + 1);
    toTop();
  }, [i, tasks.length, finish]);

  useEffect(() => {
    if (!fb || out) return;
    // Ашық терезеде (мысалы, HiSi AI түсіндірмесі) Enter ойынды алға жылжытпайды
    const f = (e: KeyboardEvent) => { if (e.key === "Enter" && !(e.target instanceof Element && e.target.closest("[data-panel] button, [role=dialog]"))) { e.preventDefault(); forward(); } };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [fb, out, forward]);

  if (!tasks.length)
    return <div className="mx-auto max-w-[800px] px-4 py-16"><Empty title="Бұл жерде әзірге тапсырма жоқ" text="Басқа дәуірді таңда немесе ойын түрін ауыстырып көр." action={<ButtonLink href={exit}>Артқа қайту</ButtonLink>} /></div>;
  if (out) return <Result {...{ title, out, exit, next, onAgain, mode, era, extra }} />;

  const info = fb && explain(task, c, fb.wrong);
  const done = !!fb;
  // Экран жауаптан кейін түсін ауыстырады: дұрыс болса — қызыл, қате болса — көк, бүркіт те соған қарай өзгереді
  const tone: Tone = !fb ? "violet" : fb.ok ? "coral" : "blue";
  const mood: Mood = !fb ? "book" : fb.ok ? "win" : fb.right ? "sad" : "cry";
  const plain = task.type === "quiz" || task.type === "truth";
  const label = `${mode === "boss" ? `${Math.floor((i / tasks.length) * 3) + 1}-кезең · ` : ""}${task.type === "quiz" ? task.quiz.label : TYPE_LABEL[task.type]}`;
  return (
    <div className={cn("relative flex min-h-dvh flex-col transition-colors duration-350", TONE[tone])}>
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden"><Orb className="top-10 -left-11 size-[480px] lg:top-auto lg:-bottom-40 lg:-left-52 lg:size-[820px]" /></div>
      <header className="sticky top-0 z-20 bg-inherit">
        <div className="mx-auto w-full max-w-[1180px] px-4 pb-3 sm:px-6">
          <div className="grid h-[72px] grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-3">
            <button type="button" onClick={() => (i === 0 && !fb ? quit() : setLeave(true))} aria-label="Ойыннан шығу" className="grid size-12 place-items-center rounded-full bg-white text-ink transition-transform hover:scale-106"><X size={22} strokeWidth={2.4} /></button>
            <p className="truncate text-center text-[17px] font-bold">{label}</p>
            <p className="tabular flex items-baseline justify-end gap-3 whitespace-nowrap"><span className="text-[15px] font-bold max-sm:hidden">{xp} XP</span><span className="face text-[21px]">{i + 1} / {tasks.length}</span></p>
          </div>
          <div role="progressbar" aria-label="Ойын барысы" aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={i + (done ? 1 : 0)} className="h-2.5 overflow-hidden rounded-full bg-(--track)">
            <div className="h-full rounded-full bg-(--bar) transition-[width] duration-350 ease-out-soft" style={{ width: `${((i + (done ? 1 : 0)) / tasks.length) * 100}%` }} />
          </div>
        </div>
      </header>
      <div className="relative mx-auto grid w-full max-w-[1180px] flex-1 gap-x-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="max-lg:hidden"><Pop mood={mood} eager sizes="340px" className="sticky top-[calc(100dvh-400px)] h-[380px]" /></div>
        <div className="pt-[clamp(8px,4vh,48px)] pb-10">
          {/* Жауап берілген соң бүркіт төменгі панельге көшеді, сонда барлық нұсқа көрініп тұрады */}
          {plain && <div className={cn("overflow-hidden transition-[height,margin,opacity] duration-300 ease-out-soft lg:hidden", fb ? "h-0 opacity-0" : "mb-4 h-[clamp(96px,21dvh,210px)]")}><Pop mood="book" eager sizes="240px" className="mx-auto h-[clamp(96px,21dvh,210px)]" /></div>}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={task.key + i} initial={{ opacity: 0, x: 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
              <TaskView task={task} done={done} submit={submit} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <AnimatePresence>
        {fb && info && (
          <motion.section ref={panel} data-panel aria-live="polite" initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="sticky bottom-0 z-20 border-t-2 border-line bg-inherit pb-[env(safe-area-inset-bottom)]">
            <div className="mx-auto grid w-full max-w-[1180px] gap-x-12 px-4 py-4 sm:px-6 sm:py-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-8 lg:col-start-2">
                <div className="no-bar max-h-[34dvh] flex-1 overflow-y-auto">
                  <div className="flex items-center gap-3">
                    <Eagle mood={mood} sizes="90px" className="h-[72px] w-auto lg:hidden" />
                    <p className="face text-[25px] leading-tight">{fb.ok ? "Дұрыс!" : fb.total > 1 && fb.right ? `${fb.right} / ${fb.total} дұрыс` : "Әзірге дұрыс емес"}{fb.xp > 0 && <span className="tabular ml-3 font-sans text-[17px] font-bold tracking-normal">+{fb.xp} XP</span>}</p>
                  </div>
                  <p className="mt-1.5 text-[16.5px] leading-relaxed">{info.text}</p>
                  <SourceLine key={i} fold ids={info.sources} verified={info.verified} className="mt-2" />
                  {/* Аренада (бәсеке, уақыт есептеледі) көрсетілмейді */}
                  {!fb.ok && mode !== "arena" && <AiExplain key={task.key + i} ask={askOf(task)} className="mt-3" />}
                </div>
                <Button autoFocus size="lg" variant={fb.ok ? "dark" : "play"} onClick={forward} className="shrink-0 max-sm:w-full">{i + 1 >= tasks.length ? "Нәтижені көру" : "Келесі"}<ArrowRight size={20} strokeWidth={2.4} /></Button>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <Dialog open={leave} onOpenChange={setLeave} title="Ойыннан шығасың ба?" text="Аяқталмаған ойынның жауаптары сақталмайды. Кез келген уақытта қайта бастай аласың.">
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={quit}>Шығу</Button><Button onClick={() => setLeave(false)}>Ойынды жалғастыру</Button></div>
      </Dialog>
    </div>
  );
}

/* ───────────── Нәтиже ───────────── */

function verdict(pct: number) {
  if (pct === 100) return "Мінсіз нәтиже";
  if (pct >= 80) return "Тақырыпты жақсы білесің";
  if (pct >= 50) return "Жақсы бастама";
  return "Негізін бірге бекітейік";
}

export function Result({ title, out, exit, next, onAgain, mode, era, extra }: { title: string; out: Outcome; exit: string; next?: { href: string; label: string }; onAgain?: () => void; mode: string; era?: string; extra?: (o: Outcome) => ReactNode }) {
  const c = useContent();
  const idx = indexOf(c);
  const [retry, setRetry] = useState<Task[] | null>(null);
  const { session: s, fresh, badges, bonus } = out;
  const { isOff } = useLinks();
  const pct = s.total ? Math.round((s.correct / s.total) * 100) : 0;
  const lv = levelOf(getState().profiles[getState().current].xp);
  const facts = useMemo(() => fresh.map((id) => idx.get(id)).filter((x) => !!x), [fresh, idx]);
  const weak = useMemo(() => {
    const ids = new Set(s.wrong.map((id) => idx.get(id)?.chapter).filter(Boolean));
    return c.chapters.filter((x) => ids.has(x.id)).slice(0, 3);
  }, [s.wrong, idx, c]);
  if (retry) return <Player title="Қателермен жұмыс" mode="retry" era={era} tasks={retry} exit={exit} next={next} />;
  const passed = mode === "boss" && pct >= c.settings.finalPass;
  const [tone, mood]: [Tone, Mood] = passed || pct >= 80 ? ["coral", "win"] : pct >= 50 ? ["violet", "book"] : ["blue", "sad"];
  return (
    <div className="bg-white pb-16">
      <section className={cn("relative overflow-hidden", TONE[tone])}>
        <Orb className="-right-40 -bottom-[300px] size-[760px] max-lg:-right-52" />
        <div className="relative mx-auto grid w-full max-w-[1180px] items-end gap-x-12 px-4 sm:px-6 lg:min-h-[480px] lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }} className="self-center pt-10 pb-7 lg:py-14">
            <p className="text-[17px] font-bold">{title}</p>
            <h1 className="t-page mt-3 max-w-[10em]">{passed ? "Дәуір сынағынан өттің" : verdict(pct)}</h1>
            <p className="face mt-5 text-[clamp(72px,9vw,124px)] leading-[0.9]"><Counter value={pct} suffix="%" /></p>
            <dl className="tabular mt-7 flex flex-wrap gap-x-9 gap-y-3 text-[16px] leading-tight">
              {[["дұрыс жауап", `${s.correct} / ${s.total}`], ["жиналған тәжірибе", `+${s.xp} XP`], ["уақыт", fmtTime(s.ms)]].map(([k, v]) => <div key={k} className="flex flex-col-reverse"><dt>{k}</dt><dd className="face text-[27px]">{v}</dd></div>)}
            </dl>
          </motion.div>
          <Pop mood={mood} eager sizes="380px" className="h-[min(230px,30dvh)] lg:h-[410px]" />
        </div>
      </section>
      <div className="mx-auto w-full max-w-[1180px] px-4 pt-7 sm:px-6">
        <div className="flex flex-wrap gap-2.5">
          <ButtonLink size="lg" href={next?.href ?? "/play"} className="max-sm:w-full">{next?.label ?? "Басқа ойын таңдау"}<ArrowRight size={20} strokeWidth={2.4} /></ButtonLink>
          {s.wrong.length > 0 && <Button size="lg" variant="soft" className="max-sm:w-full" onClick={() => setRetry(tasksFromIds(c, s.wrong, Date.now()))}><RotateCcw size={20} strokeWidth={2.3} />Қателерді қайталау</Button>}
          {onAgain && <Button size="lg" variant="outline" className="max-sm:w-full" onClick={onAgain}>Қайта ойнау</Button>}
        </div>
        {(bonus.length > 0 || out.levelUp || badges.length > 0) && (
          <div className={cn("mt-5 space-y-1 rounded-card px-6 py-5", TONE.sun)}>
            {out.levelUp && <p className="face text-[23px] leading-tight">Жаңа деңгей: {lv.title}</p>}
            {badges.map((b) => <p key={b.id} className="text-[18px] font-bold">Жетістік ашылды: {b.title}</p>)}
            {bonus.map((b) => <p key={b.label} className="text-[17px]">{b.label}: +{b.xp} XP</p>)}
          </div>
        )}
        {s.xp === 0 && s.correct > 0 && <p className="mt-5 text-[16px] text-muted">Бұл тапсырмаларды бұрын меңгергенсің. Оларға XP қайталау мерзімі жеткенде беріледі.</p>}
        {extra?.(out)}

        {weak.length > 0 && (
          <section className="mt-12">
            <h2 className="t-section">Қайталауға кеңес</h2>
            <ul className="mt-5 grid gap-3">
              {weak.map((x) => {
                const l = c.lessons.find((y) => y.chapter === x.id);
                return (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card bg-mist px-6 py-5">
                    <div className="flex-[1_1_260px]"><p className="text-[18px] leading-tight font-bold">{x.title}</p><p className="mt-1 text-muted">{x.summary}</p></div>
                    {l && !isOff("/lesson") && <ButtonLink href={`/lesson/${l.id}`}>Сабаққа өту</ButtonLink>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {facts.length > 0 && (
          <section className="mt-12">
            <h2 className="t-section">Жаңа дерек: {facts.length}</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {facts.slice(0, 9).map((x) => <li key={x.id} className="rounded-card bg-mist p-6"><p className="text-[17px] leading-snug font-bold">{x.title}</p><p className="mt-2 line-clamp-3 text-[15.5px] text-muted">{x.detail}</p></li>)}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
