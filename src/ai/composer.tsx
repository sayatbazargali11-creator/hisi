"use client";
/** Сұрақ жазатын өріс: өзі өсетін мәтін, іздеу көзі, интернет, дауыс, жауап түрі, жіберу/тоқтату. Файл мен сурет тіркелмейді. */
import { ArrowUp, BookOpen, Check, FileText, Globe, Library, Mic, MicOff, Quote, Search, SlidersHorizontal, Sparkles, Square, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type DocItem, MODES, MODE_HINT, MODE_LABEL, type Mode, STYLES, STYLE_LABEL, type Style } from "@/lib/ai/types";
import { cn } from "@/lib/utils";
import { Icon, Pop, PopItem } from "./kit";

/** quote.page — PDF беті (сервер үшін), quote.label — кітапта басылған нөмір (оқушыға көрсетуге). */
export interface Attached { quote?: { docId: string; page: number; label?: string | null; text: string; title: string } }

const noop = () => () => undefined;
/** Браузерде дауысты тану бар ма (Chrome, Edge, Safari). Жоқ болса, микрофон белгісі көрсетілмейді. */
const hasVoice = () => !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void; onend: () => void; onerror: () => void };

export function Composer(p: {
  disabled?: string | null;
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  mode: Mode; setMode: (m: Mode) => void;
  /** Қазір таңдауға болатын режимдер (ИИ қосылмаса — тек тегін іздеу). */
  modes: Mode[];
  style: Style; setStyle: (s: Style) => void;
  webAllowed: boolean;
  docs: DocItem[];
  scope: string[]; setScope: (s: string[]) => void;
  attached: Attached; setAttached: (a: Attached) => void;
  voice: string;
  draft: string; setDraft: (t: string) => void;
  autoFocus?: boolean;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<"mode" | "style" | "src" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const rec = useRef<SR | null>(null);
  const canVoice = useSyncExternalStore(noop, hasVoice, () => false);
  useEffect(() => { const t = ta.current; if (!t) return; t.style.height = "0px"; t.style.height = `${Math.min(220, t.scrollHeight)}px`; }, [p.draft]);
  useEffect(() => { if (p.autoFocus) ta.current?.focus(); }, [p.autoFocus]);
  useEffect(() => () => rec.current?.stop(), []);

  const find = p.mode === "find";
  const send = () => {
    const t = p.draft.trim();
    if (!t || p.busy || p.disabled) return;
    p.onSend(t);
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } };
  const voice = () => {
    if (listening) { rec.current?.stop(); return; }
    const C = ((window as unknown as { SpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition)!;
    const r = new C();
    r.lang = p.voice;
    r.interimResults = true;
    r.continuous = false;
    const base = p.draft ? `${p.draft.trimEnd()} ` : "";
    r.onresult = (e) => { let t = ""; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; p.setDraft(base + t); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); setErr("Дауыс танылмады. Микрофонға рұқсатты тексер."); };
    rec.current = r;
    setListening(true);
    r.start();
  };
  const ready = p.docs.filter((d) => d.status === "ready");
  const scopeLabel = p.scope.length === 0 ? "Барлық кітап" : p.scope.length === 1 ? (ready.find((d) => d.id === p.scope[0])?.title ?? "1 кітап") : `${p.scope.length} кітап`;
  const webOn = p.mode === "auto" || p.mode === "web";
  const off = !!p.disabled;

  return (
    <div className="relative">
      <div className={cn("rounded-[26px] border border-ai-line bg-ai-panel shadow-[0_14px_40px_-24px_rgb(10_8_30/0.45)] transition-colors focus-within:border-ai-accent/60", off && "opacity-70")}>
        {p.attached.quote && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3">
            <span className="inline-flex h-9 max-w-full items-center gap-2 rounded-[12px] bg-ai-raise pr-1 pl-2.5 text-[13.5px] font-bold"><Quote size={15} className="shrink-0 text-ai-muted" /><span className="truncate">«{p.attached.quote.text.slice(0, 60)}…» · {p.attached.quote.label ?? p.attached.quote.page}-бет</span><Icon size="sm" label="Үзіндіні алып тастау" onClick={() => p.setAttached({})}><X size={15} /></Icon></span>
          </div>
        )}
        <label className="sr-only" htmlFor="ai-input">Сұрағың</label>
        <textarea id="ai-input" ref={ta} rows={1} value={p.draft} onChange={(e) => p.setDraft(e.target.value.slice(0, 4000))} onKeyDown={key} disabled={off}
          placeholder={p.disabled ?? "Кез келген сұрағыңды қой..."}
          className="block max-h-[220px] min-h-[56px] w-full resize-none bg-transparent px-4.5 pt-4 pb-2 text-[16.5px] leading-relaxed text-ai-ink outline-none placeholder:text-ai-muted" />
        {/* Жазулар экранға емес, енгізу өрісінің еніне қарай жасырылады: PDF ашық тұрғанда чат бағаны тарылады */}
        <div className="@container flex items-center gap-1 px-2.5 pb-2.5 [&>div]:shrink-0">
          <div className="relative">
            <button type="button" data-pop-anchor onClick={() => setMenu(menu === "src" ? null : "src")} disabled={off || p.mode === "web"} aria-label={`Кітаптар: ${scopeLabel}`} className={cn("inline-flex h-10 pointer-coarse:h-11 pointer-coarse:min-w-11 justify-center max-w-[180px] items-center gap-1.5 rounded-full px-3 text-[14px] font-bold transition-colors disabled:opacity-40", p.scope.length ? "bg-ai-accent-soft text-ai-accent-ink" : "text-ai-muted hover:bg-ai-hover hover:text-ai-ink")}><Library size={18} className="shrink-0" /><span className="truncate @max-md:hidden">{scopeLabel}</span></button>
            <Pop open={menu === "src"} onClose={() => setMenu(null)} up className="max-h-[360px] w-[320px] overflow-y-auto">
              <p className="px-3 pt-2 pb-1 text-[12.5px] font-bold tracking-wide text-ai-muted uppercase">Қай кітаптан іздейміз</p>
              <PopItem on={p.scope.length === 0} icon={<BookOpen size={18} />} onClick={() => p.setScope([])} hint={`${ready.length} құжат`}>Барлық кітап</PopItem>
              {ready.map((d) => { const on = p.scope.includes(d.id); return <PopItem key={d.id} on={on} icon={on ? <Check size={18} /> : <FileText size={18} />} hint={[d.grade, d.subject].filter(Boolean).join(" · ")} onClick={() => p.setScope(on ? p.scope.filter((x) => x !== d.id) : [...p.scope, d.id])}>{d.title}</PopItem>; })}
              {!ready.length && <p className="px-3 py-3 text-[14px] text-ai-muted">Кітапхана әзірге бос.</p>}
            </Pop>
          </div>
          {p.webAllowed && !find && <Icon label={webOn ? "Интернеттен іздеу қосулы" : "Интернеттен іздеу өшірулі"} on={webOn} disabled={off} onClick={() => p.setMode(webOn ? "books" : "auto")}><Globe size={19} /></Icon>}
          <div className="relative">
            <button type="button" data-pop-anchor onClick={() => setMenu(menu === "mode" ? null : "mode")} disabled={off} aria-label={`Іздеу режимі: ${MODE_LABEL[p.mode]}`}
              className={cn("inline-flex h-10 pointer-coarse:h-11 pointer-coarse:min-w-11 justify-center items-center gap-1.5 rounded-full px-3 text-[14px] font-bold transition-colors", find ? "bg-ai-accent-soft text-ai-accent-ink hover:bg-ai-hover" : "text-ai-muted hover:bg-ai-hover hover:text-ai-ink")}>
              {find ? <Search size={17} /> : <Sparkles size={17} />}<span className="@max-2xl:hidden">{MODE_LABEL[p.mode]}</span>
            </button>
            <Pop open={menu === "mode"} onClose={() => setMenu(null)} up className="w-[300px]">
              <p className="px-3 pt-2 pb-1 text-[12.5px] font-bold tracking-wide text-ai-muted uppercase">Іздеу режимі</p>
              {MODES.filter((m) => p.modes.includes(m)).map((m) => <PopItem key={m} on={p.mode === m} icon={m === "find" ? <Search size={18} /> : <Sparkles size={18} />} hint={MODE_HINT[m]} onClick={() => { p.setMode(m); setMenu(null); }}>{MODE_LABEL[m]}</PopItem>)}
              {!p.modes.some((m) => m !== "find") && <p className="px-3 pt-1 pb-2 text-[13px] leading-snug text-ai-muted">ИИ жауаптары қазір қолжетімсіз: тек тегін іздеу жұмыс істейді.</p>}
            </Pop>
          </div>
          {/* Тегін іздеуде жауапты ИИ жазбайды: жауап түрі керек емес */}
          {!find && (
            <div className="relative">
              <button type="button" data-pop-anchor onClick={() => setMenu(menu === "style" ? null : "style")} disabled={off} className="inline-flex h-10 pointer-coarse:h-11 pointer-coarse:min-w-11 justify-center items-center gap-1.5 rounded-full px-3 text-[14px] font-bold text-ai-muted transition-colors hover:bg-ai-hover hover:text-ai-ink"><SlidersHorizontal size={17} /><span className="@max-sm:hidden">{STYLE_LABEL[p.style]}</span></button>
              <Pop open={menu === "style"} onClose={() => setMenu(null)} up className="w-[240px]">
                <p className="px-3 pt-2 pb-1 text-[12.5px] font-bold tracking-wide text-ai-muted uppercase">Жауап түрі</p>
                {STYLES.map((s) => <PopItem key={s} on={p.style === s} onClick={() => { p.setStyle(s); setMenu(null); }}>{STYLE_LABEL[s]}</PopItem>)}
              </Pop>
            </div>
          )}
          <div className="ml-auto flex items-center gap-1">
            {canVoice && <Icon label={listening ? "Тыңдауды тоқтату" : "Дауыспен сұрау"} on={listening} disabled={off || p.busy} onClick={voice}>{listening ? <MicOff size={19} /> : <Mic size={19} />}</Icon>}
            {p.busy
              ? <button type="button" onClick={p.onStop} aria-label="Жауапты тоқтату" title="Тоқтату" className="grid size-10 pointer-coarse:size-11 place-items-center rounded-full bg-ai-ink text-ai-panel transition-transform active:scale-95"><Square size={14} fill="currentColor" /></button>
              : <button type="button" onClick={send} disabled={off || !p.draft.trim()} aria-label="Жіберу" title="Жіберу (Enter)" className="grid size-10 pointer-coarse:size-11 place-items-center rounded-full bg-ai-accent text-ai-on-accent transition-[transform,opacity] active:scale-95 disabled:opacity-35"><ArrowUp size={20} strokeWidth={2.6} /></button>}
          </div>
        </div>
      </div>
      {err && <p role="alert" className="mt-2 px-2 text-[13.5px] text-ai-bad">{err}</p>}
      {listening && <p role="status" className="mt-2 px-2 text-[13.5px] text-ai-accent-ink">Тыңдап тұрмын… сөйле.</p>}
    </div>
  );
}
