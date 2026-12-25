"use client";
import { Check, Play } from "lucide-react";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { GameCard } from "@/components/cards";
import { OfferCard } from "@/components/course";
import { DemoWindow } from "@/components/demo-window";
import { ReminderRow } from "@/components/reminder";
import { EraIcon, ModeIcon, Orb, TONE, modeLook } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, PageHead, SectionHead } from "@/components/ui/primitives";
import type { Content } from "@/content/types";
import { Player } from "@/games/player";
import { buildTasks } from "@/games/tasks";
import { DAY, dateKey } from "@/lib/engine";
import { GAME_GROUPS, type GameGroupId } from "@/lib/games";
import { useNav } from "@/lib/nav";
import { useLinks, useOpen } from "@/lib/use-sections";
import { getState, liveContent, useContent, useNow, useProfile } from "@/lib/store";
import { WEEKDAYS, cn } from "@/lib/utils";
import { Practice } from "./drill";
import { NotFoundScreen } from "./not-found";
import { Diagnostics } from "./weekly";

/* Таңдалған топ бір сеансқа есте қалады: ойыннан қайтқанда сол топ ашық тұрады. */
const KEY = "historica:games";
let group: GameGroupId | null = null;
const subs = new Set<() => void>();
const readGroup = (): GameGroupId => {
  if (group) return group;
  try { const x = sessionStorage.getItem(KEY); const hit = GAME_GROUPS.find((g) => g.id === x); if (hit) return (group = hit.id); } catch { /* жад жабық */ }
  return (group = GAME_GROUPS[0].id);
};
const setGroup = (id: GameGroupId) => { group = id; try { sessionStorage.setItem(KEY, id); } catch { /* жад жабық */ } subs.forEach((f) => f()); };
const useGroup = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, readGroup, () => GAME_GROUPS[0].id as GameGroupId);

/**
 * «Ойындар»: төрт жаттығу мен Тегін диагностика. Жаттығулар менеджер рұқсат берген оқушыға, диагностика тіркелген оқушының бәріне ашық,
 * сондықтан рұқсаты жоқ оқушыға алдымен диагностика көрсетіледі.
 */
export function PlayScreen() {
  const open = useOpen();
  const { sections } = useLinks();
  return (
    <div className="page pt-2 pb-16">
      <PageHead title="Ойындар" text={open ? "Видеосабақта білгеніңді жаттығумен бекіт. Қанша рет орындасаң да болады." : "Тегін диагностика саған қазір де ашық."} />
      {open ? <><Practice /><Diagnostics className="mt-12" /></> : <><Diagnostics /><Practice className="mt-12" /></>}
      {open && sections.games && <OtherGames />}
      <OfferCard from="game" className="mt-12" />
    </div>
  );
}

/** Қалған он режим: әкімші «Басқа ойындар» бөлімін қосса ғана шығады. */
function OtherGames() {
  const c = useContent();
  const at = useGroup();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const groups = GAME_GROUPS.map((g) => ({ ...g, list: g.modes.flatMap((id) => c.modes.find((m) => m.id === id) ?? []) })).filter((g) => g.list.length);
  const now = groups.find((g) => g.id === at) ?? groups[0];
  const move = (i: number) => { const g = groups[(i + groups.length) % groups.length]; setGroup(g.id); tabs.current[groups.indexOf(g)]?.focus(); };
  return (
    <>
      <SectionHead title="Барлық ойын" className="mt-12" />
      <div role="tablist" aria-label="Ойын топтары" className="grid gap-2.5 sm:grid-cols-3 sm:gap-4">
        {groups.map((g, i) => {
          const on = g.id === now?.id;
          return (
            <button key={g.id} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`tab-${g.id}`} aria-selected={on} aria-controls="games" tabIndex={on ? 0 : -1} onClick={() => setGroup(g.id)}
              onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); move(i + 1); } else if (e.key === "ArrowLeft") { e.preventDefault(); move(i - 1); } }}
              className={cn("flex min-h-[64px] items-center gap-3.5 rounded-[26px] px-4 py-3 text-left transition-colors duration-200 sm:min-h-[92px] sm:px-5", on ? "bg-violet text-white" : "bg-mist hover:bg-soft")}>
              <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-full sm:size-14", on ? "bg-white" : "bg-white")}><ModeIcon id={g.modes[0]} className="size-9 sm:size-10" /></span>
              <span><span className="block text-[18px] leading-tight font-bold sm:text-[20px]">{g.title}</span><span className={cn("mt-1 block text-[15px] leading-snug", on ? "text-white/85" : "text-muted")}>{g.list.length} ойын</span></span>
            </button>
          );
        })}
      </div>
      {now && (
        <section id="games" role="tabpanel" aria-labelledby={`tab-${now.id}`} className="mt-8">
          <p className="mb-5 text-[17px] leading-relaxed text-muted">{now.text}</p>
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
            {now.list.map((m) => <GameCard key={m.id} m={m} className="h-full" />)}
          </div>
        </section>
      )}
      {now && <DemoWindow key={now.id} modes={now.modes} />}
    </>
  );
}

