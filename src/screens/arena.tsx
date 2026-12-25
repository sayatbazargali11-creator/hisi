"use client";
import { Online } from "@/components/online";
import { ArrowRight, Check, Copy, Crown, Minus, Plus, UserPlus, X } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eagle } from "@/components/eagle";
import { Banner, Orb, TONE, type Tone } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, Field, Input, Segmented, Select } from "@/components/ui/form";
import { Card, Empty, SectionHead } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { Player } from "@/games/player";
import type { Task } from "@/games/tasks";
import { COUNTS, type Room, arenaTasks, makeResult, makeRoom, rank, readResult, readRoom } from "@/lib/arena";
import { DAY, type Quiz } from "@/lib/engine";
import { SERVER } from "@/lib/env";
import { Link, useNav } from "@/lib/nav";
import { type ArenaMatch, saveMatch, saveWeek, useContent, useNow, useProfile, useStore } from "@/lib/store";
import { cn, fmtDate, fmtTime, weekKey } from "@/lib/utils";

// Сайтта кодпен ойнау бір ғана жерде: «Досыңмен ойнау» дуэлі. Код бөлмесі тек серверсіз нұсқада қалады.
const TABS = [{ id: "duel", label: "1 vs 1" }, { id: "team", label: "Командалық" }, ...(SERVER ? [] : [{ id: "code" as const, label: "Бөлме коды" }]), { id: "week", label: "Апталық турнир" }, { id: "history", label: "Сайыстар тарихы" }] as const;
type Tab = "duel" | "team" | "code" | "week" | "history";
const KIND: Record<ArenaMatch["kind"], string> = { duel: "1 vs 1", team: "Командалық викторина", code: "Бөлме коды", week: "Апталық турнир", live: "Онлайн бөлме" };

const quizzes = (t: Task[]): Quiz[] => t.flatMap((x) => (x.type === "quiz" ? [x.quiz] : []));

function useTopics() {
  const c = useContent();
  return useMemo(() => [{ id: "all", title: "Барлық дәуір" }, ...c.eras.map((e) => ({ id: e.id, title: e.title }))], [c]);
}
const topicName = (list: { id: string; title: string }[], id: string) => list.find((x) => x.id === id)?.title ?? "Барлық дәуір";

function TopicSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTopics();
  return <Field label="Тақырып">{(id) => <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{t.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select>}</Field>;
}

export function ArenaScreen({ tab }: { tab?: string }) {
  const nav = useNav();
  const at: Tab = TABS.find((t) => t.id === tab)?.id ?? "duel";
  const [live, setLive] = useState<ReactNode>(null);
  if (live) return <div data-scroll className="fixed inset-0 z-50 overflow-y-auto bg-white">{live}</div>;
  const stop = () => setLive(null);
  return (
    <div className="page pt-2 pb-16">
      <Banner tone="orange" mood="fire" title="Арена" text="Бір құрылғыда ойнайтын сайыстар: екеуара 1 vs 1, сыныппен командалық викторина және апталық турнир."><Online className="mt-5" />{SERVER && <Link href="/duel/friend" className="btn-3d mt-5 inline-flex h-12 items-center gap-2.5 rounded-full bg-white px-5 text-[16px] font-bold text-ink"><UserPlus size={20} strokeWidth={2.3} aria-hidden />Досыңды кодпен шақыру</Link>}</Banner>
      <Segmented label="Сайыс түрі" value={at} onChange={(t) => nav.replace(`/arena/${t}`)} items={[...TABS]} className="my-5 w-fit max-sm:flex-wrap max-sm:rounded-[26px] sm:my-6" />
      <motion.div key={at} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
        {at === "duel" && <DuelSetup start={(x) => setLive(<Duel {...x} exit={stop} />)} />}
        {at === "team" && <TeamSetup start={(x) => setLive(<Teams {...x} exit={stop} />)} />}
        {at === "code" && <CodeRoom play={setLive} />}
        {at === "week" && <Week play={setLive} />}
        {at === "history" && <History />}
      </motion.div>
    </div>
  );
}

const Split = ({ title, text, tone, children, aside }: { title: string; text: string; tone: Tone; children: ReactNode; aside: ReactNode }) => (
  <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <div className={cn("relative flex h-full min-h-[300px] flex-col justify-between gap-9 overflow-hidden rounded-hero p-6 sm:p-10", TONE[tone])}><Orb className="-top-32 -right-32 size-[420px]" /><div className="relative"><h2 className="face text-[clamp(30px,3.5vw,48px)] leading-[1.03]">{title}</h2><p className="mt-4 max-w-[34em] text-[17.5px] leading-relaxed">{text}</p></div><div className="relative">{aside}</div></div>
    <Card className="rounded-hero p-5 sm:p-8">{children}</Card>
  </div>
);

