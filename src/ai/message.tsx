"use client";
/** Чаттағы хабар: оқушының сұрағы, HiSi AI жауабы (сілтемелерімен), дереккөздер тізімі, әрекеттер, келесі қадамдар. */
import { BookOpen, Bookmark, Check, Copy, ExternalLink, FileText, Globe, Image as ImageIcon, NotebookPen, Quote, RefreshCw, Search, ShieldAlert, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AiMark } from "@/components/ai-mark";
import { plainText } from "@/lib/ai/client";
import { markTerms, terms } from "@/lib/ai/text";
import { FIND_NONE_TEXT, type Msg, NO_BOOK_TEXT, type Source, STAGE_LABEL, type Stage } from "@/lib/ai/types";
import { Btn, Dots, Icon, Letter } from "./kit";
import { Markdown } from "./markdown";

type BookSource = Extract<Source, { kind: "book" }>;

export interface Actions {
  openBook: (s: BookSource) => void;
  vote: (m: Msg, v: 1 | -1) => void;
  save: (m: Msg, kind: "answer" | "note") => void;
  regenerate: (m: Msg) => void;
  web: (m: Msg) => void;
  suggest: (text: string) => void;
  quiz: () => void;
  webOn: boolean;
  /** ИИ жауабы қазір қолжетімді ме (тегін іздеуден кейін «HiSi AI түсіндірсін» батырмасы үшін). */
  aiOn: boolean;
  /** Тегін іздеудегі сұраққа HiSi AI жауап жазсын. */
  ask: (m: Msg) => void;
  /** Бір үзіндіні «Сақталғандарға» қосу. */
  saveQuote: (s: BookSource) => void;
}

const pageOf = (s: BookSource) => (s.label ? `${s.label}-бет` : `PDF ${s.page}-бет`);

/** Мәтін ішіндегі сілтеме: үстіне апарғанда не фокус түскенде дереккөз картасы шығады. */
export function Cite({ n, src, act }: { n: number; src?: Source; act: Pick<Actions, "openBook"> }) {
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = () => { clearTimeout(t.current); setOpen(true); };
  const hide = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(false), 140); };
  if (!src) return null;
  const click = () => { if (src.kind === "book") act.openBook(src); else window.open(src.url, "_blank", "noopener,noreferrer"); };
  return (
    <span className="relative inline-block align-baseline" onMouseEnter={show} onMouseLeave={hide}>
      <button type="button" onClick={click} onFocus={show} onBlur={hide} aria-label={`Дереккөз ${n}: ${src.title}`} className="mx-[1px] inline-grid h-[19px] min-w-[19px] -translate-y-[2px] place-items-center rounded-[6px] bg-ai-accent-soft px-1 text-[11.5px] leading-none font-black text-ai-accent-ink transition-colors hover:bg-ai-accent hover:text-ai-on-accent">{n}</button>
      {open && (
        <span role="tooltip" className="absolute bottom-[calc(100%+6px)] left-1/2 z-40 block w-[min(320px,80vw)] -translate-x-1/2 rounded-[16px] border border-ai-line bg-ai-panel p-3 text-left text-[14px] leading-snug font-normal text-ai-ink shadow-[0_18px_40px_-14px_rgb(10_8_30/0.45)]" onMouseEnter={show} onMouseLeave={hide}>
          <span className="flex items-center gap-2"><Letter text={src.kind === "book" ? src.title : src.domain} kind={src.kind} /><span className="min-w-0 flex-1"><span className="block truncate font-bold">{src.title}</span><span className="block text-[12.5px] text-ai-muted">{src.kind === "book" ? `${src.grade ? `${src.grade} · ` : ""}${pageOf(src)}` : `${src.domain}${src.age ? ` · ${src.age}` : ""}`}</span></span></span>
          {src.quote && <span className="mt-2 line-clamp-4 block border-l-2 border-ai-accent/50 pl-2 text-[13.5px] text-ai-muted">«{src.quote}»</span>}
          <span className="mt-2 block text-[12.5px] font-bold text-ai-accent-ink">{src.kind === "book" ? "Басып, кітаптың бетін аш" : "Басып, сайтқа өт"}</span>
        </span>
      )}
    </span>
  );
}

