"use client";
import { BellRing } from "lucide-react";
import { useEffect } from "react";
import { REMIND_HOURS, toApp, useReminder } from "@/lib/app-bridge";
import { dateKey } from "@/lib/engine";
import { useContent, useNow, useProfile } from "@/lib/store";
import { useLinks, useOpen } from "@/lib/use-sections";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Select, Switch } from "./ui/form";

/**
 * Қолданбаға бүгінгі Күн тапсырмасының күйін айтып отырады: орындалған күні еске салу келмейді.
 * Күн тапсырмасы («Басқа ойындар» бөлімі) жабық болса не оқушының рұқсаты болмаса да еске салынбайды. Браузерде ештеңе істемейді.
 */
export function AppDaily() {
  const p = useProfile();
  const now = useNow();
  const c = useContent();
  const day = dateKey(now);
  const open = useOpen();
  const { sections } = useLinks();
  const done = !open || !sections.games || p.daily[day] !== undefined;
  const xp = c.settings.xpDaily;
  useEffect(() => { toApp({ t: "daily", day, done, xp }); }, [day, done, xp]);
  return null;
}

/** «Еске салғыш»: Күн тапсырмасы орындалмаса, таңдаған уақытта телефонға хабарлама. Тек қолданбада көрінеді. */
export function ReminderRow({ className }: { className?: string }) {
  const { app, state, set, settings } = useReminder();
  if (!app) return null;
  const on = !!state?.on;
  const denied = on && state?.perm === "denied";
  return (
    <div className={cn("rounded-card bg-mist p-5", className)}>
      {/* Тар телефонда да мәтін бір сөзден бөлінбесін: түсініктеме толық енімен төменде */}
      <div className="flex items-center gap-3.5">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-violet"><BellRing size={22} strokeWidth={2.4} /></span>
        <p className="min-w-0 flex-1 text-[17px] leading-tight font-bold">Еске салғыш</p>
        <Switch checked={on} disabled={!state} onChange={(v) => set(v)} label="Күн тапсырмасы туралы еске салу" />
      </div>
      <p className="mt-3 text-[15px] leading-snug text-muted">Күн тапсырмасын орындамасаң, телефоныңа хабарлама келеді. Орындалған күні келмейді.</p>
      {on && (
        <label className="mt-4 flex items-center justify-between gap-3 text-[15.5px] font-bold">
          Уақыты
          <Select value={state?.hour} onChange={(e) => set(true, Number(e.target.value), 0)} className="w-[132px]" aria-label="Еске салу уақыты">
            {REMIND_HOURS.map((h) => <option key={h} value={h}>{h}:00</option>)}
          </Select>
        </label>
      )}
      {denied && (
        <div role="status" className="mt-4 rounded-field bg-white p-4 text-[15px] leading-snug">
          Телефонда HiSi хабарламаларына рұқсат жоқ. Баптаулардан қосып қой.
          <Button size="sm" variant="outline" className="mt-3" onClick={settings}>Баптауларды ашу</Button>
        </div>
      )}
    </div>
  );
}