/* ───────────── 1 vs 1, бір құрылғыда ───────────── */

function DuelSetup({ start }: { start: (x: { names: [string, string]; topic: string; count: number }) => void }) {
  const p = useProfile();
  const [a, setA] = useState(p.nick);
  const [b, setB] = useState("");
  const [topic, setTopic] = useState("all");
  const [count, setCount] = useState("5");
  return (
    <Split tone="violet" title="Бір құрылғы, екі ойыншы" text="Екеуің де бір сұраққа бір уақытта жауап бересің. Дұрыс жауапқа 10 ұпай, бірінші болып дұрыс жауап бергенге тағы 5 ұпай беріледі."
      aside={<div className="grid grid-cols-2 gap-3">{[["1-ойыншы", "1  2  3  4"], ["2-ойыншы", "7  8  9  0"]].map(([k, v]) => <div key={k} className="paper rounded-card bg-white p-4 sm:p-5"><p className="font-bold">{k}</p><p className="mt-2.5 flex flex-wrap gap-1.5">{v.split("  ").map((x) => <kbd key={x} className="grid size-9 place-items-center rounded-[12px] bg-mist font-sans text-[17px] font-bold">{x}</kbd>)}</p></div>)}<p className="col-span-2 text-[15.5px] leading-relaxed">Телефонда экран екіге бөлінеді, екінші ойыншының жағы қарама-қарсы бұрылады.</p></div>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); start({ names: [a.trim() || "1-ойыншы", b.trim() || "2-ойыншы"], topic, count: Number(count) }); }}>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="1-ойыншы">{(id) => <Input id={id} value={a} maxLength={18} onChange={(e) => setA(e.target.value)} />}</Field><Field label="2-ойыншы">{(id) => <Input id={id} value={b} maxLength={18} placeholder="Бүркеншік ат" onChange={(e) => setB(e.target.value)} />}</Field></div>
        <TopicSelect value={topic} onChange={setTopic} />
        <div><p className="mb-2 text-[15.5px] font-bold">Сұрақ саны</p><Segmented label="Сұрақ саны" value={count} onChange={setCount} items={COUNTS.map((x) => ({ id: String(x), label: x }))} className="w-fit" /></div>
        <Button type="submit" size="lg" className="w-full">Сайысты бастау<ArrowRight size={20} strokeWidth={2.4} /></Button>
      </form>
    </Split>
  );
}

const LIMIT = 25_000;

function useCountdown(key: unknown, running: boolean, ms: number, done: () => void) {
  const [left, setLeft] = useState(ms);
  const cb = useRef(done);
  useEffect(() => { cb.current = done; }, [done]);
  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const tick = () => { const l = ms - (Date.now() - t0); setLeft(Math.max(0, l)); if (l <= 0) { clearInterval(t); cb.current(); } };
    const t = setInterval(tick, 200);
    tick();
    return () => clearInterval(t);
  }, [key, running, ms]);
  return left;
}

