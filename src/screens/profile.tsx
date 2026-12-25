"use client";
import { ArrowRight, Award, Clapperboard, LogOut, Pencil, ShoppingBag, Trophy } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Bars, Rows } from "@/components/charts";
import { CallConsentCard, OfferCard } from "@/components/course";
import { Eagle } from "@/components/eagle";
import { Orb, TONE, type Tone } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { LeagueProgress } from "@/components/league";
import { Check, Dialog, Field, Input, Select } from "@/components/ui/form";
import { Badge, Card, Counter, Notice, Progress, SectionHead } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { REGIONS } from "@/lib/duel";
import { useOverview } from "@/lib/duel-client";
import { DAY, dateKey, eraProgress, indexOf, levelOf, weakChapters } from "@/lib/engine";
import { SERVER } from "@/lib/env";
import { MODE_LABEL, topicsDone } from "@/lib/journey";
import { nameIssue } from "@/lib/kz";
import { Link, useNav } from "@/lib/nav";
import { deleteAccountRemote, saveProfileRemote, signOutRemote } from "@/lib/remote";
import { newProfile, patchProfile, setState, useContent, useNow, useProfile, useStore, useSwitchProfile } from "@/lib/store";
import { GRADES, nameOf } from "@/lib/progress";
import { useLinks, useOpen } from "@/lib/use-sections";
import { WEEKDAYS, cn, fmtDate, fmtNum } from "@/lib/utils";
import type { VideosHome } from "@/lib/videos";
import { useLoad } from "@/lessons/cards";

const KINDS = [["event", "Даталар"], ["person", "Тұлғалар"], ["question", "Тест сұрақтары"], ["pair", "Ұғымдар"], ["place", "Карта"]] as const;

/** Соңғы үш ҰБТ сынағының орташа нәтижесі, пайыз. Сынақ тапсырылмаса — null. Балл болжамы емес. */
export function examAverage(last: { correct: number; total: number }[]) {
  const l = last.slice(0, 3);
  return l.length ? Math.round(l.reduce((s, x) => s + (x.correct / Math.max(1, x.total)) * 100, 0) / l.length) : null;
}

const VideoCount = () => {
  const { data } = useLoad<VideosHome>("/videos");
  const all = data?.topics?.reduce((n, t) => n + t.lessons.length, 0) ?? 0;
  return data ? <>{data.done ?? 0} / {all}</> : <>…</>;
};

/** Келісімді қайтару: аккаунт бүкіл нәтижесімен бірге өшеді. */
function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const bad = await deleteAccountRemote(password);
    if (bad) { setBusy(false); setError(bad); }
  };
  return (
    <section className="mt-12">
      <SectionHead title="Аккаунт пен деректер" />
      <div className="flex flex-wrap items-center justify-between gap-5 rounded-card bg-mist p-6 sm:p-7"><p className="max-w-[62ch] text-[16.5px] leading-relaxed">Қандай деректі не үшін сақтайтынымыз <Link href="/privacy" className="text-brand-dark underline underline-offset-2">құпиялылық саясатында</Link> жазылған. Келісіміңді қайтарғың келсе, аккаунтты өшір.</p><Button variant="danger" onClick={() => { setPassword(""); setError(""); setOpen(true); }}>Аккаунтты өшіру</Button></div>
      <Dialog open={open} onOpenChange={setOpen} title="Аккаунтты өшіресің бе?" text="Профилің, телефоның, XP-ің және бүкіл нәтижең біржола өшеді. Қайтару мүмкін емес.">
        <form className="space-y-4" onSubmit={send}>
          <Field label="Құпиясөз">{(id) => <Input id={id} type="password" value={password} required maxLength={128} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />}</Field>
          {error && <div role="alert"><Notice tone="bad">{error}</Notice></div>}
          <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setOpen(false)}>Қалдыру</Button><Button type="submit" variant="danger" disabled={busy || !password}>{busy ? "Күте тұр…" : "Біржола өшіру"}</Button></div>
        </form>
      </Dialog>
    </section>
  );
}

