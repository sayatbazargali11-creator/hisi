"use client";
import { useId } from "react";
import { LEAGUES, type LeagueId, leagueOf } from "@/lib/duel";
import { cn } from "@/lib/utils";

/** Лиганың түсі: жарық, негізгі, қою. */
export const LEAGUE_HUE: Record<LeagueId, [string, string, string]> = {
  bronze: ["#f2b98a", "#b86a33", "#6e3a14"],
  silver: ["#f4f6fb", "#a9b2c4", "#5e6679"],
  gold: ["#ffe78f", "#f2b800", "#9a6a00"],
  platinum: ["#dcfbf8", "#44c7c3", "#146f6c"],
  diamond: ["#dbe8ff", "#4f86ff", "#2335b8"],
  legend: ["#efe6ff", "#7b3cf0", "#33107f"],
};

/** Әр лиганың өз эмблемасы: медаль, қалқан, лавр, алтыбұрыш, алмас, қанатты тәж. */
export function LeagueBadge({ id, size = 56, className, label = true }: { id: LeagueId; size?: number; className?: string; label?: boolean }) {
  const u = useId().replace(/:/g, "");
  const [hi, mid, lo] = LEAGUE_HUE[id];
  const name = LEAGUES.find((l) => l.id === id)!.name;
  const fill = `url(#g${u})`;
  const star = "M32 19l3.6 7.4 8.1 1.2-5.9 5.7 1.4 8.1L32 37.6l-7.2 3.8 1.4-8.1-5.9-5.7 8.1-1.2z";
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={cn("shrink-0", className)} role={label ? "img" : undefined} aria-label={label ? `${name} лигасы` : undefined} aria-hidden={label ? undefined : true}>
      <defs>
        <linearGradient id={`g${u}`} x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor={hi} /><stop offset="0.55" stopColor={mid} /><stop offset="1" stopColor={lo} /></linearGradient>
        <linearGradient id={`s${u}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.85" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      {id === "bronze" && <>
        <path d="M22 4h8l2 10-6 2zM42 4h-8l-2 10 6 2z" fill={lo} />
        <circle cx="32" cy="38" r="22" fill={fill} stroke={lo} strokeWidth="2" />
        <circle cx="32" cy="38" r="16" fill="none" stroke={hi} strokeOpacity="0.7" strokeWidth="1.6" strokeDasharray="2.5 3" />
        <path d={star} transform="translate(0 7) scale(1)" fill={hi} stroke={lo} strokeWidth="1.2" />
      </>}
      {id === "silver" && <>
        <path d="M32 3l24 8v19c0 15-10.5 25.5-24 31C18.5 55.5 8 45 8 30V11z" fill={fill} stroke={lo} strokeWidth="2" />
        <path d="M32 9l18 6v15c0 11.5-7.7 19.8-18 24.4C21.7 49.8 14 41.5 14 30V15z" fill="none" stroke={hi} strokeWidth="1.6" />
        <path d={star} transform="translate(0 2)" fill="#fff" stroke={lo} strokeWidth="1.2" />
      </>}
      {id === "gold" && <>
        <path d="M10 30c-2 10 3 20 12 25M54 30c2 10-3 20-12 25" fill="none" stroke={mid} strokeWidth="2.4" strokeLinecap="round" />
        {[0, 1, 2, 3].map((i) => <g key={i}><ellipse cx={11 + i * 0.6} cy={34 + i * 5.5} rx="3.2" ry="1.7" transform={`rotate(-40 ${11 + i * 0.6} ${34 + i * 5.5})`} fill={mid} /><ellipse cx={53 - i * 0.6} cy={34 + i * 5.5} rx="3.2" ry="1.7" transform={`rotate(40 ${53 - i * 0.6} ${34 + i * 5.5})`} fill={mid} /></g>)}
        <path d="M32 4l20 7v17c0 13-9 22-20 27-11-5-20-14-20-27V11z" fill={fill} stroke={lo} strokeWidth="2" />
        <path d="M32 4l20 7v6c-6-2-13-3-20-3s-14 1-20 3v-6z" fill={`url(#s${u})`} opacity="0.6" />
        <path d={star} transform="translate(0 1)" fill="#fff8d9" stroke={lo} strokeWidth="1.2" />
      </>}
      {id === "platinum" && <>
        <path d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill={fill} stroke={lo} strokeWidth="2" />
        <path d="M32 10l19 11v22L32 54 13 43V21z" fill="none" stroke={hi} strokeWidth="1.6" />
        {/* Қошқар мүйіз өрнегі */}
        <path d="M32 44c0-7-9-8-9-15 0-4 3-6 6-6 2.5 0 4 2 3 4M32 44c0-7 9-8 9-15 0-4-3-6-6-6-2.5 0-4 2-3 4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      </>}
      {id === "diamond" && <>
        <path d="M14 8h36l10 14-28 38L4 22z" fill={fill} stroke={lo} strokeWidth="2" strokeLinejoin="round" />
        <path d="M4 22h56M14 8l8 14 10-14 10 14 8-14M22 22l10 38 10-38" fill="none" stroke={hi} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M14 8h18L22 22H4z" fill="#fff" opacity="0.35" />
      </>}
      {id === "legend" && <>
        <path d="M8 26c-5 3-6 10-3 15 2-4 5-5 8-5-3 3-3 8 0 11 1-3 3-5 5-5M56 26c5 3 6 10 3 15-2-4-5-5-8-5 3 3 3 8 0 11-1-3-3-5-5-5" fill={hi} stroke={mid} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M32 12l18 6v14c0 12-8 20-18 25-10-5-18-13-18-25V18z" fill={fill} stroke={lo} strokeWidth="2" />
        <path d="M20 13l4-9 4 6 4-8 4 8 4-6 4 9z" fill="#ffd23f" stroke="#9a6a00" strokeWidth="1.3" strokeLinejoin="round" />
        <path d={star} transform="translate(0 8) scale(1)" fill="#ffd23f" stroke="#9a6a00" strokeWidth="1.2" />
      </>}
    </svg>
  );
}

/** «Алтын лигасы 1 640 / 2 000 RP» және келесі лигаға қалғаны. */
export function LeagueProgress({ rp, className, dark }: { rp: number; className?: string; dark?: boolean }) {
  const l = leagueOf(rp);
  return (
    <div className={cn("flex items-center gap-4", className)}>
      <LeagueBadge id={l.id} size={64} />
      <div className="min-w-0 flex-1">
        <p className="tabular flex flex-wrap justify-between gap-x-3 font-bold"><span>{l.name} лигасы</span><span>{rp.toLocaleString("ru-RU")}{l.next ? ` / ${l.next.from.toLocaleString("ru-RU")}` : ""} RP</span></p>
        <div className={cn("mt-2 h-2.5 overflow-hidden rounded-full", dark ? "bg-white/25" : "bg-(--track)")}><div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${l.pct}%`, background: `linear-gradient(90deg, ${LEAGUE_HUE[l.id][1]}, ${LEAGUE_HUE[l.id][2]})` }} /></div>
        <p className={cn("mt-1.5 text-[14.5px]", dark ? "text-white/85" : "text-muted")}>{l.next ? `${l.next.name} лигасына дейін ${l.left.toLocaleString("ru-RU")} ұпай қалды` : "Ең жоғары лига"}</p>
      </div>
    </div>
  );
}

/** Алтын кубок */
export function Cup({ className, tone = "gold" }: { className?: string; tone?: "gold" | "silver" | "bronze" }) {
  const u = useId().replace(/:/g, "");
  const [hi, mid, lo] = tone === "gold" ? LEAGUE_HUE.gold : tone === "silver" ? LEAGUE_HUE.silver : LEAGUE_HUE.bronze;
  return (
    <svg viewBox="0 0 64 72" className={className} aria-hidden>
      <defs><linearGradient id={`c${u}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={hi} /><stop offset="0.5" stopColor={mid} /><stop offset="1" stopColor={lo} /></linearGradient></defs>
      <path d="M14 10H4c0 13 6 20 14 21M50 10h10c0 13-6 20-14 21" fill="none" stroke={mid} strokeWidth="4" strokeLinecap="round" />
      <path d="M12 4h40v14c0 13-9 22-20 22S12 31 12 18z" fill={`url(#c${u})`} stroke={lo} strokeWidth="1.6" />
      <path d="M18 8h8v12c0 6 2 10 6 13-8-1-14-7-14-14z" fill="#fff" opacity="0.45" />
      <path d="M28 40h8v9h-8z" fill={mid} />
      <path d="M18 56c0-4 5-7 14-7s14 3 14 7v4H18z" fill={`url(#c${u})`} stroke={lo} strokeWidth="1.6" />
      <rect x="14" y="60" width="36" height="8" rx="3" fill={lo} />
      <path d="M32 11l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" fill="#fff" opacity="0.9" />
    </svg>
  );
}