const RULES: Record<string, string[]> = {
  timeline: ["Әр тапсырмада бес оқиға беріледі.", "Карточканы сүйре немесе екі карточканы кезекпен басып ауыстыр.", "Тексергеннен кейін даталар мен түсіндірмелер шығады."],
  who: ["Алдымен бір белгі ғана ашық тұрады.", "Қосымша белгі көмектеседі, бірақ ұпайды 2 XP-ге азайтады.", "Жауаптан кейін тұлғаның қысқаша өмірбаяны ашылады."],
  map: ["Сұрақты оқып, картадағы керекті нүктені бас.", "Кейде шамамен белгіленген аймақтың атауын табасың.", "Карта нобайы қазіргі аумақты көрсетеді, тарихи шекара емес."],
  match: ["Үш кезең: дата, тұлға, астана немесе термин.", "Алдымен сол жақтан, кейін оң жақтан таңда.", "Жұпты ауыстырғың келсе, жай ғана қайта қос."],
  detective: ["Бірінші айғақ тегін ашылады, қалғаны 2 XP тұрады.", "Көркем реконструкция арнайы белгімен бөлек көрсетілген.", "Неғұрлым аз айғақпен шешсең, соғұрлым көп XP аласың."],
  quiz: ["Он сұрақ, әрқайсысында төрт нұсқа.", "Жауаптан кейін толық түсіндірме шығады.", "Компьютерде 1–4 пернелерімен жауап беруге болады."],
  truth: ["Тұжырымды оқып, дұрыс не бұрыс екенін шеш.", "Әр жауаптың себебі түсіндіріледі.", "Компьютерде 1 және 2 пернелері жұмыс істейді."],
  puzzle: ["Үш дата, үш оқиға, үш нәтиже.", "Бөлшекті сүйре немесе басып таңда да, ұяшыққа қой.", "Оқиғаның себебі мен салдарын ойлан."],
  boss: ["Он екі тапсырма, үш кезең, сегіз механика.", "Өту үшін кемінде 70% жинау керек.", "Талпыныс саны шектелмейді, өтпесең де XP сақталады."],
  daily: ["Барлық оқушыға бір күнде бірдей бес тапсырма.", "Күнді өткізіп алсаң, ештеңе жоғалмайды.", "Қосымша XP күніне бір рет беріледі."],
};

function count(c: Content, mode: string, era: string): number {
  const f = <T extends { era: string }>(l: T[]) => l.filter((x) => era === "all" || x.era === era).length;
  switch (mode) {
    case "timeline": return f(c.events);
    case "who": return f(c.people);
    case "map": return f(c.places);
    case "match": return f(c.events) + f(c.pairs);
    case "detective": return f(c.cases);
    case "puzzle": return f(c.puzzles);
    case "truth": return f(c.questions.filter((q) => q.kind === "tf"));
    case "quiz": return f(c.questions.filter((q) => q.kind === "mcq"));
    default: return 1;
  }
}
const UNIT: Record<string, string> = { timeline: "оқиға", who: "тұлға", map: "нысан", match: "жұп", detective: "іс", puzzle: "пазл", truth: "тұжырым", quiz: "сұрақ" };

