"use client";
/**
 * Басты бет, «Алты түс» көрінісі: күлгін сахнада бірден ашылатын сабақ, бөлімдердің түсті тақталары, HiSi AI-ға сұрақ (бөлімі ашық болса), курстың сабақтары.
 * Дерегі /videos бетімен ортақ (/api/videos). Сабақ жоқ болса, жалған карточка шығарылмайды.
 * Менеджер рұқсат бермеген оқушыға бірінші блокта сабақ емес, курсты алатын батырма тұрады.
 */
import { ArrowRight, GraduationCap, Play } from "lucide-react";
import { AiAsk } from "@/components/ai-ask";
import { CourseLock, LOCK_TEXT, OfferCard } from "@/components/course";
import { Eagle } from "@/components/eagle";
import { Orb, TONE, Tile } from "@/components/look";
import { ButtonLink } from "@/components/ui/button";
import { Empty, PageSkeleton, Skeleton } from "@/components/ui/primitives";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { nameOf } from "@/lib/progress";
import { useRemoteStatus } from "@/lib/remote";
import { useProfile } from "@/lib/store";
import { useLinks, useOpen } from "@/lib/use-sections";
import { cn } from "@/lib/utils";
import { type Hero, type Topic, type VideosHome, fmtTime, lessonHref } from "@/lib/videos";
import { Cover, PosterGrid, useLoad } from "@/lessons/cards";

/** Бірінші блоктың жазуы мен батырмасы оқушының күйіне қарай. */
function heroText(h: Hero): { label: string; action: string } {
  const l = h.lesson;
  if (h.kind === "resume") return { label: "Тоқтаған жерің", action: l.watched && l.tasks ? "Тапсырманы орындау" : "Жалғастыру" };
  if (h.kind === "next") return { label: "Келесі сабағың", action: "Сабақты көру" };
  if (h.kind === "again") return { label: "Барлық сабақты өттің", action: "Қайта көру" };
  return { label: "Бірінші сабағың", action: "Сабақты көру" };
}

/** Сахна: сол жақта сабақ, оң жақта мұқабасы мен бүркіт. Телефонда мұқаба атаудың астында тұрады. */
function HomeHero({ h }: { h: Hero }) {
  const l = h.lesson;
  const p = useProfile();
  const { label, action } = heroText(h);
  // play=1: батырма басылған соң ғана видео бірден ойналады
  const href = `${lessonHref(l.collectionId, l)}${l.watched && l.tasks && !l.done ? "" : "?play=1"}`;
  return (
    <section aria-labelledby="hero-title" className={cn("relative overflow-hidden rounded-hero px-5 py-7 sm:px-10 sm:py-10 lg:min-h-[500px] lg:py-12", TONE.violet)}>
      <Orb className="-top-24 -right-32 size-[760px] max-lg:top-auto max-lg:-bottom-40 max-lg:size-[520px]" />
      <div className="relative grid items-center gap-x-12 gap-y-7 lg:min-h-[404px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)]">
        <div>
          <p className="text-[18px] font-bold sm:text-[20px]">Сәлем, {nameOf(p)}!</p>
          <p className="mt-4 inline-flex min-h-9 items-center rounded-full bg-sun px-4 text-[16px] font-bold text-ink">{label}</p>
          <h1 id="hero-title" className="face mt-3.5 text-[clamp(32px,4.4vw,62px)] leading-[1] [overflow-wrap:anywhere]">{l.title}</h1>
          {l.goal && <p className="mt-3.5 max-w-[34em] text-[17px] leading-relaxed sm:text-[18px]">{l.goal}</p>}
          {l.teacher && <p className="mt-2.5 text-[16.5px]">Мұғалім: <b>{l.teacher}</b></p>}
          <div className="mt-7 flex flex-wrap gap-3 max-lg:hidden">
            <ButtonLink href={href} size="lg" variant="play"><Play size={19} fill="currentColor" aria-hidden />{action}</ButtonLink>
            <ButtonLink href="/videos" size="lg" variant="outline">Менің курстарым</ButtonLink>
          </div>
        </div>
        <div className="relative lg:pr-4 lg:pb-14">
          <Link href={href} aria-label={`${action}: ${l.title}`} className="group block rounded-[30px] bg-white p-2.5 shadow-[0_34px_60px_-30px_rgb(20_16_58/0.8)] transition-transform duration-300 ease-out-soft hover:-translate-y-1 lg:rotate-2">
            <Cover src={l.cover} zoom eager className="aspect-video w-full rounded-[22px]">
              <span aria-hidden className="absolute inset-0 grid place-items-center"><span className="grid size-[68px] place-items-center rounded-full bg-sun text-ink transition-transform duration-300 group-hover:scale-110 sm:size-[84px]"><Play size={30} fill="currentColor" className="translate-x-0.5" /></span></span>
              <span className="tabular absolute top-3 right-3 rounded-full bg-ink/85 px-3 py-1.5 text-[15px] font-bold text-white">{fmtTime(l.duration)}</span>
              {l.seen > 0 && l.state === "open" && <span aria-hidden className="absolute inset-x-0 bottom-0 h-2 bg-white/40"><span className="block h-full bg-sun" style={{ width: `${l.seen}%` }} /></span>}
            </Cover>
          </Link>
          <Eagle mood={h.kind === "again" ? "win" : "book"} eager sizes="230px" className="pointer-events-none absolute -right-7 -bottom-14 z-10 h-[230px] w-auto max-lg:hidden" />
        </div>
        <div className="grid gap-2.5 sm:flex sm:flex-wrap lg:hidden">
          <ButtonLink href={href} size="lg" variant="play"><Play size={19} fill="currentColor" aria-hidden />{action}</ButtonLink>
          <ButtonLink href="/videos" size="lg" variant="outline">Менің курстарым</ButtonLink>
        </div>
      </div>
    </section>
  );
}

