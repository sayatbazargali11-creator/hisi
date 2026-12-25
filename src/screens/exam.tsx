"use client";
/** Демо нұсқаның жаттығу емтиханы. Сайтта қолданылмайды: онда тек әкімші жариялаған апталық сынақ ашылады (screens/weekly). */
import { ArrowLeft, ArrowRight, Award, Clock, Flag, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiExplain } from "@/components/ai-explain";
import { Eagle } from "@/components/eagle";
import { EraIcon, Orb, TONE } from "@/components/look";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/form";
import { Badge, Counter, Empty } from "@/components/ui/primitives";
import { SourceLine } from "@/games/player";
import { QuizBody } from "@/games/views";
import type { Content } from "@/content/types";
import { type Answer, type Quiz, indexOf, quizFromQuestion, rng, shuffle } from "@/lib/engine";
import { Link, useNav } from "@/lib/nav";
import { type Outcome, finishSession, liveContent, useContent } from "@/lib/store";
import { cn, fmtTime } from "@/lib/utils";

/** Емтихан нұсқасы: контекстік сұрақтар соңында, қалғаны алты дәуірге тең бөлінеді. */
export function examSet(c: Content, seed: string | number): Quiz[] {
  const r = rng(`ubt${seed}`);
  const ctxN = Math.min(c.settings.ubtContext, c.settings.ubtCount);
  const groups = new Map<string, typeof c.questions>();
  for (const q of c.questions) if (q.kind === "context") groups.set(q.ctx!, [...(groups.get(q.ctx!) ?? []), q]);
  const ctx = shuffle([...groups.values()], r).flat().slice(0, ctxN);
  const need = c.settings.ubtCount - ctx.length;
  const pools = c.eras.map((e) => shuffle(c.questions.filter((q) => q.kind === "mcq" && q.era === e.id), r));
  const main: typeof c.questions = [];
  for (let i = 0; main.length < need && pools.some((p) => p[i]); i++) for (const p of pools) if (p[i] && main.length < need) main.push(p[i]);
  return [...shuffle(main, r), ...ctx].map((q) => quizFromQuestion(q, r));
}

/* ───────────── Уақыты бар сынақ ───────────── */

