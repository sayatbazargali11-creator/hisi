"use client";
import {
  ArrowLeft, ArrowRight, BadgeCheck, CalendarClock, Check, ChevronRight, Copy, Download, Flag, Hourglass, Link2, ListChecks, Loader, Lock, MapPin, Medal,
  MonitorSmartphone, Save as SaveIcon, ScrollText, Send, Share2, ShieldCheck, Sparkles, Timer, Trophy, Users, Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiExplain } from "@/components/ai-explain";
import { CountUp } from "@/components/count";
import { Confetti } from "@/components/game-bits";
import { Logo } from "@/components/logo";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/button";
import { Check as Tick, Dialog, Field, Input } from "@/components/ui/form";
import { Badge, Card, Empty, Notice, PageSkeleton, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { type CertLinks, HOME, certDate } from "@/lib/cert";
import { PDF_READY } from "@/lib/cert-pdf";
import { diplomaShapes } from "@/lib/diploma";
import { SERVER } from "@/lib/env";
import { useFocusMode } from "@/lib/focus";
import { Link } from "@/lib/nav";
import {
  type Answer, type Cell, DEGREE, type Diploma, GRACE_MS, KIND, type OlympCard, type OlympView,
  cellDone, cellsOf, clockText, endOf, kzClock, kzDay, kzWhen, lateOf, leftText, percentOf, tgLink,
} from "@/lib/olympiad";
import { api, useRemoteStatus } from "@/lib/remote";
import { useProfile } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Checklist, FlipClock, LiveDot, MEDAL_OF, MedalCoin, MedalStage, Podium, PrizeLadder, ScoreRing, Steps, Ticket } from "@/olympiad/look";
import { TaskBody, TaskHead } from "@/olympiad/tasks";
import { ShapesSheet, savePdf, useCertName } from "./cert";

/* ───────────── Ортақ ───────────── */

/** Сервердің сағатымен жүретін уақыт: off — сервер мен құрылғы сағатының айырмасы. */
export function useClock(off: number, every = 1000) {
  const [now, setNow] = useState(() => Date.now() + off);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + off), every);
    return () => clearInterval(t);
  }, [off, every]);
  return now;
}

/** Бет ашылған құрылғының белгісі: тек осы бетте (sessionStorage), серверге ізі ғана сақталады. */
const devKey = (id: string) => `historica:olymp:${id}:dev`;
export function deviceFor(id: string) {
  try { const had = sessionStorage.getItem(devKey(id)); if (had) return had; } catch { /* жабық болса, жадта */ }
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  const tok = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  try { sessionStorage.setItem(devKey(id), tok); } catch { /* бет жаңарса, жаңа құрылғы саналады */ }
  return tok;
}
export const hasDevice = (id: string) => { try { return !!sessionStorage.getItem(devKey(id)); } catch { return false; } };

const OnlySite = () => (
  <div className="page py-10"><Empty mood="book" title="Олимпиада сайтта өтеді" text="Олимпиада бір уақытта басталады, жауап пен нәтижені сервер тексереді. Демо нұсқада бұл бөлім жоқ." action={<a href={`${HOME}/olympiad`} className={buttonStyles()}>Сайтқа өту</a>} /></div>
);

export function OlympiadScreen({ id, sub }: { id?: string; sub?: string }) {
  const remote = useRemoteStatus();
  if (!SERVER) return <OnlySite />;
  if (remote === "loading") return <PageSkeleton />;
  if (remote === "guest") return <div className="page py-10"><Empty title="Олимпиадаға кіріп қатыс" text="Нәтиже, диплом мен промокод профиліңе жазылады, сондықтан алдымен кір." action={<ButtonLink href="/login">Кіру</ButtonLink>} /></div>;
  if (id && sub === "diploma") return <DiplomaScreen id={id} />;
  if (id) return <OlympPage key={id} id={id} />;
  return <OlympList />;
}

const isUp = (o: OlympCard, now: number) => o.status === "published" && now < endOf(o);

function phaseText(o: OlympCard, now: number) {
  if (o.status === "cancelled") return { text: "Тоқтатылды", tone: "bad" as const };
  if (o.status === "final") return { text: "Нәтиже бекітілді", tone: "ok" as const };
  if (now < o.startAt) return { text: `Басталуына ${leftText(o.startAt - now)}`, tone: "soft" as const };
  if (now < lateOf(o)) return { text: `Жүріп жатыр · кіруге ${leftText(lateOf(o) - now)}`, tone: "ok" as const };
  if (now < endOf(o)) return { text: "Жүріп жатыр · кіру жабық", tone: "line" as const };
  return { text: "Аяқталды · нәтиже тексерілуде", tone: "mist" as const };
}

/* ───────────── Тізім ───────────── */

