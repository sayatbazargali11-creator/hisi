"use client";
/** Видео астындағы бонус: PDF сайттың ішінде беттеп ашылады (телефон мен қолданбада да) және жүктеледі, PPTX презентация тек құрылғыға жүктеледі. */
import { Download, FileText, Lock, Maximize2, Minimize2, Minus, MoveHorizontal, Plus, Presentation, RotateCw } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import { type Turn, ZOOM, nextTurn, zoomIn, zoomOut } from "@/lib/ai/fit";
import type { PDFDocumentProxy } from "@/lib/ai/pdf";
import { cn } from "@/lib/utils";
import { fmtSize } from "@/lib/video-client";
import type { Bonus } from "@/lib/videos";
import { SPRING } from "./bits";

/** Бір бет: экранға жақындағанда ғана сызылады, алыстаса жады босайды. ratio — бірінші беттің биіктігі / ені (алдын ала орын ұстау үшін). */
function Page({ pdf, n, room, zoom, turn, ratio, root }: { pdf: PDFDocumentProxy; n: number; room: number; zoom: number; turn: Turn; ratio: number; root: Element | null }) {
  const width = Math.floor(room * zoom);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(n <= 2);
  const [bad, setBad] = useState(false);
  const [own, setOwn] = useState<{ turn: Turn; r: number } | null>(null);
  const r = own ? (own.turn % 180 === turn % 180 ? own.r : 1 / own.r) : turn % 180 ? 1 / ratio : ratio;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => setNear(e[e.length - 1].isIntersecting), { root, rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);
  useEffect(() => {
    if (!near) { if (canvas.current) canvas.current.width = canvas.current.height = 0; layer.current?.replaceChildren(); return; }
    if (!room) return;
    const stop = new AbortController();
    (async () => {
      const lib = await import("@/lib/ai/pdf");
      try {
        if (!canvas.current || !layer.current) return;
        const d = await lib.drawPage(pdf, n, canvas.current, layer.current, { room, zoom, turn }, stop.signal);
        if (!stop.signal.aborted) { setBad(false); setOwn({ turn, r: d.height / d.width }); }
      } catch (e) { if (!stop.signal.aborted && !lib.isCancelled(e)) setBad(true); }
    })();
    return () => stop.abort();
  }, [near, pdf, n, room, zoom, turn]);
  return (
    <div ref={box} data-page={n} role="group" aria-label={`${n}-бет`} className="relative mx-auto shrink-0 overflow-hidden rounded-[14px] bg-white shadow-[0_0_0_1px_var(--color-line),0_14px_30px_-20px_rgb(20_16_58/0.5)]" style={{ width, height: Math.floor(width * r) }}>
      <canvas ref={canvas} className="block" />
      <div ref={layer} className="ai-text-layer" />
      {bad && <p className="absolute inset-0 grid place-items-center p-6 text-center text-muted">Бұл бет ашылмады. Файлды жүктеп алып көр.</p>}
    </div>
  );
}

function Tool({ label, onClick, on, disabled, children }: { label: string; onClick: () => void; on?: boolean; disabled?: boolean; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn("grid size-11 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-35", on ? "bg-violet text-white" : "bg-white hover:bg-soft")}>{children}</button>;
}

