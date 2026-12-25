"use client";
import { ExternalLink, Search } from "lucide-react";
import { type ReactNode, useDeferredValue, useMemo, useState } from "react";
import { Banner, EraStop } from "@/components/look";
import { PersonDialog } from "@/components/person";
import { ButtonLink } from "@/components/ui/button";
import { Dialog, Input, Segmented, Select } from "@/components/ui/form";
import { Badge, Empty } from "@/components/ui/primitives";
import type { HEvent, Person } from "@/content/types";
import { SourceLine } from "@/games/player";
import { indexOf } from "@/lib/engine";
import { useNav } from "@/lib/nav";
import { useContent, useProfile } from "@/lib/store";

const TABS = [{ id: "people", label: "Тұлғалар" }, { id: "dates", label: "Даталар" }, { id: "terms", label: "Ұғымдар" }, { id: "facts", label: "Менің жинағым" }, { id: "sources", label: "Дереккөздер" }] as const;
type Tab = (typeof TABS)[number]["id"];
const KIND = { term: "Термин", capital: "Астана", deed: "Тұлға ісі" } as const;
const SRC = { book: "Кітап", primary: "Тарихи дереккөз", web: "Сайт", law: "Заң" } as const;
const LABEL: Record<string, string> = { question: "Дерек", event: "Дата", person: "Тұлға", pair: "Ұғым", place: "Карта", case: "Детектив", puzzle: "Пазл" };

