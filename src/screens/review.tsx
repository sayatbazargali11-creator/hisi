"use client";
import { ArrowRight } from "lucide-react";
import { useCallback, useState } from "react";
import { Bars } from "@/components/charts";
import { Banner } from "@/components/look";
import { ButtonLink } from "@/components/ui/button";
import { Card, Empty, SectionHead } from "@/components/ui/primitives";
import { Player } from "@/games/player";
import { tasksFromIds } from "@/games/tasks";
import { DAY, MASTERED_BOX, dateKey, dueQueue, indexOf } from "@/lib/engine";
import { getState, liveContent, useContent, useNow, useProfile } from "@/lib/store";
import { WEEKDAYS, cn, fmtDate } from "@/lib/utils";

const BATCH = 12;

export function ReviewScreen() {
  const c = useContent();
  const p = useProfile();
  const now = useNow();
  const idx = indexOf(c);
  const due = dueQueue(p.items, idx, now);
  const wrong = due.filter((id) => !p.items[id].lastOk).length;
  const confused = c.events.filter((e) => (p.items[e.id]?.miss ?? 0) > 0).sort((a, b) => p.items[b.id].miss - p.items[a.id].miss).slice(0, 6);
  const seen = Object.entries(p.items).filter(([id]) => idx.has(id));
  const solid = seen.filter(([, s]) => s.box >= MASTERED_BOX).length;
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = now + i * DAY;
    const key = dateKey(d);
    const n = i === 0 ? due.length : seen.filter(([id, s]) => dateKey(s.due) === key && s.due > now && idx.get(id)?.kind !== "puzzle").length;
    return { x: i === 0 ? "Бүгін" : WEEKDAYS[new Date(d).getDay()], y: n, full: fmtDate(d) };
  });
  return (
    <div className="page pt-2 pb-16">
      {seen.length === 0 ? (
        <Empty mood="yawn" title="Қайталайтын материал әлі жоқ" text="Бір сабақ не ойын аяқта. Сонда ондағы тапсырмалар қайталау кезегіне өзі қосылады." action={<><ButtonLink href="/journey">Сабақ таңдау</ButtonLink><ButtonLink href="/play/quiz" variant="outline">Білім сынағы</ButtonLink></>} />
      ) : (
        <>
          <section className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <Banner tone="sun" mood="yawn" title={due.length ? `${due.length} тапсырма ұмытылып барады` : "Қайталау кезегі бос"} className="lg:min-h-[430px]">
              <p className="mt-4 max-w-[30em] text-[18px] leading-relaxed">{due.length === 0 ? "Бүгінгі кезек бос. Келесі қайталау уақыты жеткенде осында шығады." : wrong ? `Оның ${wrong} тапсырмасында соңғы жауап қате болған, олар бірінші тұрады.` : "Барлығы бұрын дұрыс орындалған. Енді есте қалғанын тексереміз."}</p>
              <div className="mt-7">{due.length > 0 ? <ButtonLink href="/review/go" size="lg">{due.length > BATCH ? `${BATCH} тапсырмадан бастау` : "Қайталауды бастау"}<ArrowRight size={20} strokeWidth={2.4} /></ButtonLink> : <ButtonLink href="/play" size="lg">Жаңа ойын таңдау</ButtonLink>}</div>
            </Banner>
            <Card className="rounded-hero p-6 sm:p-8"><h2 className="face text-[27px] leading-tight">Алдағы жеті күн</h2><p className="mt-1.5 mb-6 text-muted">Қайталау уақыты келетін тапсырма саны</p><Bars data={week} unit="тапсырма" height={232} head={["Күн", "Тапсырма"]} /></Card>
          </section>
          <section className="mt-14 grid gap-x-14 gap-y-12 lg:grid-cols-2">
            <div>
              <SectionHead title="Шатасатын даталар" />
              {confused.length ? <ul className="space-y-2">{confused.map((e) => <li key={e.id} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 rounded-[26px] bg-mist px-5 py-4 sm:grid-cols-[minmax(84px,150px)_1fr_auto]"><span className="face tabular text-[20px] leading-tight">{e.label}</span><span className="text-[16.5px] leading-snug max-sm:order-last max-sm:col-span-2">{e.title}</span><span className="tabular text-[15px] font-bold whitespace-nowrap text-bad">{p.items[e.id].miss} қате</span></li>)}</ul> : <p className="rounded-card bg-mist p-6 text-muted">Әзірге қате кеткен дата жоқ. «Уақыт машинасын» ойнап көр.</p>}
            </div>
            <div>
              <SectionHead title="Есте сақтау беріктігі" />
              <Card className="p-6 sm:p-7">
                <p className="face tabular text-[52px] leading-none">{solid}<span className="text-[26px]"> / {seen.length}</span></p>
                <p className="mt-3 text-[16.5px] leading-relaxed">тапсырма берік меңгерілді. Ол үшін бір тапсырмаға әр күні үш рет дұрыс жауап беру керек.</p>
                <ol className="mt-6 grid grid-cols-7 gap-1.5">{[0, 1, 2, 3, 4, 5, 6].map((b) => { const n = seen.filter(([, s]) => s.box === b).length; return <li key={b} className="text-center"><span className={cn("tabular grid h-14 place-items-center rounded-[16px] text-[18px] font-bold", n ? "bg-violet text-white" : "bg-white text-muted")}>{n}</span><span className="mt-1.5 block text-[14px] leading-tight text-muted">{["қате", "1 күн", "3 күн", "7 күн", "16 күн", "35 күн", "80 күн"][b]}</span></li>; })}</ol>
              </Card>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export function ReviewRun() {
  const build = useCallback(() => {
    const s = getState();
    const c = liveContent();
    return { key: Date.now(), tasks: tasksFromIds(c, dueQueue(s.profiles[s.current].items, indexOf(c), Date.now()).slice(0, BATCH), Date.now()) };
  }, []);
  const [run, setRun] = useState(build);
  return <Player key={run.key} title="Бүгін қайталаймыз" mode="review" tasks={run.tasks} exit="/review" next={{ href: "/review", label: "Кезекке оралу" }} onAgain={() => setRun(build())} />;
}
