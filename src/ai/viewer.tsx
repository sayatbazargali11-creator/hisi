"use client";
/**
 * Кітапты қарау терезесі: pdf.js-пен бет сызылады, сілтеме берілген бет ашылып, дәйексөз жарықтандырылады.
 * Масштаб контейнердің нақты енінен есептеледі, бұрыш бір рет (viewport-та) ескеріледі. Бет, масштаб пен оқу орны кітап бойынша сақталады.
 * PDF файлы сақталмаған кітап мәтінмен ашылады. Белгіленген мәтінге мәзір: түсіндір, қысқаша, тест, сұрау, сақтау.
 */
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Copy, Maximize2, Minimize2, Minus, MoveHorizontal, NotebookPen, Plus, RotateCw, Search, Sparkles, Wand2, X, FileQuestion, MessageSquareQuote } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { bookmarks as loadBookmarks, docFind, docPages, docTexts, getLocalPdf, readPlace, setBookmark, writePlace } from "@/lib/ai/client";
import { type Turn, ZOOM, nextTurn, zoomIn, zoomOut } from "@/lib/ai/fit";
import { fold } from "@/lib/ai/text";
import type { DocItem, PageMeta } from "@/lib/ai/types";
import { cn } from "@/lib/utils";
import { Icon, Spinner, inputCls } from "./kit";

export type SelAction = "explain" | "summary" | "quiz" | "ask" | "save";
/** resume — кітапханадан ашылды: оқушы тоқтаған беттен жалғасады. */
export interface Target { docId: string; page: number; quote: string | null; nonce: number; resume?: boolean }
const startOf = (t: Target) => { const was = readPlace(t.docId); return { page: t.resume && was ? was.p : t.page, y: t.resume && was ? was.y : 0, zoom: was?.z ?? 1, turn: was?.t ?? (0 as Turn) }; };
type Pdf = import("@/lib/ai/pdf").PDFDocumentProxy;
type Drawn = import("@/lib/ai/pdf").Drawn;

const ACTIONS: { id: SelAction; label: string; icon: typeof Sparkles }[] = [
  { id: "explain", label: "Түсіндір", icon: Sparkles },
  { id: "summary", label: "Қысқаша мазмұнда", icon: Wand2 },
  { id: "quiz", label: "Тест құрастыр", icon: FileQuestion },
  { id: "ask", label: "HiSi AI-дан сұра", icon: MessageSquareQuote },
  { id: "save", label: "Сақтау", icon: NotebookPen },
];

/** Мәтін режимінде дәйексөзді <mark>-пен белгілеу (біріздендірілген мәтін бойынша). */
function Marked({ text, quote }: { text: string; quote: string | null }) {
  if (!quote) return <>{text}</>;
  const words = fold(quote).split(" ").filter((w) => w.length > 2).slice(0, 6);
  if (words.length < 2) return <>{text}</>;
  // Дәйексөздің алғашқы сөздері кездесетін жерден бастап, ұзындығы бойынша белгіленеді
  const tokens = text.split(/(\s+)/);
  const f = tokens.map((t) => fold(t));
  for (let i = 0; i < tokens.length; i++) {
    if (!f[i].startsWith(words[0].slice(0, 5))) continue;
    let j = i, k = 0, ok = 0;
    while (j < tokens.length && k < words.length) { if (f[j]) { if (f[j].startsWith(words[k].slice(0, 4))) ok++; k++; } j++; }
    if (ok >= Math.min(3, words.length)) {
      let len = 0, end = i;
      while (end < tokens.length && len < quote.length) len += tokens[end++].length;
      return <>{tokens.slice(0, i).join("")}<mark data-hit className="rounded-[4px] bg-ai-mark px-0.5 text-ai-ink">{tokens.slice(i, end).join("")}</mark>{tokens.slice(end).join("")}</>;
    }
  }
  return <>{text}</>;
}