function OlympList() {
  const [data, setData] = useState<{ list: OlympCard[]; off: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void api<{ now: number; list: OlympCard[] }>("/olympiad").then((r) => { if (!live) return; if (r.ok) { setData({ list: r.data.list, off: r.data.now - Date.now() }); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [tick]);
  const now = useClock(data?.off ?? 0);
  const join = async (id: string) => {
    setBusy(true);
    const r = await api<OlympView>(`/olympiad/${id}`, { method: "POST", body: { t: "join" } });
    setBusy(false);
    if (r.ok) { toast("Тіркелдің! Олимпиада басталарда осы бетке кел."); setTick((t) => t + 1); } else toast(r.error, "bad");
  };
  const up = (data?.list ?? []).filter((o) => isUp(o, now)).sort((a, b) => a.startAt - b.startAt);
  const past = (data?.list ?? []).filter((o) => !isUp(o, now));
  const next = up[0];
  return (
    <div className="page pt-2 pb-16">
      <ListHero next={next} now={now} ready={!!data} busy={busy} onJoin={() => next && void join(next.id)} />
      {err && <Notice tone="bad" className="mt-5">{err}</Notice>}
      <section className="mt-12">
        <h2 className="t-section mb-4">Қалай өтеді?</h2>
        <Steps late={next?.late} />
      </section>
      {next?.prize && (
        <section className="mt-12">
          <h2 className="t-section mb-1.5">Жүлде</h2>
          <p className="mb-4 max-w-[62ch] text-muted">Дәреже ұпай пайызымен беріледі: шегіне жетсең, жүлде сенікі. Орын сыныбыңның ішінде анықталады.</p>
          <PrizeLadder p={next.prize} />
        </section>
      )}
      {up.length > 1 && (
        <section className="mt-12">
          <h2 className="t-section mb-4">Тағы алда</h2>
          <div className="grid gap-4">{up.slice(1).map((o) => <UpCard key={o.id} o={o} now={now} onJoin={() => void join(o.id)} />)}</div>
        </section>
      )}
      {past.length > 0 && <>
        <h2 className="t-section mt-12 mb-4">Өткен олимпиадалар</h2>
        <div className="grid gap-2.5">
          {past.map((o) => {
            const ph = phaseText(o, now);
            return (
              <Link key={o.id} href={`/olympiad/${o.id}`} className="rise paper group flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card bg-mist p-4 transition-colors hover:bg-soft sm:p-5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-violet transition-transform duration-300 group-hover:rotate-[-10deg]"><Trophy size={21} strokeWidth={2.3} aria-hidden /></span>
                <span className="min-w-[200px] flex-1"><span className="block text-[17px] font-bold">{o.title}</span><span className="block text-[14.5px] text-muted">{kzWhen(o.startAt)} · {o.count} қатысушы</span></span>
                {o.mine?.startedAt && <Badge tone="soft">Қатыстым</Badge>}
                <Badge tone={ph.tone}>{ph.text}</Badge>
                <ChevronRight size={20} aria-hidden className="text-muted transition-transform group-hover:translate-x-1" />
              </Link>
            );
          })}
        </div>
      </>}
    </div>
  );
}

/** Бөлімнің басы: түнгі сахна, тербелген медальдар, келесі олимпиадаға дейінгі флип-сағат. */
function ListHero({ next, now, ready, busy, onJoin }: { next?: OlympCard; now: number; ready: boolean; busy: boolean; onJoin: () => void }) {
  const live = !!next && now >= next.startAt;
  const open = !!next && now < lateOf(next);
  return (
    <section className="night lit relative isolate overflow-hidden rounded-hero px-5 pt-5 pb-6 text-white sm:px-10 sm:pt-10 sm:pb-10">
      <div aria-hidden className="stars" />
      <div className="relative grid items-center gap-2 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-6">
        <MedalStage mode="hero" className="h-[210px] sm:h-[280px] lg:order-2 lg:h-[460px]" />
        <div className="relative z-10">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-[14.5px] font-bold">
            {live ? <><LiveDot className="text-[#5ee08f]" />Олимпиада жүріп жатыр</> : <><Medal size={17} strokeWidth={2.4} aria-hidden />Апталық олимпиада</>}
          </p>
          <h1 className="face mt-4 text-[clamp(34px,4.8vw,60px)] leading-[0.98]">Бір уақытта. Бір тапсырма. <span className="text-sun">Әділ жарыс.</span></h1>
          <p className="mt-4 max-w-[34em] text-[17px] leading-relaxed text-white/85">Апта сайын бәріне бір сәтте басталатын тарих олимпиадасы. Жүлдегерлерге — диплом, бүркітке медаль және HiSi курсына жеңілдік, қалғандарына — сертификат.</p>
          {next ? (
            <div className="mt-7 rounded-[26px] bg-white/[0.07] p-4 ring-1 ring-white/12 backdrop-blur-sm sm:p-5">
              <p className="text-[14.5px] font-bold text-white/75">{live ? (open ? "Кіру жабылуына" : "Аяқталуына") : "Келесі олимпиада басталуына"}</p>
              <FlipClock ms={(live ? (open ? lateOf(next) : endOf(next)) : next.startAt) - now} className="mt-2.5" />
              <p className="mt-4 text-[17px] leading-snug font-bold">{next.title}</p>
              <p className="mt-0.5 text-[14.5px] text-white/75">{kzWhen(next.startAt)} · {next.minutes} минут · {next.count} тіркелген</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {next.mine ? <span className="inline-flex h-12 items-center gap-2 rounded-btn bg-[#5ee08f] px-5 font-bold text-ink"><Check size={18} strokeWidth={3} aria-hidden />Тіркелдің</span>
                  : open && <button type="button" disabled={busy} onClick={onJoin} className="cta-3d cta-nudge inline-flex h-12 items-center gap-2 rounded-btn px-6 text-[16px] font-bold disabled:opacity-60">Қатысамын<ArrowRight size={18} strokeWidth={2.6} aria-hidden /></button>}
                <ButtonLink href={`/olympiad/${next.id}`} variant="mist" className="bg-white/12 text-white hover:bg-white/22">{live && open ? "Олимпиадаға кіру" : "Толығырақ"}</ButtonLink>
              </div>
            </div>
          ) : ready ? (
            <p className="mt-7 rounded-[22px] bg-white/[0.07] px-5 py-4 text-[16px] text-white/85 ring-1 ring-white/12">Келесі олимпиаданың уақыты әлі жарияланған жоқ. Жарияланғанда осы жерде кері санақ шығады.</p>
          ) : <div className="mt-7 h-[190px] animate-pulse rounded-[26px] bg-white/[0.07]" />}
        </div>
      </div>
    </section>
  );
}

function UpCard({ o, now, onJoin }: { o: OlympCard; now: number; onJoin: () => void }) {
  const ph = phaseText(o, now);
  const open = now < lateOf(o);
  return (
    <Card className="grid gap-5 rounded-hero p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div>
        <Badge tone={ph.tone}>{ph.text}</Badge>
        <h3 className="face mt-3 text-[clamp(24px,2.6vw,32px)] leading-tight">{o.title}</h3>
        {o.note && <p className="mt-2 max-w-[64ch] text-[16px] leading-relaxed text-muted">{o.note}</p>}
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px] font-medium">
          <span className="inline-flex items-center gap-1.5"><CalendarClock size={17} aria-hidden />{kzWhen(o.startAt)} (Алматы)</span>
          <span className="inline-flex items-center gap-1.5"><Timer size={17} aria-hidden />{o.minutes} минут · {o.size} тапсырма</span>
          <span className="inline-flex items-center gap-1.5"><Users size={17} aria-hidden />{o.count} тіркелген</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {o.mine ? <span className="inline-flex h-12 items-center gap-2 rounded-btn bg-ok-soft px-5 font-bold text-ok"><Check size={18} strokeWidth={3} aria-hidden />Тіркелдің</span> : open && <Button variant="play" onClick={onJoin}>Қатысамын</Button>}
        <ButtonLink href={`/olympiad/${o.id}`} variant="outline">{now >= o.startAt && open ? "Олимпиадаға кіру" : "Толығырақ"}</ButtonLink>
      </div>
    </Card>
  );
}

/* ───────────── Бір олимпиада ───────────── */

function OlympPage({ id }: { id: string }) {
  const [v, setV] = useState<OlympView | null>(null);
  const [off, setOff] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [play, setPlay] = useState<OlympView | null>(null);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const auto = useRef(false);
  const [tick, setTick] = useState(0);
  const p = useProfile();
  const load = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let live = true;
    void api<OlympView>(`/olympiad/${id}`).then((r) => {
      if (!live) return;
      if (r.ok) { setV(r.data); setOff(r.data.now - Date.now()); setErr(null); } else setErr(r.error);
    });
    return () => { live = false; };
  }, [id, tick]);
  const now = useClock(off);
  const end = v ? endOf(v) : 0;
  // 0 — басталмаған, 1 — кіруге болады, 2 — кіру жабық, 3 — бітті, нәтиже есептелуде, 4 — нәтиже
  const stage = !v ? -1 : now < v.startAt ? 0 : now < lateOf(v) ? 1 : now < end ? 2 : now < end + GRACE_MS + 1500 ? 3 : 4;
  const seen = useRef(stage);
  useEffect(() => {
    const t = seen.current !== -1 && stage > seen.current ? setTimeout(load, 300) : undefined;
    seen.current = stage;
    return () => clearTimeout(t);
  }, [stage, load]);

  const begin = useCallback(async (gesture: boolean) => {
    // Компьютерде толық экран: одан шығу жазылады
    if (gesture && matchMedia("(pointer: fine)").matches && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    setBusy(true);
    const r = await api<OlympView>(`/olympiad/${id}`, { method: "POST", body: { t: "start", device: deviceFor(id) } });
    setBusy(false);
    if (r.ok) { setOff(r.data.now - Date.now()); setPlay(r.data); } else { toast(r.error, "bad"); load(); }
  }, [id, load]);

  const ended = useCallback((nv?: OlympView) => { setPlay(null); if (nv) setV(nv); else load(); }, [load]);
  const away = useCallback(() => { setPlay(null); load(); }, [load]);

  // Осы бетте бастаған болса (бет жаңарды), өзі жалғасады
  useEffect(() => {
    if (auto.current || !v?.mine?.startedAt || v.mine.submittedAt || (stage !== 1 && stage !== 2) || !hasDevice(id)) return;
    auto.current = true;
    void begin(false);
  }, [v, stage, id, begin]);

  if (play) return <Play id={id} view={play} off={off} onEnd={ended} onMoved={away} />;
  if (err) return <div className="page py-10"><Empty title="Олимпиада ашылмады" text={err} action={<ButtonLink href="/olympiad">Олимпиадалар</ButtonLink>} /></div>;
  if (!v) return <PageSkeleton />;

  const mine = v.mine;
  const join = async (t: "join" | "leave") => {
    setBusy(true);
    const r = await api<OlympView>(`/olympiad/${id}`, { method: "POST", body: { t } });
    setBusy(false);
    if (r.ok) { setV(r.data); toast(t === "join" ? "Тіркелдің! Басталарда осы бетке кел." : "Тіркелуден бас тарттың"); } else toast(r.error, "bad");
  };

  const finish = kzClock(end);
  const prizes = v.prize && (
    <section className="mt-10">
      <h2 className="t-section mb-1.5">Жүлде</h2>
      <p className="mb-4 max-w-[62ch] text-muted">I–III дәрежеге — диплом және бүркітке медаль, қалғандарына — қатысушы сертификаты. Жеңілдік HiSi курсына жеке промокодпен беріледі, {v.prize.days} күн жарамды.</p>
      <PrizeLadder p={v.prize} />
    </section>
  );
  let main: ReactNode;
  if (v.status === "cancelled") main = <Notice tone="bad">Бұл олимпиада тоқтатылды: өтпейді. Келесі олимпиаданың уақытын «Олимпиадалар» бөлімінен көр.</Notice>;
  else if (stage === 0) main = (
    <>
      {mine ? (
        <div className="grid gap-3">
          <Ticket o={v} nick={p.nick} grade={p.grade} />
          <p className="text-[15px] text-muted">Олимпиада {kzWhen(v.startAt)} басталады, уақыт бәріне бір сәтте — {finish}-де бітеді. <button type="button" disabled={busy} onClick={() => void join("leave")} className="font-bold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink">Тіркелуден бас тарту</button></p>
        </div>
      ) : (
        <Card className="paper flex flex-wrap items-center justify-between gap-5 rounded-hero p-6 sm:p-8">
          <div className="max-w-[46ch]">
            <h2 className="face text-[clamp(24px,2.6vw,30px)] leading-tight">Қатысасың ба?</h2>
            <p className="mt-2 text-[16px] leading-relaxed text-muted">Тіркел де, қатысушы билетіңді ал. Басталған соң {v.late} минутқа дейін кіруге болады, бірақ уақыт бәріне бір сәтте — {finish}-де бітеді.</p>
          </div>
          <button type="button" disabled={busy} onClick={() => void join("join")} className="cta-3d cta-nudge inline-flex h-[58px] items-center gap-2 rounded-btn px-8 text-[18px] font-bold disabled:opacity-60">Қатысамын<ArrowRight size={20} strokeWidth={2.6} aria-hidden /></button>
        </Card>
      )}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Rules v={v} />
        {mine ? <Checklist /> : <section className="rounded-card bg-mist p-5 sm:p-6"><h2 className="mb-3 flex items-center gap-2 text-[18px] font-bold"><Sparkles size={20} aria-hidden />Тапсырма түрлері</h2><Kinds /></section>}
      </div>
      {prizes}
    </>
  );
  else if ((stage === 1 || stage === 2) && mine?.submittedAt) main = (
    <Card className="paper flex flex-wrap items-center gap-5 rounded-hero p-6 sm:p-8">
      <span className="pop-in grid size-16 shrink-0 place-items-center rounded-full bg-ok text-white"><Check size={34} strokeWidth={3} aria-hidden /></span>
      <div className="min-w-[220px] flex-1">
        <h2 className="face text-[clamp(24px,2.6vw,30px)] leading-tight">Жұмысың тапсырылды!</h2>
        <p className="mt-1.5 text-[16px] leading-relaxed text-muted">Дұрыс жауаптар мен алдын ала нәтиже олимпиада біткен соң — {finish}-де осы бетте шығады.</p>
      </div>
    </Card>
  );
  else if ((stage === 1 || stage === 2) && mine?.startedAt) main = (
    <Card className="paper rounded-hero p-6 sm:p-8">
      <h2 className="face text-[clamp(24px,2.6vw,30px)] leading-tight">Олимпиаданы бастағансың</h2>
      <p className="mt-2 max-w-[60ch] text-[16px] leading-relaxed text-muted">Жалғастыру үшін бас. Басқа құрылғыда не басқа бетте ашылған болса, жұмыс осында ауысады, ал ауысу тексеруге жазылады.</p>
      <button type="button" disabled={busy} onClick={() => void begin(true)} className="cta-3d mt-5 inline-flex h-[58px] items-center gap-2 rounded-btn px-8 text-[18px] font-bold disabled:opacity-60">Олимпиаданы жалғастыру<ArrowRight size={20} strokeWidth={2.6} aria-hidden /></button>
    </Card>
  );
  else if (stage === 1) main = (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <Rules v={v} />
      <Card className="paper flex flex-col rounded-hero p-6 sm:p-8">
        <h2 className="face text-[clamp(24px,2.6vw,30px)] leading-tight">Дайынсың ба?</h2>
        <p className="mt-2 text-[16px] leading-relaxed text-muted">{v.size} тапсырма, {v.max} ұпай. Уақыт {finish}-де бітеді: кеш бастасаң, уақыт қосылмайды.</p>
        <Tick checked={agree} onChange={setAgree} className="mt-6">Ережемен таныстым. Олимпиаданы өз бетімше орындаймын.</Tick>
        <button type="button" disabled={!agree || busy} onClick={() => void begin(true)} className={cn("cta-3d mt-6 inline-flex h-[62px] items-center justify-center gap-2 rounded-btn px-8 text-[19px] font-bold disabled:cursor-not-allowed disabled:opacity-50", agree && "cta-nudge")}>Олимпиаданы бастау<ArrowRight size={21} strokeWidth={2.6} aria-hidden /></button>
      </Card>
    </div>
  );
  else if (stage === 2) main = <Notice>Кіру уақыты өтіп кетті: олимпиадаға басталған соң {v.late} минутқа дейін ғана кіруге болады. Нәтиже {kzWhen(end)}-де шығады.</Notice>;
  else if (stage === 3) main = (
    <Card className="paper flex items-center gap-5 rounded-hero p-6 sm:p-8">
      <span className="grid size-16 shrink-0 place-items-center rounded-full bg-soft text-violet"><Hourglass size={30} strokeWidth={2.3} aria-hidden className="hourglass" /></span>
      <div><h2 className="face text-[clamp(24px,2.6vw,30px)] leading-tight">Уақыт бітті</h2><p className="mt-1 text-[16px] text-muted">Нәтиже есептеліп жатыр…</p></div>
    </Card>
  );
  else main = <Over v={v} />;

  const night = v.status !== "cancelled" && stage <= 2;
  const ms = stage === 0 ? v.startAt - now : stage === 1 && !mine?.startedAt ? lateOf(v) - now : end - now;
  const label = stage === 0 ? "Басталуына" : stage === 1 && !mine?.startedAt ? "Кіру жабылуына" : "Аяқталуына";
  const chip = v.status === "cancelled" ? "Тоқтатылды" : stage === 0 ? (mine ? "Тіркелдің" : "Тіркеу ашық") : stage === 1 ? "Олимпиада басталды" : stage === 2 ? "Жүріп жатыр · кіру жабық" : v.status === "final" ? "Нәтиже бекітілді" : "Аяқталды";

  return (
    <div className="page pt-2 pb-16">
      <header className={cn(night ? "night lit relative isolate mb-7 overflow-hidden rounded-hero px-5 pt-5 pb-7 text-white sm:px-10 sm:pt-7 sm:pb-10" : "mb-7")}>
        {night && <div aria-hidden className="stars" />}
        <div className={cn("relative", night && "grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.62fr)]")}>
          <div className="relative z-10">
            <Link href="/olympiad" className={cn("mb-3 inline-flex text-[15px] font-bold", night ? "text-white/70 hover:text-white" : "text-muted hover:text-ink")}>← Олимпиадалар</Link>
            <p className={cn("mb-3 flex w-fit items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] font-bold", night ? "bg-white/12" : "bg-mist")}>
              {stage === 1 || stage === 2 ? <LiveDot className="text-[#5ee08f]" /> : <Medal size={16} strokeWidth={2.4} aria-hidden />}{chip}
            </p>
            <h1 className="face text-[clamp(30px,4vw,50px)] leading-[1.02]">{v.title}</h1>
            {v.note && <p className={cn("mt-3 max-w-[60ch] text-[17px] leading-relaxed", night ? "text-white/80" : "text-muted")}>{v.note}</p>}
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px] font-medium">
              <span className="inline-flex items-center gap-1.5"><CalendarClock size={17} aria-hidden />{kzWhen(v.startAt)} (Алматы)</span>
              <span className="inline-flex items-center gap-1.5"><Timer size={17} aria-hidden />{v.minutes} минут · {v.size} тапсырма · {v.max} ұпай</span>
              <span className="inline-flex items-center gap-1.5"><Users size={17} aria-hidden />{v.count} тіркелген</span>
            </p>
            {night && (
              <div className="mt-6">
                <p className="mb-2.5 text-[14.5px] font-bold text-white/75">{label}</p>
                <FlipClock ms={ms} />
              </div>
            )}
          </div>
          {night && <MedalStage mode="hero" className="hidden h-[340px] lg:block" />}
        </div>
      </header>
      {main}
    </div>
  );
}

