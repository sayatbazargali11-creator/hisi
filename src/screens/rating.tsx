"use client";
import { ArrowLeft, ArrowRight, Crown, MapPin, Medal, Minus, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { PlayButton } from "@/components/duel-blocks";
import { Cup, LeagueBadge } from "@/components/league";
import { Button, ButtonLink } from "@/components/ui/button";
import { Check, Field, Segmented, Select } from "@/components/ui/form";
import { Card, Empty, PageHead, Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { REGIONS, leagueOf, leftText } from "@/lib/duel";
import { SERVER } from "@/lib/env";
import { Link } from "@/lib/nav";
import { api, pullProfile } from "@/lib/remote";
import { useProfile } from "@/lib/store";
import { useLinks } from "@/lib/use-sections";
import { cn, fmtNum } from "@/lib/utils";

type Period = "week" | "month" | "all";
type Scope = "all" | "region" | "friends";
interface Row { place: number; nick: string; region: string | null; games: number; wins: number; rp: number; change: number | null; me: boolean }
interface Board { period: { id: string; name: string; end: number | null }; rows: Row[]; total: number; region: string | null; me: { place: number; rp: number; games: number; wins: number; toTop: number } | null }

const PERIODS: { id: Period; label: string }[] = [{ id: "week", label: "Апталық" }, { id: "month", label: "Айлық" }, { id: "all", label: "Барлық уақыт" }];
// Телефонда үш қойынды бір қатарға сыйсын: «Бүкіл» сөзі тар экранда жасырылады
const SCOPES: { id: Scope; label: ReactNode }[] = [{ id: "all", label: <><span className="max-sm:hidden">Бүкіл </span>Қазақстан</> }, { id: "region", label: "Менің өңірім" }, { id: "friends", label: "Достарым" }];
/** Дуэль жабық кезде рейтинг XP бойынша (server/rating: xpStandings): RP, жеңіс пен лига көрсетілмейді. */
const useXp = () => useLinks().isOff("/duel");
const pct = (r: { games: number; wins: number }) => (r.games ? Math.round((r.wins / r.games) * 100) : 0);

export function RatingScreen({ sub }: { sub?: string }) {
  const xp = useXp();
  if (!SERVER) return <div className="page py-8"><Empty mood="book" title="Рейтинг сайтта жұмыс істейді" text="Рейтингте тек нақты ойыншылар жарысады, ол сервері бар сайтта есептеледі. Мұнда ойындарды ойнай аласың." action={<ButtonLink href="/play" size="lg">Ойындарға</ButtonLink>} /></div>;
  return sub === "fame" && !xp ? <Fame /> : <Rating />;
}

function Change({ v }: { v: number | null }) {
  if (!v) return <span className="inline-flex items-center text-muted" aria-label="өзгеріс жоқ"><Minus size={16} strokeWidth={2.6} /></span>;
  return v > 0
    ? <span className="tabular inline-flex items-center gap-0.5 font-bold text-ok" aria-label={`${v} орынға көтерілді`}><TrendingUp size={16} strokeWidth={2.6} aria-hidden />{v}</span>
    : <span className="tabular inline-flex items-center gap-0.5 font-bold text-bad" aria-label={`${-v} орынға түсті`}><TrendingDown size={16} strokeWidth={2.6} aria-hidden />{-v}</span>;
}

function useLeft(end: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return end ? leftText(end - now) : null;
}

function Rating() {
  const XP = useXp();
  const p = useProfile();
  const [period, setPeriod] = useState<Period>("week");
  const [scope, setScope] = useState<Scope>("all");
  const [data, setData] = useState<Board | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick((x) => x + 1), []);
  useEffect(() => {
    let live = true;
    void api<Board>(`/rating?period=${period}&scope=${scope}`).then((r) => { if (!live) return; if (r.ok) { setData(r.data); setErr(null); } else setErr(r.error); });
    return () => { live = false; };
  }, [period, scope, tick]);
  // Матчтардан кейін кесте жарты минут сайын жаңарады
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") setTick((x) => x + 1); }, 30_000); return () => clearInterval(t); }, []);
  const pickPeriod = (x: Period) => { setData(null); setPeriod(x); };
  const pickScope = (x: Scope) => { setData(null); setScope(x); };
  const left = useLeft(data?.period.end ?? null);
  const needRegion = scope === "region" && (!p.region || !p.showRegion);
  const top = data?.rows.slice(0, 3) ?? [];
  return (
    <div className="page pt-2 pb-16">
      <Link href="/play" className="mb-4 inline-flex min-h-11 items-center gap-1.5 font-bold text-muted hover:text-ink"><ArrowLeft size={18} aria-hidden />Ойындар</Link>
      <PageHead title="Қазақстан бойынша рейтинг" text={XP ? "Видеосабақ көріп, ойын ойнап, ҰБТ тапсырып XP жина. Апталық, айлық және барлық уақыттағы рейтинг бөлек есептеледі." : "Онлайн дуэльде жеңіп, RP жина. Апталық, айлық және барлық уақыттағы рейтинг бір-біріне тәуелсіз есептеледі."} aside={!XP && <ButtonLink href="/rating/fame" variant="soft"><Trophy size={19} aria-hidden />Даңқ залы</ButtonLink>} />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Кезең" value={period} onChange={pickPeriod} items={PERIODS} />
        <Segmented label="Кімдер арасында" value={scope} onChange={pickScope} items={SCOPES} />
      </div>
      {left && <p className="tabular mt-4 inline-flex items-center gap-2 rounded-full bg-sun px-4 py-2 font-bold" role="timer">{period === "week" ? "Апта" : "Ай"} аяқталуына {left}</p>}
      {needRegion ? <RegionPick onDone={load} />
        : err ? <Empty className="mt-6" title="Рейтинг ашылмады" text={err} action={<Button onClick={load}>Қайталау</Button>} />
        : !data ? <div className="mt-6 grid gap-3"><Skeleton className="h-[280px] rounded-hero" /><Skeleton className="h-[420px] rounded-hero" /></div>
        : data.rows.length === 0 ? <Empty className="mt-6" mood="fire" title={scope === "friends" ? "Достарың әлі жоқ" : "Әзірге бос"} text={scope === "friends" ? XP ? "Достарың қосылғанда осында пайда болады." : "Досыңмен код арқылы ойнасаң, ол осында пайда болады." : XP ? "Бұл кезеңде әлі ешкім XP жинаған жоқ. Бірінші бол!" : "Бұл кезеңде әлі ешкім рейтингтік дуэль ойнаған жоқ. Бірінші бол!"} action={XP ? <ButtonLink href="/app" size="lg">Видеосабақтарға</ButtonLink> : scope === "friends" ? <ButtonLink href="/duel/friend" size="lg">Досыңмен ойнау</ButtonLink> : <PlayButton big={false} />} />
        : <>
          <Podium rows={top} />
          {data.me && data.me.place > 100 && (
            <div className="sticky top-[76px] z-20 mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[24px] bg-orange px-5 py-4 inked shadow-[0_14px_30px_-18px_rgb(255_106_26/0.9)]">
              <p className="face text-[24px]">Сенің орның — {fmtNum(data.me.place)}</p>
              <p className="font-bold">ТОП-100 қатарына кіру үшін тағы {fmtNum(data.me.toTop)} ұпай қажет</p>
            </div>
          )}
          <Table rows={data.rows} />
          <p className="mt-3 text-[14.5px] text-muted">Барлығы {fmtNum(data.total)} ойыншы. {XP ? "Тең XP болса, оған ертерек жеткені алда тұрады." : "Тең RP болса, жеңіс саны, дұрыс жауап пайызы, дұрыс жауаптың орташа уақыты, сосын RP-ге ертерек жеткені алда тұрады."} Тек бүркеншік ат көрінеді, өңір — оқушы өзі рұқсат берсе ғана.</p>
        </>}
    </div>
  );
}

function RegionPick({ onDone }: { onDone: () => void }) {
  const p = useProfile();
  const [region, setRegion] = useState(p.region ?? "");
  const [show, setShow] = useState(true);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await api("/progress", { method: "PATCH", body: { region: region || null, showRegion: show } });
    setBusy(false);
    if (!r.ok) return toast(r.error);
    await pullProfile();
    onDone();
  };
  return (
    <Card className="mt-6 max-w-[560px] rounded-hero p-6 sm:p-8">
      <MapPin size={28} className="text-violet" aria-hidden />
      <h2 className="face mt-3 text-[26px]">Өңіріңді таңда</h2>
      <p className="mt-2 text-muted">Өңір тек рейтингте көрінеді, нақты мекенжай сұралмайды. Қаламасаң, кейін профильде өшіре аласың.</p>
      <Field label="Өңір" className="mt-5">{(id) => <Select id={id} value={region} onChange={(e) => setRegion(e.target.value)}><option value="">Таңда</option>{REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}</Select>}</Field>
      <Check className="mt-4" checked={show} onChange={setShow}>Өңірім рейтингте көрінсін</Check>
      <Button size="lg" className="mt-6" disabled={busy || !region || !show} onClick={() => void save()}>Сақтау</Button>
    </Card>
  );
}

