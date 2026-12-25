"use client";
/**
 * Басуға болатын карта: үлкейту, жылжыту, нүкте қою. Әкімші нүктені осы жерден көрсетеді, оқушы «Картадан тап» ойынында осыған басады.
 * Масштаб SVG viewBox арқылы өзгереді, сондықтан сызықтар үлкейткенде де анық.
 */
import { Minus, Plus, RotateCcw } from "lucide-react";
import { type CSSProperties, type PointerEvent as Pe, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { LAND, MAP_H, MAP_W, RIVERS, WATER, project, unproject } from "@/content/geo";
import { cn } from "@/lib/utils";

interface View { k: number; x: number; y: number }
const HOME: View = { k: 1, x: 0, y: 0 };
const MAX_K = 8;
const fit = (v: View): View => {
  const k = Math.min(MAX_K, Math.max(1, v.k));
  return { k, x: Math.min(MAP_W - MAP_W / k, Math.max(0, v.x)), y: Math.min(MAP_H - MAP_H / k, Math.max(0, v.y)) };
};

export interface MapTools {
  k: number;
  /** Координаттың экрандағы орны (left, top). Көрінбейтін жерде болса null. */
  at: (lon: number, lat: number) => CSSProperties | null;
  /** Экран нүктесінің координаты */
  from: (clientX: number, clientY: number) => { lon: number; lat: number };
}

/** Берілген радиустағы шеңбер: SVG жолы (карта бірлігімен). */
export function circlePath(lon: number, lat: number, km: number) {
  const dy = km / 111.2, dx = dy / Math.cos((lat * Math.PI) / 180);
  return `M${Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return project(lon + dx * Math.sin(a), lat + dy * Math.cos(a)).map((n) => n.toFixed(1)).join(","); }).join("L")}Z`;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function ZoomMap({ onTap, svg, children, className, label, focus }: {
  onTap?: (p: { lon: number; lat: number }) => void;
  svg?: (k: number) => ReactNode;
  children?: (t: MapTools) => ReactNode;
  className?: string;
  label: string;
  /** Өзгергенде карта осы нүктеге жақындайды */
  focus?: { lon: number; lat: number; key: number } | null;
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [v, setV] = useState<View>(HOME);
  const [seen, setSeen] = useState(focus?.key);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number; v: View; moved: boolean; pinch: number } | null>(null);

  if (focus && focus.key !== seen) {
    const [x, y] = project(focus.lon, focus.lat), k = Math.max(v.k, 3);
    setSeen(focus.key);
    setV(fit({ k, x: x - MAP_W / k / 2, y: y - MAP_H / k / 2 }));
  }

  const frac = (cx: number, cy: number) => { const r = box!.getBoundingClientRect(); return [(cx - r.left) / r.width, (cy - r.top) / r.height] as const; };
  const zoom = useCallback((by: number, fx = 0.5, fy = 0.5) => setV((o) => {
    const k = Math.min(MAX_K, Math.max(1, o.k * by));
    return fit({ k, x: o.x + fx * (MAP_W / o.k - MAP_W / k), y: o.y + fy * (MAP_H / o.k - MAP_H / k) });
  }), []);

  // Ctrl + дөңгелек: бетті айналдыруға кедергі болмауы үшін жай дөңгелек картаны үлкейтпейді
  useEffect(() => {
    if (!box) return;
    const f = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.25 : 0.8, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    box.addEventListener("wheel", f, { passive: false });
    return () => box.removeEventListener("wheel", f);
  }, [zoom, box]);

  const tools: MapTools = {
    k: v.k,
    at: (lon, lat) => {
      const [x, y] = project(lon, lat), l = ((x - v.x) * v.k) / MAP_W, t = ((y - v.y) * v.k) / MAP_H;
      return l < -0.02 || l > 1.02 || t < -0.02 || t > 1.02 ? null : { left: `${l * 100}%`, top: `${t * 100}%` };
    },
    from: (cx, cy) => {
      const [fx, fy] = frac(cx, cy);
      const [lon, lat] = unproject(v.x + (Math.min(1, Math.max(0, fx)) * MAP_W) / v.k, v.y + (Math.min(1, Math.max(0, fy)) * MAP_H) / v.k);
      return { lon: round(lon), lat: round(lat) };
    },
  };

  const spread = () => { const [a, b] = [...fingers.current.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const down = (e: Pe<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,[data-pin]")) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start.current = { x: e.clientX, y: e.clientY, v, moved: fingers.current.size > 1, pinch: spread() };
  };
  const move = (e: Pe<HTMLDivElement>) => {
    const s = start.current;
    if (!s || !fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = e.currentTarget.getBoundingClientRect();
    if (fingers.current.size > 1 && s.pinch > 0) {
      const k = Math.min(MAX_K, Math.max(1, (s.v.k * spread()) / s.pinch)), [fx, fy] = frac(s.x, s.y);
      setV(fit({ k, x: s.v.x + fx * (MAP_W / s.v.k - MAP_W / k), y: s.v.y + fy * (MAP_H / s.v.k - MAP_H / k) }));
      return;
    }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < 7) return;
    if (!s.moved) { s.moved = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* саусақ көтеріліп кеткен */ } }
    if (s.v.k > 1) setV(fit({ k: s.v.k, x: s.v.x - ((dx / r.width) * MAP_W) / s.v.k, y: s.v.y - ((dy / r.height) * MAP_H) / s.v.k }));
  };
  const up = (e: Pe<HTMLDivElement>, tap: boolean) => {
    const s = start.current;
    if (!fingers.current.delete(e.pointerId)) return;
    if (fingers.current.size === 0) start.current = null;
    if (tap && s && !s.moved && fingers.current.size === 0) onTap?.(tools.from(e.clientX, e.clientY));
  };

  const w = MAP_W / v.k, h = MAP_H / v.k, line = 1.6 / Math.sqrt(v.k);
  return (
    <div className={cn("relative", className)}>
    <div ref={setBox} role="group" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e, true)} onPointerCancel={(e) => up(e, false)}
      className={cn("paper relative w-full overflow-hidden rounded-card bg-[#dfd8f7] select-none", onTap && "cursor-crosshair")}
      style={{ aspectRatio: `${MAP_W} / ${MAP_H}`, touchAction: v.k > 1 ? "none" : "pan-y" }}>
      <svg viewBox={`${v.x} ${v.y} ${w} ${h}`} className="absolute inset-0 size-full" aria-hidden>
        <path d={LAND} fill="#fff" stroke="#b9abec" strokeWidth={line} />
        <path d={WATER} fill="#b5e6e8" stroke="#7fd0d3" strokeWidth={line * 0.6} />
        <path d={RIVERS} fill="none" stroke="#93d7da" strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
        {svg?.(v.k)}
      </svg>
      {children?.(tools)}
    </div>
      {/* Телефонда карта кіші: батырмалар нүктелерді жаппас үшін астында тұрады */}
      <div className="absolute right-2.5 bottom-2.5 z-30 flex gap-1.5 max-sm:static max-sm:mt-2.5 max-sm:justify-end">
        {v.k > 1 && <button type="button" onClick={() => setV(HOME)} aria-label="Картаны толық көрсету" className="grid size-10 place-items-center rounded-full bg-white text-ink shadow-[0_3px_10px_rgb(20_16_58/0.25)] hover:bg-soft"><RotateCcw size={18} strokeWidth={2.5} /></button>}
        <button type="button" onClick={() => zoom(1 / 1.7)} disabled={v.k <= 1} aria-label="Картаны кішірейту" className="grid size-10 place-items-center rounded-full bg-white text-ink shadow-[0_3px_10px_rgb(20_16_58/0.25)] enabled:hover:bg-soft disabled:text-ink/35"><Minus size={19} strokeWidth={2.8} /></button>
        <button type="button" onClick={() => zoom(1.7)} disabled={v.k >= MAX_K} aria-label="Картаны үлкейту" className="grid size-10 place-items-center rounded-full bg-white text-ink shadow-[0_3px_10px_rgb(20_16_58/0.25)] enabled:hover:bg-soft disabled:text-ink/35"><Plus size={19} strokeWidth={2.8} /></button>
      </div>
    </div>
  );
}

/** Картадағы сүйреуге болатын белгі: ұшы координаттың дәл үстінде тұрады. */
export function DragPin({ style, tools, onMove, onClick, className, children, label, active }: {
  style: CSSProperties | null;
  tools: MapTools;
  onMove?: (p: { lon: number; lat: number }) => void;
  onClick?: () => void;
  className?: string;
  children?: ReactNode;
  label: string;
  active?: boolean;
}) {
  const grab = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  if (!style) return null;
  return (
    <div data-pin role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} aria-label={label} aria-pressed={onClick ? !!active : undefined}
      onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
      onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); grab.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        const g = grab.current;
        if (!g || !onMove) return;
        if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
        g.moved = true;
        onMove(tools.from(e.clientX, e.clientY));
      }}
      onPointerUp={() => { const g = grab.current; grab.current = null; if (g && !g.moved) onClick?.(); }}
      onPointerCancel={() => { grab.current = null; }}
      style={{ ...style, touchAction: "none" }} className={cn("absolute z-20 -translate-x-1/2 -translate-y-full", onMove ? "cursor-grab active:cursor-grabbing" : onClick && "cursor-pointer", className)}>
      {children}
    </div>
  );
}

/** Тамшы пішінді белгі */
export function PinShape({ color, children, className }: { color: string; children?: ReactNode; className?: string }) {
  return (
    <span className={cn("relative block h-[46px] w-[36px]", className)}>
      <svg viewBox="0 0 36 46" className="absolute inset-0 size-full drop-shadow-[0_4px_5px_rgb(20_16_58/0.35)]" aria-hidden><path d="M18 45C11 34 2 27 2 17a16 16 0 0 1 32 0c0 10-9 17-16 28Z" fill={color} stroke="#fff" strokeWidth="2.6" /></svg>
      <span className="absolute inset-x-0 top-[5px] grid h-6 place-items-center text-[14px] leading-none font-black text-white">{children}</span>
    </span>
  );
}
