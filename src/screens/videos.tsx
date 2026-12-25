"use client";
/**
 * «Менің курстарым» (/videos): курс карточкалары, «Толығырақ» курс бетін ашады. Сабақ беті де осында.
 * Сабақ: видеоны көру → тапсырмалар → нақты нәтиже → келесі сабақ. Барлық тексеру мен XP серверде; дұрыс жауап жауап берілгеннен кейін ғана келеді.
 * Сабақтар менеджер рұқсат берген оқушыға ғана ашық, әрі ретімен: рұқсаты жоқ не алдыңғы видеосы көрілмеген сабақтың атауы мен мақсаты ғана көрінеді, видеоның мекенжайын сервер жібермейді.
 */
import { ArrowRight, Award, Check, Clapperboard, Gamepad2, ListChecks, Lock, Play, RotateCcw, ShieldCheck, Sparkles, Trophy, Zap } from "lucide-react";
import { motion } from "motion/react";
import { type CSSProperties, type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { AiMark } from "@/components/ai-mark";
import { ApplyButton, LOCK_TEXT, LessonHelp, OfferCard } from "@/components/course";
import { Eagle } from "@/components/eagle";
import { HEX, Orb, TONE, eraTone } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Empty, Notice, PageSkeleton, Progress, Ring, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { KinescopePlayer } from "@/components/kinescope";
import { Teacher } from "@/components/teacher";
import { type YtHandle, YouTubePlayer } from "@/components/youtube";
import type { Era } from "@/content/types";
import { SERVER } from "@/lib/env";
import { Link, useFlag } from "@/lib/nav";
import { EASE, GameLoot, GameStack, GiftChip, SPRING, Tilt } from "@/lessons/bits";
import { BonusCard } from "@/lessons/bonus";
import { AiChip, AiNotice, Cover, Crumbs, lessonNote, paragraphs, useLoad } from "@/lessons/cards";
import { QuizPanel, ResultCard } from "@/lessons/quiz";
import { api, pullProfile, useRemoteStatus } from "@/lib/remote";
import { useContent, useProfile } from "@/lib/store";
import { useLinks, useOpen } from "@/lib/use-sections";
import { cn, fmtNum } from "@/lib/utils";
import { chapterAt, type CollectionCard, type CollectionView, type Hero, fmtLength, fmtTime, isShut, lessonHref, type LessonQuiz, lessonXpMax, numbered, PASS, PlayLog, type ProgressResult, QUIZ_XP, type QuizAttempt, type QuizResult, VIDEO_XP, type VideoCard, type VideosHome, type VideoView } from "@/lib/videos";

/* ───────────── Ортақ ───────────── */

const OnlySite = () => <div className="page py-10"><Empty mood="book" title="Видеосабақтар сайтта ашылады" text="Видеолар серверде сақталады. Демо нұсқада бұл бөлім жоқ." /></div>;

// Сертификат парағы (қаріп өлшемдері, QR) ауыр: курс беттерімен бірге жүктелмейді
const CourseCertScreen = lazy(() => import("./course-cert").then((m) => ({ default: m.CourseCertScreen })));
const certHref = (id: string) => `/videos/${id}/certificate`;

export function VideosScreen({ a, b }: { a?: string; b?: string }) {
  const remote = useRemoteStatus();
  if (!SERVER) return <OnlySite />;
  if (remote !== "ready") return <PageSkeleton />;
  if (a && b === "certificate") return <Suspense fallback={<PageSkeleton />}><CourseCertScreen key={a} id={a} /></Suspense>;
  if (a && a !== "mine") return b ? <Lesson key={b} id={b} /> : <CollectionPage key={a} id={a} />;
  return <Catalog />;
}

function useEra(id: string | null): Era | null {
  const eras = useContent().eras;
  return id ? eras.find((e) => e.id === id) ?? null : null;
}

const finishedOf = (c: CollectionCard) => c.count > 0 && c.done === c.count;

/* ───────────── Менің курстарым ───────────── */

/** Бір курс: мұқаба, атауы, сабақ саны, прогресі және «Толығырақ». wide — жалғыз курс бүкіл енде тұрады. */
function CourseCard({ c, wide, shut }: { c: CollectionCard; wide?: boolean; shut: boolean }) {
  const page = `/videos/${c.id}`;
  const full = finishedOf(c);
  return (
    <article className={cn("rise group relative flex h-full flex-col overflow-hidden rounded-hero bg-white shadow-[0_0_0_1px_var(--color-line),0_26px_50px_-34px_rgb(20_16_58/0.5)]", wide && "lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center")}>
      <Cover src={c.cover} eager zoom className={cn("m-3 aspect-video w-auto rounded-[28px] sm:m-4", !c.cover && TONE[c.tone])}>
        <span aria-hidden className="absolute right-4 bottom-4 grid size-14 place-items-center rounded-full bg-sun text-ink transition-transform duration-300 group-hover:scale-110">{shut ? <Lock size={22} strokeWidth={2.5} /> : <Play size={22} fill="currentColor" className="translate-x-0.5" />}</span>
        {(full || c.status !== "published") && <span className="absolute top-4 left-4"><Badge className="bg-white text-ink">{full ? <><Check size={15} strokeWidth={3} aria-hidden />Аяқталды</> : "Жоба"}</Badge></span>}
      </Cover>
      <div className={cn("flex min-w-0 flex-1 flex-col gap-4 px-5 pt-2 pb-6 sm:px-7 sm:pb-8", wide && "lg:py-10 lg:pr-10 lg:pl-6")}>
        <h2 className={cn("face leading-[1.08] [overflow-wrap:anywhere]", wide ? "text-[clamp(26px,3.2vw,44px)]" : "text-[clamp(24px,2.2vw,30px)]")}>{c.title}</h2>
        {c.description && <p className="line-clamp-3 text-[16.5px] leading-relaxed text-muted">{c.description}</p>}
        <p className="tabular flex flex-wrap gap-2 text-[15px] font-bold">
          <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mist px-3.5"><Clapperboard size={16} aria-hidden className="text-violet" />{c.count} сабақ</span>
          {c.seconds > 0 && <span className="inline-flex h-9 items-center rounded-full bg-mist px-3.5">{fmtLength(c.seconds)}</span>}
          {c.tasks > 0 && <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mist px-3.5"><ListChecks size={16} aria-hidden className="text-violet" />{c.tasks} тапсырма</span>}
        </p>
        {c.count > 0 && (!shut || c.done > 0) && <div><p className="tabular mb-2 flex justify-between text-[15px] font-bold"><span className="text-muted">Өткен сабақтарың</span><span>{c.done} / {c.count}</span></p><Progress value={(c.done * 100) / c.count} label={`${c.title}: өткен сабақтар`} /></div>}
        {/* Батырма бүкіл карточканы жабады: кез келген жерін басса, курс ашылады */}
        <div className="mt-auto flex flex-wrap gap-3">
          <ButtonLink href={page} size="lg" aria-label={`${c.title}: толығырақ`} className="btn-3d bg-violet after:absolute after:inset-0 hover:bg-brand-dark max-sm:w-full">Толығырақ<ArrowRight size={20} aria-hidden /></ButtonLink>
          {full && c.certs && <ButtonLink href={certHref(c.id)} size="lg" variant="outline" className="relative z-10 max-sm:w-full"><Award size={20} aria-hidden />Сертификат</ButtonLink>}
        </div>
      </div>
    </article>
  );
}

const RESUME: Record<Hero["kind"], string> = { resume: "Жалғастыру", start: "Бірінші сабақты көру", next: "Келесі сабақ", again: "Қайта қарау" };

function Catalog() {
  const open = useOpen();
  const { data, err } = useLoad<VideosHome>("/videos");
  if (err && !data) return <div className="page py-6"><Empty title="Курстар жүктелмеді" text={err} action={<Button onClick={() => location.reload()}>Бетті жаңарту</Button>} /></div>;
  const h = data?.hero;
  const list = data?.topics.map((t) => t.card) ?? [];
  return (
    <div className="page pt-2 pb-16">
      <section className={cn("relative overflow-hidden rounded-hero px-5 py-7 sm:px-10 sm:py-10", TONE.violet)}>
        <Orb className="-top-24 -right-16 size-[460px] max-sm:size-[300px]" />
        <Teacher sizes="(max-width: 640px) 160px, 320px" className="absolute -right-4 -bottom-3 h-[176px] w-auto sm:right-[3%] sm:h-[calc(100%-6px)] sm:max-h-[380px]" />
        <div className="relative sm:max-w-[62%]">
          <h1 className="face text-[clamp(34px,5.4vw,68px)] leading-[0.98]">Менің курстарым</h1>
          <p className="mt-4 max-w-[34em] text-[17px] leading-relaxed font-medium max-sm:pr-[104px] sm:text-[18.5px]">{open ? "Барлық видеосабақ саған ашық. Бір видеоны соңына дейін көрсең, келесісі ашылады." : LOCK_TEXT}</p>
          {!open && (
            <div className="mt-6 flex flex-wrap gap-x-3 gap-y-4 max-sm:pr-[104px]">
              <ApplyButton from="lesson" className="whitespace-nowrap max-sm:px-5 max-sm:text-[16px]" />
              <ButtonLink href="/play" size="lg" variant="outline" className="rounded-full max-sm:px-5 max-sm:text-[16px]">Тегін диагностика</ButtonLink>
            </div>
          )}
          {h && (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 max-sm:pr-[104px]">
              <ButtonLink href={`${lessonHref(h.lesson.collectionId, h.lesson)}${h.lesson.watched ? "" : "?play=1"}`} size="lg" variant="play"><Play size={18} fill="currentColor" aria-hidden />{RESUME[h.kind]}</ButtonLink>
              {data.done > 0 && <span className="tabular text-[16px] font-bold">Өттің: {data.done} сабақ · {fmtNum(data.xp)} XP</span>}
            </div>
          )}
        </div>
      </section>
      <div className="mt-5 sm:mt-7">
        {!data ? <div role="status" aria-label="Жүктеліп жатыр"><Skeleton className="h-[420px] rounded-hero" /></div>
          : !list.length ? <Empty mood="book" title="Курс әлі жарияланбады" text="Мұғалім алғашқы сабақты жариялағанда, осы жерден бірден көре аласың." action={<ButtonLink href="/play">Ойындарға өту</ButtonLink>} />
            : <ul className={cn("grid gap-4 sm:gap-6", list.length > 1 && "sm:grid-cols-2", list.length > 2 && "xl:grid-cols-3")}>{list.map((c) => <li key={c.id}><CourseCard c={c} wide={list.length === 1} shut={!open} /></li>)}</ul>}
      </div>
      {open && <OfferCard from="lesson" className="mt-12" />}
    </div>
  );
}
/** Сабақтың белгісі: өтті (белгі), ашық (нөмірі), жабық (құлып). */
function LessonDot({ l, small }: { l: VideoCard; small?: boolean }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full font-black", small ? "size-9 text-[14px]" : "size-11 text-[16px]",
      l.state === "done" ? "bg-ok text-white" : l.state === "open" ? "bg-violet text-white" : "bg-mist text-muted")}>
      {l.state === "done" ? <Check size={small ? 16 : 19} strokeWidth={3.2} aria-label="өтті" /> : isShut(l) ? <Lock size={small ? 14 : 16} aria-label="жабық" /> : l.no}
    </span>
  );
}

