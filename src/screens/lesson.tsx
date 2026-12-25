"use client";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Eagle } from "@/components/eagle";
import { Orb, TONE, eraTone } from "@/components/look";
import { Button } from "@/components/ui/button";
import { Player, SourceLine } from "@/games/player";
import { type Task, lessonTasks } from "@/games/tasks";
import { neighbours } from "@/lib/journey";
import { useNav } from "@/lib/nav";
import { getState, liveContent, useContent } from "@/lib/store";
import { cn } from "@/lib/utils";
import { NotFoundScreen } from "./not-found";

/** Басқанда ашылатын карточка: оқушы алдымен өзі еске түсіреді, кейін тексереді. */
function Flip({ front, back, sub }: { front: string; back: string; sub: string }) {
  const [on, setOn] = useState(false);
  return (
    <button type="button" onClick={() => setOn((x) => !x)} aria-expanded={on} className={cn("flex min-h-[150px] w-full flex-col justify-between rounded-card p-6 text-left transition-colors duration-200", on ? "bg-sun inked" : "bg-mist paper hover:bg-soft")}>
      <span className="face tabular text-[26px] leading-[1.08]">{front}</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={String(on)} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="mt-4 block">
          {on ? <><span className="block text-[17px] leading-snug font-bold">{back}</span><span className="mt-1.5 block text-[16px] leading-normal">{sub}</span></> : <span className="text-[16px] text-muted">Есіңе түсір де, басып тексер</span>}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export function LessonScreen({ id }: { id: string }) {
  const c = useContent();
  const nav = useNav();
  const l = c.lessons.find((x) => x.id === id);
  const ch = c.chapters.find((x) => x.id === l?.chapter);
  const era = c.eras.find((x) => x.id === ch?.era);
  const [i, setI] = useState(0);
  const [run, setRun] = useState<{ key: number; tasks: Task[] } | null>(null);

  const start = useCallback(() => {
    if (!l) return;
    const s = getState();
    setRun({ key: Date.now(), tasks: lessonTasks(liveContent(), l.chapter, s.profiles[s.current].items, Date.now(), Date.now()) });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [l]);

  const steps = useMemo(() => {
    if (!l || !ch) return [];
    const events = l.events.map((x) => c.events.find((e) => e.id === x)).filter((x) => !!x).sort((a, b) => a.year - b.year);
    const people = l.people.map((x) => c.people.find((e) => e.id === x)).filter((x) => !!x);
    const terms = c.pairs.filter((x) => x.chapter === ch.id && x.kind !== "deed");
    const out: { key: string; node: ReactNode }[] = [
      { key: "intro", node: (
        <>
          <div className={cn("relative overflow-hidden rounded-hero px-5 pt-7 pb-[200px] sm:min-h-[330px] sm:px-9 sm:py-10 sm:pr-[42%]", TONE[eraTone(era?.n ?? 1)])}>
            <Orb className="-top-16 -right-24 size-[440px]" />
            <Eagle mood="book" eager sizes="260px" className="absolute -bottom-5 h-[204px] w-auto max-sm:left-1/2 max-sm:-translate-x-1/2 sm:right-5 sm:h-[290px]" />
            <p className="relative text-[17px] font-medium">{era?.title} · {l.minutes} минут</p>
            <h1 className="face relative mt-2.5 text-[clamp(32px,4.8vw,52px)] leading-[1.02]">{l.title}</h1>
          </div>
          <p className="mt-7 text-[clamp(18px,2vw,21px)] leading-[1.55]">{l.lead}</p>
          <ol className="mt-7 space-y-2">
            {[...l.blocks.map((b) => b.h), "Негізгі даталар", ...(people.length ? ["Тұлғалар"] : []), "Ойын тапсырмалары"].map((x, n) => <li key={x} className="flex items-baseline gap-4 rounded-[26px] bg-mist px-5 py-3.5 text-[17px] leading-snug font-bold"><span className="face w-5 text-[20px] leading-none text-violet">{n + 1}</span>{x}</li>)}
          </ol>
        </>
      ) },
      ...l.blocks.map((b, n) => ({ key: `b${n}`, node: (
        <>
          <h2 className="t-page text-[clamp(30px,4.2vw,50px)]">{b.h}</h2>
          <p className="mt-6 text-[clamp(18px,1.7vw,21px)] leading-[1.66]">{b.p}</p>
        </>
      ) })),
    ];
    if (events.length) out.push({ key: "dates", node: (
      <>
        <h2 className="t-page text-[clamp(30px,4.2vw,50px)]">Негізгі даталар</h2>
        <p className="mt-3.5 text-[17.5px]">Датаға қарап, оқиғаны өзің атап көр. Кейін карточканы ашып тексер.</p>
        <div className="mt-7 grid gap-3 sm:grid-cols-2">{events.map((e) => <Flip key={e.id} front={e.label} back={e.title} sub={e.note} />)}</div>
      </>
    ) });
    if (people.length || terms.length) out.push({ key: "people", node: (
      <>
        <h2 className="t-page text-[clamp(30px,4.2vw,50px)]">{people.length ? "Тұлғалар мен ұғымдар" : "Негізгі ұғымдар"}</h2>
        <p className="mt-3.5 text-[17.5px]">Алдымен өзің түсіндір, кейін анықтамамен салыстыр.</p>
        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          {people.map((x) => <Flip key={x.id} front={x.name} back={[x.role, x.life].filter(Boolean).join(" · ")} sub={x.bio} />)}
          {terms.map((x) => <Flip key={x.id} front={x.a} back={x.b} sub={x.kind === "capital" ? x.explain : "Термин"} />)}
        </div>
      </>
    ) });
    return out;
  }, [l, ch, era, c]);

  const go = useCallback((d: 1 | -1) => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (d === 1 && i + 1 >= steps.length) return start();
    setI((x) => Math.max(0, x + d));
  }, [i, steps.length, start]);
  useEffect(() => {
    if (run) return;
    const f = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("button,a,input") && e.key === "Enter") return;
      if (e.key === "ArrowRight" || e.key === "Enter") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [go, run]);

  if (!l || !ch) return <NotFoundScreen title="Бұл сабақ табылмады" text="Сабақ әлі жарияланбаған болуы мүмкін." />;
  const exit = `/journey/${ch.era}`;
  const after = neighbours(c, l);
  if (run) {
    const sameEra = after && c.chapters.find((x) => x.id === after.chapter)?.era === ch.era;
    const next = sameEra ? { href: `/lesson/${after.id}`, label: "Саяхатты жалғастыру" } : { href: `/play/boss/${ch.era}`, label: "Boss Level-ге өту" };
    return <Player key={run.key} title={l.title} mode="lesson" era={ch.era} lesson={l.id} tasks={run.tasks} exit={exit} next={next} onAgain={start} />;
  }
  const last = i + 1 >= steps.length;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="paper sticky top-0 z-20 bg-white">
        <div className="mx-auto flex h-[76px] w-full max-w-[1180px] items-center gap-4 px-4 sm:gap-6 sm:px-6">
          <button type="button" onClick={() => nav.push(exit)} aria-label="Сабақтан шығу" className="grid size-12 shrink-0 place-items-center rounded-full bg-mist transition-colors hover:bg-soft"><X size={22} strokeWidth={2.4} /></button>
          <div className="flex flex-1 gap-1.5" role="progressbar" aria-label="Сабақ барысы" aria-valuemin={1} aria-valuemax={steps.length + 1} aria-valuenow={i + 1}>
            {[...steps, null].map((_, n) => <span key={n} className={cn("h-3 flex-1 rounded-full transition-colors duration-300", n <= i ? "bg-violet" : "bg-(--track)")} />)}
          </div>
          <p className="face shrink-0 text-[21px]">{i + 1} / {steps.length + 1}</p>
        </div>
      </header>
      <div className="mx-auto w-full max-w-[820px] flex-1 px-4 pt-[clamp(14px,4vh,48px)] pb-12 sm:px-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={steps[i].key} initial={{ opacity: 0, x: 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>{steps[i].node}</motion.div>
        </AnimatePresence>
        <SourceLine ids={l.sources ?? []} verified={!!l.verified} className="mt-10" />
      </div>
      <footer className="paper sticky bottom-0 border-t bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-[820px] items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Button variant="ghost" size="lg" disabled={i === 0} onClick={() => go(-1)} className="px-5"><ArrowLeft size={20} strokeWidth={2.4} />Артқа</Button>
          <Button size="lg" onClick={() => go(1)}>{last ? "Тапсырмаларға өту" : "Әрі қарай"}<ArrowRight size={20} strokeWidth={2.4} /></Button>
        </div>
      </footer>
    </div>
  );
}
