"use client";
import { Check } from "lucide-react";
import { Banner, TONE, type Tone } from "@/components/look";
import { Progress, Reveal, SectionHead } from "@/components/ui/primitives";
import type { Achievement } from "@/content/types";
import { LEVELS, levelOf } from "@/lib/engine";
import type { SectionId } from "@/lib/sections";
import { metricValue, useContent, useProfile, useStore } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn, fmtDate, fmtNum } from "@/lib/utils";

/** Кей жетістік жабық бөлімде ғана жиналады: ондайын алып қойған оқушы ғана көреді, қалғанына орындалмайтын мақсат көрсетілмейді. */
const NEEDS: Partial<Record<Achievement["metric"], SectionId>> = { lessons: "journey", eras: "journey", finals: "games", daily: "games", modes: "games", reviews: "review", arena: "arena" };
const TONES: Tone[] = ["orange", "teal", "violet", "sun", "coral", "blue"];

/** Медаль: қырларының саны әр жетістікте бөлек, сондықтан оларды түссіз де ажыратуға болады. */
function Medal({ n, on }: { n: number; on: boolean }) {
  const sides = 3 + (n % 6);
  const poly = (r: number, rot = 0) => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2 - Math.PI / 2 + rot; return `${(40 + r * Math.cos(a)).toFixed(1)},${(40 + r * Math.sin(a)).toFixed(1)}`; }).join(" ");
  return (
    <svg viewBox="0 0 80 80" fill="none" className="size-[88px]" aria-hidden>
      <circle cx="40" cy="40" r="40" fill="#fff" />
      <polygon points={poly(25)} stroke={on ? "var(--color-ink)" : "#b9abec"} strokeWidth="5" strokeLinejoin="round" fill={on ? "var(--color-sun)" : "#fff"} />
      <polygon points={poly(10, Math.PI / sides)} fill={on ? "var(--color-ink)" : "#cfc5f2"} />
    </svg>
  );
}

export function AchievementsScreen() {
  const c = useContent();
  const p = useProfile();
  const s = useStore();
  const lv = levelOf(p.xp);
  const { sections } = useLinks();
  const can = (m: Achievement["metric"]) => { const s = NEEDS[m]; return !s || sections[s]; };
  const list = c.achievements.filter((a) => p.achievements[a.id] || can(a.metric)).map((a, i) => ({ a, i, at: p.achievements[a.id], v: Math.min(a.goal, metricValue(p, s.arena, a.metric, c)) })).sort((x, y) => Number(!!y.at) - Number(!!x.at) || y.v / y.a.goal - x.v / x.a.goal);
  const got = list.filter((x) => x.at).length;
  return (
    <div className="page pt-2 pb-16">
      <Banner tone="coral" mood="win" title="Жетістіктер" text="XP тек жаңа білім мен уақытылы қайталау үшін беріледі. Кездейсоқ сыйлық та, өткізілген күнге айып та жоқ." />
      <section className="mt-4 rounded-hero bg-mist px-5 py-7 sm:mt-5 sm:px-10 sm:py-9">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <div><p className="text-[17px] font-medium">{lv.n}-деңгей</p><h2 className="t-section mt-1">{lv.title}</h2></div>
          <div className="w-full sm:w-[340px]"><p className="mb-2.5 font-medium">{lv.next ? `${lv.next.title} деңгейіне дейін ${fmtNum(lv.left)} XP` : "Сен ең жоғары деңгейге жеттің"}</p><Progress value={lv.pct} thick label="Келесі деңгейге дейін" /></div>
        </div>
        <ol className="no-bar mt-8 flex overflow-x-auto">
          {LEVELS.map((l) => {
            const on = p.xp >= l.from;
            return <li key={l.n} className="relative min-w-[148px] flex-1 pr-4"><span aria-hidden className={cn("absolute top-[9px] left-0 h-1.5 w-full", p.xp >= (LEVELS[l.n]?.from ?? Infinity) ? "bg-violet" : "bg-(--track)", l.n === LEVELS.length && "hidden")} /><span aria-hidden className={cn("relative block size-6 rounded-full border-[6px] bg-white", on ? "border-violet" : "border-[#cfc5f2]")} /><p className={cn("mt-3 text-[16px] leading-snug font-bold", !on && "text-muted")}>{l.title}</p><p className="tabular text-[15px] text-muted">{fmtNum(l.from)} XP</p></li>;
          })}
        </ol>
      </section>
      <section className="mt-14">
        <SectionHead title="Жинақ" aside={<p className="tabular text-[17px] font-bold">{got} / {list.length} ашылды</p>} />
        <ul className="grid gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-4">
          {list.map(({ a, i, at, v }, k) => (
            <li key={a.id}>
              <Reveal delay={(k % 4) * 0.04} className={cn("flex h-full min-h-[264px] flex-col rounded-hero p-6", TONE[at ? TONES[i % TONES.length] : "pale"])}>
                <div className="flex items-start justify-between"><Medal n={i} on={!!at} />{at && <span className="flex items-center gap-1.5 text-[15px] font-bold"><Check size={18} strokeWidth={3} />{fmtDate(at)}</span>}</div>
                <p className="face mt-auto pt-6 text-[23px] leading-[1.08]">{a.title}</p>
                <p className="mt-2 text-[16px] leading-snug">{a.text}</p>
                {!at && <div className="mt-4 flex items-center gap-3"><Progress value={(v / a.goal) * 100} label={a.title} /><span className="tabular shrink-0 text-[15px] font-bold whitespace-nowrap">{fmtNum(v)} / {fmtNum(a.goal)}</span></div>}
              </Reveal>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