function Duel({ names, topic, count, exit }: { names: [string, string]; topic: string; count: number; exit: () => void }) {
  const c = useContent();
  const topics = useTopics();
  const [round, setRound] = useState(0);
  const [set, setSet] = useState<Quiz[]>(() => quizzes(arenaTasks(String(Date.now()), topic, count, c)));
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<[number | null, number | null]>([null, null]);
  const [late, setLate] = useState(false);
  const [first, setFirst] = useState<0 | 1 | null>(null);
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const spent = useRef<[number, number]>([0, 0]);
  const t0 = useRef(0);
  const [rows, setRows] = useState<{ name: string; score: number; ms: number }[] | null>(null);
  const over = rows !== null;
  const q = set[i];
  const shown = late || (pick[0] !== null && pick[1] !== null);
  const left = useCountdown(`${round}-${i}`, !!q && !shown && !over, LIMIT, () => setLate(true));
  useEffect(() => { t0.current = Date.now(); }, [i, round]);

  const choose = useCallback((who: 0 | 1, k: number) => {
    if (!q || shown || over || pick[who] !== null || k >= q.options.length) return;
    const ok = k === q.right;
    spent.current[who] += Date.now() - t0.current;
    setPick((p) => (who === 0 ? [k, p[1]] : [p[0], k]));
    if (ok) {
      const bonus = first === null ? 5 : 0;
      if (first === null) setFirst(who);
      setScore((s) => (who === 0 ? [s[0] + 10 + bonus, s[1]] : [s[0], s[1] + 10 + bonus]));
    }
  }, [q, shown, over, pick, first]);

  const next = useCallback(() => {
    if (i + 1 >= set.length) {
      const players = names.map((name, k) => ({ name, score: score[k], ms: spent.current[k] }));
      setRows(players);
      saveMatch({ kind: "duel", topic, players });
      return;
    }
    setI(i + 1); setPick([null, null]); setLate(false); setFirst(null);
  }, [i, set.length, topic, names, score]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (over) return;
      const a = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
      const b = ["Digit7", "Digit8", "Digit9", "Digit0"].indexOf(e.code);
      if (a >= 0) choose(0, a);
      if (b >= 0) choose(1, b);
      if (e.key === "Enter" && shown && !(e.target instanceof HTMLButtonElement)) next();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [choose, next, shown, over]);

  if (!q) return <div className="page py-6"><Empty title="Бұл тақырыпта сұрақ жоқ" text="Басқа тақырып таңда." action={<Button onClick={exit}>Аренаға оралу</Button>} /></div>;
  if (rows) return <Final title={`1 vs 1 · ${topicName(topics, topic)}`} rows={rows} exit={exit} again={() => { setSet(quizzes(arenaTasks(String(Date.now()), topic, count, c))); setI(0); setPick([null, null]); setLate(false); setFirst(null); setScore([0, 0]); spent.current = [0, 0]; setRound((x) => x + 1); setRows(null); }} />;

  const side = (who: 0 | 1) => (
    <section aria-label={names[who]} className={cn("flex min-h-0 flex-1 flex-col justify-center px-4 py-3 sm:px-8 lg:px-12", TONE[who === 0 ? "violet" : "orange"], who === 1 && "max-lg:rotate-180")}>
      <div className="mb-2 flex items-center justify-between lg:mb-6"><p className="truncate text-[17px] font-bold lg:text-[24px]">{names[who]}</p><p className="face tabular text-[28px] leading-none lg:text-[54px]">{score[who]}</p></div>
      <p className="mb-3 text-[16.5px] leading-snug font-bold lg:hidden">{q.q}</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1 lg:gap-3">
        {q.options.map((x, k) => {
          const mine = pick[who] === k;
          const good = shown && k === q.right;
          return <button key={k} type="button" disabled={shown || pick[who] !== null} onClick={() => choose(who, k)} className={cn("flex min-h-[54px] items-center gap-3 rounded-[22px] px-3.5 py-2 text-left text-[14.5px] leading-tight font-bold transition-[background-color,opacity] duration-200 lg:min-h-[66px] lg:rounded-[33px] lg:pl-3 lg:text-[17px]", good ? "bg-sun inked" : mine ? "bg-ink lit" : "bg-white paper", !good && !mine && (shown || pick[who] !== null) && "opacity-60")}><kbd className="hidden size-[42px] shrink-0 place-items-center rounded-full bg-mist font-sans text-[16px] text-ink lg:grid">{who === 0 ? k + 1 : [7, 8, 9, 0][k]}</kbd><span className="flex-1">{x}</span>{good ? <Check size={20} strokeWidth={3} aria-label="Дұрыс жауап" className="shrink-0" /> : shown && mine ? <X size={20} strokeWidth={3} aria-label="Қате жауап" className="shrink-0" /> : null}</button>;
        })}
      </div>
    </section>
  );
  return (
    <div className="flex h-dvh flex-col">
      <div className="paper flex items-center justify-between gap-x-5 gap-y-2 bg-white px-4 py-2.5 max-lg:absolute max-lg:flex-wrap max-lg:top-1/2 max-lg:right-0 max-lg:left-0 max-lg:z-10 max-lg:-translate-y-1/2 lg:px-8 lg:py-6">
        <button type="button" aria-label="Сайыстан шығу" onClick={exit} className="grid size-12 shrink-0 place-items-center rounded-full bg-mist transition-colors hover:bg-soft"><X size={22} strokeWidth={2.4} /></button>
        <div className={cn("flex-1 text-center", shown && "max-lg:order-first max-lg:basis-full")}>
          <h1 className="face hidden text-[clamp(24px,2.5vw,38px)] leading-[1.1] text-balance lg:block">{q.q}</h1>
          {shown ? <p className="mx-auto max-w-[80ch] text-[14px] leading-snug lg:mt-3 lg:text-[16.5px]">{q.explain}</p> : <div className="mx-auto h-3 max-w-[460px] overflow-hidden rounded-full bg-(--track) lg:mt-4"><div className={cn("h-full rounded-full transition-[width] duration-200 ease-linear", left < 6000 ? "bg-coral" : "bg-violet")} style={{ width: `${(left / LIMIT) * 100}%` }} /></div>}
        </div>
        {shown ? <Button onClick={next} size="md">{i + 1 >= set.length ? "Қорытынды" : "Келесі"}</Button> : <p className="face tabular w-12 shrink-0 text-right text-[20px]">{i + 1}/{set.length}</p>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col-reverse max-lg:gap-[72px] lg:flex-row">{side(0)}{side(1)}</div>
    </div>
  );
}

function Final({ title, rows, exit, again }: { title: string; rows: { name: string; score: number; ms: number }[]; exit: () => void; again?: () => void }) {
  const list = rank(rows);
  const tie = list.length > 1 && list[0].score === list[1].score;
  return (
    <div className={cn("relative min-h-dvh overflow-hidden", TONE[tie ? "violet" : "coral"])}>
      <Orb className="-right-40 -bottom-[340px] size-[900px]" />
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32 }} className="relative mx-auto grid min-h-dvh max-w-[1180px] items-center gap-x-12 gap-y-4 px-4 py-9 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <Eagle mood={tie ? "fire" : "win"} eager sizes="460px" className="h-[min(230px,30dvh)] w-auto max-lg:mx-auto lg:order-2 lg:h-[min(480px,66dvh)]" />
        <div>
        <p className="text-[17px] font-bold">{title}</p>
        <h1 className="t-page mt-3">{tie ? "Ұпай тең" : `${list[0].name} жеңді`}</h1>
        <ol className="mt-7 space-y-2.5">{list.map((x, i) => <li key={x.name + i} className="paper flex min-h-[72px] items-center gap-4 rounded-[36px] bg-white px-6 py-2.5"><span className="face tabular w-6 text-[24px] text-violet">{i + 1}</span><span className="flex-1 text-[19px] leading-tight font-bold">{x.name}</span>{i === 0 && !tie && <Crown size={26} strokeWidth={2.3} className="text-orange" aria-label="Жеңімпаз" />}<span className="face tabular text-[32px] leading-none">{x.score}</span></li>)}</ol>
        <div className="mt-7 flex flex-wrap gap-2.5"><Button size="lg" onClick={exit}>Аренаға оралу</Button>{again && <Button size="lg" variant="outline" onClick={again}>Тағы бір сайыс</Button>}</div>
        </div>
      </motion.div>
    </div>
  );
}

