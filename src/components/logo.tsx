"use client";
import { asset } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** «-HiSi-» логотипі: бұрынғы сөзбелгінің өз әріптерінен құралған вектор. Пропорциясы, түсі және пішіні өзгертілмейді. PDF пен 3D дүкенге дәл осы суреттің hisi.png, hisi.webp көшірмелері керек. */
export function Logo({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset("/brand/hisi.svg")} width={349} height={185} alt="HiSi" className={cn("h-auto w-[82px]", className)} draggable={false} />;
}

export function Mark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset("/brand/mark-192.png")} width={192} height={192} alt="HiSi" className={cn("size-9", className)} draggable={false} />;
}
