"use client";
/** «Ойындар» бөліміндегі төрт жаттығу: тарихи даталар, карта, контекстік тапсырма, тарихи тұлғалар. Сынақ емес: қанша рет болса да орындалады. */
import { Lock } from "lucide-react";
import { useCallback, useState } from "react";
import { ModeIcon, TONE, modeLook } from "@/components/look";
import { SectionHead } from "@/components/ui/primitives";
import type { Content } from "@/content/types";
import { Player } from "@/games/player";
import { tasksFromIds } from "@/games/tasks";
import { type ItemStat, pick, prioritize, rng } from "@/lib/engine";
import { PRACTICE, type PracticeId } from "@/lib/games";
import { Link } from "@/lib/nav";
import { getState, liveContent, useContent } from "@/lib/store";
import { useOpen } from "@/lib/use-sections";
import { cn } from "@/lib/utils";
import { NotFoundScreen } from "./not-found";

/** Карточканың астындағы сан: сол жаттығуға жарияланған тапсырмалар. */
const sizeOf: Record<PracticeId, (c: Content) => string> = {
  dates: (c) => `${c.events.length} дата`,
  map: (c) => `${c.places.length} нысан`,
  context: (c) => `${c.questions.filter((q) => q.kind === "context").length} сұрақ`,
  people: (c) => `${c.people.length} тұлға`,
};
const CARD = "flex h-full min-h-[108px] items-center justify-between gap-4 rounded-card p-5 sm:min-h-[204px] sm:flex-col sm:items-start sm:p-6 xl:min-h-[248px]";
const TITLE = "face block text-[24px] leading-[1.08] xl:text-[27px]";
const ICON = "size-[66px] shrink-0 sm:size-[84px] sm:self-end xl:size-[104px]";

/** Рұқсаты жоқ оқушыға да төрт карточка көрінеді, бірақ басылмайды: сұрақтары оның браузеріне келмейді, сондықтан саны да жазылмайды. */
export function Practice({ className }: { className?: string }) {
  const c = useContent();
  const open = useOpen();
  return (
    <section id="practice" className={cn("scroll-mt-24", className)} aria-label="Жаттығулар">
      {!open && <SectionHead title="Жаттығулар" text="Курсқа қосылған соң ашылады." />}
      <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">{PRACTICE.map((x) => (
        <li key={x.id}>
          {open ? (
            <Link href={x.href} className={cn(CARD, "rise group", TONE[modeLook(x.icon).tone])}>
              <span><span className={TITLE}>{x.title}</span><span className="tabular mt-2 block text-[16px] leading-snug font-medium">{sizeOf[x.id](c)}</span></span>
              <ModeIcon id={x.icon} className={cn(ICON, "transition-transform duration-250 ease-out-soft group-hover:scale-108")} />
            </Link>
          ) : (
            <div className={cn(CARD, "bg-mist")}>
              <span><span className={TITLE}>{x.title}</span><span className="mt-2 inline-flex items-center gap-1.5 text-[16px] font-medium text-muted"><Lock size={16} strokeWidth={2.4} aria-hidden />Жабық</span></span>
              <ModeIcon id={x.icon} className={cn(ICON, "opacity-45")} />
            </div>
          )}
        </li>
      ))}</ul>
    </section>
  );
}

const DRILL: Record<string, { title: string; ids: (c: Content, items: Record<string, ItemStat>) => string[] }> = {
  dates: { title: "Тарихи даталар", ids: (c, it) => prioritize(c.events, it, 12, rng(Date.now()), Date.now()).map((x) => x.id) },
  context: { title: "Контекстік тапсырма", ids: (c) => { const all = c.questions.filter((q) => q.kind === "context"); const set = new Set(pick([...new Set(all.map((q) => q.ctx))], 3, rng(Date.now()))); return all.filter((q) => set.has(q.ctx)).map((q) => q.id); } },
  people: { title: "Тарихи тұлғалар", ids: (c, it) => prioritize(c.people, it, 10, rng(Date.now()), Date.now()).map((x) => x.id) },
};

export function DrillScreen({ id }: { id: string }) {
  return Object.hasOwn(DRILL, id) ? <Drill id={id} /> : <NotFoundScreen title="Мұндай жаттығу жоқ" text="Ойындар бөлімінен басқа жаттығуды таңда." />;
}

function Drill({ id }: { id: string }) {
  const d = DRILL[id];
  const build = useCallback(() => { const s = getState(); const l = liveContent(); return { key: Date.now(), tasks: tasksFromIds(l, d.ids(l, s.profiles[s.current].items), Date.now()) }; }, [d]);
  const [run, setRun] = useState(build);
  return <Player key={run.key} title={d.title} mode={id} tasks={run.tasks} exit="/play" next={{ href: "/play", label: "Ойындарға оралу" }} onAgain={() => setRun(build())} />;
}