export function Exam() {
  const c = useContent();
  const nav = useNav();
  const [set, setSet] = useState(() => examSet(liveContent(), Date.now()));
  const [limit] = useState(() => liveContent().settings.ubtMinutes * 60_000);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [flags, setFlags] = useState<number[]>([]);
  const [left, setLeft] = useState(limit);
  const [ask, setAsk] = useState<"finish" | "leave" | null>(null);
  const [out, setOut] = useState<Outcome | null>(null);
  const t0 = useRef(0);
  const n = Object.keys(picked).length;

  const finish = useCallback((answersNow: Record<number, number>) => {
    // Жауапсыз қалған сұрақ қате болып саналады: -1 ешбір нұсқаға сай келмейді
    const answers: Answer[] = set.map((q, k) => (answersNow[k] === undefined ? { t: "q", id: q.id, v: -1 } : q.toAnswer(answersNow[k])));
    setOut(finishSession({ mode: "ubt", answers, ms: Math.min(limit, Date.now() - t0.current) }));
    setAsk(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [set, limit]);

  const latest = useRef(picked);
  useEffect(() => { latest.current = picked; }, [picked]);
  useEffect(() => {
    if (out) return;
    if (!t0.current) t0.current = Date.now();
    const t = setInterval(() => {
      const l = limit - (Date.now() - t0.current);
      setLeft(l);
      if (l <= 0) { clearInterval(t); finish(latest.current); }
    }, 500);
    return () => clearInterval(t);
  }, [out, limit, finish]);

  const choose = useCallback((k: number) => setPicked((p) => ({ ...p, [i]: k })), [i]);
  if (!set.length) return <div className="page py-6"><Empty title="Сынаққа сұрақ жетпейді" text="Жарияланған сұрақтар саны аз. Басқару панелінен сұрақ қос." action={<ButtonLink href="/play">Артқа қайту</ButtonLink>} /></div>;
  if (out) return <ExamResult c={c} set={set} picked={picked} out={out} again={() => { t0.current = 0; setSet(examSet(liveContent(), Date.now())); setPicked({}); setFlags([]); setI(0); setLeft(limit); setOut(null); }} />;
  const q = set[i];
  const flagged = flags.includes(i);
  return (
    <div className="paper flex min-h-dvh flex-col bg-mist">
      <header className="sticky top-0 z-20 bg-white">
        <div className="page flex h-[76px] items-center justify-between gap-4">
          <button type="button" onClick={() => setAsk("leave")} aria-label="Сынақтан шығу" className="grid size-12 place-items-center rounded-full bg-mist transition-colors hover:bg-soft"><X size={22} strokeWidth={2.4} /></button>
          <p role="timer" className={cn("face tabular flex items-center gap-2.5 text-[26px] leading-none", left < 300_000 && "text-bad")}><Clock size={23} strokeWidth={2.4} aria-hidden />{fmtTime(left)}</p>
          <Button variant="dark" onClick={() => setAsk("finish")}>Аяқтау</Button>
        </div>
      </header>
      <div className="page grid flex-1 items-start gap-10 pt-[clamp(20px,4vh,48px)] pb-10 lg:grid-cols-[minmax(0,1fr)_264px] xl:gap-16">
        <div className="mx-auto w-full max-w-[800px]">
          <div className="mb-5 flex items-center justify-between"><p className="text-[17px] font-bold">{i + 1}-сұрақ{q.ctx ? " · контекстік тапсырма" : ""}</p><button type="button" aria-pressed={flagged} onClick={() => setFlags((f) => (flagged ? f.filter((x) => x !== i) : [...f, i]))} className={cn("flex h-11 items-center gap-2 rounded-full px-4.5 font-bold transition-colors", flagged ? "bg-sun" : "bg-white hover:bg-soft")}><Flag size={18} strokeWidth={2.3} />{flagged ? "Белгіленді" : "Белгілеу"}</button></div>
          <ExamQuestion key={i} q={q} picked={picked[i]} onPick={choose} />
          <div className="mt-8 flex justify-between"><Button variant="ghost" size="lg" disabled={i === 0} onClick={() => setI(i - 1)}><ArrowLeft size={20} strokeWidth={2.4} />Алдыңғы</Button>{i + 1 < set.length ? <Button size="lg" onClick={() => setI(i + 1)}>Келесі<ArrowRight size={20} strokeWidth={2.4} /></Button> : <Button size="lg" variant="dark" onClick={() => setAsk("finish")}>Сынақты аяқтау</Button>}</div>
        </div>
        <aside className="rounded-card bg-white p-5 lg:sticky lg:top-[100px]">
          <p className="mb-3.5">Жауап берілді: <b className="tabular">{n} / {set.length}</b></p>
          <ol className="grid grid-cols-10 gap-1.5 max-sm:grid-cols-7 lg:grid-cols-5">{set.map((_, k) => <li key={k}><button type="button" onClick={() => setI(k)} aria-label={`${k + 1}-сұрақ${picked[k] !== undefined ? ", жауап берілген" : ""}${flags.includes(k) ? ", белгіленген" : ""}`} aria-current={k === i} className={cn("tabular relative grid h-11 w-full place-items-center rounded-[14px] text-[16px] font-bold transition-colors", picked[k] !== undefined ? "bg-ink text-white" : "bg-mist text-muted", k === i && "ring-[3px] ring-violet")}>{k + 1}{flags.includes(k) && <span className="absolute -top-1 -right-1 size-4 rounded-full border-[3px] border-white bg-orange" />}</button></li>)}</ol>
        </aside>
      </div>
      <Dialog open={ask === "finish"} onOpenChange={(v) => !v && setAsk(null)} title="Сынақты аяқтаймыз ба?" text={n < set.length ? `${set.length - n} сұраққа жауап берілмеген. Олар қате деп есептеледі.` : "Барлық сұраққа жауап берілді."}><div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => setAsk(null)}>Жалғастыру</Button><Button onClick={() => finish(picked)}>Нәтижені көру</Button></div></Dialog>
      <Dialog open={ask === "leave"} onOpenChange={(v) => !v && setAsk(null)} title="Сынақтан шығасың ба?" text="Бұл талпыныс сақталмайды. Сынақты кез келген уақытта қайта бастай аласың."><div className="flex flex-wrap justify-end gap-2.5"><Button variant="outline" onClick={() => nav.push("/play")}>Шығу</Button><Button onClick={() => setAsk(null)}>Сынақты жалғастыру</Button></div></Dialog>
    </div>
  );
}

function ExamQuestion({ q, picked, onPick }: { q: Quiz; picked?: number; onPick: (k: number) => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const k = Number(e.key) - 1; if (!e.metaKey && !e.ctrlKey && k >= 0 && k < q.options.length) onPick(k); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [q, onPick]);
  return (
    <div className="settle">
      {q.ctx && <blockquote className="mb-6 rounded-card bg-white px-6 py-5 text-[16.5px] leading-[1.65]">{q.ctx}</blockquote>}
      <h1 className="face mb-7 text-[clamp(23px,2.7vw,34px)] leading-[1.14] text-balance">{q.q}</h1>
      <div role="radiogroup" aria-label="Жауап нұсқалары" className="grid gap-3">{q.options.map((x, k) => { const on = picked === k; return <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onPick(k)} className={cn("flex min-h-[64px] w-full items-center gap-3.5 rounded-[32px] py-2.5 pr-6 pl-2.5 text-left text-[17px] leading-snug font-bold transition-colors duration-200", on ? "bg-violet text-white" : "bg-white hover:bg-soft")}><span className={cn("grid size-[42px] shrink-0 place-items-center rounded-full text-[16px] transition-colors", on ? "bg-white text-violet" : "bg-mist")}>{"ABCDE"[k]}</span>{x}</button>; })}</div>
    </div>
  );
}