/** allow — белгілеу мәзірінде көрсетілетін әрекеттер (ИИ қосылмаса, тек «Сақтау»). phone — телефонда: терезе төменгі мәзірдің үстіне дейін, «Толық экран» бүкіл экранға ашады. */
export function Viewer({ target, onClose, onAction, phone, allow }: { target: Target; onClose: () => void; onAction: (a: SelAction, x: { docId: string; page: number; label: string | null; text: string; title: string }) => void; phone?: boolean; allow?: SelAction[] }) {
  const [doc, setDoc] = useState<DocItem | null>(null);
  const [metas, setMetas] = useState<PageMeta[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const [mode, setMode] = useState<"loading" | "pdf" | "text">("loading");
  const [first] = useState(() => startOf(target));
  const [n, setN] = useState(first.page);
  const [quote, setQuote] = useState<string | null>(target.quote);
  const [zoom, setZoom] = useState(first.zoom);
  const [turn, setTurn] = useState<Turn>(first.turn);
  const [width, setWidth] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [find, setFind] = useState<{ open: boolean; q: string; hits: { n: number; label: string | null; snippet: string }[] | null; busy: boolean }>({ open: false, q: "", hits: null, busy: false });
  const [marks, setMarks] = useState<number[]>([]);
  const [showMarks, setShowMarks] = useState(false);
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null);
  const [isFull, setIsFull] = useState(false);
  const [pageInput, setPageInput] = useState(String(first.page));
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const drawn = useRef<Drawn | null>(null);
  /** Экрандағы беттің белгісі: ені не масштабы ғана өзгерсе, оқу орны сақталады. */
  const shown = useRef("");
  const start = useRef(first.y);
  const place = useRef(first.y);
  const total = doc?.pages ?? metas.length;
  const meta = metas.find((m) => m.n === n);

  // Сілтемеден жаңа бет не басқа кітап келсе, күй сол сәтте жаңарады (эффектсіз)
  const [seen, setSeen] = useState({ nonce: target.nonce, docId: target.docId });
  if (seen.nonce !== target.nonce || seen.docId !== target.docId) {
    const s = startOf(target);
    if (seen.docId !== target.docId) { setMode("loading"); setErr(null); setPdf(null); setDoc(null); setMarks([]); setZoom(s.zoom); setTurn(s.turn); }
    setSeen({ nonce: target.nonce, docId: target.docId });
    setN(s.page); setQuote(target.quote); setPageInput(String(s.page));
  }

  // Құжат және PDF
  useEffect(() => {
    let live = true;
    let opened: Pdf | null = null;
    (async () => {
      const r = await docPages(target.docId);
      if (!live) return;
      if (!r.ok) { setErr(r.error); return; }
      setDoc(r.data.doc); setMetas(r.data.pages);
      void loadBookmarks(target.docId).then((b) => { if (live && b.ok) setMarks(b.data.items.map((x) => x.page)); });
      try {
        const lib = await import("@/lib/ai/pdf");
        if (r.data.doc.hasFile) opened = await lib.openUrl(`/api/ai/files/${target.docId}`);
        else if (r.data.doc.mine) { const data = await getLocalPdf(target.docId); if (data) opened = await lib.openData(data); }
      } catch { opened = null; }
      if (!live) { void opened?.loadingTask.destroy(); return; }
      if (opened) { setPdf(opened); setMode("pdf"); } else setMode("text");
    })();
    return () => { live = false; void opened?.loadingTask.destroy(); };
  }, [target.docId]);

  // Контейнердің нақты бос ені (ішкі шетінсіз). Экран бұрылса, панель ашылса не бөлгіш жылжыса, бет жаңа енмен қайта сызылады
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const read = () => { const s = getComputedStyle(el), w = Math.floor(el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)); setWidth((x) => (Math.abs(x - w) < 2 ? x : Math.max(0, w))); };
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(read, 80); });
    ro.observe(el);
    read();
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [mode]);

  // PDF бетін сызу
  useEffect(() => {
    if (mode !== "pdf" || !pdf || !canvas.current || !layer.current || !width) return;
    const stop = new AbortController();
    const at = Math.min(Math.max(1, n), pdf.numPages);
    setDrawing(true);
    (async () => {
      const lib = await import("@/lib/ai/pdf");
      try {
        const box = scroller.current;
        if (!box) return;
        const key = `${seen.nonce}:${at}:${turn}:${quote ?? ""}`;
        // Экрандағы беттің ортасы: масштаб не ен өзгергенде сол жер орнында қалады
        let mid = { x: 0.5, y: 0 };
        const d = await lib.drawPage(pdf, at, canvas.current!, layer.current!, { room: width, zoom, turn }, stop.signal, () => { mid = { x: (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth, y: (box.scrollTop + box.clientHeight / 2) / box.scrollHeight }; });
        const same = shown.current === key;
        shown.current = key;
        drawn.current = d;
        const hit = lib.highlight(d, quote);
        if (same) box.scrollTo({ left: mid.x * box.scrollWidth - box.clientWidth / 2, top: mid.y * box.scrollHeight - box.clientHeight / 2 });
        else if (hit) hit.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
        else box.scrollTo({ left: 0, top: start.current * box.scrollHeight });
        start.current = 0;
      } catch (e) { if (!stop.signal.aborted && !lib.isCancelled(e)) setErr("Бетті көрсету мүмкін болмады."); }
      if (!stop.signal.aborted) setDrawing(false);
    })();
    return () => stop.abort();
  }, [mode, pdf, n, width, zoom, turn, quote, seen.nonce]);

  // Кітаптың орны осы браузерде сақталады: бет, масштаб, бұрыш және бет ішіндегі орны
  useEffect(() => {
    if (mode === "loading") return;
    const el = scroller.current;
    const save = () => writePlace(target.docId, { p: n, z: zoom, t: turn, y: place.current });
    let t: ReturnType<typeof setTimeout> | undefined;
    const roll = () => { if (!el) return; place.current = el.scrollTop / Math.max(1, el.scrollHeight); clearTimeout(t); t = setTimeout(save, 400); };
    save();
    el?.addEventListener("scroll", roll, { passive: true });
    return () => { el?.removeEventListener("scroll", roll); if (t) { clearTimeout(t); save(); } };
  }, [mode, target.docId, n, zoom, turn]);

  // Мәтін режимі: бет ауысқанда ескі мәтін бірден жасырылады
  const textKey = `${mode}:${target.docId}:${n}`;
  const [textSeen, setTextSeen] = useState(textKey);
  if (textSeen !== textKey) { setTextSeen(textKey); setText(null); }
  useEffect(() => {
    if (mode !== "text") return;
    let live = true;
    void docTexts(target.docId, n, n).then((r) => { if (!live) return; setText(r.ok ? (r.data.pages[0]?.text ?? "") : ""); requestAnimationFrame(() => scroller.current?.querySelector("[data-hit]")?.scrollIntoView({ block: "center" })); });
    return () => { live = false; };
  }, [mode, n, target.docId]);

  const go = useCallback((x: number) => { if (!total) return; const v = Math.min(total, Math.max(1, x)); place.current = 0; setN(v); setPageInput(String(v)); setQuote(null); setSel(null); }, [total]);

  // Белгіленген мәтін мәзірі
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => {
      const s = window.getSelection();
      const t = s?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!s || s.rangeCount === 0 || t.length < 3 || !el.contains(s.anchorNode)) { setSel(null); return; }
      const r = s.getRangeAt(0).getBoundingClientRect();
      const box = root.current!.getBoundingClientRect();
      setSel({ text: t.slice(0, 2000), x: Math.min(Math.max(r.left + r.width / 2 - box.left, 140), box.width - 140), y: Math.max(56, r.top - box.top) });
    };
    const up = () => setTimeout(check, 10);
    const away = () => setSel(null);
    el.addEventListener("mouseup", up);
    el.addEventListener("touchend", up);
    el.addEventListener("keyup", up);
    el.addEventListener("scroll", away, { passive: true });
    return () => { el.removeEventListener("mouseup", up); el.removeEventListener("touchend", up); el.removeEventListener("keyup", up); el.removeEventListener("scroll", away); };
  }, [mode]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(n + 1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") go(n - 1);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") setZoom(zoomIn);
      if (e.key === "-") setZoom(zoomOut);
      if (e.key === "0") setZoom(1);
    };
    const el = root.current;
    el?.addEventListener("keydown", key);
    return () => el?.removeEventListener("keydown", key);
  }, [n, go]);

  useEffect(() => { const f = () => setIsFull(document.fullscreenElement === root.current); document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);
  // iPhone браузерінде толық экран API жоқ: терезе бүкіл бетті жабады
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else if (!isFull && document.fullscreenEnabled) void root.current?.requestFullscreen().catch(() => setIsFull(true));
    else setIsFull((x) => !x);
  };

  const search = async () => {
    const q = find.q.trim();
    if (q.length < 2) return;
    setFind((f) => ({ ...f, busy: true }));
    const r = await docFind(target.docId, q);
    setFind((f) => ({ ...f, busy: false, hits: r.ok ? r.data.hits : [] }));
  };
  const toggleMark = async () => {
    const on = !marks.includes(n);
    setMarks((m) => (on ? [...m, n].sort((a, b) => a - b) : m.filter((x) => x !== n)));
    const r = await setBookmark(target.docId, n, on);
    if (!r.ok) setMarks((m) => (on ? m.filter((x) => x !== n) : [...m, n]));
  };
  const copyPage = async () => {
    const s = window.getSelection()?.toString().trim();
    const t = s || (mode === "text" ? text : drawn.current?.parts.join(" ")) || "";
    try { await navigator.clipboard.writeText(t); } catch { /* рұқсат жоқ */ }
  };
  const act = (a: SelAction) => { if (!sel || !doc) return; onAction(a, { docId: doc.id, page: n, label: meta?.label ?? null, text: sel.text, title: doc.title }); window.getSelection()?.removeAllRanges(); setSel(null); };
  const label = meta?.label ? `${meta.label}-бет` : `${n}-бет`;

  return (
    <div ref={root} tabIndex={-1} className={cn("flex flex-col bg-ai-raise outline-none", isFull ? "fixed inset-0 z-[75] pt-[env(safe-area-inset-top)]" : phone ? "fixed inset-x-0 top-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[65] pt-[env(safe-area-inset-top)]" : "relative h-full")} aria-label="Кітапты қарау">
      <div className="flex flex-wrap items-center gap-1 border-b border-ai-line bg-ai-panel px-2 py-1.5">
        <Icon label="Жабу" onClick={onClose}><X size={19} /></Icon>
        <div className="mr-auto min-w-0 flex-1 basis-[180px] px-1">
          <p className="truncate text-[14.5px] font-bold">{doc?.title ?? "Кітап ашылуда…"}</p>
          <p className="truncate text-[12.5px] text-ai-muted">{doc?.grade && `${doc.grade} · `}{label}{meta?.heading && ` · ${meta.heading}`}{mode === "text" && " · мәтін түрінде"}</p>
        </div>
        <div className="flex items-center gap-0.5">
          <Icon size="sm" label="Алдыңғы бет" onClick={() => go(n - 1)} disabled={n <= 1}><ChevronLeft size={18} /></Icon>
          <form onSubmit={(e) => { e.preventDefault(); go(Number(pageInput) || n); }} className="flex items-center gap-1 text-[13px] text-ai-muted">
            <label className="sr-only" htmlFor="ai-page">PDF беті</label>
            <input id="ai-page" inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, "").slice(0, 4))} onBlur={() => go(Number(pageInput) || n)} className="h-8 w-12 pointer-coarse:h-11 rounded-[10px] border border-ai-line bg-ai-panel text-center text-[14px] font-bold text-ai-ink tabular-nums outline-none focus:border-ai-accent" />
            <span className="tabular-nums">/ {total || "…"}</span>
          </form>
          <Icon size="sm" label="Келесі бет" onClick={() => go(n + 1)} disabled={!!total && n >= total}><ChevronRight size={18} /></Icon>
        </div>
        {mode === "pdf" && (
          <div className="flex items-center">
            <Icon size="sm" label="Кішірейту" disabled={zoom <= ZOOM.min} onClick={() => setZoom(zoomOut)}><Minus size={17} /></Icon>
            <span className="w-11 text-center text-[12.5px] font-bold tabular-nums text-ai-muted" aria-live="polite">{Math.round(zoom * 100)}%</span>
            <Icon size="sm" label="Үлкейту" disabled={zoom >= ZOOM.max} onClick={() => setZoom(zoomIn)}><Plus size={17} /></Icon>
            <Icon size="sm" label="Еніне сыйдыру" on={zoom === 1} onClick={() => setZoom(1)}><MoveHorizontal size={17} /></Icon>
            <Icon size="sm" label="90° бұру" on={turn !== 0} onClick={() => setTurn(nextTurn)}><RotateCw size={17} /></Icon>
          </div>
        )}
        <Icon size="sm" label="Кітап ішінен іздеу" on={find.open} onClick={() => setFind((f) => ({ ...f, open: !f.open }))}><Search size={17} /></Icon>
        <Icon size="sm" label={marks.includes(n) ? "Бетбелгіні алу" : "Бетбелгі қою"} on={marks.includes(n)} onClick={toggleMark}>{marks.includes(n) ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}</Icon>
        {marks.length > 0 && <button type="button" onClick={() => setShowMarks((x) => !x)} aria-expanded={showMarks} className="h-8 rounded-full px-2.5 text-[12.5px] font-bold text-ai-muted hover:bg-ai-hover">Бетбелгі: {marks.length}</button>}
        <Icon size="sm" label="Көшіру (белгіленген мәтінді не бетті)" onClick={copyPage}><Copy size={17} /></Icon>
        <Icon size="sm" label={isFull ? "Толық экраннан шығу" : "Толық экран"} onClick={toggleFull}>{isFull ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</Icon>
      </div>
      {find.open && (
        <div className="border-b border-ai-line bg-ai-panel p-2">
          <form onSubmit={(e) => { e.preventDefault(); void search(); }} className="flex gap-2"><label className="sr-only" htmlFor="ai-find">Кітап ішінен іздеу</label><input id="ai-find" autoFocus value={find.q} onChange={(e) => setFind((f) => ({ ...f, q: e.target.value }))} placeholder="Сөз не есім…" className={cn(inputCls, "h-9")} /><button type="submit" className="h-9 rounded-full bg-ai-accent px-4 text-[14px] font-bold text-ai-on-accent">{find.busy ? <Spinner /> : "Іздеу"}</button></form>
          {find.hits && <ul className="mt-2 max-h-[220px] space-y-1 overflow-y-auto">{find.hits.length === 0 && <li className="px-2 py-1.5 text-[13.5px] text-ai-muted">Табылмады.</li>}{find.hits.map((h) => <li key={h.n}><button type="button" onClick={() => { setN(h.n); setPageInput(String(h.n)); setQuote(find.q); }} className="w-full rounded-[12px] px-2.5 py-1.5 text-left text-[13.5px] hover:bg-ai-raise"><b>{h.label ? `${h.label}-бет` : `${h.n}-бет`}</b> <span className="text-ai-muted">{h.snippet}</span></button></li>)}</ul>}
        </div>
      )}
      {showMarks && marks.length > 0 && <div className="flex flex-wrap gap-1.5 border-b border-ai-line bg-ai-panel p-2">{marks.map((p) => <button key={p} type="button" onClick={() => go(p)} className={cn("h-8 rounded-full px-3 text-[13px] font-bold", p === n ? "bg-ai-accent-soft text-ai-accent-ink" : "bg-ai-raise hover:bg-ai-hover")}>{metas.find((m) => m.n === p)?.label ?? p}-бет</button>)}</div>}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto p-3 [scrollbar-gutter:stable]">
        {err && <p role="alert" className="m-4 rounded-[14px] bg-ai-bad-soft p-3 text-[14px] text-ai-bad">{err}</p>}
        {mode === "loading" && !err && <div className="grid h-full place-items-center text-ai-muted"><Spinner className="size-6 text-ai-accent" /></div>}
        {mode === "pdf" && (
          <div className="relative mx-auto w-fit bg-white shadow-[0_8px_30px_-12px_rgb(10_8_30/0.4)]">
            <canvas ref={canvas} className="block" />
            <div ref={layer} className="ai-text-layer" />
            {drawing && <div className="absolute inset-0 grid place-items-center bg-white/40"><Spinner className="size-6 text-ai-accent" /></div>}
          </div>
        )}
        {mode === "text" && (
          <article className="mx-auto max-w-[680px] rounded-[18px] bg-ai-panel p-5 text-[16px] leading-[1.75] whitespace-pre-wrap shadow-[0_8px_30px_-16px_rgb(10_8_30/0.35)]">
            {meta?.heading && <h3 className="mb-3 font-display text-[19px] font-black">{meta.heading}</h3>}
            {text === null ? <Spinner className="text-ai-accent" /> : text ? <Marked text={text} quote={quote} /> : <span className="text-ai-muted">Бұл бетте мәтін жоқ.</span>}
            <p className="mt-4 border-t border-ai-line pt-3 text-[12.5px] text-ai-muted">PDF файлы серверде сақталмаған, сондықтан бет мәтін түрінде көрсетілді.</p>
          </article>
        )}
      </div>
      {sel && (
        <div role="menu" aria-label="Белгіленген мәтін" className="absolute z-20 flex -translate-x-1/2 -translate-y-[calc(100%+8px)] flex-wrap items-center gap-0.5 rounded-[16px] border border-ai-line bg-ai-panel p-1 shadow-[0_14px_40px_-12px_rgb(10_8_30/0.45)]" style={{ left: sel.x, top: sel.y }} onMouseDown={(e) => e.preventDefault()}>
          {ACTIONS.filter((a) => !allow || allow.includes(a.id)).map((a) => <button key={a.id} type="button" role="menuitem" onClick={() => act(a.id)} className="inline-flex h-9 items-center gap-1.5 rounded-[12px] px-2.5 text-[13.5px] font-bold whitespace-nowrap text-ai-ink hover:bg-ai-raise"><a.icon size={15} className="text-ai-accent-ink" />{a.label}</button>)}
        </div>
      )}
    </div>
  );
}
