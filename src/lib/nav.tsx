"use client";
/** Next.js навигациясы. Артефакт нұсқасында бұл файлдың орнына artifact/nav.tsx қолданылады. */
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ComponentProps, useSyncExternalStore } from "react";
import { inApp } from "./app-bridge";

const AI = /^\/hisi-ai(?:[/?#]|$)/;
const never = () => () => {};

/** HiSi AI басқа беттерден жаңа қойындыда ашылады: оқушы сабағын не ойынын жоғалтпайды. Чаттың өз ішінде сілтемелер бұрынғыдай, Android қолданбасында қойынды жоқ, сондықтан сол жерде ашылады. */
export function Link(props: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  const path = usePathname();
  const app = useSyncExternalStore(never, inApp, () => false);
  return <NextLink {...(!app && AI.test(props.href) && !AI.test(path ?? "") ? { target: "_blank", rel: "noopener" } : {})} {...props} />;
}

export const usePath = () => usePathname() ?? "/";
/** Мекенжайдағы белгі (?play=1). Бет ішкі сілтемемен ауысқанда window.location әлі ескі болады, сондықтан бағдарлауыштан алынады. */
export const useFlag = (key: string) => useSearchParams()?.has(key) ?? false;

export function useNav() {
  const r = useRouter();
  return { push: (href: string) => r.push(href), replace: (href: string) => r.replace(href), back: () => r.back() };
}

export const asset = (p: string) => p;
export const EMBEDDED = false;
