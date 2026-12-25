"use client";
/** HiSi AI-дың өз түймелері мен терезелері: жарық және қараңғы тақырыпқа (ai-* түстері) бейімделген. */
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ButtonHTMLAttributes, type ReactNode, forwardRef, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "accent" | "ghost" | "soft" | "line" | "bad"; size?: "sm" | "md" | "lg" };

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn({ tone = "accent", size = "md", className, type = "button", ...p }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      {...p}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap transition-[background-color,color,box-shadow,transform] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45",
        size === "sm" ? "h-9 px-3.5 text-[14px] pointer-coarse:h-11" : size === "lg" ? "h-[52px] px-6 text-[16px]" : "h-11 px-4.5 text-[15px]",
        tone === "accent" && "bg-ai-accent text-ai-on-accent hover:brightness-110",
        tone === "soft" && "bg-ai-accent-soft text-ai-accent-ink hover:bg-ai-hover",
        tone === "ghost" && "text-ai-ink hover:bg-ai-hover",
        tone === "line" && "border border-ai-line bg-ai-panel text-ai-ink hover:bg-ai-raise",
        tone === "bad" && "bg-ai-bad-soft text-ai-bad hover:brightness-95",
        className,
      )}
    />
  );
});

/** Тек белгішелі түйме: атауы міндетті (экран оқитын құралдарға және қалқымалы көмекке). */
export const Icon = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; on?: boolean; size?: "sm" | "md" }>(function Icon({ label, on, size = "md", className, type = "button", children, ...p }, ref) {
  return (
    <button ref={ref} type={type} aria-label={label} title={label} {...p} className={cn("grid shrink-0 place-items-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-40", size === "sm" ? "size-8 pointer-coarse:size-11" : "size-10 pointer-coarse:size-11", on ? "bg-ai-accent-soft text-ai-accent-ink" : "text-ai-muted hover:bg-ai-hover hover:text-ai-ink", className)}>
      {children}
    </button>
  );
});

export function Chip({ on, children, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return <button type="button" {...p} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[14px] font-bold whitespace-nowrap transition-colors", on ? "border-transparent bg-ai-accent-soft text-ai-accent-ink" : "border-ai-line text-ai-ink hover:bg-ai-raise", className)}>{children}</button>;
}

export const Spinner = ({ className }: { className?: string }) => <span aria-hidden className={cn("inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent", className)} />;

export const Dots = ({ className }: { className?: string }) => <span aria-hidden className={cn("ai-dots inline-flex gap-0.5", className)}><span>•</span><span>•</span><span>•</span></span>;

/** Қалқымалы мәзір: сыртын басқанда не Esc-те жабылады. */
export function Pop({ open, onClose, children, className, align = "left", up = false }: { open: boolean; onClose: () => void; children: ReactNode; className?: string; align?: "left" | "right"; up?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-pop-anchor]")) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div ref={ref} initial={{ opacity: 0, y: up ? 6 : -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: up ? 4 : -4, scale: 0.98 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className={cn("absolute z-50 min-w-[220px] rounded-[20px] border border-ai-line bg-ai-panel p-1.5 shadow-[0_18px_50px_-12px_rgb(10_8_30/0.35)]", up ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]", align === "right" ? "right-0" : "left-0", className)}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PopItem({ on, icon, children, hint, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean; icon?: ReactNode; hint?: string }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={on} {...p} className={cn("flex w-full items-start gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-ai-raise", on && "bg-ai-accent-soft", className)}>
      {icon && <span className={cn("mt-0.5 shrink-0", on ? "text-ai-accent-ink" : "text-ai-muted")}>{icon}</span>}
      <span className="flex-1"><span className={cn("block text-[15px] font-bold", on && "text-ai-accent-ink")}>{children}</span>{hint && <span className="mt-0.5 block text-[13px] leading-snug text-ai-muted">{hint}</span>}</span>
    </button>
  );
}