export function LibraryScreen({ tab }: { tab?: string }) {
  const c = useContent();
  const p = useProfile();
  const nav = useNav();
  const at: Tab = TABS.find((t) => t.id === tab)?.id ?? "people";
  const [text, setText] = useState("");
  const [era, setEra] = useState("all");
  const [who, setWho] = useState<Person | null>(null);
  const [ev, setEv] = useState<HEvent | null>(null);
  const q = useDeferredValue(text.trim().toLocaleLowerCase("kk"));
  const eraN = (id: string) => c.eras.find((e) => e.id === id)?.n;
  const eraTitle = (id: string) => c.eras.find((e) => e.id === id)?.title ?? "";
  const hit = (...x: (string | undefined)[]) => !q || x.some((s) => s?.toLocaleLowerCase("kk").includes(q));
  const inEra = (id: string) => era === "all" || era === id;
  const facts = useMemo(() => {
    const idx = indexOf(c);
    return Object.entries(p.items).filter(([, s]) => s.ok > 0).sort((a, b) => b[1].last - a[1].last).map(([id, s]) => ({ s, x: idx.get(id) })).filter((y) => !!y.x).map((y) => ({ ...y.x!, box: y.s.box }));
  }, [c, p.items]);

  const none = <Empty title="Ештеңе табылмады" text="Сөзді қысқартып көр немесе дәуір сүзгісін алып таста." />;
  const wrap = (list: ReactNode[], cls: string) => (list.length ? <ul className={cls}>{list}</ul> : none);
  let body: ReactNode;
  if (at === "people") {
    body = wrap(c.people.filter((x) => inEra(x.era) && hit(x.name, x.role, x.bio)).map((x) => (
      <li key={x.id}><button type="button" onClick={() => setWho(x)} className="flex h-full min-h-[168px] w-full flex-col rounded-card bg-mist p-6 text-left transition-colors duration-200 hover:bg-soft"><span className="tabular text-[15px] text-muted">{x.life || eraTitle(x.era)}</span><span className="face mt-1.5 text-[24px] leading-[1.08]">{x.name}</span><span className="mt-auto flex items-end justify-between gap-3 pt-4 text-[16px] leading-snug">{x.role}{eraN(x.era) && <EraStop n={eraN(x.era)!} className="size-12 border-[4px]" />}</span></button></li>
    )), "grid gap-4 sm:grid-cols-2 xl:grid-cols-4");
  } else if (at === "dates") {
    body = wrap(c.events.filter((x) => inEra(x.era) && hit(x.label, x.title, x.note)).sort((a, b) => a.year - b.year).map((x) => (
      <li key={x.id}><button type="button" onClick={() => setEv(x)} className="grid w-full grid-cols-[minmax(92px,200px)_1fr] items-baseline gap-4 rounded-[26px] bg-mist px-5 py-4 text-left transition-colors hover:bg-soft sm:gap-8 sm:px-7"><span className="face tabular text-[19px] leading-tight sm:text-[25px]">{x.label}</span><span><span className="block text-[17px] leading-snug font-bold">{x.title}</span><span className="line-clamp-1 text-[15.5px] text-muted">{x.note}</span></span></button></li>
    )), "space-y-2");
  } else if (at === "terms") {
    body = wrap(c.pairs.filter((x) => inEra(x.era) && hit(x.a, x.b)).map((x) => (
      <li key={x.id} className="rounded-card bg-mist p-6"><div className="flex items-start justify-between gap-3"><p className="face text-[22px] leading-[1.1]">{x.a}</p><Badge>{KIND[x.kind]}</Badge></div><p className="mt-3 text-[16.5px] leading-relaxed">{x.b}</p></li>
    )), "grid gap-4 sm:grid-cols-2 xl:grid-cols-3");
  } else if (at === "facts") {
    const list = facts.filter((x) => inEra(x.era) && hit(x.title, x.detail));
    body = !facts.length
      ? <Empty mood="book" title="Жинақ әзірге бос" text="Дұрыс жауап берген әр тапсырмаң осында дерек болып сақталады. Бірінші ойыннан кейін тізім пайда болады." action={<ButtonLink href="/play">Ойын таңдау</ButtonLink>} />
      : wrap(list.map((x) => <li key={x.id} className="rounded-card bg-mist p-6"><div className="flex items-center justify-between gap-3"><span className="text-[15px] text-muted">{LABEL[x.kind]}</span><span className="flex gap-1" title={`Беріктік: ${x.box} / 6`} aria-label={`Беріктік: ${x.box} / 6`}>{[1, 2, 3, 4, 5, 6].map((n) => <span key={n} className={`size-2.5 rounded-full ${n <= x.box ? "bg-violet" : "bg-(--track)"}`} />)}</span></div><p className="mt-2 text-[18px] leading-snug font-bold">{x.title}</p><p className="mt-2 line-clamp-4 text-[16px] text-muted">{x.detail}</p></li>), "grid gap-4 sm:grid-cols-2 xl:grid-cols-3");
  } else {
    body = wrap(c.sources.filter((x) => hit(x.title, x.note)).map((x) => (
      <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-card bg-mist px-6 py-5"><div className="max-w-[70ch]"><p className="text-[18px] leading-tight font-bold">{x.title}</p><p className="mt-1.5 text-[16px] text-muted">{x.note}</p></div><div className="flex items-center gap-3"><Badge>{SRC[x.kind]}</Badge>{x.url && <a href={x.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-bold text-white transition-colors hover:bg-violet">Ашу<ExternalLink size={17} strokeWidth={2.3} /></a>}</div></li>
    )), "space-y-3");
  }
  return (
    <div className="page pt-2 pb-16">
      <Banner tone="blue" mood="book" title="Білім базасы" text="Барлық тұлға, дата, ұғым және сен жинаған деректер. Кез келгенін ашып, дереккөзін көруге болады." />
      <div className="my-6 flex flex-wrap items-center gap-3 sm:my-7">
        <Segmented label="Бөлім" value={at} onChange={(t) => nav.replace(`/library/${t}`)} items={[...TABS]} />
        <label className="relative min-w-[200px] flex-1 sm:max-w-[320px]"><span className="sr-only">Іздеу</span><Search size={21} strokeWidth={2.3} aria-hidden className="absolute top-1/2 left-4.5 z-10 -translate-y-1/2" /><Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Іздеу" className="pl-12" /></label>
        {at !== "sources" && <Select aria-label="Дәуір" value={era} onChange={(e) => setEra(e.target.value)} className="w-full sm:w-[230px]"><option value="all">Барлық дәуір</option>{c.eras.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select>}
      </div>
      {body}
      <PersonDialog person={who} onClose={() => setWho(null)} />
      <Dialog open={!!ev} onOpenChange={(v) => !v && setEv(null)} title={ev?.title ?? ""} text={ev ? `${ev.label} · ${eraTitle(ev.era)}` : undefined}>{ev && <><p className="text-[17px] leading-relaxed">{ev.note}</p><SourceLine ids={ev.sources ?? []} verified={!!ev.verified} className="mt-5" /></>}</Dialog>
    </div>
  );
}
