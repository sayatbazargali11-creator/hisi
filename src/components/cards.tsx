"use client";
import type { GameMode } from "@/content/types";
import { Link } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { ModeIcon, TONE, modeLook } from "./look";

/** Ойынның түсті плиткасы. Әр режимнің өз түсі бар. */
export function GameCard({ m, wide, className }: { m: GameMode; wide?: boolean; className?: string }) {
  return (
    <Link href={`/play/${m.id}`} className={cn("rise group flex min-h-[172px] flex-col justify-between rounded-hero p-6 sm:min-h-[248px] sm:p-7", TONE[modeLook(m.id).tone], wide && "lg:min-h-0 lg:flex-row lg:items-center", className)}>
      <span><span className="face block text-[28px] leading-[1.06]">{m.title}</span><span className="mt-2.5 block max-w-[22em] text-[17px] leading-[1.4]">{m.text}</span></span>
      <span className={cn("mt-4 flex items-end justify-between gap-4", wide && "lg:mt-0 lg:items-center lg:gap-8")}><span className="text-[15.5px] leading-tight font-bold">{m.skill}</span><ModeIcon id={m.id} className="size-[72px] transition-transform duration-250 ease-out-soft group-hover:scale-108 sm:size-[92px]" /></span>
    </Link>
  );
}