const PIC = "right-1 -bottom-6 w-[min(218px,48%)]";
const TILE = "min-h-[196px] sm:min-h-[250px]";

/** Бөлімдердің түсті тақталары. */
function Sections({ topics, open }: { topics: Topic[]; open: boolean }) {
  const n = topics.reduce((k, t) => k + t.lessons.length, 0);
  return (
    <div className="mt-4 grid gap-4 sm:mt-5 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
      <Tile tone="orange" href="/videos" title="Менің курстарым" text={!n ? "Видеосабақтар осында шығады" : open ? `${n} видеосабақ саған ашық` : `${n} видеосабақ, курсқа қосылған соң ашылады`} mood="win" pic={PIC} className={cn(TILE, "sm:max-lg:col-span-2")} />
      <Tile tone="teal" href="/ubt" title="Материалдар" text={open ? "Қазақстан тарихынан конспект, кесте, карта" : "Курсқа қосылған соң ашылады"} mood="fire" pic={PIC} className={TILE} />
      <Tile tone="sun" href="/play" title="Ойындар" text={open ? "Төрт жаттығу мен Тегін диагностика" : "Тегін диагностика саған қазір де ашық"} mood="yawn" pic={PIC} className={TILE} />
    </div>
  );
}

/** Бір курстың сабақтары: қазіргі сабақтан бастап төртеуі, бәрі курс бетінде. */
function Lessons({ t, at }: { t: Topic; at: string | null }) {
  const i = Math.max(0, t.lessons.findIndex((l) => l.id === at));
  const from = Math.max(0, Math.min(i, t.lessons.length - 4));
  const id = `t-${t.card.id}`;
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 id={id} className="t-section max-w-[24em]">{t.card.title}</h2>
        <ButtonLink href={`/videos/${t.card.id}`} variant="outline">Толығырақ<ArrowRight size={18} aria-hidden /></ButtonLink>
      </div>
      <PosterGrid list={t.lessons.slice(from, from + 4)} from={from} />
    </section>
  );
}

function Home() {
  const { data, err } = useLoad<VideosHome>("/videos");
  const { isOff } = useLinks();
  const open = useOpen();
  const p = useProfile();
  if (err && !data) return <div className="page py-6"><Empty title="Сабақтар жүктелмеді" text={err} action={<ButtonLink href="/videos" variant="outline">Менің курстарым</ButtonLink>} /></div>;
  if (!data) return <div className="page pt-1 pb-10" role="status" aria-label="Жүктеліп жатыр"><Skeleton className="h-[500px] rounded-hero" /><div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[250px] rounded-hero" />)}</div></div>;
  const hero = data.hero;
  return (
    <div className="page pt-1 pb-12 lg:pt-2">
      {!open ? <CourseLock from="home" badge={false} title={`Сәлем, ${nameOf(p)}!`} text={`${LOCK_TEXT} Тегін диагностиканы қазір де тапсыра аласың.`} /> : hero ? <HomeHero h={hero} /> : <Empty mood="book" title="Видеосабақ әлі жарияланбады" text="Мұғалім алғашқы сабақты жариялағанда, осы жерден бірден көре аласың." action={<ButtonLink href="/ubt"><GraduationCap size={20} aria-hidden />Тегін диагностика</ButtonLink>} />}
      <Sections topics={data.topics} open={open} />
      {!isOff("/hisi-ai") && <AiAsk className="mt-4 sm:mt-5" />}
      {data.topics.map((t) => <Lessons key={t.card.id} t={t} at={hero?.lesson.id ?? null} />)}
      {open && <OfferCard from="home" className="mt-12" />}
    </div>
  );
}

export function DashboardScreen() {
  const remote = useRemoteStatus();
  if (!SERVER) return <div className="page py-10"><Empty mood="book" title="Видеосабақтар сайтта ашылады" text="Демо нұсқада тек ойындар мен ҰБТ жаттығулары бар." action={<ButtonLink href="/play">Ойындарға өту</ButtonLink>} /></div>;
  return remote === "ready" ? <Home /> : <PageSkeleton />;
}
