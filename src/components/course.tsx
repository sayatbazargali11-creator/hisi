"use client";
/**
 * HISTORICA курсына шақыру және жабық сабақтар мен ойындардың орнында тұратын блок.
 * Доступы жоқ оқушының батырмасы курсты сататын Telegram-ға апарады. Доступы ашылған соң шақыру жоғалады, сабақ бетінде менеджердің WhatsApp батырмасы шығады.
 */
import { Lock, MessageCircle, Send } from "lucide-react";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { CALL, POLICY } from "@/lib/consent";
import { type CourseState, type LeadFrom, whatsappLink } from "@/lib/course";
import { api, firstSource } from "@/lib/remote";
import { setCourseState, useCourse } from "@/lib/use-course";
import { cn, fmtDate } from "@/lib/utils";
import { AgreeCheck } from "./agree";
import { Eagle } from "./eagle";
import { Orb, TONE } from "./look";
import { Button, ButtonLink } from "./ui/button";
import { Dialog } from "./ui/form";

const act = (body: unknown) => api<CourseState>("/course", { method: "POST", body });

/* ───────────── Қоңырауға келісім ───────────── */

/** Профильдегі бөлік: келісім беру не қайтарып алу. */
export function CallConsentCard({ className }: { className?: string }) {
  const c = useCourse();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!c.ready || c.staff) return null;
  const run = async (body: unknown) => {
    setBusy(true); setError(null);
    const r = await act(body);
    setBusy(false);
    if (r.ok) setCourseState(r.data); else setError(r.error);
  };
  return (
    <section aria-labelledby="call-title" className={cn("rounded-card bg-white p-5 shadow-[0_0_0_1px_var(--color-line)] sm:p-6", className)}>
      <h2 id="call-title" className="face text-[22px]">Менеджердің қоңырауы</h2>
      {c.call.on ? (
        <>
          <p className="mt-2 text-[16px] leading-relaxed">HISTORICA менеджері саған хабарласа алады{c.call.at ? `: келісімің ${fmtDate(c.call.at)} берілген` : ""}. Қайтарып алсаң, нөмірің менеджерге сол сәттен бастап көрінбейді, сабақтарыңа әсер етпейді.</p>
          <Button variant="outline" className="mt-4" disabled={busy} onClick={() => void run({ t: "call-off", from: "profile" })}>{busy ? "Қайтарылып жатыр…" : "Келісімді қайтарып алу"}</Button>
        </>
      ) : (
        <>
          <p className="mt-2 text-[16px] leading-relaxed text-muted">Қазір келісім жоқ: менеджер нөміріңді көрмейді және саған қоңырау шалмайды.</p>
          <Button className="mt-4" disabled={busy} onClick={() => void run({ t: "call-on", from: "profile", call: CALL.v })}>{busy ? "Сақталып жатыр…" : "Хабарласуға рұқсат беру"}</Button>
        </>
      )}
      {error && <p role="alert" className="mt-3 font-bold text-bad">{error}</p>}
    </section>
  );
}

/* ───────────── Курсқа қосылу ───────────── */

const HELLO = "Сәлеметсіз бе! HISTORICA курсына қосылғым келеді.";
/** Доступы жоқ оқушының батырмасы қайда апарады. Telegram-да сату тоқтап тұрса, менеджердің WhatsApp-ына. */
const inviteLink = (c: CourseState) => (c.invite ? c.buy?.href ?? whatsappLink(c.offer.whatsapp, HELLO) : null);

/**
 * Курсқа қосылу батырмасы, арада форма жоқ. Telegram да, WhatsApp та қойылмаса, батырма да, шақыру карточкасы да шықпайды.
 * Сабақтары ашылған оқушы мен қызметкерге де көрінбейді.
 */
export function ApplyButton({ from, refId, className }: { from: LeadFrom; refId?: string; className?: string }) {
  const c = useCourse();
  const key = useRef<string | null>(null);
  const link = inviteLink(c);
  if (!link) return null;
  // Сілтемені браузердің өзі ашады, басылғаны артынан жазылады: желі баяу болса да, оқушы күтпейді
  const count = () => {
    key.current ??= crypto.randomUUID();
    void fetch("/api/course", { method: "POST", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t: "apply", key: key.current, courseId: c.course.id, from, ref: refId, source: firstSource() ?? undefined }) }).catch(() => null);
  };
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" onClick={count} className={cn("cta-3d flex min-h-[56px] items-center justify-center gap-2.5 rounded-full px-7 text-[17px] leading-tight font-bold", className)}>
      {c.buy ? <Send size={20} strokeWidth={2.4} aria-hidden /> : <MessageCircle size={21} strokeWidth={2.4} aria-hidden />}{c.buy ? "Курсты Telegram-да алу" : "WhatsApp-қа жазу"}
    </a>
  );
}