export function ProfileScreen() {
  const c = useContent();
  const p = useProfile();
  const s = useStore();
  const now = useNow();
  const nav = useNav();
  const switchTo = useSwitchProfile();
  const [edit, setEdit] = useState(false);
  const [reset, setReset] = useState(false);
  const [add, setAdd] = useState(false);
  const [nick, setNick] = useState("");
  // Аты-жөні бір өріс. Рейтинг пен ойындағы атты сайт өзі қояды, ол сұралмайды
  const real = p.fullName || p.firstName || "";
  const now0 = () => ({ nick: p.nick, name: real, grade: (GRADES as readonly string[]).includes(p.grade) ? p.grade : GRADES[2], goal: p.goalXp, region: p.region ?? "", show: !!p.showRegion });
  const [form, setForm] = useState(now0);
  const { isOff } = useLinks();
  const open = useOpen();
  const duel = useOverview(open && !isOff("/duel"));
  // Шапкадағы «Баптаулар» профильді өзгерту терезесін ашады
  useEffect(() => { if (/[?&]edit\b/.test(window.location.search)) queueMicrotask(() => setEdit(true)); }, []);
  const idx = indexOf(c);
  const lv = levelOf(p.xp);
  const stats = Object.entries(p.items).filter(([id]) => idx.has(id));
  // Жалпы дәлдік бүкіл тарихтан есептеледі: кейін алынған тапсырмалардың нәтижесі де жоғалмайды
  const ok = Object.values(p.items).reduce((n, x) => n + x.ok, 0);
  const seen = Object.values(p.items).reduce((n, x) => n + x.seen, 0);
  const topics = topicsDone(c, p);
  const eras = !isOff("/journey");
  const days = Array.from({ length: 7 }, (_, i) => now - (6 - i) * DAY);
  const week = days.map((d) => ({ x: WEEKDAYS[new Date(d).getDay()], y: p.xpDays[dateKey(d)] ?? 0, full: fmtDate(d) }));
  const kinds = KINDS.map(([k, label]) => { const l = stats.filter(([id]) => idx.get(id)?.kind === k); const n = l.reduce((a, [, x]) => a + x.seen, 0); return { label, n, value: n ? Math.round((l.reduce((a, [, x]) => a + x.ok, 0) / n) * 100) : 0 }; }).filter((x) => x.n);
  const weak = weakChapters(c, p.items).slice(0, 4);
  const misses = stats.filter(([, x]) => x.miss > 0).sort((a, b) => b[1].miss - a[1].miss).slice(0, 5);
  const exam = examAverage(p.ubt);
  const badges = c.achievements.filter((a) => p.achievements[a.id]).slice(-4);
  const cards: [string, ReactNode, Tone][] = [["Жалпы тәжірибе", <><Counter key="x" value={p.xp} /> XP</>, "orange"], ["Дұрыс жауап", seen ? <Counter key="p" value={(ok / seen) * 100} suffix="%" /> : "Әзірге жоқ", "teal"], SERVER ? ["Өткен видеосабақ", <VideoCount key="v" />, "sun"] : ["Меңгерілген тақырып", `${topics} / ${c.chapters.length}`, "sun"], ["ҰБТ сынағының орташасы", exam === null ? "Әзірге жоқ" : `${exam}%`, "coral"]];
  const badName = SERVER && form.name.trim() !== real ? nameIssue(form.name) : null;
  const save = () => {
    const n = form.nick.trim();
    const name = form.name.trim().replace(/\s+/g, " ");
    if (n.length < 2 || badName) return;
    const renamed = SERVER && name !== real;
    patchProfile((x) => ({ ...x, nick: n.slice(0, 24), grade: form.grade, goalXp: form.goal, region: form.region || null, showRegion: !!form.region && form.show, ...(renamed ? { firstName: name, fullName: name } : {}) }));
    void saveProfileRemote({ ...(renamed ? { firstName: name } : {}), grade: form.grade, goalXp: form.goal, ...(SERVER ? { region: form.region || null, showRegion: !!form.region && form.show } : {}) });
    setEdit(false);
    toast("Профиль сақталды");
  };
  return (
    <div className="page pt-2 pb-16">
      <section className={cn("relative overflow-hidden rounded-hero px-5 py-7 sm:min-h-[330px] sm:px-10 sm:py-10", TONE.violet)}>
        <Orb className="-top-16 -right-20 size-[480px]" />
        <Eagle mood="win" eager sizes="360px" className="absolute right-[3%] -bottom-4 h-[290px] w-auto max-md:hidden" />
        <div className="relative md:max-w-[62%]">
          <div className="flex items-center gap-4 sm:gap-5"><span aria-hidden className="face grid size-[72px] shrink-0 place-items-center rounded-full bg-sun text-[34px] text-ink sm:size-[96px] sm:text-[46px]">{nameOf(p).slice(0, 1).toUpperCase()}</span><div><h1 className="face text-[clamp(30px,4.4vw,60px)] leading-[1.02] break-words">{nameOf(p)}</h1><p className="mt-1.5 text-[16px] leading-snug">{p.grade} · HiSi-де {fmtDate(p.createdAt || now)} күнінен бері</p></div></div>
          <div className="mt-7 max-w-[460px]"><p className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 text-[17px] font-bold"><span>{lv.n}-деңгей: {lv.title}</span>{lv.next && <span className="tabular text-[15.5px] font-medium">тағы {fmtNum(lv.left)} XP</span>}</p><Progress value={lv.pct} thick label="Келесі деңгейге дейін" /></div>
          <div className="mt-7 flex flex-wrap gap-2.5"><Button variant="outline" onClick={() => { setForm(now0()); setEdit(true); }}><Pencil size={19} strokeWidth={2.2} />Өзгерту</Button>{SERVER && <Button variant="ghost" onClick={() => void signOutRemote()}><LogOut size={19} strokeWidth={2.2} />Шығу</Button>}</div>
        </div>
      </section>
      <nav aria-label="Профиль бөлімдері" className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:gap-4 lg:grid-cols-4">
        {([["/videos", "Менің курстарым", Clapperboard], ["/rating", "Рейтинг", Trophy], ["/shop", "Магазин", ShoppingBag], ["/achievements", "Жетістіктер", Award]] as const).map(([href, label, Icon]) => <Link key={href} href={href} className="flex min-h-[60px] items-center gap-3 rounded-[22px] bg-mist px-4 text-[16px] leading-tight font-bold transition-colors hover:bg-soft sm:px-5"><Icon size={21} aria-hidden className="shrink-0 text-violet" />{label}</Link>)}
      </nav>
      {SERVER && <OfferCard from="profile" className="mt-4 sm:mt-5" />}
      {SERVER && duel && !isOff("/duel") && <Card className="mt-4 rounded-hero p-5 sm:mt-5 sm:p-7"><div className="grid items-center gap-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"><LeagueProgress rp={duel.rp} /><p className="tabular flex flex-wrap gap-x-5 gap-y-1 font-bold"><span>Орын: {duel.place ?? "—"}</span><span>Жеңіс: {duel.wins} / {duel.games}</span><span>Жеңіс пайызы: {duel.winRate === null ? "—" : `${duel.winRate}%`}</span><Link href="/rating" className="text-violet hover:underline">Рейтинг</Link></p></div></Card>}
      <dl id="stats" className="mt-4 grid scroll-mt-24 grid-cols-2 gap-3 sm:mt-5 sm:gap-5 lg:grid-cols-4">
        {cards.map(([k, v, tone]) => <div key={k} className={cn("flex min-h-[124px] flex-col justify-between gap-3 rounded-card p-5 sm:min-h-[150px] sm:p-6", TONE[tone])}><dt className="text-[16px] leading-snug font-medium">{k}</dt><dd className="face tabular text-[clamp(24px,2.9vw,40px)] leading-none">{v}</dd></div>)}
      </dl>
      <div className={cn("mt-4 grid gap-4 sm:mt-5 sm:gap-5", eras && "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]")}>
        <Card className="rounded-hero p-5 sm:p-8"><div className="mb-6 flex flex-wrap items-baseline justify-between gap-2"><h2 className="face text-[27px] leading-tight">Апталық белсенділік</h2><p className="text-muted">Күндік мақсат: {p.goalXp} XP</p></div><Bars data={week} unit="XP" height={232} goal={p.goalXp} head={["Күн", "XP"]} /></Card>
        {eras && <Card className="rounded-hero p-5 sm:p-8"><h2 className="face mb-6 text-[27px] leading-tight">Дәуірлер бойынша прогресс</h2><Rows data={c.eras.map((e) => ({ label: e.title, value: eraProgress(c, p, e.id, c.settings.finalPass) }))} /></Card>}
      </div>
      {/* Ойындары ашылмаған оқушыда талдайтын жауап та, тапсырманың мәтіні де жоқ */}
      {open && <section className="mt-12">
        <SectionHead title="Қателерді талдау" aside={misses.length > 0 && !isOff("/review") && <ButtonLink href="/review" variant="outline">Қайталауға өту</ButtonLink>} />
        {seen === 0 ? <p className="rounded-card bg-mist p-7 text-[17px] leading-relaxed">Талдау бірінші ойыннан кейін пайда болады. Мұнда жауап дәлдігі, әлсіз тақырыптар және жиі қате кететін тапсырмалар көрінеді.</p> : (
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="p-6 sm:p-7"><h3 className="face mb-5 text-[23px] leading-tight">Жауап дәлдігі</h3><Rows data={kinds.map((x) => ({ label: x.label, value: x.value, note: `${x.n} жауап` }))} /></Card>
            <Card className="p-6 sm:p-7"><h3 className="face mb-3 text-[23px] leading-tight">Әлсіз тақырыптар</h3>{weak.length ? <ul className="divide-y">{weak.map((w) => { const ch = c.chapters.find((x) => x.id === w.chapter); const l = c.lessons.find((x) => x.chapter === w.chapter); return ch && <li key={w.chapter}><Link href={!eras ? "/videos" : l ? `/lesson/${l.id}` : `/journey/${w.era}`} className="group flex min-h-11 items-center justify-between gap-3 py-3"><span className="text-[16.5px] leading-snug font-medium group-hover:text-violet">{ch.title}</span><span className="tabular flex items-center gap-2 font-bold">{w.rate}%<ArrowRight size={19} strokeWidth={2.3} /></span></Link></li>; })}</ul> : <p className="text-[16.5px]">Дәлдігі 80%-дан төмен тақырып жоқ.</p>}</Card>
            <Card className="p-6 sm:p-7"><h3 className="face mb-3 text-[23px] leading-tight">Жиі қате кететін тапсырмалар</h3>{misses.length ? <ul className="divide-y">{misses.map(([id, x]) => <li key={id} className="flex items-baseline justify-between gap-4 py-3"><span className="line-clamp-2 min-w-0 flex-1 text-[16px] leading-snug">{idx.get(id)?.title}</span><span className="tabular shrink-0 text-[15px] font-bold whitespace-nowrap text-bad">{x.miss} қате</span></li>)}</ul> : <p className="text-[16.5px]">Әзірге қате жоқ.</p>}</Card>
          </div>
        )}
      </section>}
      <div className="mt-12 grid gap-x-5 gap-y-12 lg:grid-cols-2">
        <section>
          <SectionHead title="Диагностика" />
          <div className="rounded-card bg-mist p-6 sm:p-7">{exam === null ? <p className="text-[17px] leading-relaxed">Сынақ әлі тапсырылмаған.</p> : <><div className="flex items-baseline justify-between gap-4"><p className="face tabular text-[52px] leading-none">{exam}%</p><p className="text-right text-muted">{p.ubt.length} сынақ тапсырылды</p></div><Progress value={exam} thick className="my-5" label="Соңғы сынақтардың орташа нәтижесі" /><p className="text-[16px] leading-relaxed text-muted">Соңғы үш сынақтың орташа нәтижесі. Ресми балл болжамы емес.</p></>}<ButtonLink href="/ubt" variant="outline" className="mt-5">Материалдарға өту</ButtonLink></div>
        </section>
        <section>
          <SectionHead title="Жетістіктер" aside={<Link href="/achievements" className="inline-flex min-h-11 items-center font-bold text-brand-dark hover:underline">Барлығы</Link>} />
          {badges.length ? <ul className="divide-y rounded-card bg-mist px-6 py-2">{badges.map((a) => <li key={a.id} className="flex items-center justify-between gap-4 py-4"><div><p className="text-[17px] leading-tight font-bold">{a.title}</p><p className="mt-1 text-[16px] leading-snug text-muted">{a.text}</p></div><span className="text-[15px] whitespace-nowrap text-muted">{fmtDate(p.achievements[a.id])}</span></li>)}</ul> : <p className="rounded-card bg-mist p-7 text-[17px]">Бірінші жетістік бір ойын не сабақтан кейін ашылады.</p>}
        </section>
      </div>
      {p.sessions.length > 0 && (
        <section className="mt-12"><SectionHead title="Соңғы нәтижелер" /><ul className="divide-y rounded-card bg-mist px-5 py-1.5 sm:px-7">{p.sessions.slice(0, 8).map((x) => <li key={x.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-4 py-3.5 sm:gap-10"><span><span className="block leading-tight font-bold">{MODE_LABEL[x.mode] ?? x.mode}</span><span className="mt-0.5 block text-[15px] leading-snug text-muted">{c.eras.find((e) => e.id === x.era)?.title ?? "Барлық дәуір"} · {fmtDate(x.at)}</span></span><span className="tabular">{x.correct} / {x.total}</span><span className="tabular w-[72px] text-right font-bold whitespace-nowrap">+{fmtNum(x.xp)} XP</span></li>)}</ul></section>
      )}
      {SERVER && <CallConsentCard className="mt-12" />}
      {SERVER && <DeleteAccount />}
      {!SERVER && (
        <section className="mt-12">
          <SectionHead title="Осы құрылғыдағы профильдер" text="Бір құрылғыны бірнеше оқушы пайдаланса, әрқайсысына бөлек профиль аш. Нақты аты-жөнің міндетті емес, бүркеншік ат жеткілікті." />
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Object.values(s.profiles).map((x) => <li key={x.id}><button type="button" onClick={() => { switchTo(x.id); toast(`Профиль ауысты: ${x.nick}`); }} className={cn("flex w-full items-center gap-3.5 rounded-[38px] py-2.5 pr-5 pl-3 text-left transition-colors", x.id === s.current ? "bg-ink lit" : "bg-mist paper hover:bg-soft")}><span className="grid size-[54px] shrink-0 place-items-center rounded-full bg-violet text-[21px] font-bold text-white">{x.nick.slice(0, 1).toUpperCase()}</span><span className="flex-1"><span className="block text-[17px] leading-tight font-bold">{x.nick}</span><span className="tabular mt-0.5 block text-[15px] text-muted">{fmtNum(x.xp)} XP</span></span>{x.role !== "student" && <Badge tone="soft">{x.role === "admin" ? "Әкімші" : "Мұғалім"}</Badge>}</button></li>)}
          </ul>
          <div className="mt-5 flex flex-wrap gap-2.5"><Button variant="outline" onClick={() => { setNick(""); setAdd(true); }}>Профиль қосу</Button><Button variant="ghost" onClick={() => setReset(true)}>Прогресті тазалау</Button></div>
        </section>
      )}
      <Dialog open={edit} onOpenChange={setEdit} title="Профильді өзгерту">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          {SERVER && <Field label="Аты-жөні" hint="Тегің мен атың. Басқа оқушыларға көрінбейді." error={badName ?? undefined}>{(id) => <Input id={id} value={form.name} maxLength={80} autoComplete="name" onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>}
          <Field label="Сынып">{(id) => <Select id={id} value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>{GRADES.map((g) => <option key={g}>{g}</option>)}</Select>}</Field>
          {!SERVER && <Field label="Атың" error={form.nick.trim().length < 2 ? "Кемінде екі таңба жаз" : undefined}>{(id) => <Input id={id} value={form.nick} maxLength={24} onChange={(e) => setForm({ ...form, nick: e.target.value })} />}</Field>}
          <Field label="Күндік мақсат" hint="Мақсатқа жетпей қалсаң да, прогресс жоғалмайды.">{(id) => <Select id={id} value={form.goal} onChange={(e) => setForm({ ...form, goal: Number(e.target.value) })}>{[30, 60, 100, 150].map((g) => <option key={g} value={g}>{g} XP</option>)}</Select>}</Field>
          {SERVER && <Field label="Өңір" hint="Міндетті емес. Нақты мекенжай сұралмайды.">{(id) => <Select id={id} value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}><option value="">Көрсетпеймін</option>{REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}</Select>}</Field>}
          {SERVER && form.region && <Check checked={form.show} onChange={(v) => setForm({ ...form, show: v })}>Өңірім рейтингте көрінсін</Check>}
          <Button type="submit" size="lg" className="w-full">Сақтау</Button>
        </form>
      </Dialog>
      <Dialog open={add} onOpenChange={setAdd} title="Жаңа профиль">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const n = nick.trim(); if (n.length < 2) return; const x = newProfile(n.slice(0, 24)); setState((st) => ({ ...st, current: x.id, profiles: { ...st.profiles, [x.id]: x } })); setAdd(false); toast(`Қош келдің, ${x.nick}`); nav.push("/app"); }}>
          <Field label="Бүркеншік ат">{(id) => <Input id={id} value={nick} maxLength={24} autoComplete="off" onChange={(e) => setNick(e.target.value)} />}</Field>
          <Button type="submit" size="lg" className="w-full" disabled={nick.trim().length < 2}>Профиль ашу</Button>
        </form>
      </Dialog>
      <Dialog open={reset} onOpenChange={setReset} title="Прогресті тазалайсың ба?" text={`«${p.nick}» профилінің XP-і, сабақтары мен нәтижелері осы құрылғыдан өшеді. Қайтару мүмкін емес.`}>
        <div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setReset(false)}>Қалдыру</Button><Button variant="danger" onClick={() => { patchProfile((x) => ({ ...newProfile(x.nick, x.grade, x.role), id: x.id, goalXp: x.goalXp })); setReset(false); toast("Прогресс тазаланды"); }}>Тазалау</Button></div>
      </Dialog>
    </div>
  );
}