/* ───────────── Командалық викторина ───────────── */

function TeamSetup({ start }: { start: (x: { names: string[]; topic: string; rounds: number }) => void }) {
  const [names, setNames] = useState(["Сақтар", "Түріктер"]);
  const [topic, setTopic] = useState("all");
  const [rounds, setRounds] = useState("4");
  const spare = ["Қыпшақтар", "Оғыздар", "Үйсіндер", "Қаңлылар"];
  return (
    <Split tone="teal" title="Сыныпқа арналған викторина" text="Екіден төртке дейін команда кезекпен жауап береді. Қате болса, келесі команда сол сұраққа жауап беріп, 5 ұпай алуына мүмкіндік бар. Үлкен экранда өткізуге ыңғайлы."
      aside={<div className="flex items-center gap-4"><Button variant="outline" size="icon" aria-label="Команданы азайту" disabled={names.length <= 2} onClick={() => setNames((n) => n.slice(0, -1))}><Minus size={22} strokeWidth={2.4} /></Button><p className="face tabular text-[26px] leading-none">{names.length} команда</p><Button variant="outline" size="icon" aria-label="Команда қосу" disabled={names.length >= 4} onClick={() => setNames((n) => [...n, spare.find((x) => !n.includes(x)) ?? `${n.length + 1}-команда`])}><Plus size={22} strokeWidth={2.4} /></Button></div>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); start({ names: names.map((n, i) => n.trim() || `${i + 1}-команда`), topic, rounds: Number(rounds) }); }}>
        <div className="grid gap-4 sm:grid-cols-2">{names.map((n, i) => <Field key={i} label={`${i + 1}-команда`}>{(id) => <Input id={id} value={n} maxLength={20} onChange={(e) => setNames((l) => l.map((x, k) => (k === i ? e.target.value : x)))} />}</Field>)}</div>
        <TopicSelect value={topic} onChange={setTopic} />
        <div><p className="mb-2 text-[15.5px] font-bold">Әр командаға сұрақ саны</p><Segmented label="Әр командаға сұрақ саны" value={rounds} onChange={setRounds} items={["3", "4", "5"].map((x) => ({ id: x, label: x }))} className="w-fit" /></div>
        <Button type="submit" size="lg" className="w-full">Викторинаны бастау<ArrowRight size={20} strokeWidth={2.4} /></Button>
      </form>
    </Split>
  );
}

