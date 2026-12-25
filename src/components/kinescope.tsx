"use client";
/**
 * Kinescope ойнатқышы: Kinescope-тың ресми IFrame API-і (player.kinescope.io/latest/iframe.player.js).
 * YouTube ойнатқышымен бірдей: уақытты хабарлайды (көрген жерді сақтауға), сыртқа seek() пен pause() береді.
 * mark — видеоның үстінде жылжып тұратын су таңбасы (оқушының жеке коды). Оны Kinescope ойнатқышының өзі салады, сондықтан толық экранда да көрінеді.
 * Kinescope ашылмаса (интернет, желі бұғаттаған, видео жабық не доменге рұқсат жоқ), орнына түсінікті хабар шығады.
 * «Kinescope-та ашу» сілтемесі тек әкімшіге (link): ол сілтемемен видеоны сайттан тыс кез келген адам аша алады.
 */
import { ExternalLink } from "lucide-react";
import { type Ref, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import type { YtHandle } from "@/components/youtube";
import { kinescopeEmbed, kinescopeWatch } from "@/lib/videos";
import { cn } from "@/lib/utils";

interface KsEvent<T = unknown> { data?: T; type: string }
interface KsPlayer {
  Events: Record<"Ready" | "TimeUpdate" | "Pause" | "Ended" | "Seeked" | "Error", string>;
  on(e: string, fn: (ev: KsEvent) => void): KsPlayer;
  once(e: string, fn: (ev: KsEvent) => void): KsPlayer;
  seekTo(s: number): Promise<void>; play(): Promise<void>; pause(): Promise<void>;
  getCurrentTime(): Promise<number>; getDuration(): Promise<number>; destroy(): Promise<void>;
}
interface KsFactory { create(elementId: string, o: object): Promise<KsPlayer> }
declare global { interface Window { Kinescope?: { IframePlayer?: KsFactory }; KinescopeIframeApiReadyHandlers?: { push(fn: (f: KsFactory) => void): void } } }

let loading: Promise<KsFactory> | null = null;

/** API скриптін бір рет жүктейді. 15 секундта келмесе, қате (келесі ашқанда қайта тырысады). */
function loadApi(): Promise<KsFactory> {
  if (window.Kinescope?.IframePlayer) return Promise.resolve(window.Kinescope.IframePlayer);
  if (loading) return loading;
  loading = new Promise<KsFactory>((resolve, reject) => {
    const fail = () => { loading = null; reject(new Error("Kinescope ашылмады")); };
    const timer = window.setTimeout(fail, 15_000);
    // Скрипт жүктелгенде осы тізімдегі функцияларды шақырады
    const list = (window.KinescopeIframeApiReadyHandlers ??= [] as unknown as { push(fn: (f: KsFactory) => void): void });
    list.push((f) => { window.clearTimeout(timer); resolve(f); });
    const s = document.createElement("script");
    s.src = "https://player.kinescope.io/latest/iframe.player.js";
    s.async = true;
    s.onerror = () => { window.clearTimeout(timer); s.remove(); fail(); };
    document.head.appendChild(s);
  });
  return loading;
}

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Су таңбасы: сабақ көруге кедергі болмайтындай жұқа, бірақ жазып алынған видеода оқылатындай. Орны өздігінен ауысып тұрады. */
const markOptions = (mark?: string | null) => (mark ? { ui: { watermark: { text: mark, mode: "random", scale: 0.16 } }, theme: { watermark: { default: { color: "rgba(255,255,255,0.42)" } } } } : {});

export function KinescopePlayer({ id, title, mark, link, start = 0, auto, className, ref, onReady, onTime, onPause, onEnd }: {
  id: string; title: string; mark?: string | null; link?: boolean; start?: number; className?: string; ref?: Ref<YtHandle>;
  /** Оқушы «Сабақты көру» батырмасын басып келді: дайын болған сәтте ойнайды. Батырма басылмаса, өздігінен қосылмайды. */
  auto?: boolean;
  /** Ойнатқыш дайын: видеоның ұзақтығы, секунд (Kinescope бермесе 0). */
  onReady?: (duration: number) => void;
  onTime?: (t: number) => void; onPause?: (t: number) => void; onEnd?: (t: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<KsPlayer | null>(null);
  const now = useRef(0);
  const [fail, setFail] = useState(false);
  // Желі сәл үзілсе, ойнатқыш өзі бір рет қайта ашылады; одан кейін оқушы «Қайта ашу» батырмасын басады
  const [round, setRound] = useState(0);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const cb = useRef({ onReady, onTime, onPause, onEnd, title });
  useEffect(() => { cb.current = { onReady, onTime, onPause, onEnd, title }; });
  // Ойнатқыш тек бір рет, видео ауысқанда ғана қайта жасалады; басталатын жер сол сәттегі start
  const begin = useRef(start);
  useEffect(() => { begin.current = start; });
  const go = useRef(auto);
  useEffect(() => { go.current = auto; });

  useImperativeHandle(ref, () => ({
    seek: (t, play = true) => {
      const p = player.current;
      if (!p) return;
      void p.seekTo(Math.max(0, t)).then(() => (play ? p.play() : undefined)).catch(() => undefined);
    },
    pause: () => { void player.current?.pause().catch(() => undefined); },
  }), []);

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    let live = true;
    let p: KsPlayer | null = null;
    setFail(false);
    const el = document.createElement("div");
    el.id = `ks-${uid}-${id}`;
    host.replaceChildren(el);
    // Су таңбасы бөлек терезеде (picture-in-picture) көрінбейді, сондықтан ол терезеге рұқсат берілмейді. Рұқсат iframe бетке қойылған сәтте бекиді: сол себепті ол қайта қойылады
    const watch = new MutationObserver(() => {
      const f = host.querySelector("iframe");
      if (!f?.parentNode || !f.allow.includes("picture-in-picture;")) return;
      const parent = f.parentNode, next = f.nextSibling;
      f.remove();
      f.allow = f.allow.replace("picture-in-picture;", "picture-in-picture 'none';");
      parent.insertBefore(f, next);
    });
    if (mark) watch.observe(host, { childList: true, subtree: true });
    loadApi().then((f) => {
      if (!live) return null;
      return f.create(el.id, { url: kinescopeEmbed(id), size: { width: "100%", height: "100%" }, behavior: { localStorage: false, playsInline: true }, ...markOptions(mark) });
    }).then((x) => {
      if (!x) return;
      if (!live) { void x.destroy().catch(() => undefined); return; }
      p = x;
      player.current = x;
      host.querySelector("iframe")?.setAttribute("title", cb.current.title);
      // create() ойнатқыш жүктелген соң ғана оралады: Ready оқиғасы көбіне өтіп кеткен, сондықтан бірден баптаймыз
      void (async () => {
        if (begin.current > 0) await x.seekTo(begin.current).catch(() => undefined);
        const d = await x.getDuration().then(num, () => null);
        if (!live) return;
        cb.current.onReady?.(Math.round(d ?? 0));
        if (go.current) await x.play().catch(() => undefined);
      })();
      x.on(x.Events.TimeUpdate, (e) => {
        const t = num((e.data as { currentTime?: unknown } | undefined)?.currentTime);
        if (t === null) return;
        now.current = t;
        cb.current.onTime?.(t);
      });
      x.on(x.Events.Seeked, (e) => {
        const t = num((e.data as { currentTime?: unknown } | undefined)?.currentTime);
        if (t !== null) { now.current = t; cb.current.onTime?.(t); }
      });
      x.on(x.Events.Pause, () => { cb.current.onPause?.(now.current); });
      x.on(x.Events.Ended, () => { void x.getDuration().then((v) => cb.current.onEnd?.(num(v) || now.current), () => cb.current.onEnd?.(now.current)); });
      x.on(x.Events.Error, () => { if (live) setFail(true); });
    }).catch(() => { if (!live) return; if (round === 0) setRound(1); else setFail(true); });
    return () => {
      live = false;
      watch.disconnect();
      player.current = null;
      if (p) void p.destroy().catch(() => undefined);
      host.replaceChildren();
    };
  }, [id, uid, mark, round]);

  return (
    <div className={cn("relative size-full", className)}>
      <div ref={box} className="size-full [&>iframe]:block [&>iframe]:size-full" />
      {fail && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-ink p-6 text-center text-white">
          <p className="max-w-[44ch] text-[16px] leading-normal font-bold">{link ? "Kinescope ойнатқышы ашылмады. Интернетті тексер; видео жабық болса не сайтқа ендіруге рұқсат берілмесе де осылай болады." : "Видео ашылмады. Интернетті тексеріп, қайта ашып көр. Болмаса, менеджерге жаз."}</p>
          <button type="button" onClick={() => setRound((n) => n + 1)} className="inline-flex h-11 items-center rounded-full bg-white px-5 text-[15px] font-extrabold text-ink">Қайта ашу</button>
          {link && <a href={kinescopeWatch(id)} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-extrabold text-ink">
            Kinescope-та ашу<ExternalLink size={16} aria-hidden />
          </a>}
        </div>
      )}
    </div>
  );
}
