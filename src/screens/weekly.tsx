"use client";
/** Апталық ҰБТ сынағы: әкімші жариялаған нұсқа ғана ашылады. Прокторинг камерасыз. Тапсыру экраны олимпиадамен ортақ. */
import { ArrowRight, Award, BadgeCheck, CalendarClock, Hourglass, ListChecks, MonitorSmartphone, PlayCircle, ShieldCheck, Timer } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Trend } from "@/components/charts";
import { OfferCard } from "@/components/course";
import { Eagle, type Mood } from "@/components/eagle";
import { Orb, TONE } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Check } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, PageSkeleton, Progress, Ring, SectionHead, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { type OlympView, clockText, kzWhen, percentOf } from "@/lib/olympiad";
import { api, pullProfile } from "@/lib/remote";
import { useContent, useProfile } from "@/lib/store";
import { useOpen } from "@/lib/use-sections";
import { cn, fmtDate } from "@/lib/utils";
import { lessonHref } from "@/lib/videos";
import { weekStart } from "@/lib/week";
import { REVIEW_TEXT, type WeekCard, type WeekMine, type WeekView, weekPhase } from "@/lib/weekly";
import { Play, Review, type Words, deviceFor, hasDevice, useClock } from "./olympiad";

const WORDS: Words = { name: "Сынақ", page: "Сынақ бетінен", after: "Нәтижең бірден шығады.", offline: true, split: true };
const NOT_YET = "Осы аптаның сынағы әлі жарияланбады";
/** Аяқталмаған әрекет: сынақ жабылса да, оқушы өз уақытын толық пайдаланады. */
const activeOf = (w: WeekCard) => w.mine.find((m) => !m.done);
const doneOf = (w: WeekCard) => w.mine.filter((m) => m.done);
const leftOf = (w: WeekCard) => Math.max(0, w.attempts - w.mine.length);

/* ───────────── «Ойындар» бетіндегі сахна мен тізім ───────────── */

/** Жоғарғы сахна: сол жақта бөлімнің аты мен бүркіт, оң жақта осы аптаның сынағы. */
function Stage({ mood, children }: { mood: Mood; children: ReactNode }) {
  const open = useOpen();
  return (
    <div className={cn("relative overflow-hidden rounded-hero px-5 py-7 sm:px-10 sm:py-10", TONE.teal)}>
      <Orb className="-bottom-52 -left-32 size-[620px] max-lg:hidden" />
      <Orb className="-top-32 -right-28 size-[440px]" />
      <Eagle mood={mood} eager sizes="340px" className="absolute -bottom-6 left-[7%] h-[300px] w-auto max-lg:hidden xl:h-[330px]" />
      <div className="relative grid gap-x-12 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-y-0">
        <div className="lg:pb-[290px] xl:pb-[310px]">
          <h2 id="ubt-title" className="face text-[clamp(34px,4.6vw,60px)] leading-[0.98]">Тегін диагностика</h2>
          <p className="mt-4 max-w-[28em] text-[17px] leading-relaxed font-medium sm:text-[18.5px]">{open ? "Сынақты тапсыр, қай тақырыпта қателесетініңді біл де, соны жоғарыдағы жаттығулармен бекіт." : "Сынақты тапсыр да, қай тақырыпта қателесетініңді біл. Ұпайың мен сертификатың бірден шығады."}</p>
        </div>
        <div className="relative mt-[140px] sm:mt-[156px] lg:mt-0 lg:self-center">
          <Eagle mood={mood} eager sizes="180px" className="absolute -top-[126px] right-3 h-[158px] w-auto sm:-top-[146px] sm:h-[186px] lg:hidden" />
          <div className="relative z-10 grid gap-4">{children}</div>
        </div>
      </div>
    </div>
  );
}

const PANEL = "paper rounded-[32px] bg-white p-6 text-ink sm:p-9";