/** Сайттың ішіндегі PDF терезесі: бонус та, «Материалдар» беті де ашады. */
export function Reader({ b }: { b: Pick<Bonus, "url" | "title" | "size"> }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [err, setErr] = useState(false);
  const [room, setRoom] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [turn, setTurn] = useState<Turn>(0);
  const [full, setFull] = useState(false);
  const [at, setAt] = useState(1);
  const [jump, setJump] = useState("1");
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Экранның жоғарғы шетіндегі бет пен оның ішіндегі орны: масштаб, бұрыш не ен өзгергенде сол жер қалады. */
  const spot = useRef({ n: 1, y: 0, x: 0.5 });
  useEffect(() => {
    let live = true;
    let opened: PDFDocumentProxy | null = null;
    (async () => {
      try {
        const lib = await import("@/lib/ai/pdf");
        opened = await lib.openUrl(b.url!);
        const v = (await opened.getPage(1)).getViewport({ scale: 1 });
        if (!live) { void opened.loadingTask.destroy(); return; }
        setRatio(v.height / v.width);
        setPdf(opened);
      } catch { if (live) setErr(true); }
    })();
    return () => { live = false; void opened?.loadingTask.destroy(); };
  }, [b.url]);
  useEffect(() => {
    if (!box) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const read = () => { const w = Math.floor(box.clientWidth - 8); setRoom((x) => (Math.abs(x - w) < 2 ? x : Math.max(0, w))); };
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(read, 80); });
    ro.observe(box);
    read();
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [box]);
  const roll = () => {
    if (!box) return;
    const top = box.getBoundingClientRect().top;
    const el = [...box.querySelectorAll<HTMLElement>("[data-page]")].find((x) => x.getBoundingClientRect().bottom > top + 24);
    if (!el) return;
    const n = Number(el.dataset.page);
    spot.current = { n, y: (top - el.getBoundingClientRect().top) / Math.max(1, el.offsetHeight), x: (box.scrollLeft + box.clientWidth / 2) / Math.max(1, box.scrollWidth) };
    if (n !== at) { setAt(n); setJump(String(n)); }
  };
  useLayoutEffect(() => {
    const el = box?.querySelector<HTMLElement>(`[data-page="${spot.current.n}"]`);
    if (!box || !el) return;
    box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top + Math.max(0, spot.current.y) * el.offsetHeight, left: spot.current.x * box.scrollWidth - box.clientWidth / 2 });
  }, [box, room, zoom, turn]);
  const go = (x: number) => {
    const n = Math.min(pdf?.numPages ?? 1, Math.max(1, x || at));
    const el = box?.querySelector<HTMLElement>(`[data-page="${n}"]`);
    if (box && el) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top });
    setJump(String(n));
  };
  useEffect(() => { const f = () => setFull(document.fullscreenElement === root.current); document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);
  const toggleFull = () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); else void root.current?.requestFullscreen().catch(() => undefined); };
  const canFull = typeof document !== "undefined" && document.fullscreenEnabled;
  return (
    <div ref={root} className={cn("flex flex-col bg-white", full ? "h-dvh p-3" : "h-[calc(92dvh-150px)]")}>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-[26px] bg-mist p-1.5">
        <form onSubmit={(e) => { e.preventDefault(); go(Number(jump)); }} className="tabular flex h-11 items-center gap-1.5 pl-2 text-[15px] font-bold text-muted">
          <label className="sr-only" htmlFor="bonus-page">Бетке өту</label>
          <input id="bonus-page" inputMode="numeric" value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, "").slice(0, 4))} onBlur={() => { if (Number(jump) !== at) go(Number(jump)); }} className="h-11 w-14 rounded-full bg-white text-center text-[16px] text-ink" />/ {pdf?.numPages ?? "…"}
        </form>
        <Tool label="Кішірейту" onClick={() => setZoom(zoomOut)} disabled={zoom <= ZOOM.min}><Minus size={19} strokeWidth={2.5} aria-hidden /></Tool>
        <span className="tabular w-12 text-center text-[14.5px] font-bold text-muted" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <Tool label="Үлкейту" onClick={() => setZoom(zoomIn)} disabled={zoom >= ZOOM.max}><Plus size={19} strokeWidth={2.5} aria-hidden /></Tool>
        <Tool label="Еніне сыйдыру" on={zoom === 1} onClick={() => setZoom(1)}><MoveHorizontal size={19} strokeWidth={2.4} aria-hidden /></Tool>
        <Tool label="90° бұру" onClick={() => setTurn(nextTurn)}><RotateCw size={18} strokeWidth={2.5} aria-hidden /></Tool>
        {canFull ? <Tool label={full ? "Толық экраннан шығу" : "Толық экран"} onClick={toggleFull}>{full ? <Minimize2 size={18} strokeWidth={2.4} aria-hidden /> : <Maximize2 size={18} strokeWidth={2.4} aria-hidden />}</Tool>
          : <a href={b.url ?? undefined} target="_blank" rel="noopener" aria-label="Толық экранда ашу" title="Толық экранда ашу" className="grid size-11 shrink-0 place-items-center rounded-full bg-white"><Maximize2 size={18} strokeWidth={2.4} aria-hidden /></a>}
        <a href={`${b.url}?save=1`} className="ml-auto inline-flex h-11 items-center gap-2 rounded-full bg-violet px-5 text-[15.5px] font-extrabold text-white transition-colors hover:bg-brand-dark"><Download size={18} strokeWidth={2.5} aria-hidden />Жүктеп алу<span className="tabular font-bold opacity-80 max-sm:hidden">{fmtSize(b.size)}</span></a>
      </div>
      {err && <Notice tone="bad">PDF ашылмады. Интернетті тексер не файлды жүктеп алып көр.</Notice>}
      <div ref={setBox} onScroll={roll} tabIndex={0} aria-label={b.title} className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto rounded-[14px] bg-white p-1 [scrollbar-gutter:stable]">
        {pdf && room > 0 ? Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} n={i + 1} room={room} zoom={zoom} turn={turn} ratio={ratio} root={box} />)
          : !err && <div className="aspect-[1/1.414] w-full animate-pulse rounded-[14px] bg-mist" role="status" aria-label="PDF ашылып жатыр" />}
      </div>
    </div>
  );
}

