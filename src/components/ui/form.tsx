"use client";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Accordion as A, Dialog as D, Switch as S } from "radix-ui";
import { X } from "lucide-react";
import { type ComponentProps, type FormEvent, type ReactNode, useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

const field = "w-full rounded-field border-2 border-[#d5cfec] bg-white px-4.5 text-[17px] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[#726d96] focus:border-violet focus:shadow-[0_0_0_4px_rgb(90_34_216/0.16)] disabled:bg-mist disabled:text-muted";

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** Толтырылмаған өрістің ескертуі браузердің тілінде емес, қазақша шығады. */
const kkInvalid = {
  onInvalid: (e: FormEvent<Control>) => {
    const el = e.currentTarget;
    el.setCustomValidity("");
    const v = el.validity, box = el instanceof HTMLInputElement && el.type === "checkbox";
    if (v.valid) return;
    const min = "minLength" in el ? el.minLength : 0;
    el.setCustomValidity(v.valueMissing ? (el instanceof HTMLSelectElement ? "Тізімнен таңда." : box ? "Жалғастыру үшін белгі қой." : "Бұл жолды толтыр.")
      : v.tooShort ? `Кемінде ${min} таңба жаз.` : v.patternMismatch ? "Дұрыс форматта жаз." : "Жазғаныңды тексер.");
  },
  onInput: (e: FormEvent<Control>) => e.currentTarget.setCustomValidity(""),
};

export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(field, "h-[54px]", className)} {...kkInvalid} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cn(field, "min-h-24 py-3 leading-relaxed", className)} {...kkInvalid} {...p} />;

export function Select({ className, children, ...p }: ComponentProps<"select">) {
  return (
    <span className={cn("relative block", className)}>
      <select className={cn(field, "h-[54px] appearance-none pr-11 font-medium")} {...kkInvalid} {...p}>{children}</select>
      <ChevronDown size={20} strokeWidth={2.3} className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink" aria-hidden />
    </span>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-2 block text-[15.5px] font-bold">{label}</label>
      {children(id)}
      {error ? <p role="alert" className="mt-2 text-[14.5px] font-medium text-bad">{error}</p> : hint ? <p className="mt-2 text-[14.5px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** Белгі қою. Мәтіннің кез келген жерін басуға болады, ішіндегі сілтеме бөлек ашылады. */
export function Check({ checked, onChange, children, className, ...p }: { checked: boolean; onChange: (v: boolean) => void } & Omit<ComponentProps<"input">, "onChange" | "checked" | "type">) {
  return (
    <label className={cn("flex cursor-pointer gap-3 text-[15.5px] leading-relaxed", className)}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-[1px] size-[22px] shrink-0 accent-violet" {...kkInvalid} {...p} />
      <span>{children}</span>
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <S.Root checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} className="relative h-7 w-12 shrink-0 rounded-full bg-[#c9c3e2] transition-colors duration-200 data-[state=checked]:bg-violet disabled:opacity-40">
      <S.Thumb className="block size-6 translate-x-0.5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.2)] transition-transform duration-200 ease-out-soft data-[state=checked]:translate-x-[22px]" />
    </S.Root>
  );
}

/** Сегменттік таңдау: қойындылар мен сүзгілерге ортақ */
export function Segmented<T extends string>({ value, onChange, items, label, className }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[]; label: string; className?: string }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  // Телефонда қойындылар сыймай қалса, таңдалғаны көрініп тұратын жерге жылжиды
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>("[aria-selected=true]");
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2 });
  }, [value]);
  return (
    <div ref={box} role="tablist" aria-label={label} className={cn("paper no-bar relative flex max-w-full gap-1 overflow-x-auto rounded-full bg-ink/8 p-1.5", className)}>
      {items.map((x) => {
        const on = x.id === value;
        return (
          <button key={x.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(x.id)} className={cn("relative h-11 shrink-0 rounded-full px-3.5 text-[15px] font-bold sm:px-5 sm:text-[16px] transition-colors duration-200", on ? "text-white" : "text-ink hover:text-violet")}>
            {on && <motion.span layoutId={`seg${id}`} className="absolute inset-0 rounded-full bg-ink" transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }} />}
            <span className="relative">{x.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Dialog({ open, onOpenChange, title, text, children, wide }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; text?: string; children: ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-ink/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
            </D.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 grid place-items-end sm:place-items-center sm:p-6">
              <D.Content asChild forceMount {...(text ? {} : { "aria-describedby": undefined })}>
                <motion.div className={cn("paper pointer-events-auto flex max-h-[92dvh] w-full flex-col overflow-hidden bg-white max-sm:rounded-t-[34px] sm:rounded-hero", wide ? "sm:max-w-[880px]" : "sm:max-w-[520px]")} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
                  <div className="flex items-start justify-between gap-4 px-6 pt-7 pb-5 sm:px-8">
                    <div>
                      <D.Title className="t-section text-[27px]">{title}</D.Title>
                      {text && <D.Description className="mt-2 text-muted">{text}</D.Description>}
                    </div>
                    <D.Close aria-label="Жабу" className="-mt-1.5 -mr-1 grid size-12 shrink-0 place-items-center rounded-full bg-mist transition-colors hover:bg-soft"><X size={21} strokeWidth={2.4} /></D.Close>
                  </div>
                  <div className="overflow-y-auto px-6 pt-1 pb-7 sm:px-8">{children}</div>
                </motion.div>
              </D.Content>
            </div>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}

export function Accordion({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <A.Root type="single" collapsible className="space-y-3">
      {items.map((x) => (
        <A.Item key={x.q} value={x.q} className="paper rounded-card bg-mist px-6 sm:px-8">
          <A.Header>
            <A.Trigger className="group flex w-full items-center justify-between gap-6 py-6 text-left text-[19px] leading-tight font-bold transition-colors hover:text-violet">
              {x.q}
              <ChevronDown size={24} strokeWidth={2.4} className="shrink-0 transition-transform duration-250 group-data-[state=open]:rotate-180" aria-hidden />
            </A.Trigger>
          </A.Header>
          <A.Content className="overflow-hidden data-[state=open]:settle">
            <div className="max-w-[68ch] pb-7 text-[17px] leading-relaxed text-muted">{x.a}</div>
          </A.Content>
        </A.Item>
      ))}
    </A.Root>
  );
}