function WeekList() {
  const member = useOpen();
  const [data, setData] = useState<{ off: number; list: WeekCard[]; current: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<{ now: number; list: WeekCard[]; current: boolean }>("/weekly").then((r) => { if (!live) return; if (r.ok) { setData({ off: r.data.now - Date.now(), list: r.data.list, current: r.data.current }); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [tick]);
  const now = useClock(data?.off ?? 0, 15_000);
  if (!SERVER) return <Stage mood="book"><div className={PANEL}><h2 className="face text-[28px] leading-[1.1]">Жаттығу емтиханы</h2><p className="mt-3 text-[17px] leading-relaxed text-muted">Апталық сынақ пен сертификат сайттың өзінде ашылады. Мұнда жаттығу нұсқасын тапсырып көр.</p><ButtonLink href="/ubt/exam" size="lg" className="mt-6">Жаттығу емтиханы<ArrowRight size={20} strokeWidth={2.4} aria-hidden /></ButtonLink></div></Stage>;
  if (err && !data) return <Stage mood="sad"><div className={PANEL}><h2 className="face text-[28px] leading-[1.1]">Сынақ тізімі ашылмады</h2><p className="mt-3 text-[17px] text-muted">{err}</p><Button className="mt-5" onClick={() => setTick((x) => x + 1)}>Қайталау</Button></div></Stage>;
  if (!data) return <Stage mood="book"><Skeleton className="h-[280px] rounded-[32px]" /></Stage>;
  const open = data.list.filter((w) => weekPhase(w, now) === "open" || activeOf(w));
  const soon = data.list.filter((w) => weekPhase(w, now) === "soon" && !activeOf(w)).sort((a, b) => a.openAt - b.openAt);
  const past = data.list.filter((w) => !open.includes(w) && !soon.includes(w));
  const planned = soon.some((w) => w.week === weekStart(now));
  const passed = open.length > 0 && open.every((w) => doneOf(w).length > 0 && !activeOf(w));
  return (
    <>
      <Stage mood={passed ? "win" : open.length ? "fire" : "book"}>
        {open.length > 0 ? open.slice(0, 2).map((w) => <WeekItem key={w.id} w={w} now={now} main />) : (
          <div className={PANEL}>
            <span className="grid size-14 place-items-center rounded-[18px] bg-soft text-violet"><CalendarClock size={28} strokeWidth={2.2} aria-hidden /></span>
            <h2 className="face mt-5 text-[clamp(25px,2.8vw,38px)] leading-[1.08]">{planned ? "Осы аптаның сынағы жақында ашылады" : data.current ? "Осы аптаның сынағы жабылды" : NOT_YET}</h2>
            <p className="mt-3 max-w-[50ch] text-[17px] leading-relaxed text-muted">{planned ? "Ашылатын уақыты төменде тұр." : `Жаңа сынақ жарияланғанда осы жерде шығады.${member ? " Оған дейін жаттығулармен дайындал." : ""}`}</p>
            {member && <ButtonLink href="/play/drill/context" size="lg" variant="play" className="mt-6">Жаттығуды бастау<ArrowRight size={20} strokeWidth={2.4} aria-hidden /></ButtonLink>}
          </div>
        )}
      </Stage>
      {open.length > 2 && <ul className="mt-5 grid gap-4 sm:gap-5 lg:grid-cols-2">{open.slice(2).map((w) => <li key={w.id}><WeekItem w={w} now={now} /></li>)}</ul>}
      {soon.length > 0 && <section className="mt-12"><SectionHead title="Жоспарланған сынақтар" /><ul className="grid gap-4 sm:gap-5 lg:grid-cols-2">{soon.map((w) => <li key={w.id}><WeekItem w={w} now={now} /></li>)}</ul></section>}
      {past.length > 0 && <section className="mt-12"><SectionHead title="Тапсырған сынақтарым" /><ul className="grid gap-4 sm:gap-5 lg:grid-cols-2">{past.slice(0, 8).map((w) => <li key={w.id}><WeekItem w={w} now={now} /></li>)}</ul></section>}
    </>
  );
}

function Results() {
  const c = useContent();
  const p = useProfile();
  if (!p.ubt.length) return null;
  const best = Math.max(...p.ubt.map((x) => Math.round((x.correct / Math.max(1, x.total)) * 100)));
  const trend = [...p.ubt].reverse().slice(-12).map((x, i) => ({ x: String(i + 1), y: Math.round((x.correct / Math.max(1, x.total)) * 100), full: fmtDate(x.at) }));
  return (
    <section className="mt-12" aria-labelledby="ubt-results">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3"><h2 id="ubt-results" className="t-section">Нәтижелерім</h2><p className="tabular font-bold">Үздік нәтиже: {best}%</p></div>
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        <div className="rounded-hero bg-mist p-6 sm:p-7"><p className="mb-5 text-muted">Жинаған ұпай үлесі, соңғы {trend.length} сынақ</p><Trend data={trend} unit="%" max={100} height={214} head={["Сынақ", "Ұпай, %"]} /></div>
        <ul className="divide-y divide-line rounded-hero bg-mist px-6 py-3 sm:px-7">{p.ubt.slice(0, 5).map((x) => <li key={x.id}><Link href={`/ubt/cert/${x.id}`} className="group flex min-h-[58px] items-center justify-between gap-3 py-2"><span className="tabular text-[16.5px]"><b>{x.correct} / {x.total} ұпай</b><span className="text-muted"> · {fmtDate(x.at)}</span></span><span className="flex items-center gap-1.5 text-[15.5px] font-bold transition-colors group-hover:text-violet"><Award size={18} strokeWidth={2.3} aria-hidden className="shrink-0" />Сертификат</span></Link></li>)}</ul>
      </div>
      {c.settings.ubtNote && <p className="mt-4 max-w-[80ch] text-[15px] leading-relaxed text-muted">{c.settings.ubtNote}</p>}
    </section>
  );
}

/** «Ойындар» бетіндегі Тегін диагностика: сынақ, жоспары, тапсырғандары мен сертификаттары. Тіркелген оқушының бәріне ашық. */
export function Diagnostics({ className }: { className?: string }) {
  return <section id="diagnostics" aria-labelledby="ubt-title" className={cn("scroll-mt-24", className)}><WeekList /><Results /></section>;
}

/** Ашық сынақтың жабылуына қалған уақыт: күн мен сағат, соңғы күні сағат пен минут. */
const leftText = (ms: number) => { const m = Math.max(1, Math.floor(ms / 60_000)); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d} күн ${h} сағат` : h ? `${h} сағат ${m % 60} минут` : `${m} минут`; };

function WeekItem({ w, now, main }: { w: WeekCard; now: number; main?: boolean }) {
  const phase = weekPhase(w, now);
  const active = activeOf(w), last = doneOf(w)[0];
  const can = phase === "open" && leftOf(w) > 0 && !w.blocked;
  const badge = active ? "Жүріп жатыр" : last ? "Тапсырдың" : phase === "open" ? "Ашық" : phase === "soon" ? "Жоспарланған" : "Жабылды";
  const fact = "tabular inline-flex h-10 items-center gap-1.5 rounded-full bg-mist px-4 text-[15.5px] font-bold";
  return (
    <div className={cn("flex h-full flex-col gap-4", main ? PANEL : "rounded-hero bg-mist p-6 sm:p-8")}>
      <Badge tone={active || phase === "open" ? "soft" : last ? "ok" : "line"} className="self-start">{badge}</Badge>
      <h3 className={main ? "face text-[clamp(28px,3.4vw,46px)] leading-[1.04]" : "face text-[25px] leading-[1.1]"}>{w.title}</h3>
      <p className="flex flex-wrap gap-2">
        <span className={cn(fact, !main && "bg-white")}><ListChecks size={17} aria-hidden className="text-violet" />{w.size} сұрақ</span>
        <span className={cn(fact, !main && "bg-white")}><Timer size={17} aria-hidden className="text-violet" />{w.minutes} минут</span>
        {w.attempts > 1 && <span className={cn(fact, !main && "bg-white")}>{w.attempts} әрекет</span>}
      </p>
      {phase === "open" && !last && !active && main
        ? <p className="tabular text-[16.5px]"><b>Жабылуына {leftText(w.closeAt - now)} қалды</b><span className="block text-muted">Тапсыру мерзімі: {kzWhen(w.closeAt)}</span></p>
        : <p className="text-[16px] text-muted">{phase === "soon" ? `Ашылады: ${kzWhen(w.openAt)}` : phase === "open" ? `Тапсыру мерзімі: ${kzWhen(w.closeAt)}` : `Жабылды: ${kzWhen(w.closeAt)}`}</p>}
      {w.best !== null && <div><p className="tabular mb-2 flex flex-wrap justify-between gap-x-4 text-[17px] font-bold"><span>Үздік нәтижең</span><span>{w.best} / {last?.max ?? w.max} ұпай</span></p><Progress value={percentOf(w.best, last?.max ?? w.max)} thick label="Үздік нәтижең" /></div>}
      {w.blocked === "grade" && <p className="text-[16px] font-bold">Бұл сынақ басқа сыныптарға арналған.</p>}
      <div className="mt-auto pt-1">
        {active ? <ButtonLink href={`/ubt/week/${w.id}`} variant="play" size="lg" className="max-sm:w-full">Сынақты жалғастыру<ArrowRight size={19} strokeWidth={2.4} aria-hidden /></ButtonLink>
          : <ButtonLink href={`/ubt/week/${w.id}`} size={main ? "lg" : "md"} variant={can && !last ? "play" : "outline"} className={cn(main && "max-sm:w-full")}>{last ? "Нәтижені көру" : can ? "Сынаққа кіру" : "Толығырақ"}<ArrowRight size={19} strokeWidth={2.4} aria-hidden /></ButtonLink>}
      </div>
    </div>
  );
}
/* ───────────── Сынақ беті ───────────── */

export function WeekScreen({ id }: { id: string }) {
  const [v, setV] = useState<WeekView | null>(null);
  const [off, setOff] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [play, setPlay] = useState<OlympView | null>(null);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [tick, setTick] = useState(0);
  const auto = useRef(false);
  const load = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<WeekView>(`/weekly/${id}`).then((r) => { if (!live) return; if (r.ok) { setV(r.data); setOff(r.data.now - Date.now()); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [id, tick]);
  const now = useClock(off);
  const phase = v ? weekPhase(v, now) : null;
  const m = v ? activeOf(v) : undefined;

  // Ашылу мен жабылу сәтінде және уақыты біткен жұмыстың нәтижесі дайын болғанда бет өзі жаңарады
  const waiting = !!m && now > m.deadline;
  const key = `${phase}:${waiting}`;
  const seen = useRef(key);
  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    const t = setTimeout(load, waiting ? 6_000 : 500);
    return () => clearTimeout(t);
  }, [key, waiting, load]);

  const begin = useCallback(async (gesture: boolean) => {
    // Толық экран тек компьютерде ұсынылады: телефон браузерінде ол міндетті емес
    if (gesture && matchMedia("(pointer: fine)").matches && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    setBusy(true);
    const r = await api<OlympView>(`/weekly/${id}`, { method: "POST", body: { t: "start", device: deviceFor(id) } });
    setBusy(false);
    if (r.ok) { setOff(r.data.now - Date.now()); setPlay(r.data); } else { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); toast(r.error, "bad"); load(); }
  }, [id, load]);
  const ended = useCallback(() => { setPlay(null); setAgree(false); load(); void pullProfile(); }, [load]);
  const away = useCallback(() => { setPlay(null); load(); }, [load]);

  // Осы бетте бастаған болса (бет жаңарды не байланыс үзілді), қалған уақытпен өзі жалғасады
  useEffect(() => {
    if (auto.current || !m || now >= m.deadline || !hasDevice(id)) return;
    auto.current = true;
    void begin(false);
  }, [m, now, id, begin]);

  if (!SERVER) return <div className="page py-10"><Empty mood="book" title="Апталық сынақ сайтта өтеді" text="Демо нұсқада бұл бөлім жоқ." action={<ButtonLink href="/play">Ойындарға</ButtonLink>} /></div>;
  if (play) return <Play id={id} base={`/weekly/${id}`} words={WORDS} view={play} off={off} onEnd={ended} onMoved={away} />;
  if (err && !v) return <div className="page py-10"><Empty title="Сынақ ашылмады" text={err} action={<ButtonLink href="/play">Ойындарға</ButtonLink>} /></div>;
  if (!v) return <PageSkeleton />;
  const done = doneOf(v), left = leftOf(v);
  const again = !m && done.length > 0 && left > 0 && phase === "open" && !v.blocked;

  return (
    <div className="page max-w-[980px] pt-2 pb-16">
      <Link href="/play" className="inline-flex min-h-11 items-center text-[15.5px] font-bold text-muted hover:text-ink">← Ойындар</Link>
      <header className={cn("relative mt-1 overflow-hidden rounded-hero px-5 py-7 sm:min-h-[240px] sm:px-10 sm:py-10", TONE.teal)}>
        <Orb className="-top-24 -right-20 size-[420px]" />
        <Eagle mood={done.length ? "win" : "fire"} eager sizes="240px" className="absolute right-[3%] -bottom-4 h-[220px] w-auto max-sm:hidden" />
        <div className="relative sm:max-w-[66%]"><h1 className="face text-[clamp(30px,4.6vw,54px)] leading-[1.02]">{v.title}</h1>{v.note && <p className="mt-4 text-[17.5px] leading-relaxed font-medium">{v.note}</p>}</div>
      </header>
      {done.length > 0 && <Result v={v} m={done[0]} now={now} />}
      {waiting ? (
        <Card className="mt-8 grid justify-items-center rounded-hero p-8 text-center"><Hourglass size={34} aria-hidden className="text-violet" /><p className="face mt-4 text-[28px]">Уақытың бітті</p><p className="mt-2 text-muted">Сақталған жауаптарың бойынша нәтиже есептеліп жатыр…</p><Button variant="outline" className="mt-5" onClick={load}>Жаңарту</Button></Card>
      ) : m || !done.length || again ? (
        <Card className="mt-8 rounded-hero p-6 sm:p-9">
          {again && <h2 className="face mb-5 text-[26px] leading-tight">Тағы бір рет тапсыру · {left} әрекет қалды</h2>}
          <ul className="space-y-4 text-[17px] leading-relaxed">
            {([[CalendarClock, phase === "soon" ? `Сынақ ${kzWhen(v.openAt)} ашылып, ${kzWhen(v.closeAt)} жабылады.` : `Сынақты ${kzWhen(v.closeAt)} дейін тапсыр.`],
              [Timer, `${v.size} сұрақ, ${v.minutes} минут, ең жоғары нәтиже ${v.max} ұпай. Уақыт бастаған сәттен жүреді және тоқтамайды, бірақ сынақ жабылатын уақыттан аспайды.`],
              [ShieldCheck, `${v.attempts === 1 ? "Сынақты бір-ақ рет тапсырасың" : `Барлығы ${v.attempts} әрекет бар`}. Беттен шығу, басқа терезеге өту, көшіру мен қою, толық экраннан шығу және екі жерде қатар ашу уақытымен жазылады. Белгі ұпайыңды азайтпайды. Жұмысты сенің орныңа басқа адам тапсырса, әкімші нәтиженің күшін жоя алады.`],
              [MonitorSmartphone, "Камера, микрофон және экран жазбасы қолданылмайды. Телефонда толық экран міндетті емес. Интернет үзілсе, ол техникалық оқиға деп бөлек белгіленеді: жауаптарың сақталады, қалған уақытпен жалғастырасың."],
              [BadgeCheck, "Нәтижең де, сертификатың да бірден шығады. Дұрыс жауаптар сынақ бәріне жабылған соң ашылады."]] as const).map(([Icon, text]) => <li key={text} className="flex gap-3.5"><Icon size={23} aria-hidden className="mt-0.5 shrink-0 text-violet" /><span>{text}</span></li>)}
          </ul>
          {m ? <Button size="lg" variant="play" className="mt-8 max-sm:w-full" disabled={busy} onClick={() => void begin(true)}>Сынақты жалғастыру<ArrowRight size={20} aria-hidden /></Button>
            : v.blocked === "grade" ? <Notice className="mt-8">Бұл сынақ басқа сыныптарға арналған. Сыныбың қате жазылса, профильден өзгерт.</Notice>
            : phase === "open" ? (
              <div className="mt-8 border-t border-line pt-7">
                <Check checked={agree} onChange={setAgree}>Ережемен таныстым. Сынақты өз бетімше орындаймын.</Check>
                <Button size="lg" variant="play" className="mt-6 max-sm:w-full" disabled={!agree || busy} onClick={() => void begin(true)}>Сынақты бастау<ArrowRight size={20} aria-hidden /></Button>
              </div>
            ) : <Notice className="mt-8">{phase === "soon" ? "Сынақ ашылғанда осы жерде «Сынақты бастау» батырмасы шығады." : "Сынақ жабылды. Келесі аптаның сынағын күт."}</Notice>}
        </Card>
      ) : null}
    </div>
  );
}

function Attempts({ list }: { list: WeekMine[] }) {
  return (
    <section className="mt-8"><h2 className="face text-[23px]">Әрекеттерім</h2>
      <ul className="mt-3 divide-y divide-line rounded-card bg-mist px-5">{list.map((x) => <li key={x.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-5 gap-y-1 py-3"><span className="font-bold">{x.no}-әрекет</span><span className="tabular">{x.got} / {x.max} ұпай · {clockText(x.ms)}</span><span className="text-[15.5px] text-muted">{REVIEW_TEXT[x.review]}</span></li>)}</ul>
    </section>
  );
}

function Result({ v, m, now }: { v: WeekView; m: WeekMine; now: number }) {
  const pct = percentOf(m.got, m.max);
  const done = doneOf(v);
  if (!m.answered) return <Notice className="mt-8">Бұл әрекетте бірде-бір жауап сақталмады, сондықтан нәтиже мен сертификат жоқ.</Notice>;
  return (
    <>
      <Card className="mt-8 flex flex-wrap items-center gap-x-10 gap-y-6 rounded-hero p-6 sm:p-9">
        <Ring value={pct} size={132} stroke={13} className="[--bar:var(--color-violet)]"><span className="face tabular text-[32px]">{Math.round(pct)}%</span></Ring>
        <div className="min-w-[240px] flex-1">
          <p className="face tabular text-[34px] leading-tight">{m.got} / {m.max} ұпай</p>
          <p className="tabular mt-1.5 text-[17px] text-muted">Жұмсаған уақытың: {clockText(m.ms)} · жауап берілді: {m.answered} / {v.size}</p>
          {m.session ? <ButtonLink href={`/ubt/cert/${m.session}`} size="lg" className="mt-5"><BadgeCheck size={20} aria-hidden />Сертификатты ашу</ButtonLink>
            : null}
        </div>
      </Card>
      {m.review === "dq" && <Notice tone="bad" className="mt-5">Әкімші бұл нәтиженің күшін жойды, сертификат берілмейді. Шешіммен келіспесең, HISTORICA-ға жаз.</Notice>}
      {v.weak.length > 0 && (
        <section className="mt-8" aria-labelledby="weak-title">
          <h2 id="weak-title" className="face text-[26px] leading-tight">Қайталайтын тақырыптарың</h2>
          <ul className="mt-4 space-y-3">{v.weak.map((w) => (
            <li key={w.title} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card bg-mist px-5 py-4 sm:px-6">
              <div className="min-w-0 flex-[1_1_260px]"><p className="text-[18px] leading-snug font-bold">{w.title}</p><p className="tabular mt-1 text-[16px] text-muted">{w.got} / {w.max} ұпай{w.lesson ? ` · видеосабақ: ${w.lesson.title}` : ""}</p></div>
              {w.lesson && (w.lesson.open ? <ButtonLink href={lessonHref(w.lesson.collectionId, w.lesson)}><PlayCircle size={19} aria-hidden />Сабақты көру</ButtonLink> : <ButtonLink href={lessonHref(w.lesson.collectionId, w.lesson)} variant="outline">Сабақ бетіне өту</ButtonLink>)}
            </li>
          ))}</ul>
        </section>
      )}
      {done.length > 1 && <Attempts list={done} />}
      <OfferCard from="ubt" refId={v.id} className="mt-8" title={v.weak.length ? "Осы тақырыптарды курста талда" : undefined} />
      {v.review ? <Review v={v.review} split /> : now < v.closeAt && !v.closed && <Notice className="mt-8">Дұрыс жауаптар сынақ жабылған соң, {kzWhen(v.closeAt)} осы бетте ашылады.</Notice>}
    </>
  );
}
