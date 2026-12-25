"use client";
import { useEffect, useEffectEvent, useRef } from "react";

/** Ашылған терезені сыртын басқанда не Escape басқанда жабады. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const box = useRef<T>(null);
  const shut = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) shut(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { shut(); box.current?.querySelector("button")?.focus(); } };
    const away = (e: FocusEvent) => { if (!box.current?.contains(e.target as Node)) shut(); };
    window.addEventListener("pointerdown", out);
    window.addEventListener("keydown", esc);
    window.addEventListener("focusin", away);
    return () => { window.removeEventListener("pointerdown", out); window.removeEventListener("keydown", esc); window.removeEventListener("focusin", away); };
  }, [open]);
  return box;
}