/** Тапсырма түрлері: олимпиадада не күтіп тұрғанын алдын ала көрсетеді. */
function Kinds() {
  const list: { k: keyof typeof KIND; icon: typeof Timer; tone: string }[] = [
    { k: "quiz", icon: ListChecks, tone: "bg-sun text-ink" }, { k: "order", icon: Hourglass, tone: "bg-violet text-white" }, { k: "match", icon: Link2, tone: "bg-blue text-white" },
    { k: "map", icon: MapPin, tone: "bg-teal text-ink" }, { k: "source", icon: ScrollText, tone: "bg-orange text-ink" },
  ];
  return (
    <ul className="grid gap-2">
      {list.map((x) => (
        <li key={x.k} className="flex items-center gap-3 rounded-[16px] bg-white px-3.5 py-2.5">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", x.tone)}><x.icon size={18} strokeWidth={2.4} aria-hidden /></span>
          <span><span className="block text-[15.5px] font-bold">{KIND[x.k].title}</span><span className="block text-[14px] text-muted">{KIND[x.k].hint}</span></span>
        </li>
      ))}
    </ul>
  );
}

function Rules({ v }: { v: OlympCard }) {
  const list = [
    { icon: Timer, text: `Олимпиада бәріне бір уақытта басталып, бір уақытта бітеді: ${v.minutes} минут. Басталған соң ${v.late} минутқа дейін кіруге болады.` },
    { icon: SaveIcon, text: "Жауап таңдаған сәтте сақталады. Уақыт біткенше жауабыңды өзгерте аласың." },
    { icon: MonitorSmartphone, text: "Олимпиаданы бір құрылғыда, бір бетте аш. Басқа бетке не қолданбаға ауысу, мәтін көшіру мен қою, толық экраннан шығу жазылады. Камера қолданылмайды." },
    { icon: ShieldCheck, text: "Белгісі көп жұмысты әкімші тексереді. Ереже бұзылса, нәтиже есепке алынбайды." },
    { icon: Users, text: "Орын сыныбыңның ішінде анықталады: ұпайы көп жоғары, ұпай тең болса — тезірек аяқтаған." },
    { icon: BadgeCheck, text: "Дұрыс жауаптар мен алдын ала нәтиже олимпиада біткен соң шығады. Дипломдар нәтиже бекітілгенде беріледі." },
  ];
  return (
    <section className="rounded-card bg-mist p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-[18px] font-bold"><ShieldCheck size={20} aria-hidden />Ереже</h2>
      <ul className="mt-3 grid gap-2.5 text-[15.5px] leading-relaxed">
        {list.map((x) => <li key={x.text} className="flex gap-3"><span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-white text-violet"><x.icon size={15} strokeWidth={2.5} aria-hidden /></span><span>{x.text}</span></li>)}
      </ul>
    </section>
  );
}

/* ───────────── Олимпиада жүрісі ───────────── */

type Save = "saving" | "saved" | "error";

/** Осы экранды апталық ҰБТ да қолданады (screens/weekly): мекенжайы мен сөздері ғана бөлек. */
export interface Words { name: string; page: string; after: string; offline?: boolean; /** Мәтінге берілген әр сұрақ бөлек ұяшықта тұрады */ split?: boolean }
const OLYMP: Words = { name: "Олимпиада", page: "Олимпиада бетінен", after: "Нәтиже олимпиада біткен соң шығады." };

/** Камерасыз прокторинг: беттен шығу, басқа терезе, көшіру/қою, толық экраннан шығу. Тек түрі мен ұзақтығы жіберіледі. */
function useProctor(base: string, w: Words, device: string, onFlag: (text: string) => void) {
  useEffect(() => {
    const queue: { kind: string; ms?: number }[] = [];
    let hiddenAt = 0, blurAt = 0, full = !!document.fullscreenElement;
    const flush = () => { if (!queue.length) return; const list = queue.splice(0, 20); void api(base, { method: "POST", body: { t: "events", device, list } }).then((r) => { if (!r.ok && r.status === 0 && queue.length < 200) queue.unshift(...list); }); };
    const push = (kind: string, ms?: number) => { queue.push(ms === undefined ? { kind } : { kind, ms: Math.min(Math.round(ms), 10_800_000) }); };
    const vis = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (!hiddenAt) return;
      push("hidden", Date.now() - hiddenAt);
      hiddenAt = 0; blurAt = 0;
      flush();
      onFlag(`${w.page} шықтың — бұл жазылды. ${w.name} біткенше басқа бетке не қолданбаға ауыспа.`);
    };
    const blur = () => { if (document.visibilityState === "visible") blurAt = Date.now(); };
    const focus = () => {
      if (!blurAt || hiddenAt) return;
      const ms = Date.now() - blurAt;
      blurAt = 0;
      if (ms < 1500) return;
      push("blur", ms);
      flush();
      onFlag("Басқа терезеге ауыстың — бұл жазылды.");
    };
    const copy = (e: ClipboardEvent) => { e.preventDefault(); push("copy"); onFlag(`${w.name} кезінде мәтін көшіруге болмайды — бұл жазылды.`); };
    const paste = (e: ClipboardEvent) => { e.preventDefault(); push("paste"); onFlag(`${w.name} кезінде мәтін қоюға болмайды — бұл жазылды.`); };
    const menu = (e: MouseEvent) => e.preventDefault();
    const fs = () => {
      const on = !!document.fullscreenElement;
      if (full && !on) { push("fullscreen"); flush(); onFlag("Толық экраннан шықтың — бұл жазылды."); }
      full = on;
    };
    let offAt = navigator.onLine ? 0 : Date.now();
    const gone = () => { offAt = Date.now(); };
    const back = () => { if (!offAt) return; if (w.offline) push("offline", Date.now() - offAt); offAt = 0; flush(); };
    const leave = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("blur", blur);
    window.addEventListener("focus", focus);
    document.addEventListener("copy", copy);
    document.addEventListener("cut", copy);
    document.addEventListener("paste", paste);
    document.addEventListener("contextmenu", menu);
    document.addEventListener("fullscreenchange", fs);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("offline", gone);
    window.addEventListener("online", back);
    const t = setInterval(flush, 4000);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focus", focus);
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", copy);
      document.removeEventListener("paste", paste);
      document.removeEventListener("contextmenu", menu);
      document.removeEventListener("fullscreenchange", fs);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("offline", gone);
      window.removeEventListener("online", back);
      clearInterval(t);
      flush();
    };
  }, [base, w, device, onFlag]);
}