function ExamResult({ c, set, picked, out, again }: { c: Content; set: Quiz[]; picked: Record<number, number>; out: Outcome; again: () => void }) {
  const [only, setOnly] = useState(true);
  const { session: s } = out;
  const pass = s.correct >= c.settings.ubtPass;
  const idx = indexOf(c);
  const rows = useMemo(() => c.eras.map((e) => { const l = set.map((q, k) => ({ q, k })).filter((x) => idx.get(x.q.id)?.era === e.id); return { e, n: l.length, ok: l.filter((x) => picked[x.k] === x.q.right).length }; }).filter((x) => x.n), [c, set, picked, idx]);
  const weakCh = [...new Set(s.wrong.map((id) => idx.get(id)?.chapter))].map((id) => c.chapters.find((x) => x.id === id)).filter((x) => !!x).slice(0, 4);
  const shown = set.map((q, k) => ({ q, k, ok: picked[k] === q.right })).filter((x) => !only || !x.ok);
  return (
    <div className="bg-white">
      <section className={cn("relative overflow-hidden", TONE[pass ? "coral" : "teal"])}>
        <Orb className="-right-40 -bottom-[300px] size-[760px]" />
        <div className="relative mx-auto grid w-full max-w-[1080px] items-end gap-x-10 px-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="self-center py-9 md:py-14">
            <p className="text-[17px] font-bold">Сынақ емтихан · {fmtTime(s.ms)}</p>
            <h1 className="t-page mt-3">{pass ? "Сынақтан өттің" : "Өту шегіне жетпедің"}</h1>
            <p className="face tabular mt-5 text-[clamp(72px,9vw,124px)] leading-[0.9]"><Counter value={s.correct} /><span className="text-[0.42em]"> / {s.total}</span></p>
          </div>
          <Eagle mood={pass ? "win" : "sad"} eager sizes="340px" className="-mb-4 h-[210px] w-auto justify-self-center md:h-[360px]" />
        </div>
      </section>
    <div className="mx-auto w-full max-w-[1080px] px-4 pt-7 pb-20 sm:px-6">
      <div className="flex flex-wrap gap-2.5"><ButtonLink href={`/ubt/cert/${s.id}`} size="lg"><Award size={20} strokeWidth={2.4} aria-hidden />Сертификат</ButtonLink><ButtonLink href="/play" size="lg" variant="outline">Ойындарға оралу</ButtonLink><Button size="lg" variant="ghost" onClick={again}>Жаңа нұсқа</Button></div>
      <p className="mt-5 max-w-[70ch] text-[15.5px] leading-relaxed text-muted">{c.settings.ubtNote}</p>
      {out.badges.length > 0 && <p className={cn("mt-5 rounded-card px-6 py-4 text-[18px] font-bold", TONE.sun)}>Жетістік ашылды: {out.badges.map((b) => b.title).join(", ")}</p>}
      <div className="mt-12 grid gap-10 md:grid-cols-2">
        <section><h2 className="t-section mb-4">Дәуірлер бойынша</h2><ul className="space-y-2">{rows.map((x) => <li key={x.e.id} className="flex items-center gap-3 rounded-[28px] bg-mist py-2 pr-5 pl-2"><span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-white"><EraIcon n={x.e.n} className="size-7" /></span><span className="flex-1 leading-tight font-medium">{x.e.title}</span><span className={cn("tabular font-bold", x.ok === x.n ? "text-ok" : x.ok / x.n < 0.5 && "text-bad")}>{x.ok} / {x.n}</span></li>)}</ul></section>
        <section><h2 className="t-section mb-4">Ұсынылатын сабақтар</h2>{weakCh.length ? <ul className="space-y-2">{weakCh.map((x) => { const l = c.lessons.find((y) => y.chapter === x.id); return <li key={x.id}><Link href={l ? `/lesson/${l.id}` : `/journey/${x.era}`} className="group flex min-h-[60px] items-center justify-between gap-4 rounded-[28px] bg-mist px-5 py-2.5 transition-colors hover:bg-soft"><span className="leading-tight font-medium">{x.title}</span><ArrowRight size={20} strokeWidth={2.3} className="shrink-0" /></Link></li>; })}</ul> : <p className="text-muted">Қате жоқ, барлық тақырыпты жақсы білесің.</p>}</section>
      </div>
      <section className="mt-14">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="t-section">Жауаптарды талдау</h2>{s.wrong.length > 0 && <Button variant="soft" onClick={() => setOnly((x) => !x)}>{only ? "Барлық сұрақты көрсету" : "Тек қателерді көрсету"}</Button>}</div>
        <ol className="space-y-4">{shown.map(({ q, k, ok }) => <li key={q.id} className="rounded-hero bg-mist p-5 sm:p-8"><div className="mb-4 flex items-center gap-3"><span className="face tabular text-[22px] leading-none">{k + 1}</span><Badge tone={ok ? "ok" : "bad"}>{ok ? "Дұрыс" : picked[k] === undefined ? "Жауап берілмеді" : "Қате"}</Badge></div><QuizBody quiz={q} done picked={picked[k] ?? null} onPick={() => {}} /><p className="mt-5 text-[16.5px] leading-relaxed">{q.explain}</p><SourceLine ids={q.sources ?? []} verified={!!q.verified} className="mt-2" />{!ok && <AiExplain leave tone="soft" ask={{ question: [q.ctx, q.q].filter(Boolean).join("\n"), right: q.options[q.right], picked: picked[k] === undefined ? null : q.options[picked[k]] }} className="mt-4" />}</li>)}</ol>
      </section>
    </div>
    </div>
  );
}
