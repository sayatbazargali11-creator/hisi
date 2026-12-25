"use client";
import { ArrowRight, Check, Clock, Play } from "lucide-react";
import { useState } from "react";
import { Eagle } from "@/components/eagle";
import { Banner, EraStop, Orb, TONE, eraTone } from "@/components/look";
import { PersonDialog } from "@/components/person";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, Progress, Reveal, SectionHead } from "@/components/ui/primitives";
import type { Person } from "@/content/types";
import { chapterProgress, eraProgress } from "@/lib/engine";
import { nextStep } from "@/lib/journey";
import { Link } from "@/lib/nav";
import { useContent, useProfile } from "@/lib/store";
import { cn } from "@/lib/utils";
import { NotFoundScreen } from "./not-found";

export function JourneyScreen() {
  const c = useContent();
  const p = useProfile();
  const step = nextStep(c, p);
  return (
    <div className="page pt-2 pb-16">
      <Banner tone="pale" mood="book" title="Алты дәуір, бір жол" text="Әр дәуірде сабақтар, негізгі даталар, тұлғалар, ойындар және қорытынды сынақ бар. Кез келгенінен баста.">
        <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3"><ButtonLink href={step.href} size="lg">Жалғастыру<ArrowRight size={20} strokeWidth={2.4} /></ButtonLink><p className="text-[16px] leading-snug">{step.label}<br /><b>{step.title}</b></p></div>
      </Banner>
      <ol className="relative mt-4 grid gap-4 sm:mt-5 sm:gap-5">
        {c.eras.map((e, i) => {
          const pct = eraProgress(c, p, e.id, c.settings.finalPass);
          return (
            <li key={e.id}>
              <Reveal delay={Math.min(i, 2) * 0.05}>
                <Link href={`/journey/${e.id}`} className={cn("group relative grid gap-x-9 gap-y-6 overflow-hidden rounded-hero p-5 sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center", TONE[eraTone(e.n)])}>
                  <span className="flex items-center justify-between"><EraStop n={e.n} ring={false} className="size-[92px] transition-transform duration-250 ease-out-soft group-hover:scale-106 lg:size-[148px]" /><span className="face text-[34px] lg:hidden">{pct}%</span></span>
                  <span>
                    <span className="block text-[17px] font-medium">{e.span}</span>
                    <span className="face mt-1.5 block text-[clamp(28px,3.2vw,44px)] leading-[1.04]">{e.title}</span>
                    <span className="mt-3 block max-w-[34em] text-[17px] leading-normal">{e.short}</span>
                  </span>
                  <span className="block">
                    <span className="face mb-4 block text-[44px] leading-none max-lg:hidden">{pct}%</span>
                    <span className="block space-y-2.5">
                      {c.chapters.filter((x) => x.era === e.id).map((x) => {
                        const v = chapterProgress(c, p, x.id);
                        return <span key={x.id} className="grid grid-cols-[minmax(0,1fr)_64px_42px] items-center gap-3 text-[16px] leading-tight sm:grid-cols-[minmax(0,1fr)_84px_42px]"><span className="font-medium">{x.title}</span><Progress value={v} label={x.title} /><span className="tabular text-right font-bold">{v}%</span></span>;
                      })}
                    </span>
                  </span>
                </Link>
              </Reveal>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function EraScreen({ id }: { id: string }) {
  const c = useContent();
  const p = useProfile();
  const [who, setWho] = useState<Person | null>(null);
  const e = c.eras.find((x) => x.id === id);
  if (!e) return <NotFoundScreen title="Бұл дәуір табылмады" text="Дәуір әлі жарияланбаған болуы мүмкін." />;
  const chs = c.chapters.filter((x) => x.era === id);
  const events = c.events.filter((x) => x.era === id).sort((a, b) => a.year - b.year);
  const people = c.people.filter((x) => x.era === id);
  const pct = eraProgress(c, p, id, c.settings.finalPass);
  const final = p.finals[id];
  const passed = (final ?? 0) >= c.settings.finalPass;
  const first = chs.flatMap((x) => c.lessons.filter((l) => l.chapter === x.id)).find((l) => !p.lessons[l.id]);
  const nextEra = c.eras.find((x) => x.n === e.n + 1);
  return (
    <div className="page pt-2 pb-16">
      <section className={cn("relative overflow-hidden rounded-hero px-5 py-7 sm:px-10 sm:py-10", TONE[eraTone(e.n)])}>
        <Orb className="-top-20 -right-28 size-[520px] max-sm:hidden" />
        <EraStop n={e.n} ring={false} className="mb-6 size-[104px] sm:absolute sm:top-1/2 sm:right-[max(28px,5%)] sm:mb-0 sm:size-[clamp(150px,21vw,268px)] sm:-translate-y-1/2" />
        <div className="relative max-w-[740px] sm:max-lg:pr-[200px]">
          <p className="text-[18px] font-medium">{e.n}-дәуір · {e.span}</p>
          <h1 className="t-page mt-2">{e.title}</h1>
          <p className="mt-5 max-w-[38em] text-[18px] leading-relaxed">{e.intro}</p>
          <div className="mt-7 flex flex-wrap items-center gap-5">
            {first ? <ButtonLink href={`/lesson/${first.id}`} size="lg"><Play size={20} strokeWidth={2.2} fill="currentColor" />{Object.keys(p.lessons).some((l) => l.startsWith(id)) ? "Жалғастыру" : "Бірінші сабақ"}</ButtonLink> : <ButtonLink href={`/play/boss/${id}`} size="lg">{passed ? "Boss Level-ді қайталау" : "Boss Level"}<ArrowRight size={20} strokeWidth={2.4} /></ButtonLink>}
            <span className="flex items-center gap-3"><Progress value={pct} thick className="w-36" label="Дәуір прогресі" /><span className="face text-[24px]">{pct}%</span></span>
          </div>
        </div>
      </section>

      <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-12">
        <section>
          <SectionHead title="Тараулар" />
          <div className="space-y-4">
            {chs.map((ch, i) => {
              const v = chapterProgress(c, p, ch.id);
              return (
                <Reveal key={ch.id} delay={i * 0.04}>
                  <Card className="p-5 sm:p-7">
                    <div className="flex items-start justify-between gap-5">
                      <div><h3 className="face text-[25px] leading-[1.1]">{ch.title}</h3><p className="mt-1.5 text-[16px] text-muted">{ch.span}</p></div>
                      <span className="face text-[24px] leading-none">{v}%</span>
                    </div>
                    <p className="mt-3 text-[16.5px] leading-relaxed">{ch.summary}</p>
                    <Progress value={v} className="my-5" label={ch.title} />
                    <ul className="space-y-2">
                      {c.lessons.filter((l) => l.chapter === ch.id).map((l) => {
                        const ok = !!p.lessons[l.id];
                        return (
                          <li key={l.id} className="flex items-center gap-3.5">
                            <span className={cn("grid size-12 shrink-0 place-items-center rounded-full", ok ? "bg-ink text-white" : "bg-white text-violet")}>{ok ? <Check size={22} strokeWidth={3} aria-label="Аяқталды" /> : <Play size={19} fill="currentColor" aria-hidden />}</span>
                            <span className="flex-1"><span className="block text-[17px] leading-tight font-bold">{l.title}</span><span className="mt-0.5 flex items-center gap-1.5 text-[15px] text-muted"><Clock size={15} strokeWidth={2.2} aria-hidden />{l.minutes} минут</span></span>
                            <ButtonLink href={`/lesson/${l.id}`} size="sm" variant={ok ? "outline" : "primary"}>{ok ? "Қайталау" : "Бастау"}</ButtonLink>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                </Reveal>
              );
            })}
          </div>

          <div className={cn("relative mt-4 overflow-hidden rounded-hero p-6 max-sm:pb-[190px] sm:min-h-[250px] sm:p-9 sm:pr-[270px]", TONE.ink)}>
            <Eagle mood="fire" sizes="260px" className="absolute -right-2 -bottom-7 w-[200px] sm:w-[256px]" />
            <p className="face text-[clamp(30px,3.4vw,44px)] leading-none">Boss Level</p><p className="mt-3 max-w-[24em] text-[17px] leading-relaxed">Дәуір бойынша қорытынды сынақ. Өту үшін {c.settings.finalPass}% керек.</p>{final !== undefined && <p className="mt-2 text-[17px] font-bold">{passed ? "Сынақтан өттің" : "Үздік нәтиже"}: {final}%</p>}
            <ButtonLink href={`/play/boss/${id}`} size="lg" variant="play" className="relative mt-6">Сынақты бастау</ButtonLink>
          </div>
        </section>

        <aside>
          <section>
            <SectionHead title="Негізгі даталар" />
            <ol className="relative space-y-5 border-l-4 border-[#dcd5f4] pl-6">
              {events.map((x) => <li key={x.id} className="relative"><span aria-hidden className={cn("absolute top-[3px] -left-[35px] size-[18px] rounded-full border-4", (p.items[x.id]?.ok ?? 0) > 0 ? "border-violet bg-sun" : "border-[#b9abec] bg-white")} /><p className="face tabular text-[20px] leading-tight">{x.label}</p><p className="mt-0.5 text-[16.5px] leading-snug">{x.title}</p></li>)}
            </ol>
          </section>
        </aside>
      </div>
      {people.length > 0 && (
        <section className="mt-12">
          <SectionHead title="Тұлғалар" />
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-3">
            {people.map((x) => <li key={x.id}><button type="button" onClick={() => setWho(x)} className="group flex h-full w-full items-center justify-between gap-4 rounded-card bg-mist px-5 py-4 text-left transition-colors hover:bg-soft"><span><span className="block text-[17px] leading-tight font-bold">{x.name}</span><span className="mt-1 block text-[15px] leading-snug text-muted">{x.role}</span></span>{(p.items[x.id]?.ok ?? 0) > 0 ? <Badge tone="ok">Таныс</Badge> : <ArrowRight size={20} strokeWidth={2.2} className="shrink-0" />}</button></li>)}
          </ul>
        </section>
      )}
      {nextEra && <Link href={`/journey/${nextEra.id}`} className={cn("group mt-8 flex items-center gap-5 rounded-hero p-5 sm:p-7", TONE[eraTone(nextEra.n)])}><EraStop n={nextEra.n} ring={false} className="size-[84px] sm:size-[104px]" /><span className="flex-1"><span className="text-[17px]">Келесі дәуір</span><span className="face block text-[clamp(25px,3.2vw,42px)] leading-[1.05]">{nextEra.title}</span></span><ArrowRight size={30} strokeWidth={2.4} className="shrink-0 transition-transform group-hover:translate-x-1" /></Link>}
      <PersonDialog person={who} onClose={() => setWho(null)} />
    </div>
  );
}
