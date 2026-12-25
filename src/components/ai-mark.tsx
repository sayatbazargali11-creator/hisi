import { cn } from "@/lib/utils";

/**
 * HiSi AI белгісі («Hi-қалқан»): күлгін дөңгелектегі HiSi қалқаны, ішінде «Hi», i әрпінің нүктесі — алтын ұшқын.
 * Негізгі HiSi белгісімен (қызғылт сары дөңгелек, қалқан, H) бір отбасы. Пішіні мен түсі өзгертілмейді.
 * title берілсе — суреттің атауы (role="img"), берілмесе — сәндік белгі.
 */
export function AiMark({ size = 32, className, title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" className={cn("shrink-0", className)} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <circle cx="48" cy="48" r="48" fill="#5a22d8" />
      <path d="M22 30Q48 18 74 30L74 58Q74 61 71.5 63L51 78Q48 80.2 45 78L24.5 63Q22 61 22 58Z" fill="#fff" />
      <g fill="#5a22d8">
        <rect x="30.5" y="36" width="6.5" height="23" rx="1.4" />
        <rect x="45" y="36" width="6.5" height="23" rx="1.4" />
        <rect x="30.5" y="45" width="21" height="5" />
        <rect x="57.5" y="45" width="6.5" height="14" rx="1.4" />
      </g>
      <path d="M60.75 32.5C61.4 36.2 62.6 37.4 66.3 38C62.6 38.6 61.4 39.8 60.75 43.5C60.1 39.8 58.9 38.6 55.2 38C58.9 37.4 60.1 36.2 60.75 32.5Z" fill="#f2b800" />
    </svg>
  );
}
