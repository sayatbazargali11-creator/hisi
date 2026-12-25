"use client";
/**
 * «Материалдар» (/ubt): мұғалім Қазақстан тарихы пәнінен оқушыларға беретін файлдар мен видеосабаққа тіркелген файлдар.
 * Рұқсаты жоқ оқушы атауларын ғана көреді. Тегін диагностика мен сертификаттар «Ойындар» бетінде.
 */
import { ArrowRight, Download, FileText, FileType2, Lock, Maximize2, Presentation } from "lucide-react";
import { useState } from "react";
import { CourseLock } from "@/components/course";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/form";
import { Empty, PageHead, SectionHead, Skeleton } from "@/components/ui/primitives";
import { Reader } from "@/lessons/bonus";
import { useLoad } from "@/lessons/cards";
import { SERVER } from "@/lib/env";
import { type Material, type MaterialKind, byTopic } from "@/lib/materials";
import { Link } from "@/lib/nav";
import { useOpen } from "@/lib/use-sections";
import { cn } from "@/lib/utils";
import { fmtSize } from "@/lib/video-client";
import { type VideosHome, lessonHref, numbered } from "@/lib/videos";

const LOOK: Record<MaterialKind, { icon: typeof FileText; tone: string; name: string }> = {
  pdf: { icon: FileText, tone: "bg-bad text-white", name: "PDF" },
  pptx: { icon: Presentation, tone: "bg-orange text-white", name: "PowerPoint" },
  docx: { icon: FileType2, tone: "bg-blue text-white", name: "Word" },
};
const SAVE = "inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full text-[16px] font-bold transition-colors";

function FileCard({ m, onOpen }: { m: Material; onOpen: () => void }) {
  const { icon: Icon, tone, name } = LOOK[m.kind];
  return (
    <li className="flex h-full flex-col gap-5 rounded-[28px] bg-mist p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span aria-hidden className={cn("grid size-[54px] shrink-0 place-items-center rounded-full", m.url ? tone : "bg-white text-muted")}>{m.url ? <Icon size={25} strokeWidth={2.2} /> : <Lock size={22} strokeWidth={2.3} />}</span>
        <div className="min-w-0 flex-1"><h3 className="text-[18.5px] leading-snug font-bold [overflow-wrap:anywhere]">{m.title}</h3><p className="tabular mt-1 text-[15.5px] text-muted">{name} · {fmtSize(m.size)}{!m.url && " · жабық"}</p></div>
      </div>
      {m.url && (
        <div className="mt-auto flex gap-2.5">
          {m.kind === "pdf" && <Button size="lg" className="h-12 flex-1" onClick={onOpen} aria-label={`«${m.title}» ашу`}><Maximize2 size={17} strokeWidth={2.5} aria-hidden />Ашу</Button>}
          {m.kind === "pdf" ? <a href={`${m.url}?save=1`} aria-label={`«${m.title}» жүктеп алу`} title="Жүктеп алу" className={cn(SAVE, "w-12 bg-white hover:bg-soft")}><Download size={20} strokeWidth={2.4} aria-hidden /></a>
            : <a href={`${m.url}?save=1`} aria-label={`«${m.title}» жүктеп алу`} className={cn(SAVE, "flex-1 bg-ink px-6 text-white hover:bg-violet")}><Download size={18} strokeWidth={2.5} aria-hidden />Жүктеп алу</a>}
        </div>
      )}
    </li>
  );
}

/** Бонус файлы бар сабақтар: PDF пен PPTX сабақ бетінде ашылады, ол жерге осыдан өтеді. Файл қосылмаса, бөлік көрінбейді. */
function LessonFiles({ data }: { data: VideosHome }) {
  const list = data.topics.flatMap((t) => t.lessons.filter((l) => l.bonus > 0));
  if (!list.length) return null;
  const closed = list[0].state === "closed";
  return (
    <section className="mt-12" aria-labelledby="files-title">
      <SectionHead title={<span id="files-title">Сабақ материалдары</span>} text={closed ? "Видеосабаққа тіркелген файлдар. Курсқа қосылған соң, сабақпен бірге ашылады." : "Видеосабаққа тіркелген файлдар. Сабақты аяқтаған соң ашылады."} />
      <ul className="grid gap-3 sm:gap-4 lg:grid-cols-2">{list.map((l) => (
        <li key={l.id}>
          <Link href={lessonHref(l.collectionId, l)} className="group flex h-full min-h-[84px] items-center gap-4 rounded-[28px] bg-mist px-4 py-3 transition-colors hover:bg-soft sm:px-5">
            <span aria-hidden className={cn("grid size-[54px] shrink-0 place-items-center rounded-full", l.state === "done" ? "bg-violet text-white" : "bg-white text-muted")}>{l.state === "done" ? <FileText size={25} strokeWidth={2.2} /> : <Lock size={22} strokeWidth={2.3} />}</span>
            <span className="min-w-0 flex-1"><span className="block text-[17.5px] leading-snug font-bold">{numbered(l.no, l.title)}</span><span className="tabular mt-0.5 block text-[15.5px] text-muted">{l.bonus} файл · {l.state === "done" ? "ашық" : closed ? "жабық" : "сабақтан кейін ашылады"}</span></span>
            <ArrowRight size={21} strokeWidth={2.4} aria-hidden className="shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>
        </li>
      ))}</ul>
    </section>
  );
}

function Files() {
  const open = useOpen();
  const { data, err, reload } = useLoad<{ list: Material[] }>("/materials");
  const { data: videos } = useLoad<VideosHome>("/videos");
  const [at, setAt] = useState<Material | null>(null);
  const groups = byTopic(data?.list ?? []);
  const bonus = videos?.topics.some((t) => t.lessons.some((l) => l.bonus > 0));
  return (
    <>
      {open ? <PageHead title="Материалдар" text="Қазақстан тарихы пәнінен сабаққа керек файлдар. PDF осы жерде ашылады, қалғанын жүктеп аласың." />
        : <CourseLock from="materials" title="Материалдар" className="mb-10" />}
      {err && !data ? <Empty title="Материалдар ашылмады" text={err} action={<Button onClick={reload}>Қайталау</Button>} />
        : !data ? <div role="status" aria-label="Жүктеліп жатыр" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[170px] rounded-[28px]" />)}</div>
        : groups.length ? (
          <div className="grid gap-12">{groups.map((g, i) => (
            <section key={g.topic} aria-label={g.topic || "Жалпы материалдар"}>
              {(groups.length > 1 || g.topic) && <SectionHead title={g.topic || "Жалпы материалдар"} text={!open && i === 0 ? "Файлдар курсқа қосылған соң ашылады." : undefined} />}
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{g.list.map((m) => <FileCard key={m.id} m={m} onOpen={() => setAt(m)} />)}</ul>
            </section>
          ))}</div>
        ) : !bonus && open && <Empty mood="book" title="Материал әлі қосылмады" text="Мұғалім файл қосқанда, осы жерден ашып не жүктеп аласың." />}
      {videos && <LessonFiles data={videos} />}
      <Dialog wide open={!!at} onOpenChange={(o) => !o && setAt(null)} title={at?.title ?? "Материал"}>{at && <Reader key={at.id} b={at} />}</Dialog>
    </>
  );
}

export function MaterialsScreen() {
  return (
    <div className="page pt-2 pb-16">
      {SERVER ? <Files /> : <Empty mood="book" title="Материалдар сайтта ашылады" text="Демо нұсқада файлдар жоқ." />}
    </div>
  );
}
