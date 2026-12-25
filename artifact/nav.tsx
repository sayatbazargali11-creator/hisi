/**
 * Артефактқа арналған навигация. Мекенжай #a-b-c түрінде жазылады,
 * сондықтан бір HTML беті ішінде барлық маршрут жұмыс істейді.
 */
import { type AnchorHTMLAttributes, type MouseEvent, type ReactNode, useSyncExternalStore } from "react";

const toHash = (href: string) => {
  const path = href.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
  return path ? `#${path.split("/").join("-")}` : "#home";
};
const fromHash = (h: string) => {
  const x = h.replace(/^#/, "");
  return !x || x === "home" ? "/" : `/${x.split("-").join("/")}`;
};

const subs = new Set<() => void>();
let path = typeof window === "undefined" ? "/" : fromHash(window.location.hash);
const sync = () => {
  const next = fromHash(window.location.hash);
  if (next === path) return;
  path = next;
  subs.forEach((f) => f());
};
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", sync);
  window.addEventListener("popstate", sync);
}

const top = () => window.scrollTo({ top: 0, behavior: "instant" });

function go(href: string, replace = false) {
  const h = toHash(href);
  try {
    if (replace) window.history.replaceState(null, "", h);
    else if (window.location.hash !== h) window.history.pushState(null, "", h);
  } catch {
    window.location.hash = h;
  }
  path = fromHash(h);
  subs.forEach((f) => f());
  top();
}

/** Демо нұсқада мекенжай белгілері жоқ. */
export const useFlag = (key: string) => !key;
export const usePath = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => path, () => "/");

export function Link({ href, onClick, children, ...p }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string; children?: ReactNode }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    go(href);
  };
  return <a href={toHash(href)} onClick={click} {...p}>{children}</a>;
}

const nav = { push: (h: string) => go(h), replace: (h: string) => go(h, true), back: () => window.history.back() };
export const useNav = () => nav;

export const asset = (p: string) => `.${p}`;
export const EMBEDDED = true;
