"use client";
/** Видеосабақ беттерінің ортақ бөлшектері: мұқаба, сабақ карточкасы, жүктеу, жол сілтемелері. */
import { Check, Clapperboard, Lock, Play, Sparkles } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { AiMark } from "@/components/ai-mark";
import { TONE, type Tone } from "@/components/look";
import { Badge } from "@/components/ui/primitives";
import { Link } from "@/lib/nav";
import { api } from "@/lib/remote";
import { cn } from "@/lib/utils";
import { type VideoCard, fmtTime, isShut, lessonHref, numbered } from "@/lib/videos";

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    let live = true;
    void api<T>(path).then((r) => { if (!live) return; if (r.ok) { setData(r.data); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [path, v]);
  return { data, err, setData, reload: useCallback(() => setV((x) => x + 1), []) };
}

/** 16:9 мұқаба: топтың суреті не сабақтың кадры. Сурет жоқ болса — белгі. */
export function Cover({ src, className, children, zoom, eager }: { src: string | null; className?: string; children?: ReactNode; zoom?: boolean; eager?: boolean }) {
  return (
    <span className={cn("relative block overflow-hidden bg-ink", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} className={cn("size-full object-cover", zoom && "transition-transform duration-500 ease-out-soft group-hover:scale-[1.03]")} />
        : <span className="grid size-full place-items-center text-white/60"><Clapperboard size={30} aria-hidden /></span>}
      {children}
    </span>
  );
}

export function AiChip({ className }: { className?: string }) {
  return <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13.5px] font-extrabold text-ink", className)}><Sparkles size={15} aria-hidden className="text-violet" />Жасанды интеллект түсіндіреді</span>;
}

export function AiNotice({ className }: { className?: string }) {
  return (
    <div className={cn("flex gap-3.5 rounded-[22px] bg-soft p-4 text-[16px] leading-relaxed text-brand-dark sm:p-5", className)}>
      <AiMark size={40} />
      <p><b>Бұл видеоларда тақырыпты жасанды интеллект түсіндіреді.</b> Қате кетуі мүмкін: маңызды дата мен фактіні оқулықпен салыстыр.</p>
    </div>
  );
}

export const Crumbs = ({ items }: { items: { href?: string; text: string }[] }) => (
  <nav aria-label="Жол" className="mb-3 flex flex-wrap items-center gap-x-2 text-[15px] font-bold text-muted">
    {items.map((x, i) => (
      <span key={i} className="contents">
        {i > 0 && <span aria-hidden>/</span>}
        {x.href ? <Link href={x.href} className="inline-flex min-h-11 items-center hover:text-ink">{x.text}</Link> : <span className="text-ink">{x.text}</span>}
      </span>
    ))}
  </nav>
);

export const paragraphs = (t: string) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** Сабақтың күйі бір сөзбен. */
export function lessonNote(l: VideoCard) {
  if (l.state === "closed") return { text: "Курсқа қосылған соң ашылады", tone: "text-muted" };
  if (l.state === "done") return { text: `Өтті · +${l.xp} XP`, tone: "text-ok" };
  if (l.state === "locked") return { text: "Алдыңғы видеодан кейін", tone: "text-muted" };
  if (l.watched && l.tasks) return { text: "Тапсырмасы күтіп тұр", tone: "text-[#b23a00]" };
  if (l.seen > 0) return { text: `Көргенің: ${l.seen}%`, tone: "text-[#b23a00]" };
  return { text: "Көруге дайын", tone: "text-violet" };
}

/** Афишалардың түсі: қатар тұрған екеуі бірдей болмайды. */
const POSTER: Tone[] = ["orange", "teal", "violet", "sun", "coral", "blue"];
export const posterTone = (i: number) => POSTER[i % POSTER.length];

/** Түсті афиша: үстінде мұқаба, астында сабақтың атауы. Басты бет пен ашық бетте. note — күйі, chip — «Өтті». */
export function Poster({ href, tone, cover, duration, title, text, note, extra, chip, shut, seen = 0 }: { href: string; tone: Tone; cover: string | null; duration: number; title: string; text?: string; note: string; extra?: string; chip?: ReactNode; shut?: boolean; seen?: number }) {
  return (
    <Link href={href} className={cn("poster rise group relative flex h-full flex-col overflow-hidden rounded-[28px]", TONE[tone])}>
      <span className="relative m-2 mb-0 block">
        <Cover src={cover} zoom className="aspect-video w-full rounded-[21px]">
          {chip && <span className="absolute top-2.5 left-2.5"><Badge className="bg-white text-ink">{chip}</Badge></span>}
          {seen > 0 && <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5 bg-white/40"><span className="block h-full bg-sun" style={{ width: `${seen}%` }} /></span>}
        </Cover>
        <span aria-hidden className={cn("absolute right-3 -bottom-6 grid size-[52px] place-items-center rounded-full border-4 bg-white text-ink transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6")} style={{ borderColor: "var(--face)" }}>{shut ? <Lock size={19} strokeWidth={2.6} /> : <Play size={19} fill="currentColor" className="translate-x-px" />}</span>
      </span>
      <span className="relative flex flex-1 flex-col gap-1.5 px-5 pt-5 pb-5">
        <span className="tabular text-[15px] font-bold">{fmtTime(duration)}</span>
        <span className="face text-[22px] leading-[1.12] tracking-[-0.03em] [overflow-wrap:anywhere]">{title}</span>
        {text && <span className="line-clamp-2 text-[16px] leading-normal">{text}</span>}
        <span className="tabular mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-2.5 text-[15px] font-bold"><span>{note}</span>{extra && <span>{extra}</span>}</span>
      </span>
    </Link>
  );
}

/** Сабақтардың түсті афишалары: телефонда бір баған, үлкен экранда төртеу. */
export function PosterGrid({ list, from = 0 }: { list: VideoCard[]; from?: number }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
      {list.map((l, i) => <li key={l.id}><Poster href={`${lessonHref(l.collectionId, l)}${l.state === "open" && !l.watched ? "?play=1" : ""}`} tone={posterTone(from + i)} cover={l.cover} duration={l.duration} title={numbered(l.no, l.title)} text={l.goal} note={lessonNote(l).text} extra={l.tasks > 0 ? `${l.tasks} тапсырма` : undefined} shut={isShut(l)} seen={l.state === "open" ? l.seen : 0} chip={l.state === "done" ? <><Check size={15} strokeWidth={3} aria-hidden />Өтті</> : undefined} /></li>)}
    </ul>
  );
}