/** Терезе (диалог). Тақырыбы бар, Esc пен фонды басу жабады, фокус ішінде қалады. */
export function Modal({ open, onClose, title, text, children, wide, theme }: { open: boolean; onClose: () => void; title: string; text?: string; children: ReactNode; wide?: boolean; theme: "light" | "dark" }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => box.current?.querySelector<HTMLElement>("input,textarea,select,button:not([data-close])")?.focus(), 40);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("button,input,textarea,select,a[href],[tabindex]:not([tabindex='-1'])")].filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1)!.focus(); }
        else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => { clearTimeout(t); document.removeEventListener("keydown", key); prev?.focus?.(); };
  }, [open, onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="ai-root fixed inset-0 z-[80] grid place-items-center bg-transparent p-3" data-theme={theme}>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0 bg-[rgb(10_8_30/0.5)]" onClick={onClose} />
          <motion.div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className={cn("relative max-h-[calc(100dvh-24px)] w-full overflow-y-auto rounded-[24px] border border-ai-line bg-ai-panel p-5 text-ai-ink shadow-[0_30px_80px_-20px_rgb(10_8_30/0.5)] sm:p-6", wide ? "max-w-[720px]" : "max-w-[480px]")}>
            <div className="mb-4 flex items-start gap-3">
              <div className="flex-1"><h2 id={id} className="font-display text-[22px] leading-tight font-black tracking-[-0.03em]">{title}</h2>{text && <p className="mt-1 text-[15px] text-ai-muted">{text}</p>}</div>
              <Icon label="Жабу" data-close onClick={onClose} className="-mt-1 -mr-1"><X size={20} /></Icon>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Беттің үстіндегі қабат (телефондағы мәзір, толық экранды кітап): body-ге шығарылады, тақырыбы сақталады. */
export function Layer({ theme, children }: { theme: "light" | "dark"; children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(<div className="ai-root contents" data-theme={theme}>{children}</div>, document.body);
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="mb-1.5 block text-[14px] font-bold">{label}</span>{children}{hint && <span className="mt-1 block text-[13px] text-ai-muted">{hint}</span>}</label>;
}

export const inputCls = "h-11 w-full rounded-[14px] border border-ai-line bg-ai-panel px-3.5 text-[15px] text-ai-ink outline-none transition-colors placeholder:text-ai-muted focus:border-ai-accent";

/** Сегменттелген таңдау. */
export function Seg<T extends string | number>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { v: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-[16px] bg-ai-raise p-1">
      {items.map((x) => <button key={String(x.v)} type="button" role="radio" aria-checked={value === x.v} onClick={() => onChange(x.v)} className={cn("h-9 flex-auto rounded-[12px] px-3 text-[14px] font-bold whitespace-nowrap transition-colors", value === x.v ? "bg-ai-panel text-ai-accent-ink shadow-[0_2px_8px_-4px_rgb(10_8_30/0.4)]" : "text-ai-muted hover:text-ai-ink")}>{x.label}</button>)}
    </div>
  );
}

/** Сайт не кітап үшін әріпті белгі (сыртқы favicon жүктелмейді: оқушының қайда кіргені үшінші тарапқа білінбесін). */
export function Letter({ text, kind, className }: { text: string; kind: "book" | "web"; className?: string }) {
  const ch = (text.replace(/^www\./, "").match(/\p{L}|\d/u)?.[0] ?? "•").toUpperCase();
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 360;
  return <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-[9px] text-[13px] font-black", kind === "book" ? "bg-ai-accent-soft text-ai-accent-ink" : "text-white", className)} style={kind === "web" ? { background: `hsl(${h} 45% 42%)` } : undefined}>{ch}</span>;
}

/** Уақыт: «бүгін 14:05», «кеше», «12 желт.» */
export function when(t: number, now = Date.now()) {
  const d = new Date(t);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date(now)) - day(d)) / 86_400_000);
  const hm = d.toLocaleTimeString("kk-KZ", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return hm;
  if (diff === 1) return `кеше, ${hm}`;
  return d.toLocaleDateString("kk-KZ", { day: "numeric", month: "short" });
}