/** Курстың сабақтары бөлік-бөлік: өткені сары, келесісі жартылай, қалғаны күңгірт. Сабақ көп болса — тұтас сызық. */
function Segments({ done, count, className }: { done: number; count: number; className?: string }) {
  if (!count) return null;
  if (count > 24) return <div className={cn("h-2 overflow-hidden rounded-full bg-white/15", className)}><div className="h-full rounded-full bg-sun" style={{ width: `${(done * 100) / count}%` }} /></div>;
  return (
    <div aria-hidden className={cn("flex gap-1.5", className)}>
      {Array.from({ length: count }, (_, i) => <span key={i} className={cn("h-2 flex-1 overflow-hidden rounded-full", i === done ? "bg-white/45" : "bg-white/15")}>{i < done && <span className="seg-fill block size-full rounded-full bg-sun" style={{ "--i": i } as CSSProperties} />}</span>)}
    </div>
  );
}

/** Келесі не алдыңғы бөлікке шақыратын сары батырма (астында қалың көлеңке). */
const PLAY_3D = "shadow-[0_6px_0_#c99700] hover:-translate-y-px active:translate-y-1 active:shadow-[0_2px_0_#c99700]";

const Chip = ({ icon: Icon, children }: { icon: typeof Play; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 ring-1 ring-white/15 ring-inset"><Icon size={15} aria-hidden className="text-sun" />{children}</span>
);

/* ───────────── «Толығырақ»: топ беті ───────────── */

/** Ойын жолының бір аялдамасы: сабақтың видеосы, оның сұрақтары не мәре. */
type StopState = "done" | "now" | "open" | "locked";
interface Stop { key: string; kind: "video" | "quiz" | "goal"; state: StopState; name: string; sub: string; href: string | null; bubble?: string; action?: string; cert?: boolean; hidden?: boolean; games?: VideoCard["games"]; bonus?: number }

/** Сабақтардан аялдамалар: әр сабаққа видео, сұрағы бар сабаққа сұрақтар, соңында мәре. Күйлер серверден келген өрістерден ғана. */
function stopsOf(data: CollectionView, preview: boolean): Stop[] {
  const out: Stop[] = [];
  // «Қазір» — оқушының келесі ашық сабағы (әкімші қарап отырғанда бәрі ашық, «қазір» жоқ)
  const nowId = preview ? null : data.next?.id ?? null;
  for (const l of data.lessons) {
    const href = isShut(l) ? null : lessonHref(data.id, l);
    const now = l.id === nowId;
    const len = `Видео · ${fmtTime(l.duration)}`;
    const vState: StopState = l.watched || l.done ? "done" : isShut(l) ? "locked" : now ? "now" : "open";
    out.push({
      key: `${l.id}-v`, kind: "video", state: vState, name: numbered(l.no, l.title), href, hidden: l.status !== "published", bonus: l.bonus,
      sub: vState === "done" ? `${len} · ${l.tasks ? "көрілді" : `+${l.xp} XP`}` : l.seen > 0 ? `${len} · көргенің ${l.seen}%` : len,
      ...(vState === "now" ? { bubble: `+${lessonXpMax(l.tasks)} XP-ке дейін сені күтіп тұр!`, action: l.seen > 0 ? "Жалғастыру" : "Сабақты көру" } : {}),
    });
    if (!l.tasks) continue;
    const qState: StopState = l.done ? "done" : isShut(l) || !l.watched ? "locked" : now ? "now" : "open";
    out.push({
      key: `${l.id}-q`, kind: "quiz", state: qState, name: `${l.no}-сабақтың тапсырмалары`, href: qState === "locked" ? null : href, games: l.games,
      sub: qState === "done" ? `${l.tasks} тапсырма · сабақ үшін +${l.xp} XP` : qState === "locked" ? `${l.tasks} тапсырма${l.state === "closed" ? "" : " · видеодан кейін ашылады"}` : `${l.tasks} тапсырма · өту үшін ${PASS}%`,
      ...(qState === "now" ? { bubble: `Тапсырмалар қалды: ${QUIZ_XP} XP-ке дейін!`, action: "Тапсырманы орындау" } : {}),
    });
  }
  const finished = finishedOf(data);
  out.push({
    key: "goal", kind: "goal", state: finished ? "done" : "locked", name: !data.certs && !data.cert ? "Мәре" : finished ? "Мәре: сертификатың дайын" : "Мәре: сертификат", href: finished && data.cert ? certHref(data.id) : null,
    sub: finished ? `Курс аяқталды · ${data.xp} XP жиналды` : `Барлық сабақты өтсең${data.certs ? ", беріледі" : ""} · ${data.xpMax} XP-ке дейін`, ...(finished && data.cert ? { action: "Сертификатты ашу", cert: true } : {}),
  });
  return out;
}

const NODE: Record<Stop["kind"] | "now", string> = {
  video: "size-14 sm:size-16", quiz: "size-11 sm:size-[52px]", goal: "size-14 sm:size-[72px]",
  now: "size-[64px] ring-8 ring-[#fff3b8] sm:size-[84px] sm:ring-[10px]",
};
const NODE_TONE: Record<StopState, string> = { done: "bg-teal text-ink", now: "bg-sun text-ink", open: "bg-violet text-white", locked: "bg-[#e6e2f5] text-muted" };
/** Аялдама ойын батырмасы сияқты: астында қалың көлеңке. */
const NODE_3D = "shadow-[inset_0_-5px_0_rgb(0_0_0/0.14),0_12px_20px_-12px_rgb(20_16_58/0.55)]";

function StopNode({ s }: { s: Stop }) {
  const icon = s.kind === "goal" ? <Trophy size={26} aria-label="Мәре" />
    : s.state === "done" ? <Check size={24} strokeWidth={3} aria-label="өтті" />
      : s.state === "locked" ? <Lock size={20} aria-label="жабық" />
        : s.state === "now" ? <Play size={28} fill="currentColor" className="translate-x-0.5" aria-label="қазір" />
          : s.kind === "quiz" ? <Gamepad2 size={22} aria-label="ойындар" /> : <Play size={22} fill="currentColor" className="translate-x-0.5" aria-label="ашық" />;
  const tone = s.kind === "goal" ? (s.state === "done" ? "bg-[linear-gradient(160deg,#ffe066,#f2b800)] text-ink" : "bg-violet text-white") : NODE_TONE[s.state];
  return (
    <span className="relative grid place-items-center justify-self-center">
      {s.state === "now" && <span aria-hidden className="pulse-ring absolute inset-0 rounded-full bg-sun" />}
      <span className={cn("face relative z-10 grid place-items-center rounded-full", s.state === "now" ? NODE.now : NODE[s.kind], s.state !== "locked" || s.kind === "goal" ? NODE_3D : "", tone)}>{icon}</span>
    </span>
  );
}

/** Жолдың бір бөлігі: өткен жер тұтас жасыл, алдағысы үзік. */
const Track = ({ solid, half }: { solid: boolean; half: "up" | "down" }) => (
  <motion.span aria-hidden initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 0.4, ease: EASE, delay: half === "up" ? 0 : 0.3 }} style={{ x: "-50%", transformOrigin: "50% 0" }}
    className={cn("absolute left-8 w-0 border-l-[5px] sm:left-1/2", half === "up" ? "-top-2 bottom-1/2" : "top-1/2 -bottom-2", solid ? "border-solid border-teal" : "border-dashed border-ink/15")} />
);

