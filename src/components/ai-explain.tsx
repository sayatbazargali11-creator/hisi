"use client";
/**
 * «Неге? HiSi AI түсіндірсін»: қате жауаптан кейін (дұрыс жауап ашылған соң ғана) сұрақты HiSi AI-ға жібереді.
 * Жауап осы беттегі терезеде ағынмен шығады, сондықтан ойыннан шығу керек емес. Чат оқушының HiSi AI тарихында сақталады
 * және апталық есепке кіреді. ИИ қолжетімсіз болса (кілт жоқ, шек бітті, кітап жоқ), себебі айтылады.
 */
import { BookOpen, Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dots } from "@/ai/kit";
import { Markdown } from "@/ai/markdown";
import { aiStatus, streamChat } from "@/lib/ai/client";
import { explainAsk } from "@/lib/ai/handoff";
import { type AiStatus, type Mode, NO_BOOK_TEXT, type Source, weekNote, weekOver } from "@/lib/ai/types";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { useLinks } from "@/lib/use-sections";
import { cn } from "@/lib/utils";
import { AiMark } from "./ai-mark";
import { ApplyButton } from "./course";
import { Dialog } from "./ui/form";

export interface ExplainAsk { question: string; right: string; picked?: string | null }

type View = { phase: "load" | "stream" | "done" | "off" | "error"; text: string; sources: Source[]; conv: string | null; note: string | null; week: AiStatus["week"] };

const pageOf = (s: Extract<Source, { kind: "book" }>) => (s.label ? `${s.label}-бет` : `PDF ${s.page}-бет`);

/**
 * leave — бұл беттен кетуге болатын жерде (нәтиже, талдау) «Чатта ашу» сілтемесі көрсетіледі.
 * Ойын ішінде (Player) сілтеме жоқ: аяқталмаған ойын жауаптары жоғалмасын.
 */
