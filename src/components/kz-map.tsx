"use client";
import { useId, useMemo } from "react";
import { LAND, MAP_H, MAP_W, WATER, project } from "@/content/geo";
import { CITIES } from "@/lib/duel";
import { cn } from "@/lib/utils";

/**
 * Іздеу кезіндегі безендіру картасы: облыс орталықтары жыпылықтайды, олардың арасында сызықтар жүгіреді, бет бойымен сканер өтеді.
 * Бұл — тек сурет. Ойыншылардың орны мұнда ешқашан көрсетілмейді.
 */
export function KzMap({ className, found }: { className?: string; found?: boolean }) {
  const u = useId().replace(/:/g, "");
  const pts = useMemo(() => CITIES.map(([name, lon, lat]) => ({ name, xy: project(lon, lat) })), []);
  const links = useMemo(() => {
    const pairs: [number, number][] = [[0, 1], [0, 2], [3, 5], [7, 0], [12, 13], [9, 10], [4, 14], [16, 17], [6, 3], [11, 18], [19, 8], [15, 2]];
    return pairs.map(([a, b], i) => {
      const [x1, y1] = pts[a].xy, [x2, y2] = pts[b].xy;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.22;
      return { d: `M${x1},${y1} Q${mx},${my} ${x2},${y2}`, len: Math.round(Math.hypot(x2 - x1, y2 - y1) * 1.15), delay: (i * 0.4) % 4.8 };
    });
  }, [pts]);
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className={cn("block h-auto w-full", className)} aria-hidden>
      <defs>
        <clipPath id={`land${u}`}><path d={LAND} /></clipPath>
        <linearGradient id={`scan${u}`} x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#ffcb0f" stopOpacity="0.55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <pattern id={`dots${u}`} width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1.6" fill="#fff" opacity="0.28" /></pattern>
      </defs>
      <path d={LAND} fill="rgb(255 255 255 / 0.1)" stroke="rgb(255 255 255 / 0.55)" strokeWidth="2" strokeLinejoin="round" />
      <path d={LAND} fill={`url(#dots${u})`} />
      <path d={WATER} fill="rgb(20 16 58 / 0.35)" />
      <g clipPath={`url(#land${u})`}>
        <rect className="map-scan" x="-260" y="0" width="260" height={MAP_H} fill={`url(#scan${u})`} style={{ transformBox: "view-box" }} />
      </g>
      {links.map((l, i) => <path key={i} d={l.d} className="link-draw" fill="none" stroke="#ffcb0f" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={l.len} strokeDashoffset={found ? 0 : l.len} style={{ ["--len" as string]: l.len, animationDelay: `${l.delay}s` }} opacity={found ? 0.9 : undefined} />)}
      {pts.map((p, i) => (
        <g key={p.name}>
          <circle cx={p.xy[0]} cy={p.xy[1]} r="7" fill="#ffcb0f" className="city-pulse" style={{ animationDelay: `${(i * 0.37) % 2.6}s` }} />
          <circle cx={p.xy[0]} cy={p.xy[1]} r={i < 3 ? 6.5 : 4.5} fill="#fff" stroke="#ffcb0f" strokeWidth="2" />
        </g>
      ))}
    </svg>
  );
}
