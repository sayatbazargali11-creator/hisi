"use client";
import { ArrowRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useMemo, useState } from "react";
import { type Task, buildTasks } from "@/games/tasks";
import { ShortcutsContext, TaskView } from "@/games/views";
import { type Answer, grade } from "@/lib/engine";
import { useContent } from "@/lib/store";
import { cn } from "@/lib/utils";
import { type Mood, Pop } from "./eagle";
import { Orb, TONE, type Tone } from "./look";
import { Button, ButtonLink } from "./ui/button";

/** Қорытынды ойын мен күн тапсырмасы басқа ойындардан құралады, сондықтан олардың бөлек үлгісі жоқ. */
const DEMO = ["timeline", "map", "who", "match", "detective", "puzzle", "quiz", "truth"];

/**
 * Ойын үлгісі: нағыз ойын механикасы осы жерде жұмыс істейді, нәтижесі есепке жазылмайды.
 * Тапсырмалары оқушыға ашық жинақтан ғана алынады (тегін оқушыда — әкімші ашқандары), ашық тапсырма болмаса, бөлік шықпайды.
 */
export function DemoWindow({ modes }: { modes: readonly string[] }) {
  const c = useContent();
  const tabs = useMemo(() => modes.filter((m) => DEMO.includes(m)).map((id) => ({ id, label: c.modes.find((m) => m.id === id)?.title ?? "", list: buildTasks({ c, mode: id, era: "all", items: {}, seed: 7, now: 0 }) })).filter((x) => x.label && x.list.length), [c, modes]);
  const [pick, setTab] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [fb, setFb] = useState<{ right: number; total: number } | null>(null);
  const cur = tabs.find((t) => t.id === pick) ?? tabs[0];
  const tab = cur?.id ?? "";
  const list: Task[] = cur?.list ?? [];
  const task = list[i % Math.max(1, list.length)];
  const submit = useCallback((a: Answer[]) => {
    const g = a.flatMap((x) => grade(c, x));
    setFb({ right: g.filter((x) => x.ok).length, total: g.length });
  }, [c]);
  const move = (t: string, n: number) => { setTab(t); setI(n); setFb(null); };
  const ok = !!fb && fb.right === fb.total;
  const tone: Tone = !fb ? "violet" : ok ? "coral" : "blue";
  const mood: Mood = !fb ? "book" : ok ? "win" : fb.right ? "sad" : "cry";
  if (!task) return null;
  return (
    <section aria-labelledby="demo-title" className="mt-14">
    <h2 id="demo-title" className="t-section">Ойын үлгісі</h2>
    <p className="mt-2 mb-5 max-w-[60ch] text-[16.5px] leading-relaxed text-muted">Ойынның қалай өтетінін осы жерде байқап көр. Үлгінің нәтижесі есепке жазылмайды.</p>
    <ShortcutsContext value={false}>
      <div role="tablist" aria-label="Үлгіні таңда" className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
        {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => move(t.id, 0)} className={cn("h-13 shrink-0 rounded-full px-6 text-[17px] font-bold transition-colors", t.id === tab ? "bg-ink text-white" : "bg-mist hover:bg-soft")}>{t.label}</button>)}
      </div>
      <div className={cn("relative overflow-hidden rounded-hero transition-colors duration-350", TONE[tone])}>
        <Orb className="-bottom-40 -left-52 size-[720px]" />
        <div className="relative grid gap-x-10 px-4 sm:px-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:pr-12">
          <div className="max-lg:hidden"><div className="sticky top-[calc(100dvh-420px)] flex h-full max-h-[640px] items-end"><Pop mood={mood} sizes="320px" className="h-[360px] w-full" /></div></div>
          <div className="py-7 lg:min-h-[640px] lg:py-10">
            <p className="mb-5 flex items-center justify-between gap-4"><span className="text-[17px] font-bold">{cur?.label}</span><span className="face tabular text-[21px]">{(i % Math.max(1, list.length)) + 1} / {list.length}</span></p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={tab + i} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                <TaskView task={task} done={!!fb} submit={submit} />
              </motion.div>
            </AnimatePresence>
            {fb && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }} className="mt-7 flex flex-wrap items-center justify-between gap-4">
                <p className="face text-[25px] leading-tight">{ok ? "Дұрыс!" : fb.total > 1 && fb.right ? `${fb.right} / ${fb.total} дұрыс` : "Әзірге дұрыс емес"}</p>
                <span className="flex flex-wrap gap-2.5"><Button variant="outline" onClick={() => move(tab, i + 1)}>Келесі тапсырма</Button><ButtonLink href={`/play/${tab}`} variant={ok ? "dark" : "play"}>Толық ойын<ArrowRight size={19} strokeWidth={2.4} /></ButtonLink></span>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </ShortcutsContext>
    </section>
  );
}