export function ModeScreen({ mode }: { mode: string }) {
  const c = useContent();
  const p = useProfile();
  const now = useNow();
  const m = c.modes.find((x) => x.id === mode);
  const [era, setEra] = useState(mode === "boss" ? c.eras[0]?.id ?? "" : "all");
  if (!m) return <NotFoundScreen title="Мұндай ойын жоқ" text="Ойындар бөлімінен басқа режимді таңда." />;
  const daily = mode === "daily";
  const boss = mode === "boss";
  const list = boss ? c.eras.map((e) => ({ id: e.id, title: e.title, span: e.span })) : [{ id: "all", title: "Барлық дәуір", span: "Аралас тапсырмалар" }, ...c.eras.map((e) => ({ id: e.id, title: e.title, span: e.span }))];
  const days = Array.from({ length: 7 }, (_, i) => now - (6 - i) * DAY);
  const doneToday = p.daily[dateKey(now)] !== undefined;
  return (
    <div className="page pt-2 pb-16">
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        <div className={cn("relative overflow-hidden rounded-hero p-6 sm:p-10", TONE[modeLook(mode).tone])}>
          <Orb className="-top-24 -right-24 size-[380px]" />
          <ModeIcon id={mode} className="relative size-[96px] lg:size-[132px]" />
          <h1 className="t-page relative mt-6 lg:mt-9">{m.title}</h1>
          <p className="relative mt-4 max-w-[34em] text-[18px] leading-relaxed">{m.text}</p>
          <ul className="relative mt-6 space-y-2.5 text-[17px] leading-snug font-medium">
            {(RULES[mode] ?? []).map((x) => <li key={x} className="flex gap-3"><Check size={21} strokeWidth={3} aria-hidden className="mt-0.5 shrink-0" />{x}</li>)}
          </ul>
        </div>
        {daily ? (
          <Card className="p-6 sm:p-8">
            <p className="t-section">{doneToday ? "Бүгінгі сынақ орындалды" : "Бүгінгі бес тапсырма дайын"}</p>
            <p className="mt-3 text-[17px] leading-relaxed text-muted">{doneToday ? `Нәтиже: ${p.daily[dateKey(now)]} / 5. Қаласаң, тағы бір рет ойнай аласың.` : `Шамамен екі минут. Аяқтағаның үшін қосымша ${c.settings.xpDaily} XP.`}</p>
            <ol className="mt-7 grid grid-cols-7 gap-2">
              {days.map((d) => {
                const r = p.daily[dateKey(d)];
                return (
                  <li key={d} className="text-center">
                    <span className={cn("tabular mx-auto grid aspect-square max-w-14 place-items-center rounded-full text-[17px] font-bold", r !== undefined ? "bg-violet text-white" : dateKey(d) === dateKey(now) ? "border-4 border-violet bg-white" : "bg-white text-muted")}>{r !== undefined ? <Check size={22} strokeWidth={3} aria-label="Орындалды" /> : new Date(d).getDate()}</span>
                    <span className="mt-1.5 block text-[14.5px] text-muted">{WEEKDAYS[new Date(d).getDay()]}</span>
                  </li>
                );
              })}
            </ol>
            <ButtonLink href="/play/daily/today" size="lg" variant="play" className="mt-8 h-[66px] w-full text-[21px]"><Play size={22} fill="currentColor" aria-hidden />{doneToday ? "Қайта ойнау" : "Сынақты бастау"}</ButtonLink>
            <ReminderRow className="mt-6" />
          </Card>
        ) : (
          <Card className="p-4 sm:p-7">
            <h2 className="t-section mb-5 px-1.5 pt-1">{boss ? "Дәуірді таңда" : "Қай кезеңнен ойнайсың?"}</h2>
            <div role="radiogroup" aria-label="Дәуір" className="space-y-2">
              {list.map((x) => {
                const on = era === x.id;
                const best = p.finals[x.id];
                const n = count(c, mode, x.id);
                return (
                  <button key={x.id} type="button" role="radio" aria-checked={on} disabled={!n} onClick={() => setEra(x.id)} className={cn("flex min-h-[72px] w-full items-center gap-3.5 rounded-[36px] py-2 pr-5 pl-2.5 text-left transition-colors duration-200 disabled:opacity-45", on ? "bg-ink lit" : "bg-white paper hover:bg-soft")}>
                    <span aria-hidden className={cn("grid size-[54px] shrink-0 place-items-center rounded-full", on ? "bg-white" : "bg-mist")}>{x.id === "all" ? <span className="face text-[22px] text-violet">{c.eras.length}</span> : <EraIcon n={c.eras.find((y) => y.id === x.id)?.n ?? 1} className="size-9" />}</span>
                    <span className="flex-1"><span className="block text-[17.5px] leading-tight font-bold">{x.title}</span><span className="mt-0.5 block text-[15px] leading-tight text-muted">{x.span}</span></span>
                    {boss ? best !== undefined && <Badge tone={best >= c.settings.finalPass ? "ok" : "mist"}>{best >= c.settings.finalPass ? "Өттің" : "Үздік"} · {best}%</Badge> : <span className="tabular text-[15px] whitespace-nowrap text-muted">{n} {UNIT[mode]}</span>}
                  </button>
                );
              })}
            </div>
            <div className="sticky bottom-[calc(80px+env(safe-area-inset-bottom))] z-10 mt-4 lg:static"><ButtonLink href={`/play/${mode}/${era}`} variant="play" className="face h-[70px] w-full text-[27px] tracking-[-0.02em]"><Play size={25} fill="currentColor" aria-hidden />Ойнау</ButtonLink></div>
          </Card>
        )}
      </div>
    </div>
  );
}