export function AiExplain({ ask, leave = false, tone = "light", className }: { ask: ExplainAsk; leave?: boolean; tone?: "light" | "soft"; className?: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<View | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);
  const { isOff } = useLinks();
  if (!SERVER || isOff("/hisi-ai")) return null;

  const run = async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setV({ phase: "load", text: "", sources: [], conv: null, note: null, week: null });
    const s = await aiStatus();
    if (c.signal.aborted) return;
    if (!s.ok) return setV((x) => x && { ...x, phase: "error", note: s.error });
    const st = s.data;
    const mode: Mode | null = !st.ready || st.left <= 0 ? null : st.books ? "books" : st.web ? "web" : null;
    if (!mode) {
      const note = st.week && st.week.left <= 0 ? `${weekOver(st.week.max).title}. ${weekOver(st.week.max).text}` : !st.ready ? "HiSi AI жауаптары әзірге қосылмаған. Түсіндірмені ойынның өзінен оқы." : st.left <= 0 ? "Бүгінге HiSi AI сұрақтары бітті. Ертең жалғастыра аласың." : "HiSi AI кітапханасына оқулық әлі қосылмаған.";
      return setV((x) => x && { ...x, phase: "off", note, week: st.week });
    }
    setV((x) => x && { ...x, phase: "stream", week: null });
    let text = "";
    const sources: Source[] = [];
    let note: string | null = null;
    let err: string | null = null;
    let raf = 0;
    const flush = () => { raf = 0; setV((x) => x && { ...x, text, sources: [...sources] }); };
    try {
      await streamChat({ id: crypto.randomUUID(), conversationId: null, text: explainAsk(ask), mode, style: "simple" }, (e) => {
        if (e.t === "start") setV((x) => x && { ...x, conv: e.conversationId });
        else if (e.t === "text") text += e.v;
        else if (e.t === "source") sources.push(e.src);
        else if (e.t === "nobook") note = NO_BOOK_TEXT;
        else if (e.t === "error") err = e.error;
        raf ||= requestAnimationFrame(flush);
      }, c.signal, () => { text = ""; sources.length = 0; err = note = null; });
    } catch (e) {
      if (c.signal.aborted) return;
      err = e instanceof Error ? e.message : "HiSi AI жауап бермеді.";
    }
    cancelAnimationFrame(raf);
    if (c.signal.aborted) return;
    setV((x) => x && { ...x, phase: err && !text ? "error" : "done", text, sources: [...sources], note: err ?? note });
    const after = await aiStatus();
    if (after.ok && !c.signal.aborted) setV((x) => x && { ...x, week: after.data.week });
  };
  const start = () => { setOpen(true); if (!v || v.phase === "error") void run(); };

  const cite = (n: number, key: string) => <sup key={key} className="mx-0.5 rounded-[5px] bg-ai-accent-soft px-1 text-[11px] font-bold text-ai-accent-ink">{n}</sup>;
  const books = v?.sources ?? [];
  return (
    <>
      <button type="button" onClick={start} className={cn("inline-flex h-11 shrink-0 items-center gap-2 rounded-full pr-4 pl-1.5 text-[15px] font-bold transition-[transform,background-color] hover:-translate-y-px", tone === "light" ? "bg-white text-ink shadow-[0_3px_0_rgb(20_16_58/0.18)]" : "bg-soft text-ink hover:bg-[#e3dafd]", className)}>
        <AiMark size={30} />Неге? HiSi AI түсіндірсін
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="HiSi AI түсіндіреді" wide>
        <div className="ai-root -mx-2 rounded-[24px] p-4 sm:p-5" data-theme="light">
          <div className="rounded-[18px] bg-ai-panel p-4 ring-1 ring-ai-line">
            <p className="text-[13px] font-bold tracking-wide text-ai-muted uppercase">Сұрақ</p>
            <p className="mt-1 text-[16px] leading-relaxed">{ask.question}</p>
            {ask.picked && <p className="mt-2 text-[15px] text-ai-bad"><span className="font-bold">Сенің жауабың:</span> {ask.picked}</p>}
            <p className="mt-1 text-[15px] text-ai-ok"><span className="font-bold">Дұрыс жауап:</span> {ask.right}</p>
          </div>
          <div className="mt-4 flex items-start gap-3" aria-live="polite" aria-busy={v?.phase === "load" || v?.phase === "stream"}>
            <AiMark size={32} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              {(!v || v.phase === "load" || (v.phase === "stream" && !v.text)) && <p className="flex items-center gap-2 py-1 text-[15.5px] text-ai-muted" role="status"><Dots className="text-ai-accent" />HiSi AI оқулықтан іздеп жатыр…</p>}
              {v?.text && <Markdown text={v.text} cite={cite} className="text-[16px] leading-relaxed [&_p+p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5" />}
              {v?.note && <p className={cn("mt-2 rounded-[14px] px-3.5 py-2.5 text-[15px] leading-snug", v.phase === "error" ? "bg-ai-bad-soft text-ai-bad" : "bg-ai-warn-soft")}>{v.note}</p>}
              {v?.phase === "off" && v.week && v.week.left <= 0 && <ApplyButton from="ai" className="mt-4" />}
              {v?.phase === "error" && <button type="button" onClick={() => void run()} className="mt-3 h-10 rounded-full bg-ai-accent px-4 text-[14.5px] font-bold text-ai-on-accent">Қайта көру</button>}
            </div>
          </div>
          {books.length > 0 && (
            <div className="mt-4 border-t border-ai-line pt-3">
              <p className="text-[13px] font-bold tracking-wide text-ai-muted uppercase">Дереккөздер</p>
              <ul className="mt-2 grid gap-1.5">
                {books.map((s) => (
                  <li key={s.n} className="flex items-start gap-2 text-[14.5px]">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[6px] bg-ai-accent-soft text-[11px] font-bold text-ai-accent-ink">{s.n}</span>
                    {s.kind === "book" ? <span><BookOpen size={14} aria-hidden className="mr-1 inline text-ai-muted" /><span className="font-bold">{s.title}</span>{s.grade ? `, ${s.grade}` : ""} · {pageOf(s)}</span>
                      : <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="font-bold text-ai-accent-ink hover:underline"><Globe size={14} aria-hidden className="mr-1 inline" />{s.title} · {s.domain}</a>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {v?.phase === "done" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ai-line pt-3 text-[14px] text-ai-muted">
              <p>{v.conv ? "Чат HiSi AI тарихыңда сақталды." : ""}{v.week ? ` ${weekNote(v.week)}` : ""}</p>
              {leave && v.conv && <Link href={`/hisi-ai?c=${v.conv}`} className="inline-flex h-10 items-center rounded-full bg-ai-accent px-4 font-bold text-ai-on-accent">Чатта жалғастыру</Link>}
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