/** Сұрақ нөмірлері. Апталық сынақта 20 сұраққа дейін барлық нөмір телефонда да бірден көрінеді, көп болса, қатар жылжып, ағымдағы нөмір ортада тұрады. */
function Cells({ list, i, split, answers, go }: { list: Cell[]; i: number; split: boolean; answers: Record<number, Answer>; go: (j: number) => void }) {
  const all = split && list.length <= 20;
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = row.current, on = box?.children[i] as HTMLElement | undefined;
    if (box && on && box.scrollWidth > box.clientWidth) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.clientWidth) / 2 });
  }, [i]);
  return (
    <nav ref={row} aria-label={split ? "Сұрақтар" : "Тапсырмалар"} className={cn("-mx-1.5 mt-1.5 p-1.5", all ? "grid grid-cols-10 justify-items-center gap-y-2 sm:flex sm:flex-wrap sm:gap-1.5" : "no-bar relative flex gap-1.5 overflow-x-auto")}>
      {list.map((x, j) => {
        const has = cellDone(x, answers[x.t.n]);
        return <button key={`${x.t.n}:${x.j}`} type="button" aria-current={j === i ? "step" : undefined} aria-label={`${j + 1}-${split ? "сұрақ" : "тапсырма"}${has ? ", жауап берілді" : ""}`} onClick={() => go(j)}
          className={cn("tabular grid shrink-0 place-items-center rounded-full font-black transition-[background-color,color,box-shadow] duration-300", all ? "relative aspect-square w-full max-w-[30px] text-[13.5px] before:absolute before:-inset-x-[3px] before:-inset-y-1 sm:w-11 sm:max-w-none sm:text-[15px]" : "size-11 text-[15px]", has ? "pop-in bg-violet text-white" : "bg-mist text-ink hover:bg-soft", j === i && (all ? "ring-2 ring-ink ring-offset-1 sm:ring-[3px] sm:ring-offset-2" : "ring-[3px] ring-ink ring-offset-2"))}>{j + 1}</button>;
      })}
    </nav>
  );
}