/** «Толығырақ» бетіндегі ойын жолы: аялдамалар ортадағы жолдың екі жағында кезектесіп тұрады. */
function CoursePath({ data, preview }: { data: CollectionView; preview: boolean }) {
  const era = useEra(data.era);
  const stops = stopsOf(data, preview);
  const closed = data.lessons[0]?.state === "closed";
  return (
    <section className="min-w-0" aria-labelledby="lessons-title">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="lessons-title" className="t-section">Сабақтар</h2>
          {era && <p className="text-[16px] text-muted">{era.title}</p>}
        </div>
        {data.done > 0 && (
          <span className="tabular inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 font-bold shadow-[0_0_0_1px_var(--color-line)]">
            <Ring value={(data.done * 100) / data.count} size={26} stroke={4} className="[--bar:var(--color-teal)]" />{data.done} / {data.count} сабақ{data.xp ? <span className="text-muted">· <Zap size={14} aria-hidden className="inline align-[-2px] text-gold" /> {data.xp} XP</span> : null}
          </span>
        )}
      </div>
      {preview && <Notice tone="soft" className="mb-5">Сен әкімшісің: барлық сабақ ашық. Көргенің мен жауабың сақталмайды. <Link href={certHref(data.id)} className="font-bold text-violet underline underline-offset-4">Сертификаттың үлгісін көру</Link></Notice>}
      {closed && <Notice tone="soft" className="mb-5">Менеджер рұқсат берген соң сабақтар ретімен ашылады: бір видеоны соңына дейін көрсең, келесісіне өтесің.</Notice>}
      <div className="relative overflow-hidden rounded-[30px] bg-mist bg-[radial-gradient(rgb(90_34_216/0.09)_1.3px,transparent_1.5px)] bg-size-[22px_22px] px-3 py-7 sm:px-6 sm:py-9">
        <ol className="relative flex flex-col gap-4">
          {stops.map((s, i) => {
            const left = i % 2 === 1;
            const ink = s.state === "locked" ? "text-muted" : "text-ink";
            const prevDone = i > 0 && stops[i - 1].state === "done";
            return (
              <li key={s.key} className="relative grid grid-cols-[64px_minmax(0,1fr)] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)]" title={s.state === "locked" && s.kind !== "goal" ? closed ? "Менеджер рұқсат берген соң ашылады" : "Алдыңғы видеоны соңына дейін көрсең, ашылады" : undefined}>
                {i > 0 && <Track half="up" solid={prevDone} />}
                {i < stops.length - 1 && <Track half="down" solid={s.state === "done"} />}
                <motion.span initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true, amount: 0.6 }} transition={{ ...SPRING, delay: 0.12 }} className="relative z-10 col-start-1 row-start-1 grid sm:col-start-2"><StopNode s={s} /></motion.span>
                <motion.div initial={{ opacity: 0, x: left ? -34 : 34 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: 0.5, ease: EASE, delay: 0.2 }} className={cn("col-start-2 row-start-1 flex min-w-0", left ? "sm:col-start-1 sm:justify-end" : "sm:col-start-3")}>
                  <div className={cn("flex w-fit max-w-full flex-col items-start gap-1 rounded-[20px] px-4 py-3 transition-shadow", left && "sm:items-end sm:text-right",
                    s.state === "locked" ? "bg-white/60" : "bg-white shadow-[0_10px_26px_-18px_rgb(20_16_58/0.45)]",
                    (s.state === "now" || (s.kind === "goal" && s.state === "done")) && "ring-2 ring-sun")}>
                    {s.href ? <Link href={s.href} className={cn("text-[16.5px] leading-snug font-extrabold hover:text-violet", ink)}>{s.name}</Link>
                      : <span className={cn("text-[16.5px] leading-snug font-extrabold", ink)}>{s.name}</span>}
                    <span className="tabular text-[13.5px] font-semibold text-muted">{s.sub}{s.hidden ? " · оқушыға көрінбейді" : ""}</span>
                    {!!s.games?.length && <GameStack kinds={s.games} className={cn("mt-1.5", s.state === "locked" && "opacity-45 grayscale")} />}
                    <GiftChip n={s.bonus ?? 0} className="mt-1.5" />
                    {s.action && s.href && <ButtonLink href={s.href} size="sm" className="btn-3d mt-1.5 rounded-full bg-violet hover:bg-brand-dark">{s.cert ? <Award size={16} aria-hidden /> : <Play size={14} fill="currentColor" aria-hidden />}{s.action}</ButtonLink>}
                  </div>
                </motion.div>
                {s.bubble && (
                  <motion.div aria-hidden initial={{ opacity: 0, scale: 0.6 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ ...SPRING, delay: 0.55 }} className={cn("row-start-1 hidden items-end gap-1 sm:flex", left ? "sm:col-start-3" : "sm:col-start-1 sm:flex-row-reverse sm:justify-self-end")}>
                    <span className={cn("mb-10 max-w-[190px] border-2 border-ink bg-white px-3.5 py-2.5 text-[14px] leading-snug font-extrabold text-ink shadow-[0_4px_0_rgb(20_16_58/0.16)]", left ? "rounded-[18px_18px_18px_6px]" : "rounded-[18px_18px_6px_18px]")}>{s.bubble}</span>
                    <Eagle mood="win" sizes="140px" className="w-[108px] shrink-0 drop-shadow-[0_8px_10px_rgb(20_16_58/0.25)]" />
                  </motion.div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/** Оң жақта: басқа курстар (екеуден көп болса ғана). */
function MyCoursesCard({ current }: { current: string }) {
  const { data } = useLoad<VideosHome>("/videos");
  const list = data?.topics.map((t) => t.card) ?? [];
  if (list.length < 2) return null;
  return (
    <div className="rounded-[28px] bg-white p-5 shadow-[0_0_0_1px_var(--color-line)]">
      <h2 className="face text-[20px]">Менің курстарым</h2>
      <ul className="mt-3 flex flex-col gap-1">
        {list.slice(0, 4).map((c) => (
          <li key={c.id}>
            <Link href={`/videos/${c.id}`} aria-current={c.id === current ? "page" : undefined} className={cn("flex items-center gap-3 rounded-[16px] p-2.5 transition-colors hover:bg-mist", c.id === current && "bg-mist")}>
              <Ring value={c.count ? (c.done * 100) / c.count : 0} size={42} stroke={5} />
              <span className="min-w-0"><b className="block truncate text-[15px]">{c.title}</b><span className="tabular text-[13px] font-semibold text-muted">{c.done} / {c.count} сабақ</span></span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/videos" className="mt-1 inline-flex min-h-11 items-center px-2.5 font-bold text-violet hover:underline">Барлық курс</Link>
    </div>
  );
}

const HOW = [
  { t: "Видеоны соңына дейін көр", d: "Сонда келесі сабақ ашылады. Алға өткізіп жіберген бөлік саналмайды." },
  { t: "Тапсырманы орында", d: `Өту үшін кемі ${PASS}% керек, қайта тапсыруға болады. Қатеңнің түсіндірмесі бірден шығады.` },
  { t: "XP ал", d: `Видео үшін ${VIDEO_XP} XP, тапсырма үшін ${QUIZ_XP} XP-ке дейін (бірінші тапсырудың нәтижесіне қарай).` },
  { t: "Сертификат ал", d: "Барлық сабақты аяқтасаң, аты-жөнің жазылған PDF сертификат бірден беріледі." },
];

function CollectionPage({ id }: { id: string }) {
  const { data, err } = useLoad<CollectionView>(`/videos/c/${id}`);
  const role = useProfile().role;
  if (err && !data) return <div className="page py-10"><Empty title="Курс табылмады" text={err} action={<ButtonLink href="/videos">Менің курстарым</ButtonLink>} /></div>;
  if (!data) return <PageSkeleton />;

  const info = paragraphs(data.info || data.description);
  const how = data.certs ? HOW : HOW.slice(0, 3);
  const done = finishedOf(data);
  // Әкімшіге барлық сабақ бірден ашық, көргені сақталмайды
  const preview = role === "admin" && !data.enrolled;
  const first = data.lessons[0];
  const closed = first?.state === "closed";
  const now = data.lessons.find((l) => l.id === data.next?.id);
  const start = data.next && !(now?.watched && now.tasks) ? "?play=1" : "";

  return (
    <div className="page pt-2 pb-16">
      <Crumbs items={[{ href: "/videos", text: "Менің курстарым" }, { text: data.title }]} />
      <section className="night lit relative flex flex-wrap items-center gap-x-10 gap-y-8 overflow-hidden rounded-hero p-6 sm:p-10">
        <span aria-hidden className="stars" />
        <span aria-hidden className="orb pointer-events-none absolute -right-24 -bottom-40 size-[520px] rounded-full opacity-35 blur-3xl" style={{ background: HEX[data.tone] }} />
        <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, ease: EASE }} className="relative min-w-0 flex-[1_1_420px]">
          {data.ai && <AiChip className="mb-4" />}
          <h1 className="face text-[clamp(30px,4.6vw,62px)] leading-[1] tracking-[-0.02em] text-balance">{data.title}</h1>
          {data.description && <p className="mt-4 max-w-[60ch] text-[18px] leading-relaxed text-white/75">{data.description}</p>}
          <p className="tabular mt-5 flex flex-wrap gap-2 text-[14px] font-bold">
            <Chip icon={Clapperboard}>{data.count} сабақ{data.seconds > 0 ? ` · ${fmtLength(data.seconds)}` : ""}</Chip>
            {data.tasks > 0 && <Chip icon={ListChecks}>{data.tasks} тапсырма</Chip>}
            {data.xpMax > 0 && <Chip icon={Zap}>{data.xpMax} XP-ке дейін</Chip>}
          </p>
          {(data.games.length > 0 || data.bonus > 0) && <div className="mt-5 flex flex-wrap items-center gap-3">{data.games.length > 0 && <><GameStack kinds={data.games} max={8} ring="ring-ink" /><span className="tabular text-[14.5px] font-bold text-white/75">{data.games.length} ойын түрі</span></>}<GiftChip n={data.bonus} /></div>}
          {data.done > 0 && (
            <div className="mt-6 max-w-[440px]">
              <div className="tabular mb-2 flex justify-between text-[14px] font-bold text-white/75"><span className="inline-flex items-center gap-1.5">{done ? <><Trophy size={15} aria-hidden className="text-sun" />Курс аяқталды · {data.xp} XP</> : "Өттің"}</span><span><b className="text-white">{data.done}</b> / {data.count} сабақ</span></div>
              <Segments done={data.done} count={data.count} />
            </div>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {!data.count ? <span className="text-[16px] text-white/80">Бұл курсқа сабақ әлі қосылмаған.</span> : closed ? (
              <><ApplyButton from="lesson" /><ButtonLink href="/play" size="lg" className="rounded-full bg-white/8 text-white ring-2 ring-white/25 ring-inset hover:bg-white/14">Тегін диагностика</ButtonLink></>
            ) : done ? (
              <>
                {data.cert && <ButtonLink href={certHref(data.id)} variant="play" size="lg" className={PLAY_3D}><Award size={21} aria-hidden />Сертификатты ашу</ButtonLink>}
                {first && <ButtonLink href={lessonHref(data.id, first)} size="lg" className="bg-white/8 text-white ring-2 ring-white/25 ring-inset hover:bg-white/14"><RotateCcw size={18} aria-hidden />Қайта қарау</ButtonLink>}
              </>
            ) : data.next && (
                <ButtonLink href={`${lessonHref(data.id, data.next)}${start}`} variant="play" size="lg" className="shadow-[0_6px_0_#c99700] active:translate-y-1 active:shadow-[0_2px_0_#c99700]"><Play size={18} fill="currentColor" aria-hidden />{now?.watched && now.tasks ? "Тапсырманы орындау" : data.done || now?.seen ? `Жалғастыру: ${data.next.no}-сабақ` : "Сабақты көру"}</ButtonLink>
            )}
            {/* Бұрын аяқтаған оқушы: кейін курсқа сабақ қосылса не рұқсаты жабылса да, сертификаты қалады */}
            {data.cert && (!done || closed) && <ButtonLink href={certHref(data.id)} size="lg" className="bg-white/8 text-white ring-2 ring-white/25 ring-inset hover:bg-white/14"><Award size={19} aria-hidden />Сертификатың</ButtonLink>}
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.92, rotate: 2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.12 }} className="relative min-w-0 flex-[0_1_480px]">
          <Tilt className="rounded-[26px]"><Cover src={data.cover} className={cn("aspect-video rounded-[26px] shadow-[0_30px_70px_-16px_rgb(0_0_0/0.6)] ring-1 ring-white/15", !data.cover && TONE[data.tone])}>
            {data.next && !closed && <Link href={`${lessonHref(data.id, data.next)}${start}`} aria-label={`${data.next.no}-сабақты ашу`} className="glow absolute right-5 bottom-5 grid size-16 place-items-center rounded-full bg-sun text-ink transition-transform duration-300 hover:scale-110"><Play size={24} fill="currentColor" className="translate-x-0.5" /></Link>}
          </Cover></Tilt>
        </motion.div>
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        {!data.lessons.length
          ? <section className="min-w-0"><Empty mood="book" title="Бұл курсқа сабақ әлі қосылмаған" text="Жаңа сабақ қосылғанда осында шығады." action={<ButtonLink href="/videos" variant="outline">Менің курстарым</ButtonLink>} /></section>
          : <CoursePath data={data} preview={preview} />}

        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <MyCoursesCard current={data.id} />
          {info.length > 0 && (
            <div className="rounded-[28px] bg-mist p-6">
              <h2 className="face text-[22px]">Толық ақпарат</h2>
              <div className="mt-3 space-y-3 text-[16px] leading-relaxed">{info.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}</div>
            </div>
          )}
          <div className="rounded-[28px] bg-ink p-6 text-white">
            <h2 className="face text-[22px]">Қалай өтеді</h2>
            <ol className="mt-4 flex flex-col gap-3.5">
              {how.map((s, i) => (
                <li key={s.t} className="flex gap-3">
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-full font-black", i === 3 ? "bg-sun text-ink" : "bg-white text-ink")}>{i + 1}</span>
                  <span className="min-w-0"><b className="block text-[16px]">{s.t}</b><span className="text-[14.5px] leading-snug text-white/80">{s.d}</span></span>
                </li>
              ))}
            </ol>
          </div>
          {data.ai && <AiNotice />}
        </aside>
      </div>

      <OfferCard from="lesson" refId={data.next?.id} className="mt-12" />

    </div>
  );
}

/* ───────────── Сабақ: видео → сұрақтар → XP ───────────── */

type StepState = "done" | "now" | "wait";

function Step({ n, state, title, text }: { n: number; state: StepState; title: string; text: string }) {
  return (
    <li className="relative flex items-center gap-3 rounded-[20px] p-3">
      {state === "now" && <motion.span aria-hidden layoutId="lesson-step" transition={SPRING} className="absolute inset-0 rounded-[20px] bg-white shadow-[0_6px_18px_rgb(20_16_58/0.08)]" />}
      <span key={state} className={cn("relative grid size-10 shrink-0 place-items-center rounded-full font-black", state !== "wait" && "pop-in", state === "done" ? "bg-ok text-white" : state === "now" ? "bg-violet text-white" : "bg-white text-muted")}>
        {state === "done" ? <Check size={18} strokeWidth={3.2} aria-label="орындалды" /> : n}
      </span>
      <span className="relative min-w-0"><b className="block text-[15.5px] leading-tight">{title}</b><span className={cn("tabular block text-[13.5px] font-semibold", state === "done" ? "text-ok" : "text-muted")}>{text}</span></span>
    </li>
  );
}

/** Сабақтың үш қадамы: видео, сұрақтар, XP. Сұрақтарға өту батырмасы осында. */
function LessonSteps({ data, open, starting, onQuiz }: { data: VideoView; open: boolean; starting: boolean; onQuiz: () => void }) {
  const q = data.quiz.count;
  const last = data.quiz.attempt?.result ?? null;
  const unfinished = !!data.quiz.attempt && !data.quiz.attempt.result;
  const s1: StepState = data.watched || data.done ? "done" : "now";
  const s2: StepState = data.done ? "done" : data.watched ? "now" : "wait";
  const s3: StepState = data.done ? "done" : "wait";
  return (
    <section aria-label="Сабақ қадамдары" className="rounded-[28px] bg-mist p-3 sm:p-4">
      <ol className="grid gap-2 sm:grid-cols-3">
        <Step n={1} state={s1} title="Видеоны көр" text={s1 === "done" ? "Көрілді" : `Көрдім: ${data.seen}%`} />
        <Step n={2} state={s2} title={q ? `${q} тапсырма` : "Тапсырма жоқ"} text={q ? (data.done ? "Өттің" : data.watched ? `Кемі ${PASS}% жина` : "Видеодан кейін ашылады") : "Видеоны көрсең жетеді"} />
        <Step n={3} state={s3} title="Нәтиже мен XP" text={data.done ? `+${data.xp} XP алдың` : `${lessonXpMax(q)} XP-ке дейін`} />
      </ol>
      <div className="px-2 pt-4 pb-1">
        {data.games.length > 0 && <div className="mb-4"><p className="mb-2.5 text-[15px] font-extrabold">{data.watched || data.done ? "Тапсырмалар ашық:" : "Видеодан кейін ашылады:"}</p><GameLoot kinds={data.games} open={data.watched || data.done || data.preview} /></div>}
        {!data.watched && !data.done && !data.preview && (
          <>
            <Progress value={(data.seen * 100) / 90} label="Видеоның көрілген бөлігі" />
            <p className="mt-2 text-[14.5px] text-muted">{q ? "Видеоны соңына дейін көрсең, тапсырмалар мен келесі сабақ ашылады." : "Видеоны соңына дейін көрсең, сабақ аяқталып, келесісі ашылады."} Алға өткізіп жіберген бөлік саналмайды.</p>
          </>
        )}
        {data.preview && <p className="text-[14.5px] text-muted">Әкімші ретінде қарап тұрсың: көргенің сақталмайды, тапсырмаларды әкімші бетінен «Оқушы көзімен» қарай аласың.</p>}
        {last && <p className="tabular text-[14.5px] font-bold">Соңғы тапсыру: {Math.round(last.percent)}% ({last.got} / {last.max} ұпай){data.quiz.tries > 1 ? ` · ${data.quiz.tries} рет тапсырдың` : ""}</p>}
        <div className="mt-3 flex flex-wrap gap-2.5">
          {q > 0 && !open && !data.preview && (
            <Button variant={data.done ? "outline" : "play"} size="lg" className={cn(!data.done && data.watched && PLAY_3D)} onClick={onQuiz} disabled={!data.watched || starting}>
              <ListChecks size={20} aria-hidden />{starting ? "Ашылып жатыр…" : unfinished ? "Тапсырманы жалғастыру" : data.done || last ? "Қайта тапсыру" : "Тапсырманы орындау"}
            </Button>
          )}
          {(data.watched || data.done) && data.next && <ButtonLink href={lessonHref(data.collection.id, data.next)} variant={data.done && q > 0 ? "play" : q > 0 ? "outline" : "primary"} size="lg">Келесі сабаққа өту<ArrowRight size={18} aria-hidden className="shrink-0" /></ButtonLink>}
          {data.collection.certs && data.lessons.every((l) => l.done) && <ButtonLink href={certHref(data.collection.id)} variant={data.next ? "outline" : "play"} size="lg"><Award size={20} aria-hidden />Сертификатты ашу</ButtonLink>}
          {data.done && !data.next && <ButtonLink href="/videos" variant="outline" size="lg">Менің курстарым</ButtonLink>}
        </div>
      </div>
    </section>
  );
}

/** Жабық сабақ: атауы, мақсаты мен сипаттамасы және қалай ашылатыны (менеджердің рұқсаты не алдыңғы видео). */
function Locked({ data }: { data: VideoView }) {
  const now = data.lessons.find((l) => l.state === "open" && !l.watched);
  const closed = data.state === "closed";
  return (
    <div className="page pt-2 pb-10">
      <Crumbs items={[{ href: "/videos", text: "Менің курстарым" }, { href: `/videos/${data.collection.id}`, text: data.collection.title }, { text: `${data.no}-сабақ` }]} />
      <div className="grid items-center gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Cover src={data.cover} eager className="aspect-video w-full rounded-[26px] sm:rounded-hero"><span aria-hidden className="absolute inset-0 grid place-items-center bg-ink/55 text-white"><span className="grid size-[72px] place-items-center rounded-full bg-white text-ink"><Lock size={28} strokeWidth={2.4} /></span></span></Cover>
        <div>
          <h1 className="face text-[clamp(28px,3.6vw,48px)] leading-[1.06]">{data.title}</h1>
          {data.goal && <p className="mt-3 text-[17px] leading-relaxed"><b>Сабақ мақсаты:</b> {data.goal}</p>}
          <p className="tabular mt-3 flex flex-wrap gap-x-4 text-[16px] text-muted">{data.teacher && <span>Мұғалім: <b className="text-ink">{data.teacher}</b></span>}<span>Ұзақтығы: <b className="text-ink">{fmtTime(data.duration)}</b></span>{data.tasks > 0 && <span>{data.tasks} тапсырма</span>}</p>
          {data.description && <p className="mt-4 max-w-[62ch] text-[16.5px] leading-relaxed whitespace-pre-line">{data.description}</p>}
          <p className="mt-5 text-[17px] font-bold">{closed ? LOCK_TEXT : "Бұл сабақ алдыңғы видеоны соңына дейін көрген соң ашылады."}</p>
          <div className="mt-5 flex flex-wrap gap-3 max-sm:flex-col max-sm:items-stretch">
            {closed ? <><ApplyButton from="lesson" refId={data.id} /><ButtonLink href="/play" size="lg" variant="outline" className="rounded-full">Тегін диагностика</ButtonLink></>
              : now ? <ButtonLink href={`${lessonHref(data.collection.id, now)}${now.watched ? "" : "?play=1"}`} size="lg" variant="play"><Play size={18} fill="currentColor" aria-hidden />{now.no}-сабаққа өту</ButtonLink>
                : <ButtonLink href="/videos" size="lg" variant="outline">Менің курстарым</ButtonLink>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Lesson({ id }: { id: string }) {
  const { isOff } = useLinks();
  const { data, err, setData, reload } = useLoad<VideoView>(`/videos/v/${id}`);
  const video = useRef<HTMLVideoElement>(null);
  const yt = useRef<YtHandle>(null);
  const sent = useRef(0);
  // Нақты ойналған аралықтар: секіру, кідіріс және жасырын қойынды саналмайды
  const [log] = useState(() => new PlayLog());
  // «Сабақты көру» басылып келсе (?play=1), видео бірден ойналады. Бетті жаңартқанда не артқа қайтқанда өздігінен қосылмайды
  const flag = useFlag("play");
  const [auto] = useState(flag);
  useEffect(() => { if (window.location.search) window.history.replaceState(window.history.state, "", window.location.pathname); }, []);
  const last = useRef(0);
  const [t, setT] = useState(0);
  const [resumed, setResumed] = useState<number | null>(null);
  const [quiz, setQuiz] = useState<{ key: number; attempt: QuizAttempt } | null>(null);
  const [starting, setStarting] = useState(false);
  const [completed, setCompleted] = useState<QuizResult | null>(null);
  const era = useEra(data?.era ?? null);
  // Әкімші қараса, көргені сақталмайды
  const vid = data && !data.preview ? data.id : null;

  const finish = useCallback((r: QuizResult) => {
    if (r.xp > 0) { toast(`+${r.xp} XP`); void pullProfile(); }
    reload();
  }, [reload]);

  /** Қай жерге дейін көргенін 10 секунд сайын, тоқтағанда, перемоткада және беттен кеткенде жібереді. Сервер шынымен көрілген бөлікті санайды. */
  const report = useCallback((pos: number, mode: "tick" | "now" | "leave") => {
    if (!vid) return;
    if (mode === "tick" && log.seconds < 10 && Math.abs(pos - sent.current) < 10) return;
    if (mode === "leave" && (pos < 1 || (log.seconds < 1 && Math.abs(pos - sent.current) < 1))) return;
    sent.current = pos;
    const played = log.take();
    if (mode === "leave") {
      void fetch(`/api/videos/v/${vid}`, { method: "POST", body: JSON.stringify({ t: "progress", pos: Math.floor(pos), played }), headers: { "Content-Type": "application/json" }, credentials: "same-origin", keepalive: true }).catch(() => undefined);
      return;
    }
    void api<ProgressResult>(`/videos/v/${vid}`, { method: "POST", body: { t: "progress", pos: Math.floor(pos), played } }).then((r) => {
      // Байланыс үзілсе, көрілген бөлік келесі хабарға қосылады
      if (!r.ok) { log.put(played); return; }
      const p = r.data;
      setData((d) => (d ? { ...d, seen: Math.max(d.seen, p.seen), watched: d.watched || p.watched } : d));
      if (p.completed) { setCompleted(p.completed); finish(p.completed); }
    });
  }, [vid, log, setData, finish]);

  useEffect(() => {
    const leave = () => report(last.current, "leave");
    // Қойынды жасырылса, осы сәтке дейінгісі сақталады, фондағы уақыт саналмайды
    const hide = () => { if (document.hidden) leave(); log.cut(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => { window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", hide); leave(); };
  }, [report, log]);

  if (err && !data) {
    return (
      <div className="page py-10">
        <Empty mood="book" title="Сабақ ашылмады" text={err} action={<div className="flex flex-wrap justify-center gap-2.5"><ButtonLink href="/videos">Менің курстарым</ButtonLink></div>} />
      </div>
    );
  }
  if (!data) return <PageSkeleton />;
  if (data.locked) return <Locked data={data} />;

  /** Өткенде тоқтаған жер: видео көріліп бітпесе және басы мен соңында болмаса. */
  const resumeAt = !data.watched && data.pos >= 5 && data.pos <= data.duration - 5 ? data.pos : 0;
  const seek = (s: number) => {
    if (data.youtube || data.kinescope) { yt.current?.seek(s); return; }
    const el = video.current;
    if (!el) return;
    el.currentTime = s;
    void el.play().catch(() => undefined);
  };
  const pause = () => { video.current?.pause(); yt.current?.pause(); };
  const resume = () => { sent.current = resumeAt; last.current = resumeAt; setResumed(resumeAt); };
  const onMeta = () => {
    const el = video.current;
    if (!el) return;
    if (resumeAt) { el.currentTime = resumeAt; resume(); }
    if (auto) void el.play().catch(() => undefined);
  };
  const tick = (x: number) => {
    if (document.hidden) log.cut(); else log.tick(x, performance.now());
    last.current = x; setT(x); report(x, "tick");
  };
  const halt = (x: number) => { log.cut(); report(x, "now"); };
  const now = chapterAt(data.chapters, t);
  const portrait = data.portrait;

  const startQuiz = async () => {
    setStarting(true);
    const r = await api<LessonQuiz>(`/videos/v/${id}`, { method: "POST", body: { t: "quiz-start" } });
    setStarting(false);
    if (!r.ok || !r.data.attempt) { toast(r.ok ? "Тапсырмалар ашылмады." : r.error, "bad"); return; }
    pause();
    report(last.current, "now");
    const attempt = r.data.attempt;
    setQuiz((q) => ({ key: (q?.key ?? 0) + 1, attempt }));
    requestAnimationFrame(() => document.getElementById("lesson-quiz")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const nextCard = data.lessons.find((l) => l.id === data.next?.id);
  const gifts = data.bonuses.filter((b) => b.reward).length;
  const toVideo = () => { setQuiz(null); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const player = (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
    {/* Мұқабаның сәулесі тек видеоның айналасында: төмендегі карточкалардың астына түспейді */}
    <div className="relative isolate">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {data.cover && <img src={data.cover} alt="" aria-hidden className={cn("halo pointer-events-none absolute inset-x-[4%] top-[6%] -z-10 h-[94%] w-[92%] rounded-[40px] object-cover opacity-55 blur-[44px]", portrait && "mx-auto max-w-[400px]")} />}
    <section aria-label="Видео" className={cn("relative overflow-hidden rounded-[30px] bg-ink shadow-[0_24px_60px_rgb(20_16_58/0.3)]", portrait ? "mx-auto aspect-[9/16] max-h-[78vh] w-full max-w-[420px]" : "aspect-video w-full")}>
      {data.youtube ? (
        <YouTubePlayer ref={yt} id={data.youtube} title={data.title} start={resumeAt} auto={auto} onReady={() => { if (resumeAt) resume(); }}
          onTime={tick} onPause={halt} onEnd={(x) => halt(Math.max(x, last.current))} />
      ) : data.kinescope ? (
        <KinescopePlayer ref={yt} id={data.kinescope} title={data.title} mark={data.mark && `HiSi · ${data.mark}`} link={data.preview} start={resumeAt} auto={auto} onReady={() => { if (resumeAt) resume(); }}
          onTime={tick} onPause={halt} onEnd={(x) => halt(Math.max(x, last.current))} />
      ) : (
        <video ref={video} src={data.src ?? undefined} poster={data.cover ?? undefined} controls playsInline preload="metadata" controlsList="nodownload noremoteplayback" disablePictureInPicture disableRemotePlayback className="size-full object-contain"
          onLoadedMetadata={onMeta} onTimeUpdate={(e) => tick(e.currentTarget.currentTime)} onPause={(e) => halt(e.currentTarget.currentTime)}
          onSeeked={(e) => { last.current = e.currentTarget.currentTime; halt(e.currentTarget.currentTime); }}
          onEnded={(e) => halt(e.currentTarget.duration || data.duration)} onContextMenu={(e) => e.preventDefault()} />
      )}
      {data.src && data.mark && <span aria-hidden className="video-mark pointer-events-none absolute text-[clamp(13px,2vw,20px)] font-bold text-white/45">HiSi · {data.mark}</span>}
      {now >= 0 && !data.youtube && !data.kinescope && <span className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-24px)] truncate rounded-full bg-ink/70 px-3 py-1.5 text-[13.5px] font-extrabold text-white">Тарау: {data.chapters[now].title}</span>}
    </section>
    </div>
    <p className="mt-4 flex items-start gap-2.5 rounded-[22px] bg-mist px-4 py-3.5 text-[15px] leading-normal"><ShieldCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-violet" /><span>Видеоны көшіруге, экраннан жазып алуға және басқаға таратуға тыйым салынады.{data.mark && !data.youtube && <> Видеоның үстінде сенің жеке кодың тұр: <b className="tabular whitespace-nowrap">{data.mark}</b>.</>}</span></p>
    <LessonHelp lesson={numbered(data.no, data.title)} className="mt-3" />
    {!quiz && <BonusCard items={data.bonuses} className="mt-7" />}
    </motion.div>
  );

  const about = (
    <>
      {data.description && <p className="mt-6 max-w-[68ch] text-[17px] leading-relaxed whitespace-pre-line">{data.description}</p>}
      {data.collection.ai && <AiNotice className="mt-5" />}
      {data.chapters.length > 0 && (
        <>
          <h2 className="face mt-8 text-[22px]">Тайм-кодтар</h2>
          <ol className="mt-3 flex flex-col gap-1.5">
            {data.chapters.map((c, i) => (
              <li key={c.t}>
                <button type="button" onClick={() => seek(c.t)} aria-current={i === now ? "true" : undefined}
                  className={cn("flex min-h-[52px] w-full items-center gap-3.5 rounded-full py-1.5 pr-4 pl-1.5 text-left text-[16px] transition-colors", i === now ? "bg-soft font-extrabold" : "hover:bg-mist")}>
                  <span className={cn("tabular grid h-10 min-w-[58px] place-items-center rounded-full px-2 text-[14.5px] font-extrabold", i === now ? "bg-violet text-white" : "bg-mist")}>{fmtTime(c.t)}</span>
                  <span className="flex-1">{c.title}</span>
                  {i < now && <Check size={16} strokeWidth={3} className="text-ok" aria-label="өтті" />}
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );

  const details = (
    <section aria-labelledby="video-title" className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-[34px] items-center rounded-full bg-ink px-3.5 text-[14px] font-extrabold text-white">{data.no}-сабақ</span>
        {era && <span className={cn("inline-flex h-[34px] items-center gap-2 rounded-full pr-3.5 pl-1.5 text-[14px] font-extrabold", TONE[eraTone(era.n)])}><span className="grid size-6 place-items-center rounded-full bg-white text-[13px] text-ink">{era.n}</span>{era.title}</span>}
        {data.collection.ai && <Badge tone="soft"><Sparkles size={14} aria-hidden />ЖИ түсіндіреді</Badge>}
        {data.done && <Badge tone="ok"><Check size={14} strokeWidth={3} aria-hidden />Өтті</Badge>}
      </div>
      <h1 id="video-title" className="face mt-3.5 text-[clamp(28px,3.2vw,44px)] leading-[1.04] tracking-[-0.02em]">{data.title}</h1>
      {data.goal && <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed"><b>Сабақ мақсаты:</b> {data.goal}</p>}
      <p className="tabular mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[16px] text-muted"><span>{fmtTime(data.duration)}</span>{data.teacher && <span>Мұғалім: {data.teacher}</span>}<Link href={`/videos/${data.collection.id}`} className="-my-2.5 inline-flex min-h-11 items-center hover:text-ink">{data.collection.title}</Link></p>
      {resumed !== null && !quiz && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[14.5px] text-muted">Өткенде тоқтаған жерден ({fmtTime(resumed)}) жалғасады.
          <Button variant="ghost" size="sm" onClick={() => { setResumed(null); seek(0); }}><RotateCcw size={16} aria-hidden />Басынан көру</Button>
        </p>
      )}
      <div className="mt-5"><LessonSteps data={data} open={false} starting={starting} onQuiz={() => void startQuiz()} /></div>
      {completed && !quiz && <div className="mt-5"><ResultCard r={completed} collectionId={data.collection.id} noQuiz party next={nextCard} gifts={gifts} /></div>}
      {about}
    </section>
  );

  const aside = (
    <aside className="flex min-w-0 flex-col gap-4">
      <nav aria-label="Курстың сабақтары" className="rounded-[28px] bg-mist p-4">
        <Link href={`/videos/${data.collection.id}`} className="face flex min-h-11 items-center px-2 pb-2 text-[20px] leading-tight hover:underline">{data.collection.title}</Link>
        <ol className="flex flex-col gap-1">
          {data.lessons.map((l) => {
            const row = (
              <>
                <LessonDot l={l} small />
                <span className="min-w-0 flex-1"><span className="block text-[15px] leading-[1.25] font-extrabold">{l.title}</span><span className={cn("tabular block text-[13px] font-bold", lessonNote(l).tone)}>{l.id === data.id ? "Осы сабақ" : lessonNote(l).text}</span></span>
              </>
            );
            const cls = cn("flex items-center gap-3 rounded-[18px] p-2", l.id === data.id && "bg-white shadow-[0_4px_14px_rgb(20_16_58/0.08)]");
            return <li key={l.id}>{isShut(l) ? <span className={cn(cls, "opacity-60")} aria-disabled="true">{row}</span> : <Link href={lessonHref(data.collection.id, l)} aria-current={l.id === data.id ? "page" : undefined} className={cn(cls, "transition-colors hover:bg-white")}>{row}</Link>}</li>;
          })}
        </ol>
      </nav>
      {!isOff("/hisi-ai") && <div className="rounded-[28px] bg-ink p-6 text-white">
        <div className="flex items-center gap-3"><AiMark size={44} /><p className="face text-[20px] leading-tight">Сабақ бойынша сұрағың бар ма?</p></div>
        <p className="mt-3 text-[15px] leading-normal text-white/82">HiSi AI оқулықтан жауап тауып, бетін көрсетеді.</p>
        <ButtonLink href="/hisi-ai" variant="play" className="mt-4 w-full">HiSi AI-ға сұрақ қою</ButtonLink>
      </div>}
    </aside>
  );

  return (
    <div className="page pt-2 pb-16">
      <Crumbs items={[{ href: "/videos", text: "Менің курстарым" }, { href: `/videos/${data.collection.id}`, text: data.collection.title }, { text: `${data.no}-сабақ` }]} />
      {data.preview && <Notice tone="soft" className="mb-4">Сен әкімшісің: сабақты қарап тұрсың. Көргенің мен жауабың сақталмайды.</Notice>}
      {data.status !== "published" && <Notice tone="soft" className="mb-4">Бұл сабақ әлі жарияланбаған: оны тек әкімші көреді.</Notice>}
      {quiz && (
        <motion.div initial={{ opacity: 0, y: 36 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="mx-auto max-w-[1040px] pt-2">
          <QuizPanel key={quiz.key} id={data.id} collectionId={data.collection.id} title={numbered(data.no, data.title)} start={quiz.attempt} next={nextCard} gifts={gifts} onResult={finish} onRetry={() => void startQuiz()} onVideo={toVideo} />
          {data.done && <BonusCard items={data.bonuses} className="mt-6" />}
        </motion.div>
      )}
      {/* Ойын кезінде видео жасырылады, бірақ беттен алынбайды: қайтқанда сол жерінде тұрады */}
      <div hidden={!!quiz}>
      {portrait
        ? <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)_330px]"><div className={cn(!data.bonuses.length && "lg:sticky lg:top-24")}>{player}</div>{details}<div className="min-w-0 lg:col-start-2 xl:col-start-3 xl:row-start-1">{aside}</div></div>
        : <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="min-w-0">{player}<div className="mt-7">{details}</div></div>{aside}</div>}
      </div>
    </div>
  );
}