/** Ойын жүріп жатқан экран. Тапсырмалар басталғанда бір рет құрылады, сондықтан ойын ортасында ауыспайды. */
export function GameScreen({ mode, era }: { mode: string; era: string }) {
  const nav = useNav();
  const { isOff } = useLinks();
  const build = useCallback(() => {
    const s = getState();
    return { key: Date.now(), tasks: buildTasks({ c: liveContent(), mode, era: mode === "daily" ? undefined : era, items: s.profiles[s.current].items, seed: Date.now(), now: Date.now() }) };
  }, [mode, era]);
  const [run, setRun] = useState(build);
  const c = useContent();
  const m = c.modes.find((x) => x.id === mode);
  const e = c.eras.find((x) => x.id === era);
  if (!m || (!e && era !== "all" && mode !== "daily")) return <NotFoundScreen title="Бұл ойын қолжетімсіз" text="Ойын немесе дәуір табылмады." />;
  return (
    <Player
      key={run.key} title={e ? `${m.title} · ${e.title}` : m.title} mode={mode} era={e?.id} tasks={run.tasks} exit={mode === "map" ? "/play" : `/play/${mode}`} next={{ href: "/play", label: "Ойындарға оралу" }} onAgain={() => setRun(build())}
      extra={(o) => mode === "boss" && o.session.total > 0 && (o.session.correct / o.session.total) * 100 < c.settings.finalPass ? (
        <div className="mt-5 rounded-card bg-mist px-6 py-5"><p className="text-[18px] font-bold">Өту шегі: {c.settings.finalPass}%</p><p className="mt-1 text-muted">Қателерді қайтала да, сынақты қайта тапсыр. Талпыныс саны шектелмейді.</p>{!isOff("/journey") && <Button variant="outline" className="mt-4" onClick={() => nav.push(`/journey/${era}`)}>Дәуір сабақтары</Button>}</div>
      ) : null}
    />
  );
}