/** Сыйлық қорап: үстіне келгенде қақпағы көтеріледі. */
const Box = () => (
  <svg viewBox="0 0 96 96" aria-hidden className="size-[72px] shrink-0 overflow-visible sm:size-[88px]">
    <ellipse cx="48" cy="88" rx="34" ry="5" fill="#14103a" opacity="0.16" />
    <rect x="16" y="44" width="64" height="42" rx="8" fill="#5a22d8" />
    <path d="M16 52a8 8 0 0 1 8-8h48a8 8 0 0 1 8 8v4H16z" fill="#4517b3" />
    <rect x="41" y="44" width="14" height="42" fill="#fff" />
    <g className="gift-lid">
      <rect x="10" y="30" width="76" height="18" rx="7" fill="#6d35ea" />
      <rect x="41" y="30" width="14" height="18" fill="#fff" />
      <path d="M48 30c-6-16-24-20-26-10-1.500 8 14 11 26 10zM48 30c6-16 24-20 26-10 1.500 8-14 11-26 10z" fill="none" stroke="#fff" strokeWidth="6.500" strokeLinejoin="round" />
    </g>
  </svg>
);

export function BonusCard({ items, className }: { items: Bonus[]; className?: string }) {
  const [open, setOpen] = useState<Bonus | null>(null);
  if (!items.length) return null;
  const shut = items.every((b) => !b.url);
  return (
    <motion.section id="lesson-bonus" aria-labelledby="bonus-title" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className={cn("gift-card relative scroll-mt-24 rounded-[30px] bg-sun p-4 text-ink sm:p-5", className)}>
      <div className="flex items-center gap-4">
        <Box />
        <div className="min-w-0">
          <h2 id="bonus-title" className="face text-[clamp(21px,2vw,27px)] leading-tight">Бонус файлдар</h2>
          <p className="mt-1 text-[15px] leading-snug font-medium">{shut ? "Сабақты аяқтасаң, бонус ашылады." : items.some((b) => b.url && b.kind === "pdf") ? "Осы сабаққа арналған материал: аш не жүктеп ал." : "Осы сабаққа арналған материал: жүктеп ал."}</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {items.map((b) => (
          <li key={b.id}>
            <motion.div key={b.url ? "on" : "off"} initial={b.reward && b.url ? { scale: 0.92, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={SPRING} className={cn("flex items-center gap-3 rounded-[20px] p-2 pl-3", b.url ? "bg-white" : "bg-white/55")}>
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", !b.url ? "bg-white text-muted" : b.kind === "pptx" ? "bg-orange text-white" : "bg-bad text-white")}>{b.url ? (b.kind === "pptx" ? <Presentation size={20} strokeWidth={2.4} aria-hidden /> : <FileText size={20} strokeWidth={2.3} aria-hidden />) : <Lock size={18} strokeWidth={2.5} aria-label="жабық" />}</span>
              <span className="min-w-0 flex-1 py-1"><b className="block text-[16px] leading-snug">{b.title}</b><span className="tabular block text-[13.5px] font-semibold text-muted">{b.kind.toUpperCase()} · {fmtSize(b.size)}{b.url ? "" : " · сабақтан кейін ашылады"}</span></span>
              {b.url && b.kind === "pptx" && <a href={`${b.url}?save=1`} aria-label={`«${b.title}» презентациясын жүктеу`} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-[15px] font-extrabold text-white transition-transform hover:scale-[1.04] active:scale-95"><Download size={17} strokeWidth={2.6} aria-hidden />Жүктеу</a>}
              {b.url && b.kind === "pdf" && (
                <span className="flex shrink-0 items-center gap-1.5">
                  <button type="button" onClick={() => setOpen(b)} aria-label={`«${b.title}» ашу`} className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-4 text-[15px] font-extrabold text-white transition-transform hover:scale-[1.04] active:scale-95"><Maximize2 size={16} strokeWidth={2.6} aria-hidden />Ашу</button>
                  <a href={`${b.url}?save=1`} aria-label={`«${b.title}» жүктеп алу`} className="grid size-11 place-items-center rounded-full bg-mist transition-colors hover:bg-soft"><Download size={19} strokeWidth={2.4} /></a>
                </span>
              )}
            </motion.div>
          </li>
        ))}
      </ul>
      <Dialog wide open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open?.title ?? "Бонус"}>{open && <Reader key={open.id} b={open} />}</Dialog>
    </motion.section>
  );
}