function Teams({ names, topic, rounds, exit }: { names: string[]; topic: string; rounds: number; exit: () => void }) {
  const c = useContent();
  const topics = useTopics();
  const [set] = useState<Quiz[]>(() => quizzes(arenaTasks(String(Date.now()), topic, names.length * rounds, c)));
  const [i, setI] = useState(0);
  const [tried, setTried] = useState<number[]>([]);
  const [ok, setOk] = useState<number | null>(null);
  const [score, setScore] = useState(() => names.map(() => 0));
  const [over, setOver] = useState(false);
  const turn = (i + tried.length) % names.length;
  const steal = tried.length === 1;
  const q = set[i];
  const shown = ok !== null || tried.length >= 2;
  const miss = useCallback((k: number) => setTried((t) => [...t, k]), []);
  const left = useCountdown(`${i}-${tried.length}`, !!q && !shown && !over, 30_000, () => miss(-1));
  const choose = (k: number) => {
    if (shown || tried.includes(k)) return;
    if (k === q.right) { setOk(k); setScore((s) => s.map((x, n) => (n === turn ? x + (steal ? 5 : 10) : x))); } else miss(k);
  };
  if (!q) return <div className="page py-6"><Empty title="Сұрақ жетпейді" text="Бұл тақырыпта осынша сұрақ жоқ. Басқа тақырып таңда." action={<Button onClick={exit}>Аренаға оралу</Button>} /></div>;
  if (over) return <Final title={`Командалық викторина · ${topicName(topics, topic)}`} rows={names.map((name, k) => ({ name, score: score[k], ms: 0 }))} exit={exit} />;
  const next = () => {
    if (i + 1 >= set.length) { setOver(true); saveMatch({ kind: "team", topic, players: names.map((name, k) => ({ name, score: score[k], ms: 0 })) }); return; }
    setI(i + 1); setTried([]); setOk(null);
  };
  return (
    <div className={cn("flex min-h-dvh flex-col transition-colors duration-350", TONE[!shown ? "violet" : ok !== null ? "coral" : "blue"])}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:flex-nowrap sm:px-8">
        <button type="button" aria-label="Викторинадан шығу" onClick={exit} className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-ink transition-transform hover:scale-106"><X size={22} strokeWidth={2.4} /></button>
        <ul className="grid grid-cols-2 gap-2 max-sm:order-last max-sm:basis-full sm:flex sm:flex-1 sm:flex-wrap sm:justify-center">{names.map((n, k) => <li key={k} className={cn("flex min-w-0 items-center justify-between gap-3 rounded-full px-5 py-2.5 text-[17px] transition-colors duration-250", k === turn && !shown ? "bg-sun inked" : "bg-white paper")}><span className="truncate font-bold">{n}</span><span className="face tabular shrink-0 text-[21px] leading-none">{score[k]}</span></li>)}</ul>
        <p className="face tabular shrink-0 text-[21px]">{i + 1} / {set.length}</p>
      </header>
      <main className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-6 flex items-center gap-5"><p className="text-[19px] leading-tight font-bold">{shown ? (ok !== null ? "Дұрыс жауап" : "Ешкім таба алмады") : `${names[turn]} жауап береді${steal ? ", 5 ұпайға" : ""}`}</p>{!shown && <div className="h-3 flex-1 overflow-hidden rounded-full bg-(--track)"><div className={cn("h-full rounded-full transition-[width] duration-200 ease-linear", left < 8000 ? "bg-coral" : "bg-(--bar)")} style={{ width: `${(left / 30_000) * 100}%` }} /></div>}</div>
        <h1 className="face mb-9 text-[clamp(28px,4.4vw,60px)] leading-[1.06] text-balance">{q.q}</h1>
        <div className="grid gap-3 sm:grid-cols-2">{q.options.map((x, k) => { const good = shown && k === q.right; const bad = tried.includes(k); return <button key={k} type="button" disabled={shown || bad} onClick={() => choose(k)} className={cn("flex min-h-[84px] items-center gap-4 rounded-[42px] py-3 pr-7 pl-4 text-left text-[clamp(17px,1.7vw,23px)] leading-snug font-bold transition-[background-color,opacity,box-shadow] duration-200", good ? "bg-sun inked" : bad ? "bg-ink lit" : "bg-white paper", !shown && !bad && "hover:shadow-[0_0_0_4px_rgb(255_255_255/0.3)]", shown && !good && !bad && "opacity-70")}><span className={cn("grid size-[52px] shrink-0 place-items-center rounded-full bg-mist text-[20px]", good && "bg-ink text-white", bad && "bg-white text-ink")}>{good ? <Check size={26} strokeWidth={3} /> : bad ? <X size={26} strokeWidth={3} /> : "ABCD"[k]}</span>{x}</button>; })}</div>
        {shown && <div className="settle mt-8 flex flex-wrap items-end justify-between gap-5"><p className="max-w-[60ch] text-[19px] leading-relaxed">{q.explain}</p><Button size="lg" onClick={next}>{i + 1 >= set.length ? "Қорытынды" : "Келесі сұрақ"}<ArrowRight size={20} strokeWidth={2.4} /></Button></div>}
      </main>
    </div>
  );
}

