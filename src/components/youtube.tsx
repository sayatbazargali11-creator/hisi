"use client";
/**
 * YouTube ойнатқышы: YouTube-тың ресми IFrame API-і, youtube-nocookie.com арқылы.
 * Ойнап тұрғанда уақытты жарты секунд сайын хабарлайды (көрген жерді сақтауға), сыртқа seek() береді (тайм-кодтарға).
 * YouTube ашылмаса (интернет, мектеп желісі бұғаттаған, видео жабық), орнына түсінікті хабар мен «YouTube-та ашу» сілтемесі шығады.
 */
import { ExternalLink } from "lucide-react";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { youtubeWatch } from "@/lib/videos";
import { cn } from "@/lib/utils";

interface YtPlayer { seekTo(s: number, allowSeekAhead: boolean): void; playVideo(): void; pauseVideo(): void; getCurrentTime(): number; getDuration(): number; getIframe?(): HTMLIFrameElement | null; destroy(): void }
interface YtEvent { target: YtPlayer; data: number }
interface YtApi { Player: new (el: HTMLElement, o: object) => YtPlayer; PlayerState: { PLAYING: number; PAUSED: number; ENDED: number } }
declare global { interface Window { YT?: Partial<YtApi>; onYouTubeIframeAPIReady?: () => void } }

let loading: Promise<YtApi> | null = null;

/** API скриптін бір рет жүктейді. 15 секундта келмесе, қате (келесі ашқанда қайта тырысады). */
function loadApi(): Promise<YtApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT as YtApi);
  if (loading) return loading;
  loading = new Promise<YtApi>((resolve, reject) => {
    const fail = () => { loading = null; reject(new Error("YouTube ашылмады")); };
    const timer = window.setTimeout(fail, 15_000);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); window.clearTimeout(timer); resolve(window.YT as YtApi); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => { window.clearTimeout(timer); s.remove(); fail(); };
    document.head.appendChild(s);
  });
  return loading;
}

export interface YtHandle { seek(t: number, play?: boolean): void; pause(): void }

/** YouTube қатесінің коды → оқушыға түсінікті мәтін. */
const reason = (code: number | "load") => code === "load"
  ? "YouTube ойнатқышы ашылмады. Интернетті тексер: кейбір мектеп желілерінде YouTube бұғатталған."
  : code === 100 ? "Видео YouTube-та табылмады не жабық (Private)."
    : code === 101 || code === 150 || code === 152 ? "Бұл видеоны авторы басқа сайттарда көрсетуге тыйым салған."
      : "YouTube видеоны ойната алмады.";

export function YouTubePlayer({ id, title, start = 0, auto, className, ref, onReady, onTime, onPause, onEnd }: {
  id: string; title: string; start?: number; className?: string; ref?: Ref<YtHandle>;
  /** Оқушы «Сабақты көру» батырмасын басып келді: дайын болған сәтте ойнайды. Батырма басылмаса, өздігінен қосылмайды. */
  auto?: boolean;
  /** Ойнатқыш дайын: видеоның ұзақтығы, секунд (YouTube бермесе 0). */
  onReady?: (duration: number) => void;
  onTime?: (t: number) => void; onPause?: (t: number) => void; onEnd?: (t: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<YtPlayer | null>(null);
  const [fail, setFail] = useState<number | "load" | null>(null);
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
      p.seekTo(Math.max(0, t), true);
      if (play) p.playVideo();
    },
    pause: () => { try { player.current?.pauseVideo(); } catch { /* ойнатқыш әлі дайын емес */ } },
  }), []);

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    let live = true;
    let tick = 0;
    let wait = 0;
    let p: YtPlayer | null = null;
    setFail(null);
    const el = document.createElement("div");
    host.replaceChildren(el);
    loadApi().then((YT) => {
      if (!live) return;
      p = new YT.Player(el, {
        host: "https://www.youtube-nocookie.com",
        videoId: id,
        width: "100%",
        height: "100%",
        playerVars: { start: Math.floor(begin.current), rel: 0, playsinline: 1, iv_load_policy: 3, hl: "kk", origin: window.location.origin },
        events: {
          onReady: (e: YtEvent) => {
            if (!live) return;
            player.current = e.target;
            e.target.getIframe?.()?.setAttribute("title", cb.current.title);
            if (go.current) e.target.playVideo();
            // Ұзақтығы кейде бірден келмейді: 5 секундқа дейін күтеді
            let n = 0;
            const ask = () => {
              const d = e.target.getDuration();
              if (d > 0 || n++ >= 10) cb.current.onReady?.(Math.round(d)); else wait = window.setTimeout(ask, 500);
            };
            ask();
          },
          onStateChange: (e: YtEvent) => {
            const t = e.target.getCurrentTime();
            window.clearInterval(tick);
            if (e.data === YT.PlayerState.PLAYING) { tick = window.setInterval(() => cb.current.onTime?.(e.target.getCurrentTime()), 500); return; }
            cb.current.onTime?.(t);
            if (e.data === YT.PlayerState.PAUSED) cb.current.onPause?.(t);
            if (e.data === YT.PlayerState.ENDED) cb.current.onEnd?.(e.target.getDuration() || t);
          },
          onError: (e: YtEvent) => { if (live) setFail(e.data); },
        },
      });
    }, () => { if (live) setFail("load"); });
    return () => {
      live = false;
      window.clearInterval(tick);
      window.clearTimeout(wait);
      player.current = null;
      try { p?.destroy(); } catch { /* ойнатқыш әлі жасалмаған */ }
      host.replaceChildren();
    };
  }, [id]);

  return (
    <div className={cn("relative size-full", className)}>
      <div ref={box} className="size-full [&>iframe]:block [&>iframe]:size-full" />
      {fail !== null && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-ink p-6 text-center text-white">
          <p className="max-w-[44ch] text-[16px] leading-normal font-bold">{reason(fail)}</p>
          <a href={youtubeWatch(id)} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-extrabold text-ink">
            YouTube-та ашу<ExternalLink size={16} aria-hidden />
          </a>
        </div>
      )}
    </div>
  );
}