const FRAME = {
  1: { ring: "ring-gold", bg: "bg-[linear-gradient(180deg,#fff6cf,#ffe27a)]", h: "h-[150px] sm:h-[190px]", medal: "bg-gold", cup: "gold" as const },
  2: { ring: "ring-[#b9c1d1]", bg: "bg-[linear-gradient(180deg,#f7f8fb,#dfe4ee)]", h: "h-[110px] sm:h-[140px]", medal: "bg-[#cfd5e1]", cup: "silver" as const },
  3: { ring: "ring-[#d99a66]", bg: "bg-[linear-gradient(180deg,#fff1e6,#f3c9a5)]", h: "h-[86px] sm:h-[110px]", medal: "bg-[#e3a46f]", cup: "bronze" as const },
};

function Podium({ rows }: { rows: Row[] }) {
  const unit = useXp() ? "XP" : "RP";
  const order = [rows[1], rows[0], rows[2]];
  return (
    <section aria-label="Үздік үштік" className="mt-6 grid grid-cols-3 items-end gap-2 rounded-hero bg-ink px-2 pt-8 lit sm:gap-5 sm:px-8 sm:pt-10">
      {order.map((r, i) => {
        if (!r) return <div key={i} />;
        const f = FRAME[r.place as 1 | 2 | 3];
        return (
          <motion.div key={r.place} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: [0.15, 0, 0.3][i], type: "spring", stiffness: 160, damping: 18 }} className="flex flex-col items-center text-center">
            {r.place === 1 && <Crown size={38} className="mb-1 text-gold" fill="currentColor" aria-hidden />}
            <span className={cn("relative grid size-16 place-items-center rounded-full bg-violet text-[26px] font-black text-white ring-[5px] sm:size-24 sm:text-[38px]", f.ring, r.me && "outline-4 outline-offset-2 outline-orange")}>{r.nick.slice(0, 1).toUpperCase()}<span className={cn("absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full text-[14px] font-black text-ink ring-2 ring-ink sm:size-9 sm:text-[17px]", f.medal)}>{r.place}</span></span>
            <p className="mt-2 w-full truncate px-1 text-[15px] font-bold sm:text-[18px]">{r.nick}</p>
            <p className="truncate text-[12.5px] text-white/75 sm:text-[14px]">{r.region ?? " "}</p>
            <div className={cn("relative mt-3 flex w-full flex-col items-center justify-start rounded-t-[22px] pt-3 text-ink", f.bg, f.h)}>
              <Cup tone={f.cup} className="w-9 sm:w-12" />
              <p className="face tabular mt-1 text-[18px] sm:text-[26px]">{fmtNum(r.rp)}</p>
              <p className="text-[13px] font-bold">{unit}</p>
            </div>
          </motion.div>
        );
      })}
    </section>
  );
}

