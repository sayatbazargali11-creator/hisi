"use client";
/**
 * Лендингтегі «билет»: курсты Telegram-да сатып алатын батырма. Басқа батырмаларға ұқсамайды: тесіктері бар қағаз билет, үстіне барса, түбіртегі жыртылады.
 * Бағасы мен мерзімі серверден келеді (server/course, buyOf), сондықтан боттағы бағамен әрқашан бірдей. Сату тоқтап тұрса, билет те шықпайды.
 */
import { Send } from "lucide-react";
import type { Buy } from "@/lib/course";
import { cn, fmtNum } from "@/lib/utils";

export function BuyTicket({ buy, className }: { buy: Buy; className?: string }) {
  return (
    <a href={buy.href} target="_blank" rel="noopener noreferrer" className={cn("bilet", className)}>
      <span className="bilet-main">
        <span className="text-[14px] leading-tight font-bold sm:text-[15px]">HISTORICA курсына билет</span>
        <span className="face mt-1 text-[clamp(26px,8.4vw,33px)] leading-none sm:text-[38px]">Курсты алу</span>
        {buy.until && <span className="mt-2 text-[14px] leading-tight font-medium text-balance">{buy.until} ашық</span>}
      </span>
      <span className="bilet-stub">
        <span className="bilet-plane"><Send size={22} strokeWidth={2.4} aria-hidden /></span>
        {buy.price !== null && <span className="face tabular text-[23px] leading-none whitespace-nowrap">{fmtNum(buy.price)} ₸</span>}
        <span className="text-[13.5px] leading-none font-bold sm:text-[14px]">Telegram-да</span>
      </span>
    </a>
  );
}
