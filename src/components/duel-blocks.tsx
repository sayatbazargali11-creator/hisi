"use client";
import { ArrowRight, Bot, Check, Clock3, Crown, Layers, type LucideIcon, Play, Swords, Target, Trophy, UserPlus, Users, Zap } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { CARD_XP, DEFAULT_CARD_RULES, ROOM_MAX } from "@/lib/cards";
import { type Overview, RP, leagueOf } from "@/lib/duel";
import { claim, refreshOverview, useOverview } from "@/lib/duel-client";
import { SERVER } from "@/lib/env";
import { Link, useNav } from "@/lib/nav";
import { api } from "@/lib/remote";
import { useProfile } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn, fmtNum } from "@/lib/utils";
import { AiMark } from "./ai-mark";
import { Eagle } from "./eagle";
import { Cup, LEAGUE_HUE, LeagueBadge, LeagueProgress } from "./league";
import { HEX, Orb, TONE, type Tone } from "./look";
import { Online } from "./online";
import { toast } from "./ui/toast";
import { Card, Skeleton } from "./ui/primitives";

/** Ойыншының бет белгісі: бүркеншік аттың бірінші әрпі. Бот әрдайым бот болып көрінеді. */
export function Avatar({ nick, bot, className, tone = "violet" }: { nick: string; bot?: boolean; className?: string; tone?: "violet" | "orange" | "ink" }) {
  return (
    <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-full text-[20px] font-black text-white ring-4 ring-white/70", bot ? "bg-gold text-ink" : { violet: "bg-violet", orange: "bg-orange", ink: "bg-ink" }[tone], className)}>
      {bot ? <Bot className="size-[52%]" strokeWidth={2.2} /> : nick.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** «▶ Ойынды бастау»: «Тарих карточкасы» қосулы болса соның бөлмесі, болмаса дуэльге қарсылас ізделеді. Сервер жоқ жерде Бүркіт-ботпен жаттығу ашылады. */
export function PlayButton({ className, big = true }: { className?: string; big?: boolean }) {
  const nav = useNav();
  const { isOff } = useLinks();
  return (
    <button type="button" onClick={() => nav.push(!isOff("/duel/cards") ? "/duel/cards" : SERVER ? "/duel/search" : "/duel/bot")} className={cn("cta-3d cta-nudge shine inline-flex items-center justify-center gap-3 rounded-full font-black tracking-[-0.01em] select-none", big ? "h-[68px] px-9 text-[21px] sm:h-[76px] sm:px-11 sm:text-[24px]" : "h-14 px-7 text-[18px]", className)}>
      <span className="grid size-9 place-items-center rounded-full bg-white/22 sm:size-10"><Play className="size-[58%] translate-x-[1px]" fill="currentColor" strokeWidth={0} /></span>
      Ойынды бастау
    </button>
  );
}

/** Басты беттің жаңа кіреберісі: онлайн, тақырып, басты батырма және ойын шарты. */
export function PlayHero({ className }: { className?: string }) {
  const o = useOverview();
  const r = o?.cards ?? DEFAULT_CARD_RULES;
  return (
    <section className={cn("relative z-10 overflow-hidden rounded-hero bg-violet lit px-5 pt-6 pb-7 sm:px-10 sm:pt-9 sm:pb-10", className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <Orb className="-top-24 -right-24 size-[420px] sm:size-[640px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_75%,rgb(255_203_15/0.22),transparent_45%)]" />
      </div>
      <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <div>
          <Online />
          <h1 className="face mt-5 max-w-[11em] text-[clamp(34px,5.4vw,70px)] leading-[0.98] text-balance">Қазақстанның үздік тарихшысы атан!</h1>
          <p className="mt-4 max-w-[34em] text-[17px] leading-relaxed sm:text-[19px]">Карточкада әріп пен бес санат: батыр, қала, киім... Қазақстанның түкпір-түкпіріндегі оқушылармен бірге жаз, бір-біріңнің жауабын талқыла және XP жина!</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-4 sm:mt-9">
            <div><PlayButton /><p className="mt-3 pl-2 text-[15px] font-bold text-white/90">Тарих карточкасы · 2–{ROOM_MAX} ойыншы · {r.rounds} раунд</p></div>
            {SERVER && <Link href="/duel/friend" className="btn-3d mb-8 inline-flex h-14 items-center gap-2.5 rounded-full bg-white px-6 text-[17px] font-bold text-ink"><UserPlus size={21} strokeWidth={2.3} aria-hidden />Досыңмен ойнау</Link>}
          </div>
          {!SERVER && <p className="mt-1 max-w-[36em] text-[15px] text-white/85">Басқа ойыншылармен бөлме сайтта жұмыс істейді. Мұнда «Бүркіт-бот» жаттығуы ашылады: ол әрдайым бот деп белгіленеді.</p>}
        </div>
        <div className="relative mx-auto w-full max-w-[380px] max-lg:hidden">
          <div className="relative aspect-square">
            <Eagle mood="win" eager sizes="360px" className="absolute inset-x-[6%] bottom-[16%] w-[78%]" />
            <Cup className="float-y absolute right-[2%] bottom-[24%] w-[34%] drop-shadow-[0_12px_20px_rgb(20_16_58/0.35)]" />
          </div>
          <div className="paper absolute inset-x-0 bottom-0 grid grid-cols-3 gap-1 rounded-card bg-white p-2 text-center shadow-[0_18px_40px_-20px_rgb(20_16_58/0.6)]">
            {[[`${r.rounds}`, "раунд"], [`${r.seconds} с`, "жазуға"], [`+${CARD_XP.win}`, "XP жеңіс"]].map(([a, b]) => <p key={b} className="rounded-[18px] bg-mist px-1 py-2.5"><span className="face block text-[22px] leading-none">{a}</span><span className="mt-1 block text-[13px] font-bold text-muted">{b}</span></p>)}
          </div>
        </div>
      </div>
    </section>
  );
}

const Stat = ({ icon, label, value, tone }: { icon: ReactNode; label: string; value: ReactNode; tone: string }) => (
  <div className="flex items-center gap-3.5 rounded-[22px] bg-mist p-3.5">
    <span className={cn("grid size-11 shrink-0 place-items-center rounded-[15px]", tone)}>{icon}</span>
    <span className="min-w-0"><span className="block text-[14px] font-medium text-muted">{label}</span><span className="face tabular block text-[24px] leading-tight">{value}</span></span>
  </div>
);

/** Менің статистикам: орын, жеңіс, жеңіс пайызы, жалпы XP және лига. */
export function MyStats({ className }: { className?: string }) {
  const o = useOverview();
  const p = useProfile();
  return (
    <Card className={cn("rise rounded-hero p-5 sm:p-7", className)}>
      <div className="mb-5 flex items-center justify-between gap-3"><h2 className="face text-[26px] leading-tight">Менің статистикам</h2>{SERVER && <Link href="/rating" className="text-[15px] font-bold text-violet hover:underline">Рейтинг</Link>}</div>
      {SERVER && !o ? <div className="grid gap-3"><Skeleton className="h-16 rounded-[22px]" /><Skeleton className="h-36 rounded-[22px]" /></div> : <>
        {o && <LeagueProgress rp={o.rp} className="mb-5" />}
        <div className="grid grid-cols-2 gap-2.5">
          <Stat icon={<Trophy size={22} strokeWidth={2.2} />} tone="bg-sun text-ink" label="Орын" value={o?.place ? `${fmtNum(o.place)}` : "—"} />
          <Stat icon={<Swords size={22} strokeWidth={2.2} />} tone="bg-orange text-white" label="Жеңіс" value={fmtNum(o?.wins ?? 0)} />
          <Stat icon={<Target size={22} strokeWidth={2.2} />} tone="bg-teal text-ink" label="Жеңіс пайызы" value={o?.winRate === null || !o ? "—" : `${o.winRate}%`} />
          <Stat icon={<Zap size={22} strokeWidth={2.2} />} tone="bg-violet text-white" label="Жалпы XP" value={fmtNum(p.xp)} />
        </div>
        {!SERVER && <p className="mt-4 text-[14.5px] text-muted">Орын мен жеңістер онлайн дуэльден есептеледі, ол сайтта ашылады.</p>}
      </>}
    </Card>
  );
}

/** Ойын режимдері: әр режим өз түсінде. Кодпен ойнау бір ғана жерде, «Досыңмен ойнау». */
export function DuelModes({ className }: { className?: string }) {
  const { shown } = useLinks();
  const items: { href: string; title: string; text: string; tag: string; icon: LucideIcon; tone: Tone; show: boolean; wide?: boolean }[] = [
    { href: "/duel/cards", title: "Тарих карточкасы", text: SERVER ? "Әріп пен бес санат: жаз, сосын бәрі бірге талқылайды" : "Әріп пен бес санат: Бүркіт-ботпен жаттығу", tag: SERVER ? `2–${ROOM_MAX} ойыншы · XP` : "Жаттығу · XP", icon: Layers, tone: "violet", show: true, wide: true },
    { href: "/duel/search", title: "Кездейсоқ дуэль", text: "Қазақстан бойынша лайықты қарсылас", tag: `Рейтингтік · +${RP.win} RP`, icon: Swords, tone: "orange", show: SERVER },
    { href: "/duel/friend", title: "Досыңмен ойнау", text: "Код жібер, досың өз телефонынан қосылады", tag: "Рейтингсіз", icon: UserPlus, tone: "blue", show: SERVER },
    { href: "/duel/bot", title: "Жеке жаттығу", text: "Бүркіт-ботпен, рейтингке әсер етпейді", tag: "Рейтингсіз", icon: Bot, tone: "sun", show: true },
    { href: "/arena", title: "Бір құрылғыда", text: "Бір телефонда екеуара не сыныппен командамен", tag: "Арена · 2–4 команда", icon: Users, tone: "teal", show: true },
  ];
  const list = shown(items.filter((x) => x.show));
  return (
    <section className={cn("rise", className)}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <h2 className="face text-[26px] leading-tight">Ойын режимдері</h2>
        <Link href="/play" className="group inline-flex shrink-0 items-center gap-1.5 pb-0.5 text-[15px] font-bold text-violet"><span className="max-sm:hidden">Барлық ойындар</span><span className="sm:hidden">Барлығы</span><ArrowRight size={17} strokeWidth={2.5} aria-hidden className="transition-transform group-hover:translate-x-0.5" /></Link>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {list.map((x) => (
          <Link key={x.href} href={x.href} className={cn("group relative isolate flex min-h-[196px] flex-col overflow-hidden rounded-[28px] p-4 transition-[transform,box-shadow] duration-250 ease-out-soft hover:-translate-y-1 hover:shadow-[0_22px_36px_-24px_rgb(20_16_58/0.75)] sm:min-h-[164px] sm:flex-row sm:items-center sm:gap-4 sm:p-6", TONE[x.tone], x.wide && "col-span-2 max-sm:min-h-[150px]")}>
            <Orb className="-right-14 -bottom-20 size-[210px] transition-transform duration-500 ease-out-soft group-hover:scale-110" />
            <span className="relative flex items-start justify-between gap-2 sm:order-last sm:shrink-0">
              <span aria-hidden className="grid size-12 place-items-center rounded-full bg-white shadow-[0_10px_22px_-12px_rgb(20_16_58/0.6)] transition-transform duration-250 ease-out-soft group-hover:scale-110 group-hover:-rotate-6 sm:size-[78px]" style={{ color: x.tone === "sun" ? "var(--color-ink)" : HEX[x.tone] }}><x.icon className="size-[50%]" strokeWidth={2.3} /></span>
              <span aria-hidden className="grid size-9 place-items-center rounded-full bg-white/25 sm:hidden"><ArrowRight size={18} strokeWidth={2.6} /></span>
            </span>
            <span className="relative mt-auto pt-4 sm:mt-0 sm:min-w-0 sm:flex-1 sm:pt-0">
              <span className="face block text-[20px] leading-[1.04] sm:text-[25px]">{x.title}</span>
              <span className="mt-1.5 block text-[13.5px] leading-snug font-medium opacity-90 sm:text-[15px]">{x.text}</span>
              <span className="mt-3 inline-block rounded-full bg-white/25 px-2.5 py-1 text-[12px] leading-tight font-bold sm:text-[13.5px]">{x.tag}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

interface TopRow { place: number; nick: string; region: string | null; rp: number; wins: number; me: boolean }
const MEDAL = ["bg-gold text-ink", "bg-[#cfd5e1] text-ink", "bg-[#e3a46f] text-ink"];

/** Аптаның үздіктері: ТОП-5. */
export function WeekTop({ className }: { className?: string }) {
  const [rows, setRows] = useState<TopRow[] | null>(null);
  useEffect(() => {
    if (!SERVER) return;
    let live = true;
    void api<{ rows: TopRow[] }>("/rating?period=week").then((r) => { if (live) setRows(r.ok ? r.data.rows.slice(0, 5) : []); });
    return () => { live = false; };
  }, []);
  if (!SERVER) return null;
  return (
    <Card className={cn("rise rounded-hero p-5 sm:p-7", className)}>
      <div className="mb-4 flex items-center gap-3"><Crown size={26} strokeWidth={2.2} className="text-gold" aria-hidden /><h2 className="face text-[26px] leading-tight">Аптаның үздіктері</h2></div>
      {!rows ? <div className="grid gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-[18px]" />)}</div>
        : rows.length === 0 ? <p className="rounded-[20px] bg-mist px-4 py-6 text-center text-muted">Бұл аптада әлі ешкім рейтингтік дуэль ойнаған жоқ. Бірінші бол!</p>
        : <ol className="grid gap-1.5">{rows.map((r) => (
          <li key={r.place} className={cn("flex items-center gap-3 rounded-[18px] px-3 py-2.5", r.me ? "bg-orange/12 ring-2 ring-orange" : "bg-mist")}>
            <span className={cn("tabular grid size-9 shrink-0 place-items-center rounded-full text-[15px] font-black", MEDAL[r.place - 1] ?? "bg-white")}>{r.place}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-bold">{r.nick}{r.me && " (сен)"}</span>{r.region && <span className="block truncate text-[13.5px] text-muted">{r.region}</span>}</span>
            <span className="tabular shrink-0 font-black">{fmtNum(r.rp)} <span className="text-[13px] font-bold text-muted">RP</span></span>
          </li>
        ))}</ol>}
      <Link href="/rating" className="mt-4 inline-flex items-center gap-1.5 font-bold text-violet hover:underline">Толық рейтингті көру <ArrowRight size={18} strokeWidth={2.4} aria-hidden /></Link>
    </Card>
  );
}

/** Күнделікті тапсырмалар: орындалса бонус XP алынады, бір күнде бір рет. */
export function Missions({ className }: { className?: string }) {
  const o = useOverview();
  const [busy, setBusy] = useState<string | null>(null);
  if (!SERVER) return null;
  const take = async (id: string) => {
    setBusy(id);
    const r = await claim(id);
    setBusy(null);
    if (r.ok) toast("Бонус XP қосылды!"); else toast(r.error);
  };
  return (
    <Card className={cn("rise rounded-hero p-5 sm:p-7", className)}>
      <h2 className="face mb-4 text-[26px] leading-tight">Күнделікті тапсырмалар</h2>
      {!o ? <div className="grid gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-[18px]" />)}</div> : (
        <ul className="grid gap-2.5">
          {o.missions.map((m) => {
            const done = m.value >= m.goal;
            return (
              <li key={m.id} className="rounded-[20px] bg-mist p-3.5">
                <div className="flex items-center gap-3">
                  {m.id === "ai1" && !done ? <AiMark size={36} /> : <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", m.claimed ? "bg-ok text-white" : done ? "bg-sun" : "bg-white")}>{m.claimed ? <Check size={18} strokeWidth={3} /> : <Target size={18} strokeWidth={2.3} />}</span>}
                  <span className="min-w-0 flex-1 font-bold leading-tight">{m.id === "ai1" && !done ? <Link href="/hisi-ai" className="underline decoration-violet/40 underline-offset-[3px] transition-colors hover:text-violet">{m.title}</Link> : m.title}</span>
                  {done && !m.claimed ? <button type="button" disabled={busy === m.id} onClick={() => void take(m.id)} className="btn-3d h-9 shrink-0 rounded-full bg-sun px-4 text-[14.5px] font-black">+{m.xp} XP алу</button>
                    : <span className={cn("shrink-0 text-[14px] font-bold", m.claimed ? "text-ok" : "text-muted")}>{m.claimed ? "Алынды" : `+${m.xp} XP`}</span>}
                </div>
                <div className="mt-2.5 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-(--track)"><motion.div className="h-full rounded-full bg-violet" initial={{ width: 0 }} animate={{ width: `${(m.value / m.goal) * 100}%` }} transition={{ duration: 0.6 }} /></div><span className="tabular text-[13.5px] font-bold text-muted">{m.value} / {m.goal}</span></div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  return m < 1 ? "жаңа ғана" : m < 60 ? `${m} мин бұрын` : m < 1440 ? `${Math.round(m / 60)} сағ бұрын` : new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "2-digit" });
};
const RESULT: Record<string, [string, string]> = { win: ["Жеңіс", "bg-ok-soft text-ok"], loss: ["Жеңіліс", "bg-bad-soft text-bad"], draw: ["Тең", "bg-soft text-brand-dark"] };

/** Соңғы ойындар: қарсылас, нәтиже, есеп, рейтинг өзгерісі, уақыт. */
export function RecentGames({ className, list }: { className?: string; list?: Overview["recent"] }) {
  const o = useOverview();
  const rows = list ?? o?.recent;
  if (!SERVER) return null;
  return (
    <Card className={cn("rise rounded-hero p-5 sm:p-7", className)}>
      <h2 className="face mb-4 text-[26px] leading-tight">Соңғы ойындар</h2>
      {!rows ? <div className="grid gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-[18px]" />)}</div>
        : rows.length === 0 ? <p className="rounded-[20px] bg-mist px-4 py-6 text-center text-muted">Әзірге дуэль ойнаған жоқсың. «Ойынды бастау» батырмасын бас!</p>
        : <ul className="grid gap-1.5">{rows.slice(0, 6).map((g) => {
          const [label, tone] = g.voided ? ["Есептелмеді", "bg-mist text-muted"] : RESULT[g.result ?? ""] ?? ["—", "bg-mist"];
          return (
            <li key={g.id}>
              <Link href={`/duel/m/${g.id}`} className="flex items-center gap-3 rounded-[18px] bg-mist px-3 py-2.5 transition-colors hover:bg-soft">
                <Avatar nick={g.opp} bot={g.bot} className="size-10 text-[16px] ring-2" tone="orange" />
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{g.opp}</span><span className="block text-[13.5px] text-muted">{g.kind === "ranked" ? (g.rated ? "Рейтингтік" : "Рейтингсіз") : g.kind === "friend" ? "Доспен" : "Жаттығу"} · {ago(g.at)}</span></span>
                <span className="tabular shrink-0 text-right"><span className={cn("inline-block rounded-full px-2.5 py-0.5 text-[13px] font-black", tone)}>{label}</span><span className="block text-[14px] font-bold">{g.mine} : {g.theirs}{g.rpDelta !== null && <span className={cn("ml-1.5", g.rpDelta > 0 ? "text-ok" : g.rpDelta < 0 ? "text-bad" : "text-muted")}>{g.rpDelta > 0 ? "+" : ""}{g.rpDelta} RP</span>}</span></span>
              </Link>
            </li>
          );
        })}</ul>}
    </Card>
  );
}

/** Аяқталмаған матч болса, оған оралуды ұсынады (бет жаңарса не байланыс үзілсе). */
export function ActiveMatch({ className }: { className?: string }) {
  const o = useOverview();
  useEffect(() => { void refreshOverview(true); }, []);
  if (!o?.active && !o?.room) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-[24px] bg-sun px-5 py-4 inked", className)}>
      <Clock3 size={24} strokeWidth={2.3} aria-hidden />
      <p className="min-w-0 flex-1 font-bold">{o.active ? "Сенде аяқталмаған матч бар." : "Сенде аяқталмаған «Тарих карточкасы» бар."} 15 секунд ішінде оралсаң, ойын жалғасады.</p>
      <Link href={o.active ? `/duel/m/${o.active}` : `/duel/c/${o.room}`} className="btn-3d inline-flex h-11 items-center rounded-full bg-ink px-5 font-bold text-white">Ойынға оралу</Link>
    </div>
  );
}

export function LeagueChip({ rp, className }: { rp: number; className?: string }) {
  const l = leagueOf(rp);
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-[14px] font-bold", className)} style={{ background: `${LEAGUE_HUE[l.id][0]}` }}><LeagueBadge id={l.id} size={24} label={false} />{l.name}</span>;
}
