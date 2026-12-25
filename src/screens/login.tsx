"use client";
import { ArrowRight, Clapperboard, Gamepad2, GraduationCap, type LucideIcon, Send } from "lucide-react";
import { motion } from "motion/react";
import { type FormEvent, type ReactNode, useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { encode } from "uqr";
import { AgreeCheck } from "@/components/agree";
import { Eagle } from "@/components/eagle";
import { Orb, TONE } from "@/components/look";
import { Logo } from "@/components/logo";
import { Online } from "@/components/online";
import { Button, buttonStyles } from "@/components/ui/button";
import { Field, Input, Segmented, Select } from "@/components/ui/form";
import { Notice, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { POLICY } from "@/lib/consent";
import { SERVER } from "@/lib/env";
import { Link, useNav } from "@/lib/nav";
import { safeNext } from "@/lib/next";
import { showPhone, toPhone } from "@/lib/phone";
import { GRADES } from "@/lib/progress";
import { type Result, type Sent, type Verified, claimRemote, confirmRemote, firstSource, resendRemote, resetCheckRemote, resetConfirmRemote, resetFinishRemote, resetRemote, resetResendRemote, signInRemote, signUpRemote } from "@/lib/remote";
import { newProfile, setState, useContent, useReady, useStore, useSwitchProfile } from "@/lib/store";
import { cn, fmtNum } from "@/lib/utils";

/** Жергілікті режим: пароль сұралмайды, профиль осы құрылғыда ғана сақталады. */
function LocalForm() {
  const s = useStore();
  const ready = useReady();
  const nav = useNav();
  const switchTo = useSwitchProfile();
  const [nick, setNick] = useState("");
  const [grade, setGrade] = useState<string>(GRADES[2]);
  const [touched, setTouched] = useState(false);
  const bad = nick.trim().length < 2;
  const create = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (bad) return;
    const p = newProfile(nick.trim().slice(0, 24), grade);
    setState((x) => ({ ...x, current: p.id, profiles: { ...x.profiles, [p.id]: p } }));
    toast(`Қош келдің, ${p.nick}`);
    nav.push("/app");
  };
  return (
    <>
      <h1 className="t-page">Оқу кеңістігіне кіру</h1>
      <p className="mt-3.5 text-[17px] leading-relaxed text-muted">Нақты аты-жөнің қажет емес. Бүркеншік ат таңда, прогресс осы құрылғыда сақталады.</p>
      <div className="mt-8">
        <p className="mb-2.5 text-[16px] font-bold">Осы құрылғыдағы профильдер</p>
        {!ready ? <Skeleton className="h-[76px]" /> : (
          <ul className="space-y-2">{Object.values(s.profiles).map((p) => <li key={p.id}><button type="button" onClick={() => { switchTo(p.id); nav.push("/app"); }} className="group flex min-h-[76px] w-full items-center gap-3.5 rounded-[38px] bg-mist py-2.5 pr-6 pl-3 text-left transition-colors hover:bg-soft"><span className="grid size-[54px] place-items-center rounded-full bg-violet text-[21px] font-bold text-white">{p.nick.slice(0, 1).toUpperCase()}</span><span className="flex-1"><span className="block text-[17.5px] leading-tight font-bold">{p.nick}</span><span className="tabular mt-0.5 block text-[15px] text-muted">{p.grade} · {fmtNum(p.xp)} XP</span></span><ArrowRight size={22} strokeWidth={2.4} className="transition-transform group-hover:translate-x-1" /></button></li>)}</ul>
        )}
      </div>
      <form onSubmit={create} noValidate className="mt-8 space-y-4 border-t pt-7">
        <Field label="Жаңа бүркеншік ат" error={touched && bad ? "Кемінде екі таңба жаз" : undefined}>{(id) => <Input id={id} value={nick} maxLength={24} autoComplete="off" onChange={(e) => setNick(e.target.value)} />}</Field>
        <Field label="Сынып">{(id) => <Select id={id} value={grade} onChange={(e) => setGrade(e.target.value)}>{GRADES.map((g) => <option key={g}>{g}</option>)}</Select>}</Field>
        <Button type="submit" size="lg" className="w-full">Профиль ашу</Button>
      </form>
    </>
  );
}

/* Растауды күтіп тұрған өтінім. Телефонда SMS-ке не Telegram-ға шыққанда бет жадтан шығып қалуы мүмкін, сондықтан
   ол қойынды жабылғанша сақталады. Құпиясөз сақталмайды. */
interface Pending extends Sent { phone: string; at: number }
interface Opened { created: boolean }
const LIFE = 30 * 60_000;
const keep = (key: string, x: Omit<Pending, "at">): Pending => { const p = { ...x, at: Date.now() }; try { sessionStorage.setItem(key, JSON.stringify(p)); } catch { /* жад жабық болса, тек осы бетте тұрады */ } return p; };
const drop = (key: string) => { try { sessionStorage.removeItem(key); } catch { /* жад жабық */ } };
const saved = (key: string): string | null => { try { const raw = sessionStorage.getItem(key); return raw && Date.now() - (JSON.parse(raw) as Pending).at < LIFE ? raw : null; } catch { return null; } };
const never = () => () => {};
const onHash = (fn: () => void) => { window.addEventListener("hashchange", fn); return () => window.removeEventListener("hashchange", fn); };

/**
 * Нөмірді растаудың екі жолы бар: тіркелу және құпиясөзді қалпына келтіру. Беттері бірдей, тек сұраулары басқа.
 * check: бот нөмірді растады ма (null — әлі жоқ). maybe: SMS тек аккаунты бар нөмірге кетеді, мәтін соны айтады.
 */
interface Flow<T> { key: string; check: (ticket: string) => Promise<Result<T | null>>; confirm: (ticket: string, code: string) => Promise<Result<T>>; resend: (ticket: string) => Promise<Result<Sent>>; maybe?: boolean }
const UP: Flow<Opened> = {
  key: "historica:signup",
  check: async (ticket) => { const r = await claimRemote(ticket); return r.ok ? { ok: true, data: r.data.created === null ? null : { created: r.data.created } } : r; },
  confirm: confirmRemote, resend: resendRemote,
};
type Ready = Exclude<Verified, { state: "wait" }>;
const ready = (r: Result<Verified>): Result<Ready | null> => (r.ok ? { ok: true, data: r.data.state === "wait" ? null : r.data } : r);
const RESET: Flow<Ready> = {
  key: "historica:reset",
  check: async (ticket) => ready(await resetCheckRemote(ticket)),
  // Сервер кодты растаған соң «wait» қайтармайды
  confirm: async (ticket, code) => { const r = ready(await resetConfirmRemote(ticket, code)); return r.ok && !r.data ? { ok: false, status: 500, error: "Серверде қате шықты. Біраздан соң қайталап көр." } : (r as Result<Ready>); },
  resend: resetResendRemote, maybe: true,
};
const savedUp = () => saved(UP.key), savedReset = () => saved(RESET.key), hasReset = () => !!savedReset();

/** Қайта сұрауға дейін қалған секунд. Модерациядағы SMS-ті ерте қайталау екінші рет ақы алғызады. */
const rest = (p: Pending) => Math.max(0, Math.ceil((p.at - Date.now()) / 1000 + (p.slow ? 300 : 60)));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function CodeForm<T>({ flow, sent, resent, done, back }: { flow: Flow<T>; sent: Pending; resent: (p: Pending) => void; done: (x: T) => Promise<void>; back: () => void }) {
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(() => rest(sent));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Уақыт сағатпен есептеледі: артқы қойындыда браузер таймерді баяулатады
  useEffect(() => {
    const t = setInterval(() => setLeft(rest(sent)), 500);
    return () => clearInterval(t);
  }, [sent]);
  const check = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const r = await flow.confirm(sent.ticket, code);
    if (r.ok) return done(r.data);
    setBusy(false);
    setCode("");
    setError(r.error);
  };
  const again = async () => {
    setError("");
    setBusy(true);
    const r = await flow.resend(sent.ticket);
    setBusy(false);
    if (r.ok) resent(keep(flow.key, { ...r.data, phone: sent.phone })); else setError(r.error);
  };
  return (
    <>
      <h1 className="t-page">Кодты енгіз</h1>
      <p role="status" className="mt-3 text-[16px] leading-relaxed text-muted">{showPhone(sent.phone)} нөміріне {flow.maybe && "аккаунт ашылған болса, "}{sent.slow ? "SMS жіберілуде. Ол алдымен тексеруден өтеді, сондықтан 10\u00a0минутқа дейін кешігуі мүмкін. Осы бетті жаппай күт." : "SMS жібердік."} Код 30{"\u00a0"}минут жарайды.</p>
      <form onSubmit={check} className="mt-7 space-y-4">
        <Field label="Алты таңбалы код">{(id) => <Input id={id} value={code} required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" className="tabular h-[64px] text-[27px] font-bold tracking-[.24em]" onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />}</Field>
        {error && <div role="alert"><Notice tone="bad">{error}</Notice></div>}
        <Button type="submit" size="lg" className="w-full" disabled={busy || code.length < 6}>{busy ? "Күте тұр…" : "Растау"}</Button>
      </form>
      <div className="mt-7 grid gap-2 border-t pt-6">
        <p className="mb-1 text-[16px] leading-relaxed text-muted">Код келмесе, оны қайта сұрауға болады. Бұрынғы код та жарай береді.</p>
        <Button variant="outline" className="tabular" disabled={busy || left > 0} onClick={again}>{left > 0 ? `Қайта жіберу: ${clock(left)}` : "Кодты қайта жіберу"}</Button>
        <Button variant="ghost" disabled={busy} onClick={back}>Артқа қайту</Button>
      </div>
    </>
  );
}

/** Телефон камерасына арналған код: компьютерде отырған оқушы Telegram-ды телефонынан ашады. */
function Qr({ text }: { text: string }) {
  const { size, data } = useMemo(() => encode(text, { ecc: "M", border: 2 }), [text]);
  return <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="Telegram ботына апаратын QR код" className="size-[148px] shrink-0 rounded-[18px] border-2 bg-white"><path fill="currentColor" d={data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("")} /></svg>;
}

const STEPS = ["Telegram-ды ашып, Start батырмасын бас.", "Бот сұраған соң «Нөмірімді жіберу» дегенді бас.", "Осы бетке қайт, ол өзі ашылады."];

function BotForm<T>({ flow, sent, link, bySms, done, back }: { flow: Flow<T>; sent: Pending; link: string; bySms: (p: Pending) => void; done: (x: T) => Promise<void>; back: () => void }) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const opened = useEffectEvent(done);
  // Бет көрініп тұрғанда ғана сұрайды, Telegram-нан қайтқанда бірден тексереді
  useEffect(() => {
    let off = over, asking = false;
    const look = async () => {
      if (off || asking || document.hidden) return;
      asking = true;
      const r = await flow.check(sent.ticket);
      asking = false;
      if (off) return;
      if (r.ok && r.data !== null) { off = true; setBusy(true); await opened(r.data); }
      // Байланыс үзілсе, келесі жолы қайта сұрайды, ал мерзімі өткен өтінім енді оралмайды
      else if (!r.ok && (r.status === 410 || r.status === 409)) { off = true; setOver(true); setError(r.error); }
    };
    const t = setInterval(look, 2500);
    document.addEventListener("visibilitychange", look);
    return () => { off = true; clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [sent.ticket, over, flow]);
  const sms = async () => {
    setError("");
    setBusy(true);
    const r = await flow.resend(sent.ticket);
    setBusy(false);
    if (r.ok) bySms(keep(flow.key, { ...r.data, phone: sent.phone })); else setError(r.error);
  };
  return (
    <>
      <h1 className="t-page">Нөміріңді раста</h1>
      <p className="mt-3.5 text-[17px] leading-relaxed text-muted">{showPhone(sent.phone)} нөмірін Telegram арқылы растаймыз. Telegram-ың осы нөмірде тіркелген болуы керек.</p>
      <ol className="mt-6 space-y-2.5">
        {STEPS.map((x, i) => <li key={x} className="flex items-center gap-4 rounded-[26px] bg-mist px-5 py-3.5 text-[16.5px] leading-snug"><span className="face w-4 shrink-0 text-[21px] leading-none text-violet">{i + 1}</span>{x}</li>)}
      </ol>
      <a href={link} target="_blank" rel="noreferrer" className={cn(buttonStyles({ size: "lg" }), "mt-7 w-full", over && "pointer-events-none opacity-40")} aria-disabled={over}><Send aria-hidden className="size-[21px]" strokeWidth={2.3} />Telegram-ды ашу</a>
      <div className="mt-5 hidden items-center gap-5 lg:flex"><Qr text={link} /><p className="text-[16px] leading-relaxed text-muted">Telegram телефоныңда болса, осы кодты камерамен сканерле.</p></div>
      {error ? <div role="alert" className="mt-5"><Notice tone="bad">{error}</Notice></div> : <p role="status" className="mt-5 text-[16px] text-muted">{busy ? "Күте тұр…" : "Растауыңды күтіп тұрмыз. Сілтеме 30\u00a0минут жарайды."}</p>}
      <div className="mt-7 grid gap-2 border-t pt-6">
        {sent.sms && !over && <><p className="mb-1 text-[16px] leading-relaxed text-muted">Telegram жоқ болса, осы нөмірге SMS код жібереміз.</p><Button variant="outline" disabled={busy} onClick={sms}>SMS код алу</Button></>}
        <Button variant="ghost" disabled={busy} onClick={back}>Артқа қайту</Button>
      </div>
    </>
  );
}

/* ───────────── Құпиясөзді ұмыттым ───────────── */

/** Нөмір расталған соң: жаңа құпиясөз қойылады да, адам бірден кіреді. Ескі кірулер басқа құрылғыларда жабылады. login берілсе, бұл Telegram ботта төлеген оқушының алғашқы құпиясөзі. */
function NewPassword({ sent, login, saved, again }: { sent: Pick<Pending, "ticket" | "phone">; login?: string; saved: (phone: string) => void; again?: () => void }) {
  const nav = useNav();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const short = a.length < 10, differ = a !== b;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError("");
    if (short || differ) return;
    setBusy(true);
    const r = await resetFinishRemote(sent.ticket, a);
    if (!r.ok) { setBusy(false); return setError(r.error); }
    drop(RESET.key);
    if ((await signInRemote(login ?? sent.phone, a)).ok) { toast(login ? "Құпиясөзің сақталды" : "Құпиясөзің жаңартылды"); return nav.push(login ? "/videos" : nextOf() ?? "/app"); }
    saved(sent.phone);
  };
  return (
    <>
      <h1 className="t-page">{login ? "Құпиясөз қой" : "Жаңа құпиясөз"}</h1>
      <p className="mt-3.5 text-[17px] leading-relaxed text-muted">{login ? "Төлемің түсті, аккаунтың дайын. Өзіңе құпиясөз ойлап тап. Кейін сайтқа ботқа жіберген телефон нөміріңмен және осы құпиясөзбен кіресің." : `${showPhone(sent.phone)} нөмірің расталды. Жаңа құпиясөз ойлап тап: ескісі енді жарамайды, басқа құрылғылардағы кіру де жабылады.`}</p>
      <form onSubmit={save} noValidate className="mt-6 space-y-4">
        {/* Құпиясөз сақтайтын бағдарлама жаңа құпиясөзді осы аккаунтқа жазуы үшін */}
        <input type="text" name="username" autoComplete="username" value={login ?? showPhone(sent.phone)} readOnly hidden />
        <Field label={login ? "Құпиясөз" : "Жаңа құпиясөз"} hint="Кемінде 10 таңба. Ішінде телефон нөмірің болмасын." error={touched && short ? "Кемінде 10 таңба жаз." : undefined}>{(id) => <Input id={id} type="password" value={a} autoFocus maxLength={128} autoComplete="new-password" onChange={(e) => setA(e.target.value)} />}</Field>
        <Field label="Тағы бір рет жаз" error={touched && !short && differ ? "Екі құпиясөз бірдей емес." : undefined}>{(id) => <Input id={id} type="password" value={b} maxLength={128} autoComplete="new-password" onChange={(e) => setB(e.target.value)} />}</Field>
        {error && <div role="alert"><Notice tone="bad">{error}</Notice></div>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Күте тұр…" : "Сақтап, кіру"}</Button>
      </form>
      {again && <div className="mt-7 border-t pt-6"><Button variant="ghost" className="w-full" disabled={busy} onClick={again}>Басынан бастау</Button></div>}
    </>
  );
}

/** Telegram бот берген бір реттік сілтеме: /login#set=<билет>. Билет # белгісінен кейін тұрады, сондықтан сервер журналына түспейді. */
const setTicket = () => window.location.hash.match(/^#set=([\w-]{43})$/)?.[1] ?? null;

function FirstPassword({ ticket, back }: { ticket: string; back: () => void }) {
  const [login, setLogin] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let off = false;
    void resetCheckRemote(ticket).then((r) => {
      if (off) return;
      if (r.ok && r.data.state === "ready") setLogin(r.data.login);
      else setError(!r.ok && r.status !== 410 ? r.error : "Бұл сілтеме енді жарамайды: уақыты өткен не қолданылып қойған. Құпиясөзің жоқ болса, Telegram ботқа қайтып, «Сайтқа кіру» батырмасын бас.");
    });
    return () => { off = true; };
  }, [ticket]);
  if (login) return <NewPassword sent={{ ticket, phone: "" }} login={login} saved={back} />;
  return (
    <>
      <h1 className="t-page">Құпиясөз қой</h1>
      {error ? <div role="alert" className="mt-6 grid gap-5"><Notice tone="bad">{error}</Notice><Button variant="outline" onClick={back}>Кіру бетіне өту</Button></div> : <p role="status" className="mt-3.5 text-[17px] text-muted">Күте тұр…</p>}
    </>
  );
}

/** back: кіру бетіне қайту; phone берілсе, құпиясөз жаңартылды, бірақ кіру өтпеді. */
function ResetFlow({ back, signUp }: { back: (phone?: string) => void; signUp: () => void }) {
  const raw = useSyncExternalStore(never, savedReset, () => null);
  const [own, setOwn] = useState<Pending | null | undefined>(undefined);
  const sent = useMemo(() => (own === undefined ? (raw ? (JSON.parse(raw) as Pending) : null) : own), [own, raw]);
  const [result, setResult] = useState<Ready | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const again = () => { drop(RESET.key); setOwn(null); setResult(null); setError(""); };
  const leave = () => { drop(RESET.key); back(); };
  const done = async (x: Ready) => setResult(x);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const r = await resetRemote(phone);
    setBusy(false);
    if (r.ok) setOwn(keep(RESET.key, { ...r.data, phone: toPhone(phone) ?? phone })); else setError(r.error);
  };
  if (sent && result?.state === "ready") return <NewPassword sent={sent} saved={back} again={again} />;
  if (sent && result?.state === "none") return (
    <>
      <h1 className="t-page">Аккаунт табылмады</h1>
      <p className="mt-3.5 text-[17px] leading-relaxed text-muted">{showPhone(sent.phone)} нөмірі расталды, бірақ оған HiSi аккаунты ашылмаған. Басқа нөмірмен тіркелген боларсың. Не жаңа аккаунт аш.</p>
      <div className="mt-7 grid gap-2">
        <Button size="lg" onClick={() => { drop(RESET.key); signUp(); }}>Тіркелу</Button>
        <Button variant="outline" onClick={again}>Басқа нөмір жазу</Button>
        <Button variant="ghost" onClick={leave}>Кіру бетіне қайту</Button>
      </div>
    </>
  );
  if (sent?.link) return <BotForm flow={RESET} key={sent.at} sent={sent} link={sent.link} bySms={setOwn} done={done} back={again} />;
  if (sent) return <CodeForm flow={RESET} key={sent.at} sent={sent} resent={setOwn} done={done} back={again} />;
  return (
    <>
      <h1 className="t-page">Құпиясөзді ұмыттың ба?</h1>
      <p className="mt-3.5 text-[17px] leading-relaxed text-muted">Тіркелгенде жазған телефон нөміріңді жаз. Нөмірді растаған соң жаңа құпиясөз қоясың.</p>
      <form onSubmit={send} className="mt-7 space-y-4">
        <Field label="Телефон">{(id) => <Input id={id} type="tel" value={phone} required autoFocus maxLength={24} placeholder="+7 707 123 45 67" autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />}</Field>
        {error && <div role="alert"><Notice tone="bad">{error}</Notice></div>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Күте тұр…" : "Жалғастыру"}</Button>
      </form>
      <div className="mt-7 border-t pt-6"><Button variant="ghost" className="w-full" disabled={busy} onClick={leave}>Кіру бетіне қайту</Button></div>
    </>
  );
}

/** Кіргеннен кейін ашылатын бет: қонақ сабақ таңдаса, дәл сол сабақ. Мекенжай тек сайттың өз ішінде бола алады (lib/next). */
const nextOf = () => safeNext(new URLSearchParams(window.location.search).get("next"));
const useNext = () => useSyncExternalStore(never, nextOf, () => null);
const wantsUp = () => new URLSearchParams(window.location.search).has("new");

/** Тіркелу: есімі, телефоны, сыныбы, құпиясөзі және бір келісім. Кіру: телефон нөмірі мен құпиясөз. */
function ServerForm() {
  const nav = useNav();
  const [mode, setMode] = useState<"in" | "up" | "reset" | null>(null);
  const next = useNext();
  const [f, setF] = useState({ firstName: "", phone: "", grade: "", password: "" });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const raw = useSyncExternalStore(never, savedUp, () => null);
  const [own, setOwn] = useState<Pending | null | undefined>(undefined);
  const sent = useMemo(() => (own === undefined ? (raw ? (JSON.parse(raw) as Pending) : null) : own), [own, raw]);
  // Telegram-нан қайтқанда бет қайта ашылса, басталған қалпына келтіру жалғасады
  const resetting = useSyncExternalStore(never, hasReset, () => false);
  // Таңдау бекітіледі: «Басынан бастау» жадты тазалаған соң да бет қалпына келтіруде қалады
  if (mode === null && resetting && !sent) setMode("reset");
  // Сабақ таңдаған қонақ көбіне жаңа оқушы: оған тіркелу пішіні бірден ашылады
  const fresh = useSyncExternalStore(never, wantsUp, () => false);
  const at = mode ?? (fresh || next?.startsWith("/videos/") ? "up" : "in");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const ticket = useSyncExternalStore(onHash, setTicket, () => null);
  const up = at === "up";
  const enter = async (phone: string) => {
    const r = await signInRemote(phone, f.password);
    if (r.ok) nav.push(nextOf() ?? "/app"); else setError(r.error);
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setNote("");
    setBusy(true);
    if (up) {
      const r = await signUpRemote({ ...f, firstName: f.firstName.trim(), agree: POLICY, source: firstSource() ?? undefined });
      if (r.ok) setOwn(keep(UP.key, { ...r.data, phone: toPhone(f.phone) ?? f.phone })); else setError(r.error);
    } else await enter(f.phone.trim());
    setBusy(false);
  };
  const done = async ({ created }: Opened) => {
    const phone = sent?.phone ?? f.phone;
    drop(UP.key);
    // Бет қайта ашылған болса, құпиясөз жадта жоқ: аккаунт ашылды, қалғаны кіру пішінінде
    if (created && f.password) await enter(phone);
    setOwn(null);
    setMode("in");
    setF((x) => ({ ...x, phone: showPhone(phone), password: created ? x.password : "" }));
    setNote(created ? "Нөмірің расталды, аккаунтың ашылды. Енді құпиясөзіңмен кір." : "Бұл нөмірге аккаунт бұрыннан ашылған. Соның құпиясөзімен кір.");
  };
  const back = () => { drop(UP.key); setOwn(null); setMode("up"); };
  const fromReset = (phone?: string) => {
    setMode("in");
    setError("");
    setNote(phone ? "Құпиясөзің жаңартылды. Енді жаңа құпиясөзіңмен кір." : "");
    if (phone) setF((x) => ({ ...x, phone: showPhone(phone), password: "" }));
  };
  if (ticket) return <FirstPassword key={ticket} ticket={ticket} back={() => { window.location.hash = ""; setMode("in"); }} />;
  if (at === "reset") return <ResetFlow back={fromReset} signUp={() => { setMode("up"); setError(""); setNote(""); }} />;
  if (sent?.link) return <BotForm flow={UP} key={sent.at} sent={sent} link={sent.link} bySms={setOwn} done={done} back={back} />;
  if (sent) return <CodeForm flow={UP} key={sent.at} sent={sent} resent={setOwn} done={done} back={back} />;
  return (
    <>
      <h1 className="t-page lg:text-[52px]">{up ? "Тіркелу" : "Кіру"}</h1>
      <p className="mt-3.5 text-[17px] leading-relaxed text-muted">{up ? "Тіркелу тегін. Диагностика бірден ашық, видеосабақтар, жаттығулар мен материалдар курсқа қосылған соң ашылады." : next?.startsWith("/videos/") ? "Кірген соң таңдаған сабағыңа өтесің." : "Тоқтаған жеріңнен жалғастыра бер."}</p>
      <Segmented label="Кіру түрі" value={up ? "up" : "in"} onChange={(m) => { setMode(m); setError(""); setNote(""); }} items={[{ id: "in", label: "Кіру" }, { id: "up", label: "Тіркелу" }]} className="mt-7 w-fit" />
      {note && <div role="status" className="mt-6"><Notice>{note}</Notice></div>}
      <form onSubmit={send} className="mt-6 space-y-4">
        {up && <Field label="Аты-жөні" hint="Тегің мен атың. Басқа оқушыларға көрінбейді.">{(id) => <Input id={id} value={f.firstName} required minLength={5} maxLength={80} autoComplete="name" onChange={(e) => setF({ ...f, firstName: e.target.value })} />}</Field>}
        {/* Кіру өрісі бұрынғы атауды да қабылдайды: нөмірсіз ашылған ескі аккаунттар бар */}
        <Field label="Телефон нөмірің">{(id) => <Input id={id} type={up ? "tel" : "text"} inputMode={up ? undefined : "tel"} name="username" value={f.phone} required minLength={3} maxLength={up ? 24 : 64} placeholder="+7 707 123 45 67" autoComplete={up ? "tel" : "username"} autoCapitalize="none" spellCheck={false} onChange={(e) => setF({ ...f, phone: e.target.value })} />}</Field>
        {up && <Field label="Сыныбың">{(id) => <Select id={id} value={f.grade} required onChange={(e) => setF({ ...f, grade: e.target.value })}><option value="" disabled>Таңда</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</Select>}</Field>}
        <Field label="Құпиясөз" hint={up ? "Кемінде 10 таңба." : undefined}>{(id) => <Input id={id} type="password" value={f.password} required minLength={up ? 10 : 1} maxLength={128} autoComplete={up ? "new-password" : "current-password"} onChange={(e) => setF({ ...f, password: e.target.value })} />}</Field>
        {!up && <div className="-mt-1 flex justify-end"><button type="button" onClick={() => { setMode("reset"); setError(""); setNote(""); }} className="min-h-11 rounded-full px-1 text-[15.5px] font-bold text-violet underline-offset-4 hover:underline focus-visible:underline">Құпиясөзді ұмыттым</button></div>}
        {up && <div className="pt-1"><AgreeCheck checked={agree} onChange={setAgree} /></div>}
        {error && <div role="alert"><Notice tone="bad">{error}</Notice></div>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Күте тұр…" : up ? "Тіркелу" : "Кіру"}</Button>
        {!up && <p className="text-[15px] leading-normal text-muted">Бір аккаунт бір құрылғыда ғана ашық тұрады. Мұнда кірсең, басқа құрылғыңдағы кіру жабылады.</p>}
      </form>
    </>
  );
}
/** Карточкадағы жүзіп жүретін белгі: платформада бар нәрсе ғана жазылады. */
function Chip({ icon: Icon, at, wait, children }: { icon: LucideIcon; at: string; wait: number; children: ReactNode }) {
  return (
    <motion.span initial={{ opacity: 0, scale: 0.6, y: 18 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 300, damping: 17, delay: 0.5 + wait * 0.18 }} className={cn("absolute z-10", at)}>
      <span className="float-y paper flex items-center gap-2.5 rounded-full bg-white py-2 pr-5 pl-2 text-[17px] font-bold whitespace-nowrap shadow-[0_16px_30px_-16px_rgb(20_16_58/0.6)]" style={{ animationDelay: `-${wait * 1.6}s` }}>
        <span className="grid size-9 place-items-center rounded-full bg-sun"><Icon size={19} strokeWidth={2.3} aria-hidden /></span>{children}
      </span>
    </motion.span>
  );
}

function AuthFrame({ children }: { children: ReactNode }) {
  const c = useContent();
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="paper flex flex-col px-4 py-6 sm:px-12 sm:py-8">
        <div className="flex items-center justify-between gap-4"><Link href="/" aria-label="HiSi, басты бетке" className="inline-flex min-h-11 items-center"><Logo /></Link><Online className="bg-mist shadow-none lg:hidden" /></div>
        <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center py-10">{children}</main>
      </div>
      <div className="relative hidden p-4 lg:block xl:p-5">
        <div className={cn("sticky top-4 h-[calc(100dvh-2rem)] overflow-hidden rounded-[40px] shadow-[0_40px_80px_-40px_rgb(60_20_170/0.65)] xl:top-5 xl:h-[calc(100dvh-2.5rem)]", TONE.violet)}>
          <Orb className="top-[26%] left-1/2 size-[min(900px,125%)] -translate-x-1/2" />
          <p className="face relative px-[clamp(32px,4.4vw,68px)] pt-[clamp(44px,8vh,92px)] text-[clamp(42px,4.8vw,78px)] leading-none">Тарихты жаттама. Түсін.</p>
          <Online className="absolute top-[clamp(20px,3vh,28px)] right-[clamp(20px,2.4vw,32px)]" />
          <Chip icon={Clapperboard} at="top-[47%] left-[6%]" wait={0}>Видеосабақ</Chip>
          {c.modes.length > 0 && <Chip icon={Gamepad2} at="top-[61%] right-[6%]" wait={1}>{c.modes.length} ойын</Chip>}
          <Chip icon={GraduationCap} at="bottom-[13%] left-[8%]" wait={2}>ҰБТ сынағы</Chip>
          <Eagle mood="book" eager sizes="560px" className="absolute -bottom-10 left-1/2 h-[min(60%,620px)] w-auto -translate-x-1/2" />
        </div>
      </div>
    </div>
  );
}

export const LoginScreen = () => <AuthFrame>{SERVER ? <ServerForm /> : <LocalForm />}</AuthFrame>;