function Table({ rows }: { rows: Row[] }) {
  const XP = useXp();
  return (
    <Card className="mt-5 overflow-hidden rounded-hero p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[340px] text-left">
          <caption className="sr-only">Рейтинг кестесі</caption>
          <thead className="bg-mist text-[13.5px] text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-bold">Орын</th>
              <th scope="col" className="px-2 py-3 font-bold">Ойыншы</th>
              <th scope="col" className="px-2 py-3 font-bold max-md:hidden">Өңір</th>
              {!XP && <th scope="col" className="px-2 py-3 text-right font-bold max-sm:hidden">Ойын саны</th>}
              {!XP && <th scope="col" className="px-2 py-3 text-right font-bold max-sm:hidden">Жеңіс</th>}
              {!XP && <th scope="col" className="px-2 py-3 text-right font-bold max-md:hidden">Жеңіс пайызы</th>}
              <th scope="col" className="px-2 py-3 text-right font-bold">Ұпай</th>
              {!XP && <th scope="col" className="px-4 py-3 text-right font-bold">Өзгеріс</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.place} aria-current={r.me ? "true" : undefined} className={cn("border-t border-line", r.me ? "bg-orange/14" : "hover:bg-mist/60")}>
                <td className="tabular px-4 py-3 font-black">{r.place <= 3 ? <span className={cn("grid size-8 place-items-center rounded-full text-[14px]", FRAME[r.place as 1 | 2 | 3].medal)}>{r.place}</span> : r.place}</td>
                <td className="px-2 py-3">
                  <span className="flex items-center gap-2.5">{!XP && <LeagueBadge id={leagueOf(r.rp).id} size={28} />}<span className="min-w-0"><span className={cn("block max-w-[12em] truncate font-bold", r.me && "text-orange")}>{r.nick}{r.me && " (сен)"}</span><span className="block truncate text-[13px] text-muted md:hidden">{r.region ?? ""}</span></span></span>
                </td>
                <td className="px-2 py-3 text-muted max-md:hidden">{r.region ?? "—"}</td>
                {!XP && <td className="tabular px-2 py-3 text-right max-sm:hidden">{r.games}</td>}
                {!XP && <td className="tabular px-2 py-3 text-right max-sm:hidden">{r.wins}</td>}
                {!XP && <td className="tabular px-2 py-3 text-right max-md:hidden">{pct(r)}%</td>}
                <td className="tabular px-2 py-3 text-right font-black">{fmtNum(r.rp)}</td>
                {!XP && <td className="px-4 py-3 text-right"><Change v={r.change} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ───────────── Даңқ залы ───────────── */

interface FameData { periods: { id: string; name: string }[]; period: { id: string; name: string } | null; top: { place: number; nick: string; region: string | null; rp: number; wins: number; games: number }[] }
interface Reward { id: number; name: string; place: number; title: string; xp: number; at: number }

function Fame() {
  const XP = useXp();
  const [kind, setKind] = useState<"week" | "month">("week");
  const [id, setId] = useState<string | undefined>(undefined);
  const [year, setYear] = useState<string>("");
  const [data, setData] = useState<FameData | null>(null);
  const [mine, setMine] = useState<Reward[]>([]);
  useEffect(() => {
    let live = true;
    void api<FameData>(`/rating/fame?kind=${kind}${id ? `&id=${encodeURIComponent(id)}` : ""}`).then((r) => { if (live && r.ok) setData(r.data); });
    return () => { live = false; };
  }, [kind, id]);
  useEffect(() => { void api<{ rewards: Reward[] }>("/notifications").then((r) => { if (r.ok) setMine(r.data.rewards); }); }, []);
  const years = useMemo(() => [...new Set((data?.periods ?? []).map((p) => p.id.slice(2, 6)))], [data]);
  const shown = (data?.periods ?? []).filter((p) => !year || p.id.slice(2, 6) === year);
  return (
    <div className="page pt-2 pb-16">
      <Link href="/rating" className="mb-4 inline-flex items-center gap-1.5 font-bold text-muted hover:text-ink"><ArrowLeft size={18} aria-hidden />Рейтинг</Link>
      <PageHead title="Даңқ залы" text="Жабылған апталар мен айлардың жеңімпаздары. Кезең дүйсенбі (апта) не айдың 1-і (ай) 00:00-де, Алматы уақытымен жабылады." />
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label="Кезең түрі" value={kind} onChange={(k) => { setKind(k); setId(undefined); setYear(""); setData(null); }} items={[{ id: "week", label: "Апта" }, { id: "month", label: "Ай" }]} />
        {years.length > 0 && <Field label="Жыл" className="w-[150px]">{(fid) => <Select id={fid} value={year} onChange={(e) => setYear(e.target.value)}><option value="">Барлығы</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>}</Field>}
        {shown.length > 0 && <Field label={kind === "week" ? "Апта" : "Ай"} className="w-[220px]">{(fid) => <Select id={fid} value={data?.period?.id ?? ""} onChange={(e) => setId(e.target.value)}>{shown.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>}
      </div>
      {!data ? <Skeleton className="mt-6 h-[420px] rounded-hero" />
        : !data.period ? <Empty className="mt-6" mood="book" title="Әзірге жабылған кезең жоқ" text="Алғашқы апта жабылғанда, жеңімпаздар осында шығады. ТОП-3 кубок пен медаль алады, ТОП-10 — «үздік ойыншы» белгісі мен бонус XP." action={XP ? <ButtonLink href="/play" size="lg">Ойындарға</ButtonLink> : <PlayButton big={false} />} />
        : <Card className="mt-6 rounded-hero p-5 sm:p-8">
          <h2 className="face flex items-center gap-3 text-[28px]"><Trophy className="text-gold" aria-hidden />{data.period.name}</h2>
          <ol className="mt-5 grid gap-2">
            {data.top.map((r) => (
              <li key={r.place} className={cn("flex items-center gap-3 rounded-[20px] px-4 py-3", r.place <= 3 ? FRAME[r.place as 1 | 2 | 3].bg : "bg-mist")}>
                {r.place <= 3 ? <Cup tone={FRAME[r.place as 1 | 2 | 3].cup} className="w-9 shrink-0" /> : <span className="tabular grid size-9 shrink-0 place-items-center rounded-full bg-white font-black">{r.place}</span>}
                <span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-bold">{r.nick}</span><span className="block text-[13.5px] text-muted">{[r.region, `${r.wins} жеңіс / ${r.games} ойын`].filter(Boolean).join(" · ")}</span></span>
                <span className="tabular font-black">{fmtNum(r.rp)} RP</span>
              </li>
            ))}
          </ol>
        </Card>}
      {mine.length > 0 && (
        <section className="mt-8">
          <h2 className="t-section mb-4">Менің марапаттарым</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((m) => <Card key={m.id} className="flex items-center gap-4 rounded-card p-4"><Medal size={34} className={m.place === 1 ? "text-gold" : m.place === 2 ? "text-[#9aa3b5]" : m.place === 3 ? "text-[#c9814a]" : "text-violet"} aria-hidden /><span><span className="block font-bold">{m.title}</span><span className="block text-[14px] text-muted">{m.name} · {m.place}-орын · +{m.xp} XP</span></span></Card>)}
          </div>
        </section>
      )}
      <Link href="/rating" className="mt-8 inline-flex items-center gap-1.5 font-bold text-violet hover:underline">Ағымдағы рейтинг <ArrowRight size={18} aria-hidden /></Link>
    </div>
  );
}