export function Play({ id, base = `/olympiad/${id}`, words = OLYMP, view, off, onEnd, onMoved }: { id: string; base?: string; words?: Words; view: OlympView; off: number; onEnd: (v?: OlympView) => void; onMoved: () => void }) {
  const device = useMemo(() => deviceFor(id), [id]);
  const [answers, setAnswers] = useState<Record<number, Answer>>(view.answers ?? {});
  const [saves, setSaves] = useState<Record<number, Save>>({});
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [ask, setAsk] = useState(false);
  const [moved, setMoved] = useState(false);
  const [warn, setWarn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useClock(off, 500);
  const end = endOf(view);
  const left = end - now;
  const latest = useRef(answers);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [queued, setQueued] = useState(0);
  // Ата-бет әр секунд қайта сызылады: onEnd бір-ақ рет шақырылуы үшін ref арқылы
  const endRef = useRef(onEnd);
  const fired = useRef(false);
  useEffect(() => { endRef.current = onEnd; }, [onEnd]);
  useEffect(() => { latest.current = answers; }, [answers]);
  useProctor(base, words, device, setWarn);
  useFocusMode(true);
  const close = useCallback((nv?: OlympView) => { if (fired.current) return; fired.current = true; endRef.current(nv); }, []);
  // Байланыс үзілсе, жауап 3 секундтан соң қайта жіберіледі
  const again = useRef<(n: number) => Promise<boolean>>(async () => false);

  const send = useCallback(async (n: number): Promise<boolean> => {
    timers.current.delete(n);
    setQueued(timers.current.size);
    const value = latest.current[n] ?? null;
    setSaves((s) => ({ ...s, [n]: "saving" }));
    const r = await api(base, { method: "POST", body: { t: "answer", device, n, value } });
    if (r.ok) { setSaves((s) => ({ ...s, [n]: "saved" })); return true; }
    setSaves((s) => ({ ...s, [n]: "error" }));
    if (r.status === 409 && /басқа құрылғыда/.test(r.error)) { setMoved(true); return false; }
    if (r.status === 409) { toast(r.error, "bad"); close(); return false; }
    if (r.status === 0 || r.status >= 500 || r.status === 429) { timers.current.set(n, setTimeout(() => void again.current(n), 3000)); setQueued(timers.current.size); }
    else toast(r.error, "bad");
    return false;
  }, [base, device, close]);
  useEffect(() => { again.current = send; }, [send]);

  const change = (n: number, a: Answer) => {
    setAnswers((x) => ({ ...x, [n]: a }));
    latest.current = { ...latest.current, [n]: a };
    clearTimeout(timers.current.get(n));
    timers.current.set(n, setTimeout(() => void send(n), 350));
    setQueued(timers.current.size);
  };

  /** Кезекте тұрған жауаптарды бірден жібереді. */
  const flushAll = useCallback(async () => {
    const pending = [...timers.current.keys()];
    for (const n of pending) clearTimeout(timers.current.get(n));
    await Promise.all(pending.map((n) => send(n)));
  }, [send]);

  // Уақыт бітті: соңғы жауаптар жіберіліп, нәтиже бетіне өтеді
  const over = left <= 0;
  useEffect(() => {
    if (!over) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    void flushAll().then(() => { t = setTimeout(() => close(), 1200); });
    return () => clearTimeout(t);
  }, [over, flushAll, close]);

  useEffect(() => { if (!warn) return; const t = setTimeout(() => setWarn(null), 7000); return () => clearTimeout(t); }, [warn]);

  const finish = async () => {
    setBusy(true);
    await flushAll();
    const r = await api<OlympView>(base, { method: "POST", body: { t: "finish", device } });
    setBusy(false); setAsk(false);
    if (r.ok) { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); close(r.data); return; }
    if (r.status === 409 && /басқа құрылғыда/.test(r.error)) setMoved(true); else toast(r.error, "bad");
  };

  const split = !!words.split;
  const cells = cellsOf(view.tasks ?? [], split);
  const cell = cells[i], t = cell?.t;
  const done = cells.filter((x) => cellDone(x, answers[x.t.n])).length;
  const saving = Object.values(saves).some((x) => x === "saving") || queued > 0;
  const failed = Object.values(saves).some((x) => x === "error");

  const go = (j: number) => { setDir(j >= i ? 1 : -1); setI(j); };
  const total = view.minutes * 60_000;
  const hot = left < 5 * 60_000;
  return (
    <div className="page select-none pt-2 pb-16" onCopy={(e) => e.preventDefault()}>
      <div className="sticky top-0 z-20 -mx-[clamp(14px,2vw,24px)] mb-5 border-b border-line bg-white/95 px-[clamp(14px,2vw,24px)] pt-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 truncate text-[16px] font-bold">{view.title}</p>
          <span className={cn("face tabular inline-flex items-center gap-2 rounded-full py-1.5 pr-4 pl-1.5 text-[22px] leading-none transition-colors duration-500", left < 60_000 ? "beat bg-bad text-white" : hot ? "bg-bad-soft text-bad" : "bg-soft text-brand-dark")} aria-label={`Қалған уақыт: ${clockText(left)}`}>
            <TimeRing part={Math.max(0, left) / total} />{clockText(left)}
          </span>
          {(done > 0 || failed || saving) && <span role="status" className={cn("inline-flex items-center gap-1.5 text-[14px] font-bold", failed ? "text-bad" : "text-muted")}>{failed ? "Сақталмады, қайталап жатыр" : saving ? <><Loader size={15} className="animate-spin" aria-hidden />Сақталып жатыр…</> : <><Check size={15} strokeWidth={3} aria-hidden className="pop-in text-ok" />Сақталды</>}</span>}
          <Button size="sm" variant="primary" onClick={() => setAsk(true)}>Аяқтау</Button>
        </div>
        <Cells list={cells} i={i} split={split} answers={answers} go={go} />
        {/* Жауап берілген тапсырмалардың үлесі */}
        <div aria-hidden className="-mx-[clamp(14px,2vw,24px)] mt-1.5 h-[4px] bg-line/60"><div className="h-full rounded-r-full bg-[linear-gradient(90deg,var(--color-violet),var(--color-orange))] transition-[width] duration-500 ease-out-soft" style={{ width: `${cells.length ? (done / cells.length) * 100 : 0}%` }} /></div>
      </div>
      {warn && <Notice tone="bad" className="settle mb-4">{warn}</Notice>}
      <AnimatePresence mode="wait" initial={false} custom={dir}>
        {t && (
          <motion.div key={t.n} custom={dir} variants={SLIDE} initial="in" animate="on" exit="out" transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
            <Card className="rounded-hero p-5 sm:p-8">
              <TaskHead task={t} i={i} total={cells.length} one={cell.j !== null} />
              {/* Хронология мен сәйкестендірудің нұсқауы тапсырманың өз ішінде тұр */}
              {t.kind !== "order" && t.kind !== "match" && <p className="-mt-2 mb-4 text-[14.5px] text-muted">{cell.j === null ? KIND[t.kind].hint : "Мәтінді оқып, сұраққа жауап бер."}</p>}
              <TaskBody task={t} value={answers[t.n]} onChange={over ? undefined : (a) => change(t.n, a)} only={cell.j ?? undefined} />
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" disabled={i === 0} onClick={() => go(i - 1)}><ArrowLeft size={18} strokeWidth={2.6} aria-hidden />Алдыңғы</Button>
        <span className="tabular text-[15px] font-bold text-muted max-sm:order-first max-sm:w-full max-sm:text-center">Жауап берілді: {done} / {cells.length}</span>
        {i < cells.length - 1 ? <Button onClick={() => go(i + 1)}>Келесі<ArrowRight size={18} strokeWidth={2.6} aria-hidden /></Button> : <Button variant="play" onClick={() => setAsk(true)}>Аяқтау<Flag size={17} strokeWidth={2.6} aria-hidden /></Button>}
      </div>
      <Dialog open={ask} onOpenChange={setAsk} title="Жұмысты тапсырасың ба?" text={done < cells.length ? `${cells.length - done} ${split ? "сұраққа" : "тапсырмаға"} жауап берілмеген. Тапсырған соң жауапты өзгерту мүмкін емес.` : `Тапсырған соң жауапты өзгерту мүмкін емес. ${words.after}`}>
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setAsk(false)}>Жалғастыру</Button><Button variant="play" disabled={busy} onClick={() => void finish()}>Тапсыру</Button></div>
      </Dialog>
      <Dialog open={moved} onOpenChange={() => undefined} title={`${words.name} басқа жерде ашылды`} text="Жұмысың басқа құрылғыда не басқа бетте ашылған. Осы жерде жалғастырсаң, жұмыс осында ауысады, ал ауысу тексеруге жазылады.">
        <Button variant="play" onClick={() => { setMoved(false); onMoved(); }}>Түсіндім</Button>
      </Dialog>
      {over && <div className="fixed inset-0 z-50 grid place-items-center bg-ink/60 p-6 backdrop-blur-sm"><Card className="settle grid justify-items-center rounded-hero p-8 text-center"><span className="grid size-16 place-items-center rounded-full bg-soft text-violet"><Hourglass size={30} strokeWidth={2.3} aria-hidden className="hourglass" /></span><p className="face mt-4 text-[30px]">Уақыт бітті</p><p className="mt-2 text-muted">Жауаптарың сақталып жатыр…</p></Card></div>}
    </div>
  );
}

/** Тапсырма ауысқанда: келесіге — оңнан, алдыңғыға — солдан */
const SLIDE = {
  in: (d: number) => ({ opacity: 0, x: d * 44 }),
  on: { opacity: 1, x: 0 },
  out: (d: number) => ({ opacity: 0, x: d * -44 }),
};

/** Қалған уақыттың шеңбері */
function TimeRing({ part }: { part: number }) {
  const R = 9, C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[26px] -rotate-90">
      <circle cx="12" cy="12" r={R} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3.4" />
      <circle cx="12" cy="12" r={R} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, part))} className="transition-[stroke-dashoffset] duration-500 ease-linear" />
    </svg>
  );
}