/* ───────────── Код арқылы сайыс ───────────── */

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); toast("Көшірілді"); } catch { toast("Кодты белгілеп, қолмен көшір", "bad"); }
}

function CodeRoom({ play }: { play: (x: ReactNode) => void }) {
  const topics = useTopics();
  const p = useProfile();
  const [topic, setTopic] = useState("e3");
  const [count, setCount] = useState("10");
  const [room, setRoom] = useState<Room | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const begin = (r: Room) => play(<CodeRun room={r} nick={p.nick} topicTitle={topicName(topics, r.topic)} exit={() => play(null)} />);
  return (
    <Split tone="blue" title="Досыңды кодпен шақыр" text="Код бірдей сұрақтар жинағын ашады. Екеуің өз құрылғыңда, өз уақытыңда ойнайсың, соңында нәтиже кодтарын алмасып салыстырасың."
      aside={<div className="paper rounded-card bg-white p-5 sm:p-6"><form onSubmit={(e) => { e.preventDefault(); const r = readRoom(input); if (!r) return setError("Мұндай код жоқ. Алты таңбаны тексеріп, қайта жаз."); setError(""); begin(r); }}><Field label="Досың код берді ме?" error={error || undefined}>{(id) => <span className="flex gap-2"><Input id={id} value={input} onChange={(e) => { setInput(e.target.value.toUpperCase()); setError(""); }} maxLength={8} autoComplete="off" placeholder="6 таңба" className="tabular tracking-[0.12em] uppercase" /><Button type="submit" variant="dark">Кіру</Button></span>}</Field></form></div>}>
      {room ? (
        <div className="text-center">
          <p className="text-muted">{topicName(topics, room.topic)} · {room.count} сұрақ</p>
          <p className="face tabular my-7 text-[clamp(44px,6.4vw,76px)] leading-none tracking-[0.04em] select-all">{room.code}</p>
          <div className="flex flex-wrap justify-center gap-2.5"><Button size="lg" onClick={() => begin(room)}>Ойнау<ArrowRight size={20} strokeWidth={2.4} /></Button><Button size="lg" variant="outline" onClick={() => void copy(room.code)}><Copy size={20} strokeWidth={2.2} />Кодты көшіру</Button></div>
          <button type="button" onClick={() => setRoom(null)} className="mt-5 h-11 font-medium text-muted hover:text-ink">Басқа код жасау</button>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setRoom(makeRoom(topic, Number(count))); }}>
          <TopicSelect value={topic} onChange={setTopic} />
          <div><p className="mb-2 text-[15.5px] font-bold">Сұрақ саны</p><Segmented label="Сұрақ саны" value={count} onChange={setCount} items={COUNTS.map((x) => ({ id: String(x), label: x }))} className="w-fit" /></div>
          <Button type="submit" size="lg" className="w-full">Код жасау</Button>
        </form>
      )}
    </Split>
  );
}