export function SourceList({ sources, act }: { sources: Source[]; act: Pick<Actions, "openBook"> }) {
  const books = sources.filter((s) => s.kind === "book");
  const webs = sources.filter((s) => s.kind === "web");
  return (
    <div className="mt-4 rounded-[18px] border border-ai-line bg-ai-panel p-3 sm:p-4">
      <p className="mb-2 text-[13px] font-bold tracking-wide text-ai-muted uppercase">{webs.length ? "Дереккөздер" : "Кітаптағы беттері"}</p>
      <ol className="space-y-2">
        {[...books, ...webs].map((s) => (
          <li key={s.n} className="flex gap-3 rounded-[14px] p-2 transition-colors hover:bg-ai-raise">
            <span className="mt-0.5 grid h-6 min-w-6 place-items-center rounded-[7px] bg-ai-accent-soft text-[12.5px] font-black text-ai-accent-ink">{s.n}</span>
            {s.kind === "book" ? (
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-bold"><BookOpen size={15} className="shrink-0 text-ai-muted" aria-hidden /><span className="truncate">{s.title}</span></p>
                <p className="text-[13.5px] text-ai-muted">{s.grade && `${s.grade} · `}{pageOf(s)}{s.heading && ` · ${s.heading}`}</p>
                {s.quote && <p className="mt-1 line-clamp-2 text-[13.5px] text-ai-muted">«{s.quote}»</p>}
                <button type="button" onClick={() => act.openBook(s)} className="mt-1.5 inline-flex h-8 pointer-coarse:h-11 items-center gap-1 rounded-full bg-ai-accent-soft px-3 text-[13.5px] font-bold text-ai-accent-ink transition-colors hover:bg-ai-hover">PDF ашу · {pageOf(s)} <span aria-hidden>↗</span></button>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-bold"><Letter text={s.domain} kind="web" className="size-5 rounded-[6px] text-[11px]" /><span className="truncate">{s.title}</span></p>
                <p className="flex flex-wrap items-center gap-x-2 text-[13.5px] text-ai-muted"><span>{s.domain}</span>{s.age && <span>· {s.age}</span>}{s.trusted && <span className="inline-flex items-center gap-1 text-ai-ok"><ShieldCheck size={13} aria-hidden />сенімді дереккөз</span>}</p>
                {s.quote && <p className="mt-1 line-clamp-2 text-[13.5px] text-ai-muted">«{s.quote}»</p>}
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1 text-[13.5px] font-bold text-ai-accent-ink hover:underline">Сайтқа өту <ExternalLink size={13} aria-hidden /></a>
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

const SUGGEST = [
  { label: "Қарапайым тілмен түсіндір", text: "Осы жауапты қарапайым тілмен, бір мысалмен түсіндірші." },
  { label: "Даталарды кесте етіп бер", text: "Осы тақырыптағы негізгі даталар мен оқиғаларды кесте етіп бер." },
  { label: "Қысқаша конспект", text: "Осы жауаптан ҰБТ-ға арналған қысқаша конспект жаса: 5–7 тармақ." },
];

/** Үзінді мәтіні: сұрақтың сөздері белгіленеді. */
function Snippet({ text, ask }: { text: string; ask: string }) {
  const parts = markTerms(text, terms(ask));
  return <>{parts.map((x, i) => (x.hit ? <mark key={i} className="rounded-[4px] bg-ai-mark px-[2px] font-bold text-ai-ink">{x.s}</mark> : <span key={i}>{x.s}</span>))}</>;
}

/**
 * Тегін іздеу нәтижесі: кітаптан табылған үзінділер карточка болып көрсетіледі (жауапты ИИ жазбаған).
 * Әр карточкада кітап, бет, тақырып, сұрақ сөздері белгіленген 1–3 сөйлем, «PDF ашу» мен «Сақтау».
 */
function FindView({ m, live, stage, act, last, ask, copied, onCopy }: { m: Msg; live?: boolean; stage?: Stage | null; act: Actions; last?: boolean; ask: string; copied: boolean; onCopy: () => void }) {
  const books = m.sources.filter((s): s is BookSource => s.kind === "book");
  return (
    <motion.article initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} aria-busy={live} className="group">
      <div className="flex items-start gap-3">
        <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-ai-accent-soft text-ai-accent-ink"><Search size={16} strokeWidth={2.4} /></span>
        <div className="min-w-0 flex-1">
          {live && !books.length && stage && <p className="flex items-center gap-2 py-1.5 text-[15px] text-ai-muted" role="status"><Dots className="text-ai-accent" />{STAGE_LABEL[stage]}</p>}
          {!live && !books.length && (
            <div className="rounded-[18px] border border-ai-line bg-ai-warn-soft p-4">
              <p className="text-[16px] leading-relaxed">{FIND_NONE_TEXT}</p>
              {act.aiOn && last && <Btn className="mt-3" onClick={() => act.ask(m)}><Sparkles size={17} />HiSi AI-дан сұрау</Btn>}
            </div>
          )}
          {books.length > 0 && (
            <>
              <p className="flex flex-wrap items-center gap-x-2 py-1 text-[15px] text-ai-muted">
                <span>Кітаптардан <b className="text-ai-ink">{books.length} үзінді</b> табылды</span>
                <span className="rounded-full bg-ai-raise px-2 py-0.5 text-[12.5px] font-bold">тегін іздеу · ИИ жауабы емес</span>
              </p>
              <ol className="mt-2.5 space-y-2.5">
                {books.map((s, i) => (
                  <motion.li key={s.n} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: Math.min(i, 6) * 0.04 }} className="rounded-[18px] border border-ai-line bg-ai-panel p-3.5 sm:p-4">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid h-6 min-w-6 place-items-center rounded-[7px] bg-ai-accent-soft text-[12.5px] font-black text-ai-accent-ink">{s.n}</span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 font-bold"><BookOpen size={15} className="shrink-0 text-ai-muted" aria-hidden /><span className="truncate">{s.title}</span></p>
                        <p className="text-[13.5px] text-ai-muted">{s.grade && `${s.grade} · `}<b className="text-ai-ink">{pageOf(s)}</b>{s.heading && ` · ${s.heading}`}</p>
                      </div>
                    </div>
                    {s.quote && <p className="mt-2.5 border-l-2 border-ai-accent/50 pl-3 text-[15.5px] leading-[1.65] text-ai-ink">«<Snippet text={s.quote} ask={ask} />»</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      <button type="button" onClick={() => act.openBook(s)} className="inline-flex h-9 pointer-coarse:h-11 items-center gap-1 rounded-full px-3 text-[14px] font-bold text-ai-accent-ink transition-colors hover:bg-ai-accent-soft">PDF ашу <span aria-hidden>↗</span></button>
                      <button type="button" onClick={() => act.saveQuote(s)} className="inline-flex h-9 pointer-coarse:h-11 items-center gap-1.5 rounded-full px-3 text-[14px] font-bold text-ai-muted transition-colors hover:bg-ai-raise hover:text-ai-ink"><Bookmark size={15} />Сақтау</button>
                    </div>
                  </motion.li>
                ))}
              </ol>
              {!live && (
                <div className="mt-2.5 flex flex-wrap items-center gap-0.5 text-ai-muted">
                  <Icon size="sm" label={copied ? "Көшірілді" : "Көшіру"} onClick={onCopy}>{copied ? <Check size={16} /> : <Copy size={16} />}</Icon>
                  <Icon size="sm" label="Конспектіге қосу" onClick={() => act.save(m, "note")}><NotebookPen size={16} /></Icon>
                  {act.aiOn && last && <button type="button" onClick={() => act.ask(m)} className="ml-1 inline-flex h-9 pointer-coarse:h-11 items-center gap-1.5 rounded-full border border-ai-accent/40 bg-ai-accent-soft px-3.5 text-[14px] font-bold text-ai-accent-ink transition-colors hover:bg-ai-hover"><Sparkles size={15} />HiSi AI түсіндіріп берсін</button>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </motion.article>
  );
}

export function MessageView({ m, live, stage, act, last, ask }: { m: Msg; live?: boolean; stage?: Stage | null; act: Actions; last?: boolean; ask?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(t); }, [copied]);
  if (m.role === "user")
    return (
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="flex justify-end">
        <div className="max-w-[min(560px,88%)]">
          {m.attach.length > 0 && (
            <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
              {m.attach.map((a, i) => <span key={i} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-ai-raise px-2.5 text-[12.5px] font-bold text-ai-muted">{a.kind === "image" ? <ImageIcon size={13} /> : a.kind === "quote" ? <Quote size={13} /> : <FileText size={13} />}<span className="max-w-[200px] truncate">{a.kind === "quote" ? `${a.name}, ${a.page}-бет` : a.name}</span></span>)}
            </div>
          )}
          <div className="rounded-[22px] rounded-br-[8px] bg-ai-accent-soft px-4 py-2.5 text-[16px] leading-relaxed whitespace-pre-wrap text-ai-ink">{m.text}</div>
        </div>
      </motion.div>
    );

  const byN = new Map(m.sources.map((s) => [s.n, s]));
  const cite = (n: number, key: string): ReactNode => <Cite key={key} n={n} src={byN.get(n)} act={act} />;
  const waiting = live && !m.text;
  const copy = async () => {
    const list = m.sources.map((s) => `[${s.n}] ${s.kind === "book" ? `${s.title}${s.grade ? `, ${s.grade}` : ""}, ${pageOf(s)}` : `${s.title} — ${s.url}`}`).join("\n");
    try { await navigator.clipboard.writeText(`${plainText(m.text)}${list ? `\n\nДереккөздер:\n${list}` : ""}`); setCopied(true); } catch { /* рұқсат жоқ */ }
  };
  if (m.mode === "find") return <FindView m={m} live={live} stage={stage} act={act} last={last} ask={ask ?? ""} copied={copied} onCopy={() => void copy()} />;
  return (
    <motion.article initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} aria-busy={live} className="group">
      <div className="flex items-start gap-3">
        <AiMark size={32} className="mt-1" />
        <div className="min-w-0 flex-1">
          {waiting && stage && <p className="flex items-center gap-2 py-1.5 text-[15px] text-ai-muted" role="status"><Dots className="text-ai-accent" />{STAGE_LABEL[stage]}</p>}
          {m.status === "nobook" ? (
            <div className="rounded-[18px] border border-ai-line bg-ai-warn-soft p-4">
              <p className="text-[16px] leading-relaxed">{NO_BOOK_TEXT}</p>
              {act.webOn && <Btn className="mt-3" onClick={() => act.web(m)}><Globe size={17} />Интернеттен іздеу</Btn>}
            </div>
          ) : m.status === "refusal" && !live ? (
            // Тарихқа қатысы жоқ, мағынасыз не 18+ сұрақ: жауап жазылмайды
            <div role="note" className="flex gap-3 rounded-[18px] border border-ai-line bg-ai-raise p-4">
              <ShieldAlert size={20} className="mt-0.5 shrink-0 text-ai-muted" aria-hidden />
              <p className="text-[16px] leading-relaxed">{m.text}</p>
            </div>
          ) : m.text ? (
            <div className="text-[16px] leading-[1.7] text-ai-ink">
              <Markdown text={m.text} cite={cite} />
              {live && stage && stage !== "write" && <p className="mt-1 flex items-center gap-2 text-[14px] text-ai-muted" role="status"><Dots className="text-ai-accent" />{STAGE_LABEL[stage]}</p>}
            </div>
          ) : null}
          {m.status === "error" && !live && <p className="mt-2 rounded-[14px] bg-ai-bad-soft px-3.5 py-2.5 text-[14.5px] text-ai-bad" role="alert">{m.text ? "Жауап толық келмеді." : "Жауап алынбады."} Қайталап көр.</p>}
          {m.status === "stopped" && !live && <p className="mt-2 text-[13.5px] text-ai-muted">Жауап тоқтатылды.</p>}
          {!live && m.sources.length > 0 && <SourceList sources={m.sources} act={act} />}
          {!live && m.text && m.status !== "nobook" && m.status !== "refusal" && (
            <div className="mt-2.5 flex flex-wrap items-center gap-0.5 text-ai-muted">
              <Icon size="sm" label={copied ? "Көшірілді" : "Көшіру"} onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}</Icon>
              <Icon size="sm" label="Сақтау" onClick={() => act.save(m, "answer")}><BookOpen size={16} /></Icon>
              <Icon size="sm" label="Конспектіге қосу" onClick={() => act.save(m, "note")}><NotebookPen size={16} /></Icon>
              <Icon size="sm" label="Пайдалы" on={m.vote === 1} onClick={() => act.vote(m, 1)}><ThumbsUp size={16} /></Icon>
              <Icon size="sm" label="Пайдасыз" on={m.vote === -1} onClick={() => act.vote(m, -1)}><ThumbsDown size={16} /></Icon>
              {last && <Icon size="sm" label="Қайта жауап беру" onClick={() => act.regenerate(m)}><RefreshCw size={16} /></Icon>}
              {/* Дайын (кэштегі) жауап бірден келеді: «0,0 с» көрсетілмейді */}
              {m.ms != null && m.ms >= 100 && <span className="ml-2 text-[12.5px] tabular-nums">{(m.ms / 1000).toFixed(1).replace(".", ",")} с</span>}
            </div>
          )}
          {!live && last && m.text && m.status === "done" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={act.quiz} className="h-9 pointer-coarse:h-11 rounded-full border border-ai-accent/40 bg-ai-accent-soft px-3.5 text-[14px] font-bold text-ai-accent-ink transition-colors hover:bg-ai-hover">Осы тақырыпқа тест құрастыр</button>
              {SUGGEST.map((s) => <button key={s.label} type="button" onClick={() => act.suggest(s.text)} className="h-9 pointer-coarse:h-11 rounded-full border border-ai-line px-3.5 text-[14px] font-bold text-ai-ink transition-colors hover:bg-ai-raise">{s.label}</button>)}
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
}