/* ───────────── Нәтиже ───────────── */

/** Біткен жұмыстың жауаптары: оқушының таңдауы мен дұрысы. */
/** split — нөмірлер сұрақ бойынша: мәтін бір карточкада тұрады, нөмірі «11–15 / 20» болып жазылады. */
export function Review({ v, split = false }: { v: Pick<OlympView, "tasks" | "answers" | "review">; split?: boolean }) {
  const [all, setAll] = useState(false);
  if (!v.tasks || !v.review) return null;
  const cells = cellsOf(v.tasks, split);
  return (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="t-section">Жауаптарың</h2>
            <Button variant="outline" onClick={() => setAll(!all)}>{all ? "Жасыру" : "Дұрыс жауаптарды көру"}</Button>
          </div>
          {all && <div className="grid gap-4">{v.tasks.map((t) => {
            const i = cells.findIndex((x) => x.t === t), to = i + cells.filter((x) => x.t === t).length;
            const m = v.review!.find((x) => x.n === t.n);
            return (
              <Card key={t.n} className="rounded-hero p-5 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-2"><TaskHead task={t} i={i} to={to} total={cells.length} /><Badge tone={m && m.got === m.max ? "ok" : m && m.got > 0 ? "soft" : "bad"}>{m?.got ?? 0} / {m?.max ?? 0}</Badge></div>
                <TaskBody task={t} value={v.answers?.[t.n]} review={m} first={split ? i + 1 : 1} />
                {/* Олимпиада аяқталған соң ғана: тест сұрағына қате жауап берілсе, HiSi AI түсіндіре алады */}
                {t.kind === "quiz" && m && m.got < m.max && typeof m.key === "number" && <AiExplain leave tone="soft" ask={{ question: t.q, right: t.options[m.key], picked: typeof v.answers?.[t.n] === "number" ? t.options[v.answers[t.n] as number] : null }} className="mt-4" />}
              </Card>
            );
          })}</div>}
        </section>
  );
}