function CodeRun({ room, nick, topicTitle, exit }: { room: Room; nick: string; topicTitle: string; exit: () => void }) {
  const c = useContent();
  // Сервер режимінде сұрақтар оқушыға ашық контенттен, демода екі құрылғыда бірдей бастапқы қордан
  const [tasks] = useState(() => arenaTasks(room.code, room.topic, room.count, SERVER ? c : undefined));
  return (
    <div onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) exit(); }}>
      <Player title={`Бөлме ${room.code} · ${topicTitle}`} mode="arena" tasks={tasks} exit="/arena/code" onExit={exit} next={{ href: "/arena/history", label: "Сайыстар тарихы" }}
        extra={(o) => <Compare room={room} nick={nick} score={o.session.correct} ms={o.session.ms} />} />
    </div>
  );
}

function Compare({ room, nick, score, ms }: { room: Room; nick: string; score: number; ms: number }) {
  const mine = makeResult(room.code, score, ms);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [other, setOther] = useState<{ name: string; score: number; ms: number } | null>(null);
  return (
    <section className="paper mt-5 rounded-hero bg-mist p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p>Сенің нәтиже кодың. Оны досыңа жібер.</p><p className="face tabular mt-1.5 text-[42px] leading-none tracking-[0.05em] select-all">{mine}</p></div><Button variant="outline" onClick={() => void copy(`${room.code} ${mine}`)}><Copy size={19} strokeWidth={2.2} />Көшіру</Button></div>
      {other ? (
        <ol className="mt-5 divide-y border-t">{rank([{ name: nick, score, ms }, other]).map((x, i) => <li key={i} className="flex items-center gap-4 py-4"><span className="tabular w-6 text-muted">{i + 1}</span><span className="flex-1 font-bold">{x.name}</span><span className="tabular text-muted">{fmtTime(x.ms)}</span><span className="face tabular text-[24px] leading-none">{x.score} / {room.count}</span></li>)}</ol>
      ) : (
        <form className="mt-5 grid gap-3 border-t pt-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); const r = readResult(room.code, code); if (!r || r.score > room.count) return setError("Код бұл бөлмеге сай келмейді"); const o = { name: name.trim() || "Досым", ...r }; setOther(o); setError(""); saveMatch({ kind: "code", topic: room.topic, players: [{ name: nick, score, ms }, o] }); }}>
          <Field label="Досыңның аты">{(id) => <Input id={id} value={name} maxLength={18} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Досыңның нәтиже коды" error={error || undefined}>{(id) => <Input id={id} value={code} maxLength={7} autoComplete="off" className="tabular tracking-[0.1em] uppercase" onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(""); }} />}</Field>
          <Button type="submit" variant="dark" className={cn("h-[54px]", error && "sm:mb-[30px]")}>Салыстыру</Button>
        </form>
      )}
    </section>
  );
}

/* ───────────── Апталық турнир ───────────── */

function Week({ play }: { play: (x: ReactNode) => void }) {
  const s = useStore();
  const p = useProfile();
  const now = useNow();
  const key = weekKey(now);
  const table = rank(Object.entries(s.weeks[key] ?? {}).map(([name, x]) => ({ name, ...x })));
  const d = new Date(now);
  const left = 7 - ((d.getDay() || 7) - 1);
  return (
    <Split tone="sun" title="Осы аптаның он сұрағы" text={`Жинақ аптасына бір рет жаңарады. Келесі жинаққа ${left} күн қалды. Бірнеше рет ойнауға болады, кестеге ең жақсы нәтиже жазылады.`}
      aside={<Button size="lg" onClick={() => play(<WeekRun week={key} nick={p.nick} exit={() => play(null)} />)}>Турнирді бастау<ArrowRight size={20} strokeWidth={2.4} /></Button>}>
      <h3 className="face text-[27px] leading-tight">Апта кестесі</h3>
      <p className="mt-1.5 text-muted">Осы құрылғыдағы профильдер арасында. {fmtDate(now - ((d.getDay() || 7) - 1) * DAY)} күнінен басталды.</p>
      {table.length ? <ol className="mt-5 space-y-2">{table.map((x, i) => <li key={x.name} className={cn("flex min-h-[60px] items-center gap-4 rounded-[30px] px-5 py-2", x.name === p.nick ? "bg-violet lit" : "bg-white")}><span className="face tabular w-5 text-[19px]">{i + 1}</span><span className="flex-1 text-[17px] font-bold">{x.name}</span><span className="tabular text-[15px] text-muted">{fmtTime(x.ms)}</span><span className="face tabular text-[21px] leading-none">{x.score} / 10</span></li>)}</ol> : <p className="mt-5 rounded-card bg-white p-6 text-[16.5px]">Бұл аптада әлі ешкім ойнаған жоқ. Бірінші болып қатыс.</p>}
    </Split>
  );
}

function WeekRun({ week, nick, exit }: { week: string; nick: string; exit: () => void }) {
  const c = useContent();
  const [tasks] = useState(() => arenaTasks(week, "all", 10, SERVER ? c : undefined));
  return (
    <div onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) exit(); }}>
      <Player title="Апталық турнир" mode="arena" tasks={tasks} exit="/arena/week" onExit={exit} next={{ href: "/arena/week", label: "Апта кестесін көру" }}
        onDone={(o) => { saveWeek(week, nick, o.session.correct, o.session.ms); saveMatch({ kind: "week", topic: "all", players: [{ name: nick, score: o.session.correct, ms: o.session.ms }] }); }} />
    </div>
  );
}