/** Бір ықшам шақыру карточкасы. */
export function OfferCard({ from, refId, title, text, className, children }: { from: LeadFrom; refId?: string; title?: string; text?: string; className?: string; children?: ReactNode }) {
  const c = useCourse();
  if (!inviteLink(c)) return null;
  return (
    <section aria-label="HISTORICA курсы" className={cn("relative overflow-hidden rounded-[30px] bg-soft p-6 text-ink sm:p-8", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 flex-[1_1_380px]">
          <h2 className="face text-[clamp(23px,2.6vw,32px)] leading-[1.1]">{title ?? c.offer.title}</h2>
          <p className="mt-2.5 max-w-[62ch] text-[16.5px] leading-relaxed">{text ?? c.offer.text}</p>
          {children}
        </div>
        <div className="flex flex-col gap-2.5 max-sm:w-full">
          <ApplyButton from={from} refId={refId} />
        </div>
      </div>
    </section>
  );
}

/* ───────────── Доступы ашық оқушы ───────────── */

/** Видеосабақтың астындағы WhatsApp батырмасы: курсты алған оқушыға ғана шығады, хатта сабақтың аты дайын тұрады. Қызметкер де көреді, сонда батырманың тұрған жерін тексере алады. */
export function LessonHelp({ lesson, className }: { lesson: string; className?: string }) {
  const c = useCourse();
  const link = c.ready && !c.invite ? whatsappLink(c.offer.whatsapp, `Сәлеметсіз бе! HiSi-дағы «${lesson}» сабағы бойынша сұрағым бар.`) : null;
  if (!link) return null;
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 rounded-[22px] bg-ok-soft p-4 sm:pl-5", className)}>
      <p className="min-w-0 flex-[1_1_240px] text-[16px] leading-snug"><b className="block text-[17px]">Сабақ бойынша сұрағың бар ма?</b>Менеджерге WhatsApp-та жаз.</p>
      <a href={link} target="_blank" rel="noopener noreferrer" className="wa-btn inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-full px-6 text-[17px] font-bold whitespace-nowrap text-ink max-sm:w-full"><MessageCircle size={21} strokeWidth={2.4} aria-hidden />WhatsApp-қа жазу</a>
    </div>
  );
}

/* ───────────── Рұқсат берілмеген ───────────── */

/** Менеджер рұқсат бергенше ойындардың не сабақтардың орнында тұрады. Тегін диагностика бәріне ашық, сондықтан екінші батырма соған апарады. */
export function CourseLock({ from, title, text, badge = true, className }: { from: LeadFrom; title: string; text?: string; badge?: boolean; className?: string }) {
  const c = useCourse();
  return (
    <section aria-labelledby="lock-title" className={cn("relative overflow-hidden rounded-hero px-5 py-7 sm:px-10 sm:py-12 lg:min-h-[440px]", TONE.violet, className)}>
      <Orb className="-right-32 -bottom-52 size-[640px] max-sm:size-[420px]" />
      <Eagle mood="book" eager sizes="(min-width: 1024px) 340px, 220px" className="pointer-events-none absolute right-[3%] -bottom-6 h-[260px] w-auto max-md:hidden lg:right-[6%] lg:h-[390px]" />
      <div className="relative md:max-w-[60%]">
        {badge && <p className="mb-4 inline-flex min-h-9 items-center gap-2 rounded-full bg-sun px-4 text-[16px] font-bold text-ink"><Lock size={17} strokeWidth={2.6} aria-hidden />Әзірге жабық</p>}
        <h1 id="lock-title" className="face text-[clamp(34px,5vw,64px)] leading-[1] [overflow-wrap:anywhere]">{title}</h1>
        <p className="mt-4 max-w-[34em] text-[17px] leading-relaxed font-medium sm:text-[18.5px]">{text ?? LOCK_TEXT}{c.buy ? " Қосылу үшін Telegram-ға өт." : inviteLink(c) && " Қосылу үшін менеджерге жаз."}</p>
        <div className="mt-7 flex flex-wrap gap-4 max-sm:flex-col">
          <ApplyButton from={from} />
          <ButtonLink href="/play" size="lg" variant="outline" className="rounded-full">Тегін диагностика</ButtonLink>
        </div>
      </div>
    </section>
  );
}
export const LOCK_TEXT = "Видеосабақтар, жаттығулар мен материалдар HISTORICA курсына қосылған оқушыға ашылады.";

/* ───────────── Бұрын тіркелген оқушы ───────────── */

/** Тіркелудегі белгіні бұрын тіркелген оқушыдан бір рет сұрайды. Кейінге қалдырса да, сайтты қолдана береді. */
export function ConsentPrompt(): ReactNode {
  const c = useCourse();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [later, setLater] = useState(() => { try { return typeof window !== "undefined" && !!window.sessionStorage.getItem("policy-later"); } catch { return false; } });
  if (!c.ready || !c.policy || later) return null;
  const skip = () => { try { window.sessionStorage.setItem("policy-later", "1"); } catch { /* жад жабық */ } setLater(true); };
  const ok = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await act({ t: "policy", agree: POLICY });
    setBusy(false);
    if (r.ok) setCourseState(r.data); else setError(r.error);
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) skip(); }} title="Келісіміңді растап жібер" text="Құпиялылық саясаты жаңарды. Бір рет белгі қойсаң жеткілікті.">
      <form onSubmit={ok} className="space-y-6">
        <AgreeCheck checked={agree} onChange={setAgree} />
        {error && <p role="alert" className="font-bold text-bad">{error}</p>}
        <div className="flex flex-wrap gap-3"><Button type="submit" size="lg" disabled={!agree || busy}>{busy ? "Сақталып жатыр…" : "Растау"}</Button><Button type="button" size="lg" variant="outline" onClick={skip}>Кейін</Button></div>
      </form>
    </Dialog>
  );
}