function Over({ v }: { v: OlympView }) {
  const r = v.result;
  const me = v.board?.flatMap((g) => g.rows).find((x) => x.me);
  return (
    <>
      {r ? <ResultCard v={v} grade={me?.grade} /> : <Notice className="mb-2">Сен бұл олимпиадаға қатыспадың. Келесі олимпиадаға «Олимпиадалар» бөлімінен тіркел.</Notice>}
      {r && !r.prelim && !r.dq && (r.xp || r.diploma || r.promo) && <Rewards v={v} />}
      <Review v={v} />
      {v.board && v.board.length > 0 && (
        <section className="mt-10">
          <h2 className="t-section mb-1.5">Нәтижелер кестесі</h2>
          <p className="mb-4 text-muted">{v.status === "final" ? "Бекітілген нәтиже." : "Алдын ала нәтиже: әкімші тексерген соң өзгеруі мүмкін."} Әр сыныптың алғашқы 20 орны, тек ойын аттары.</p>
          <div className="grid gap-5 lg:grid-cols-2">
            {v.board.map((g) => (
              <Card key={g.grade} className="overflow-x-auto rounded-card p-0">
                <p className="px-5 pt-4 text-[17px] font-bold">{g.grade}</p>
                <Podium rows={g.rows} className="mx-5 mt-4 border-b border-line" />
                <table className="w-full text-left text-[15px]">
                  <caption className="sr-only">{g.grade}: нәтижелер кестесі</caption>
                  <thead className="text-[13.5px] text-muted"><tr>{["Орын", "Ойыншы", "Ұпай", "Уақыт"].map((h) => <th key={h} scope="col" className="px-5 py-2.5 font-bold">{h}</th>)}</tr></thead>
                  <tbody>{g.rows.map((x) => <tr key={`${x.place}-${x.nick}`} className={cn("border-t border-line", x.me && "bg-soft font-bold")}><td className="tabular px-5 py-2.5 font-black">{x.place}</td><td className="px-5 py-2.5">{x.nick}{x.region ? <span className="block text-[13px] font-normal text-muted">{x.region}</span> : null}</td><td className="tabular px-5 py-2.5">{x.got} / {x.max}</td><td className="tabular px-5 py-2.5">{clockText(x.ms)}</td></tr>)}</tbody>
                </table>
              </Card>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ResultCard({ v, grade }: { v: OlympView; grade?: string }) {
  const r = v.result!;
  const deg = r.degree ? DEGREE[r.degree] : null;
  const kind = r.degree && r.degree !== "part" ? MEDAL_OF[r.degree] : null;
  const won = !r.prelim && !r.dq && !!kind;
  // Жүлде алғанын алғаш көргенде конфетти. Белгі таймер іске асқанда ғана жазылады (StrictMode-та да бір рет).
  const [party, setParty] = useState(false);
  useEffect(() => {
    if (!won) return;
    const k = `historica:olymp:${v.id}:cheer`;
    try { if (localStorage.getItem(k)) return; } catch { return; }
    const a = setTimeout(() => { try { localStorage.setItem(k, "1"); } catch { /* жабық болса, келесі жолы тағы */ } setParty(true); }, 900);
    const b = setTimeout(() => setParty(false), 7500);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [won, v.id]);
  return (
    <section className="night lit relative isolate overflow-hidden rounded-hero px-5 py-6 text-white sm:px-9 sm:py-9">
      <div aria-hidden className="stars" />
      {party && <Confetti />}
      <div className="relative grid items-center gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div>
          <p className="flex w-fit items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-[14px] font-bold">{r.prelim ? <Hourglass size={15} strokeWidth={2.5} aria-hidden /> : <BadgeCheck size={16} strokeWidth={2.5} aria-hidden />}{r.prelim ? "Алдын ала нәтиже" : "Бекітілген нәтиже"}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-7 gap-y-4">
            <ScoreRing percent={r.percent} className="size-[148px] shrink-0 sm:size-[168px]">
              <span className="face block text-[44px] leading-none sm:text-[50px]"><CountUp value={r.got} /></span>
              <span className="mt-1 block text-[14px] font-bold text-white/70">/ {r.max} ұпай</span>
            </ScoreRing>
            <div>
              <p className="face tabular text-[clamp(44px,5.4vw,68px)] leading-none">{String(r.percent).replace(".", ",")}%</p>
              <p className="tabular mt-2 text-[16px] font-bold text-white/80">{r.answered} тапсырмаға жауап · {clockText(r.ms)}</p>
            </div>
          </div>
          {r.dq ? <p className="mt-6 rounded-[20px] bg-coral/20 px-5 py-4 text-[16px] leading-relaxed font-medium ring-1 ring-coral/50">Жұмысың ереже бұзылғандықтан есепке алынбады: орын, диплом мен жеңілдік берілмейді.</p> : r.place ? (
            <div className="mt-6">
              <p className="text-[19px] leading-snug font-bold">{grade ?? "Сынып"} ішінде <span className="face text-[30px] text-sun">{r.place}-орын</span> <span className="font-medium text-white/70">({r.of} қатысушы)</span></p>
              {deg && <p className="pop-in mt-3 inline-flex items-center gap-2 rounded-full bg-sun px-4 py-2 text-[16px] font-black text-ink" style={{ animationDelay: "1.2s" }}>{kind ? <Medal size={18} strokeWidth={2.6} aria-hidden /> : <ScrollText size={18} strokeWidth={2.6} aria-hidden />}{deg.title}</p>}
            </div>
          ) : <p className="mt-6 text-white/80">Бірде-бір тапсырмаға жауап берілмегендіктен, нәтиже кестеге кірмеді.</p>}
          {r.prelim && !r.dq && <p className="mt-4 max-w-[52ch] text-[14.5px] leading-relaxed text-white/70">Әкімші прокторинг белгілерін тексеріп, нәтижені бекіткенде орын, диплом, XP мен промокод беріледі.</p>}
        </div>
        {kind && !r.dq && (won
          ? <MedalStage mode="drop" kind={kind} className="mx-auto aspect-square w-full max-w-[360px]" />
          : (
            <div className="relative mx-auto grid aspect-square w-full max-w-[300px] place-items-center">
              <MedalCoin kind={kind} className="w-[44%] opacity-35 grayscale" />
              <p className="absolute bottom-[8%] inline-flex items-center gap-1.5 rounded-full bg-white/12 px-4 py-1.5 text-[14px] font-bold"><Lock size={14} strokeWidth={2.6} aria-hidden />Бекітілгенде беріледі</p>
            </div>
          ))}
        {r.degree === "part" && !r.dq && (
          <div className="paper float-y mx-auto grid w-full max-w-[260px] justify-items-center gap-2 rounded-[26px] bg-white p-6 text-center text-ink shadow-[0_24px_50px_-20px_rgb(0_0_0/0.6)]">
            <span className="grid size-16 place-items-center rounded-full bg-soft text-violet"><ScrollText size={32} strokeWidth={2.2} aria-hidden /></span>
            <p className="face text-[22px] leading-tight">Қатысушы сертификаты</p>
            <p className="text-[14px] text-muted">{r.prelim ? "Нәтиже бекітілгенде беріледі" : "Сертификатың дайын"}</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Бекітілген жүлде: XP, медаль, диплом және промокод. */
function Rewards({ v }: { v: OlympView }) {
  const r = v.result!;
  const kind = r.degree && r.degree !== "part" ? MEDAL_OF[r.degree] : null;
  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="grid content-start gap-3">
        {r.xp ? (
          <div className="settle flex items-center gap-4 rounded-card bg-mist p-4 sm:p-5">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sun text-ink"><Zap size={24} strokeWidth={2.4} fill="currentColor" aria-hidden /></span>
            <p className="min-w-0 flex-1"><span className="face tabular block text-[28px] leading-none">+<CountUp value={r.xp} /> XP</span><span className="text-[14.5px] text-muted">Профиліңе жазылды</span></p>
          </div>
        ) : null}
        {kind && (
          <Link href="/shop" className="settle group flex items-center gap-4 rounded-card bg-mist p-4 transition-colors hover:bg-soft sm:p-5">
            <MedalCoin kind={kind} className="sway w-11 shrink-0" />
            <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold">Бүркітіңе медаль берілді</span><span className="text-[14.5px] text-muted">«Магазин» → «Бүркітім»: кигізіп көр</span></span>
            <ChevronRight size={20} aria-hidden className="text-muted transition-transform group-hover:translate-x-1" />
          </Link>
        )}
        {r.diploma && <ButtonLink href={`/olympiad/${v.id}/diploma`} size="lg" className="shine relative isolate overflow-hidden"><BadgeCheck size={20} aria-hidden />{r.degree === "part" ? "Сертификатты ашу" : "Дипломды ашу"}</ButtonLink>}
      </div>
      {r.promo && <Promo v={v} />}
    </div>
  );
}

/** Жеңілдік купоны: сол жақта пайыз, оң жақта жеке промокод. */
function Promo({ v }: { v: OlympView }) {
  const p = v.result!.promo!;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(p.code); setCopied(true); toast("Промокод көшірілді"); setTimeout(() => setCopied(false), 2000); } catch { toast("Көшірілмеді: кодты қолмен жаз.", "bad"); }
  };
  const text = `Сәлеметсіз бе! HiSi олимпиадасының промокоды: ${p.code}. Курсқа ${p.off}% жеңілдікпен жазылғым келеді.`;
  const ok = !p.usedAt && p.until >= v.now;
  return (
    <div className={cn("settle relative grid overflow-hidden rounded-[26px] bg-ink text-white sm:grid-cols-[150px_minmax(0,1fr)]", !ok && "opacity-75")}>
      <span aria-hidden className="ticket-notch top-[-14px] left-[136px] hidden sm:block" />
      <span aria-hidden className="ticket-notch bottom-[-14px] left-[136px] hidden sm:block" />
      <div className="grid place-content-center justify-items-center bg-sun px-5 py-5 text-center text-ink">
        <span className="face tabular text-[48px] leading-none">−{p.off}%</span>
        <span className="mt-1 text-[12px] font-black tracking-[0.14em] uppercase">жеңілдік</span>
      </div>
      <div className="p-5 sm:p-6">
        <p className="text-[14px] font-bold text-white/70">HiSi курсына жеке промокод</p>
        <button type="button" onClick={() => void copy()} aria-label={`Промокодты көшіру: ${p.code}`} className="group mt-1 inline-flex items-center gap-2.5 rounded-[12px] border-2 border-dashed border-white/30 px-3 py-1.5 transition-colors hover:border-sun">
          <span className="tabular text-[24px] font-black tracking-[0.08em] select-all sm:text-[26px]">{p.code}</span>
          {copied ? <Check size={18} strokeWidth={3} aria-hidden className="pop-in text-[#5ee08f]" /> : <Copy size={18} aria-hidden className="opacity-60 transition-opacity group-hover:opacity-100" />}
        </button>
        <p className="mt-2 text-[14px] text-white/70">{p.usedAt ? `Қолданылған: ${kzDay(p.usedAt)}` : p.until < v.now ? "Мерзімі өтіп кеткен" : `${kzDay(p.until)} дейін жарамды`}</p>
        {ok && v.manager && <a href={tgLink(v.manager, text)} target="_blank" rel="noopener noreferrer" className="cta-3d mt-4 inline-flex h-12 items-center gap-2 rounded-btn px-6 text-[16px] font-bold"><Send size={17} strokeWidth={2.5} aria-hidden />Жеңілдікті алу</a>}
        {ok && <p className="mt-3 text-[13.5px] leading-relaxed text-white/65">{v.manager ? "Батырма Telegram-да менеджерге хабарлама ашады: промокод ішінде дайын тұрады. Жіберу-жібермеуді өзің шешесің." : "Промокодты HiSi менеджеріне жібер: ол кодты тексеріп, курсқа жазады."}</p>}
      </div>
    </div>
  );
}

/* ───────────── Диплом ───────────── */

function DiplomaScreen({ id }: { id: string }) {
  const p = useProfile();
  const [d, setD] = useState<Diploma | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, keep] = useCertName(`historica:certname:${p.id}`);
  useEffect(() => {
    let live = true;
    void api<{ diploma: Diploma }>(`/olympiad/${id}?diploma`).then((r) => { if (!live) return; if (r.ok) setD(r.data.diploma); else setErr(r.error); });
    return () => { live = false; };
  }, [id]);
  const links = useMemo<CertLinks | null>(() => (d ? { site: location.origin, verify: `${location.origin}/cert/${d.code}` } : null), [d]);
  const shapes = useMemo(() => (d && links ? diplomaShapes(d, name, links) : []), [d, links, name]);
  if (err) return <div className="page py-10"><Empty title="Диплом ашылмады" text={err} action={<ButtonLink href={`/olympiad/${id}`}>Олимпиада бетіне</ButtonLink>} /></div>;
  if (!d || !links) return <div className="page grid gap-6 pt-2 pb-16 lg:grid-cols-[minmax(0,1fr)_340px]"><Skeleton className="aspect-[794/1123] w-full rounded-card" /><Skeleton className="h-[420px] rounded-hero" /></div>;
  const part = d.degree === "part";
  const save = async () => {
    if (!PDF_READY) { toast("PDF сайттың толық нұсқасында жүктеледі."); return; }
    setBusy(true);
    try { await savePdf(shapes, `HiSi · ${d.code}`, `HiSi-${d.code}.pdf`, "HiSi олимпиадасының дипломы. Ресми мемлекеттік олимпиада дипломы емес."); } catch { toast("PDF жасалмады. Қайталап көр.", "bad"); } finally { setBusy(false); }
  };
  // Тексеру бетінің сілтемесі: онда тек бүркеншік ат, сынып пен нәтиже көрінеді
  const share = async () => {
    const text = `HiSi олимпиадасы: ${DEGREE[d.degree].title}, ${d.place}-орын. Тексеру:`;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: `HiSi · ${part ? "Сертификат" : "Диплом"}`, text, url: links.verify }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${links.verify}`); toast("Сілтеме көшірілді: досыңа жібере аласың"); } catch { toast("Көшірілмеді. Сілтеме: QR кодтың жанында.", "bad"); }
  };
  return (
    <div className="page pt-2 pb-16">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
        <aside className="rounded-hero bg-mist p-6 sm:p-7 lg:sticky lg:top-[100px] lg:order-2">
          <p className="text-[15px] font-bold text-muted">Олимпиада · {certDate(d.startAt)}</p>
          <h1 className="face mt-1 text-[34px] leading-[1.05]">{part ? "Сертификат" : "Диплом"}</h1>
          <p className="mt-2 text-[17px] font-bold">{DEGREE[d.degree].title} · {d.place}-орын</p>
          <p className="tabular mt-0.5 text-[15px] text-muted">{d.code}</p>
          <Field label="Дипломдағы аты-жөнің" hint="Міндетті емес. Тек осы құрылғыда сақталады, серверге жіберілмейді. Бос қалса, бүркеншік атың жазылады." className="mt-6">{(fid) => <Input id={fid} value={name} maxLength={60} autoComplete="name" placeholder={p.nick} onChange={(e) => keep(e.target.value)} />}</Field>
          <div className="mt-6 grid gap-2.5">
            <Button size="lg" onClick={() => void save()} disabled={busy}><Download size={20} strokeWidth={2.4} aria-hidden />{busy ? "PDF жасалып жатыр…" : "PDF жүктеу"}</Button>
            <Button size="lg" variant="play" onClick={() => void share()}><Share2 size={20} strokeWidth={2.4} aria-hidden />Бөлісу</Button>
            <ButtonLink href={`/olympiad/${id}`} size="lg" variant="outline">Олимпиада бетіне</ButtonLink>
          </div>
          <p className="mt-5 text-[14.5px] leading-relaxed text-muted">QR кодты сканерлеген адам дипломның шын екенін тексере алады: тексеру бетінде тек ойын атың, сыныбың мен нәтижең көрінеді. Бұл HiSi платформасының ішкі олимпиадасы, ресми мемлекеттік олимпиада емес.</p>
        </aside>
        <div className="overflow-hidden rounded-card bg-white shadow-[0_12px_40px_rgb(20_16_58/0.12)] ring-1 ring-line"><ShapesSheet shapes={shapes} label={`${DEGREE[d.degree].title} ${d.code}`} className="block h-auto w-full" /></div>
      </div>
    </div>
  );
}

/** QR кодтан ашылатын тексеру: диплом шын ба, кімге (бүркеншік ат) берілген. */
export function DiplomaCheckScreen({ d, links }: { d: Diploma; links: CertLinks }) {
  const shapes = useMemo(() => diplomaShapes(d, "", links), [d, links]);
  return (
    <div className="paper min-h-dvh bg-mist">
      <header className="page flex h-[80px] items-center justify-between gap-4">
        <Link href="/" aria-label="HiSi басты беті"><Logo /></Link>
        <ButtonLink href="/" variant="outline">Сайтқа өту</ButtonLink>
      </header>
      <main className="page pb-16">
        <div className="mx-auto max-w-[860px]">
          <section className="mb-6 flex items-start gap-4 rounded-hero bg-white p-6 sm:p-7">
            <BadgeCheck size={40} strokeWidth={2.2} className="shrink-0 text-ok" aria-hidden />
            <div>
              <h1 className="face text-[clamp(26px,3vw,34px)] leading-[1.08]">{d.degree === "part" ? "Сертификат" : "Диплом"} тексерілді</h1>
              <p className="mt-2 text-[17px] leading-relaxed">HiSi платформасы {certDate(d.at)} берген. Олимпиада: <b>«{d.title}»</b>, {certDate(d.startAt)}. Оқушы: <b>{d.nick}</b>, {d.grade}. Нәтижесі: <b>{DEGREE[d.degree].title}</b>, {d.place}-орын, <span className="tabular">{d.got} / {d.max}</span> ұпай ({String(percentOf(d.got, d.max)).replace(".", ",")}%).</p>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">Бұл HiSi платформасының ішкі олимпиадасы, ресми мемлекеттік олимпиада емес. Тексеру бетінде оқушының шын аты-жөні көрсетілмейді.</p>
            </div>
          </section>
          <div className="overflow-hidden rounded-card bg-white ring-1 ring-line"><ShapesSheet shapes={shapes} label={`${DEGREE[d.degree].title} ${d.code}`} className="block h-auto w-full" /></div>
        </div>
      </main>
    </div>
  );
}