/* ───────────── Тарих ───────────── */

function History() {
  const s = useStore();
  const topics = useTopics();
  const [open, setOpen] = useState<ArenaMatch | null>(null);
  const wins = new Map<string, { won: number; played: number }>();
  for (const m of s.arena) if (m.players.length > 1) rank(m.players).forEach((x, i, l) => { const w = wins.get(x.name) ?? { won: 0, played: 0 }; w.played++; if (i === 0 && l[0].score !== l[1].score) w.won++; wins.set(x.name, w); });
  const table = [...wins].sort((a, b) => b[1].won - a[1].won || b[1].played - a[1].played).slice(0, 8);
  if (!s.arena.length) return <Empty mood="fire" title="Сайыс тарихы бос" text="Бірінші сайыстан кейін нәтижелер мен рейтинг осында сақталады." action={<ButtonLink href="/arena/duel">Сайыс бастау</ButtonLink>} />;
  return (
    <div className="grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section><SectionHead title="Өткен сайыстар" /><ul className="space-y-2">{s.arena.slice(0, 30).map((m) => { const l = rank(m.players); return <li key={m.id}><button type="button" onClick={() => setOpen(m)} className="flex w-full items-center justify-between gap-5 rounded-[28px] bg-mist px-6 py-4 text-left transition-colors hover:bg-soft"><span><span className="block text-[17px] leading-tight font-bold">{KIND[m.kind]}</span><span className="mt-0.5 block text-[15px] text-muted">{topicName(topics, m.topic)} · {fmtDate(m.at)}</span></span><span className="text-right"><span className="block leading-tight font-bold">{l.length > 1 ? (l[0].score === l[1].score ? "Тең" : l[0].name) : l[0]?.name}</span><span className="tabular mt-0.5 block text-[15px] text-muted">{l.map((x) => x.score).join(" : ")}</span></span></button></li>; })}</ul></section>
      <section><SectionHead title="Рейтинг" />{table.length ? <ol className="space-y-1 rounded-hero bg-mist px-3 py-3">{table.map(([name, w], i) => <li key={name} className={cn("flex min-h-[60px] flex-wrap items-center gap-x-4 rounded-[30px] px-4 py-2", i === 0 && "bg-sun inked")}><span className="face tabular w-5 text-[21px]">{i + 1}</span><span className="flex-1 text-[17px] font-bold">{name}</span><span className="tabular text-[15px] text-muted">{w.won} жеңіс · {w.played} сайыс</span></li>)}</ol> : <p className="rounded-card bg-mist p-6 text-muted">Рейтинг екі не одан көп ойыншы қатысқан сайыстан кейін шығады.</p>}</section>
      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)} title={open ? KIND[open.kind] : ""} text={open ? `${topicName(topics, open.topic)} · ${fmtDate(open.at)}` : undefined}>{open && <ol className="divide-y border-y">{rank(open.players).map((x, i) => <li key={i} className="flex items-center gap-4 py-3.5"><span className="tabular w-6 text-muted">{i + 1}</span><span className="flex-1 font-bold">{x.name}</span>{x.ms > 0 && <span className="tabular text-[15px] text-muted">{fmtTime(x.ms)}</span>}<span className="face tabular text-[22px] leading-none">{x.score}</span></li>)}</ol>}</Dialog>
    </div>
  );
}
